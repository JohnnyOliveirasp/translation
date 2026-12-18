// PLANO B do tradutor (16/12/2026): sessão do gpt-realtime-translate da OpenAI com a MESMA
// interface que a ponte usa da sessão Gemini (`sendRealtimeInput`, `close`, mensagens no formato
// `serverContent`). Assim translation-bridge.js troca de fornecedor sem mudar a lógica dele.
// Liga com TRANSLATOR=openai + OPENAI_API_KEY no .env. Usa o WebSocket nativo do Node (≥22):
// nenhum pacote novo.
//
// Diferenças do Gemini que o adaptador esconde:
//  - entrada PCM16 mono 24 kHz (o Gemini usa 16 kHz) → a ponte pede o AudioStream em OPENAI_RATE;
//  - textos chegam em pedacinhos (às vezes meia palavra): juntamos até fechar frase/pausa, senão a
//    legenda e o PDF do sermão (uma linha por trecho, unidas por espaço) partiriam palavras;
//  - sessão dura no máximo 60 min e não avisa antes: simulamos o `goAway` do Gemini aos 55 min, e a
//    ponte usa o make-before-break que já existe (abre a sessão nova e troca na pausa de fala);
//  - sem escolha de voz (ela imita o tom de quem fala) e só 13 idiomas de saída.

export const OPENAI_RATE = 24000;
const URL = 'wss://api.openai.com/v1/realtime/translations?model=gpt-realtime-translate';
const GOAWAY_MIN = Number(process.env.OPENAI_GOAWAY_MINUTES) || 55;

// Idiomas de SAÍDA que o modelo aceita (docs OpenAI, 12/2026). Fora disso, a abertura falha com erro claro.
export const OPENAI_LANGS = new Set(['en', 'es', 'pt', 'fr', 'ja', 'ru', 'zh', 'de', 'ko', 'hi', 'id', 'vi', 'it']);

/** Junta pedaços de texto e entrega frases inteiras (pontuação final, pausa de 2 s ou ~160 caracteres). */
function juntador(entregar) {
  let buf = '';
  let timer = null;
  const soltar = () => { clearTimeout(timer); timer = null; if (buf.trim()) entregar(buf); buf = ''; };
  return {
    push(pedaco) {
      buf += pedaco;
      clearTimeout(timer);
      if (/[.!?…。！？]["”’)]?\s*$/.test(buf)) return soltar();
      if (buf.length > 160) {
        const corte = buf.lastIndexOf(' ');
        if (corte > 0) { const resto = buf.slice(corte); buf = buf.slice(0, corte); soltar(); buf = resto; }
      }
      timer = setTimeout(soltar, 2000);
    },
    flush: soltar,
  };
}

export function abrirSessaoOpenAI({ lang, onmessage, onclose, log }) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return Promise.reject(new Error('OPENAI_API_KEY ausente'));
  const alvo = String(lang).toLowerCase().split('-')[0];
  if (!OPENAI_LANGS.has(alvo)) return Promise.reject(new Error(`idioma ${lang} não existe como saída no gpt-realtime-translate`));

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL, { headers: { Authorization: `Bearer ${key}` } });
    let pronta = false;
    let fechada = false;
    let goAwayTimer = null;
    const emitir = (serverContent) => { try { onmessage({ serverContent }); } catch (e) { log('erro ao tratar mensagem OpenAI:', e?.message ?? e); } };
    const entrada = juntador(text => emitir({ inputTranscription: { text } }));
    const saida = juntador(text => emitir({ outputTranscription: { text } }));

    const sess = {
      provider: 'openai',
      async sendRealtimeInput({ audio }) {
        if (fechada || ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify({ type: 'session.input_audio_buffer.append', audio: audio.data }));
      },
      close() {
        if (fechada) return;
        fechada = true;
        clearTimeout(goAwayTimer);
        entrada.flush(); saida.flush();
        try { ws.send(JSON.stringify({ type: 'session.close' })); } catch {}
        setTimeout(() => { try { ws.close(); } catch {} }, 500);
      },
    };

    const desistir = setTimeout(() => {
      if (pronta) return;
      try { ws.close(); } catch {}
      reject(new Error('OpenAI não abriu a sessão em 15 s'));
    }, 15000);

    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); } catch { return; }
      switch (m.type) {
        case 'session.created':
          ws.send(JSON.stringify({ type: 'session.update', session: { audio: {
            output: { language: alvo },
            input: { transcription: { model: 'gpt-realtime-whisper' } },
          } } }));
          break;
        case 'session.updated':
          if (!pronta) {
            pronta = true; clearTimeout(desistir);
            // a sessão morre aos 60 min sem aviso: pedimos a troca antes, como o goAway do Gemini
            goAwayTimer = setTimeout(() => { if (!fechada) onmessage({ goAway: { timeLeft: `${(60 - GOAWAY_MIN) * 60}s` } }); }, GOAWAY_MIN * 60 * 1000);
            resolve(sess);
          }
          break;
        case 'session.output_audio.delta':
          if (m.delta) emitir({ modelTurn: { parts: [{ inlineData: { data: m.delta } }] } });
          break;
        case 'session.output_transcript.delta':
          if (m.delta) saida.push(m.delta);
          break;
        case 'session.input_transcript.delta':
          if (m.delta) entrada.push(m.delta);
          break;
        case 'error':
          log('erro OpenAI:', m.error?.code, m.error?.message);
          if (!pronta) { clearTimeout(desistir); reject(new Error(`OpenAI: ${m.error?.message || m.error?.code || 'erro'}`)); try { ws.close(); } catch {} }
          break;
        case 'session.closed':
          try { ws.close(); } catch {}
          break;
      }
    };
    ws.onerror = (e) => log('erro no WebSocket OpenAI:', e?.message ?? e?.type ?? e);
    ws.onclose = () => {
      clearTimeout(goAwayTimer); clearTimeout(desistir);
      entrada.flush(); saida.flush();
      if (!pronta) return reject(new Error('OpenAI fechou antes de abrir a sessão'));
      const porNos = fechada;
      fechada = true;
      if (!porNos) onclose?.();
    };
  });
}

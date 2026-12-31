// Manager multi-tenant: 1 TranslationBridge por (IGREJA, idioma), sob demanda.
// Derivado do v1 (live-translate/src/lib/session-manager.js), que tinha um manager
// global com Map chaveado só por idioma — aqui tudo que era global do processo
// (sourceLang, muted, presenças, contagem) passou a ser POR IGREJA.
// Idioma sem ouvinte cai após IDLE_TIMEOUT_SECONDS (custo zero).

import { TranslationBridge, logSessao } from './translation-bridge.js';
import { TextBridge } from './text-bridge.js';
import { Transcritor } from './transcritor.js';
import { agendarEnvioSermao, cancelarEnvio } from './sermon-mail.js';
import { CATALOGO, ORADOR } from './languages.js';
import { appendFileSync, mkdirSync } from 'node:fs';
import { gerarSermao, anexarResumos } from './sermon-pdf.js';
import { churchLogo, churchPublic, idiomasVozCelular } from './tenant.js';
import { churchIdBySlug, abrirCulto, fecharCulto, somarIdioma, tarifaPorMinuto, dbAdminConfigurado, fusoDaIgreja, diaNoFuso, glossarioDaIgreja } from './db-admin.js';
import { instrucaoDoGlossario } from './glossary.js';

// Glossário (0018): relido do banco no máximo a cada 60 s por igreja.
const GLOSSARIO_TTL_MS = 60 * 1000;
import { podeAbrirIdioma, aposTrecho } from './usage.js';
import { ligarAvisosDeTeste } from './trial-alerts.js';
import { ligarCultosGratis } from './free-services.js';

// Culto sem nenhuma ponte por este tempo = acabou sem "End broadcast" → fecha sozinho no banco.
const CULTO_ABANDONADO_MS = 30 * 60 * 1000;

// TRAVA DE ENCERRAMENTO (pedido do Johnny, 29/11): quem opera a mesa esquece o "End broadcast"
// (01/11 e 22/11 ficaram sem PDF nem e-mail). O PC do broadcast dá sinal de vida a cada ~20 s
// (lote do detector) — sem sinal por este tempo, o servidor faz o que o botão faria.
const FIM_AUTOMATICO_MS = Math.max(1, Number(process.env.AUTO_END_MINUTES) || 15) * 60 * 1000;
// Depois de um encerramento, lotes atrasados do detector (keepalive do pagehide) não reabrem a transmissão.
const CARENCIA_POS_FIM_MS = 2 * 60 * 1000;

class SessionManager {
  constructor() {
    this.entries = new Map();   // `${churchId}:${lang}` → { bridge, vazioDesde, startedAt, maxTimer, churchId, lang }
    this.churches = new Map();  // churchId → { slug, room, sourceLang, muted, eventStartedAt }
    this.presencas = new Map(); // id do ouvinte → { churchId, lang, visto }
    this.abrindo = new Map();
    this.encerrando = new Map(); // churchId → promessa do stop-all em andamento   // `${churchId}:${lang}` → promessa do request em andamento (uma ponte só)
    try { mkdirSync('logs', { recursive: true }); } catch {}
    setInterval(() => this.varrer(), 5000).unref?.();
    ligarAvisosDeTeste();   // e-mail ao admin da plataforma: teste grátis vencendo / vencido
    ligarCultosGratis();    // 2 cultos grátis: aviso e cobrança quando acabam (0023)
  }

  key(churchId, lang) { return `${churchId}:${lang}`; }

  /** Glossário da igreja (0018) para a instrução da sessão. Devolve o texto em cache na hora
   *  (a sessão nunca espera o banco) e renova em segundo plano quando passou do TTL.
   *  `aguardar` = primeira ponte da igreja: espera a leitura (até 3 s) para a 1ª sessão já sair com ele. */
  async atualizarGlossario(c, { aguardar = false } = {}) {
    const agora = Date.now();
    if (c.glossarioEm && agora - c.glossarioEm < GLOSSARIO_TTL_MS) return;
    if (!c.glossarioLendo) {
      c.glossarioLendo = glossarioDaIgreja(c.slug)
        .then(lista => {
          const texto = instrucaoDoGlossario(lista);
          if (texto !== c.glossario) logSessao(c.slug, `glossário: ${texto ? `${texto.split('\n').length - 3} termo(s)` : 'vazio'}`);
          c.glossario = texto; c.glossarioEm = Date.now();
        })
        .catch(e => { c.glossarioEm = Date.now(); this.logCusto(c, `glossário não lido: ${e?.message ?? e}`); })
        .finally(() => { c.glossarioLendo = null; });
    }
    if (aguardar) await Promise.race([c.glossarioLendo, new Promise(r => setTimeout(r, 3000))]);
  }

  /** Garante UMA ponte gravando a fala do orador por igreja (base do PDF do sermão).
   *  Só escolhe ponte JÁ ABERTA (running=true). Bug de 01/11–08/11: era chamada antes do start(),
   *  quando a ponte nova ainda tem running=false — culto com UM idioma nunca tinha escriba e o
   *  sermão original não gravava. Agora roda depois do start() e a cada varredura de 5 s. */
  garantirEscriba(churchId) {
    const daIgreja = [...this.entries.values()].filter(e => e.churchId === churchId);
    if (daIgreja.some(e => e.bridge.escriba && e.bridge.running !== false)) return;
    const nova = daIgreja.find(e => e.bridge.running !== false);
    if (nova) nova.bridge.escriba = true;
  }

  /** Estado da igreja (criado na primeira vez que alguém a toca). */
  igreja(church) {
    let c = this.churches.get(church.id);
    if (!c) {
      c = {
        slug: church.slug, room: church.room, sourceLang: church.speakerLang || 'en', muted: false, eventStartedAt: null,
        // registro do culto no banco (HANDOFF §22): id em `services`, promessa de abertura, último STOP
        serviceId: null, cultoPromise: null, ultimoTeardown: 0,
      };
      this.churches.set(church.id, c);
    } else {
      c.room = church.room || c.room;         // mantém em dia se o cadastro mudar
      c.slug = church.slug || c.slug;
    }
    // Reunião privada (0014): vem de toda chamada (ouvinte e operador) e vale na hora, inclusive
    // para as pontes já abertas — ligar no meio do culto para de gravar a partir dali.
    if (typeof church.privateMode === 'boolean' && c.private !== church.privateMode) {
      c.private = church.privateMode;
      for (const e of this.entries.values()) if (e.churchId === church.id) e.bridge.gravar = !c.private;
    }
    return c;
  }

  /** Dia do culto ('AAAA-MM-DD', fuso da igreja), fixado no começo da transmissão e mantido até o
   *  encerramento — todo o sermão cai no mesmo arquivo, mesmo passando da meia-noite. */
  diaDoCulto(churchId) {
    const c = this.churches.get(churchId);
    if (!c) return diaNoFuso('America/New_York');
    if (!c.dia) this.fixarDia(c);
    return c.dia;
  }

  fixarDia(c) {
    c.dia = diaNoFuso(c.tz || 'America/New_York');
    if (!c.tz) {
      // primeira vez desta igreja no processo: busca o fuso e corrige o dia se for diferente
      // (acontece em milissegundos — antes de a primeira fala chegar)
      fusoDaIgreja(c.slug).then(tz => { c.tz = tz; if (c.dia) c.dia = diaNoFuso(tz); }).catch(() => {});
    }
  }

  /** Sinal de vida do PC do broadcast. `inicio` = entrou no ar (set-source); os demais sinais
   *  (set-mute, lote do detector) só renovam — ou rearmam, se a API reiniciou no meio do culto. */
  sinalDoOperador(church, { inicio = false } = {}) {
    const c = this.igreja(church);
    const agora = Date.now();
    if (!inicio && !c.noAr && agora - (c.encerradoEm || 0) < CARENCIA_POS_FIM_MS) return;
    if (!c.noAr) {
      logSessao(c.slug, inicio ? 'NO AR (operador iniciou a transmissão)' : 'NO AR (sinal do operador — rearmado)');
      // PC voltou depois de um encerramento automático (internet caiu 15+ min): o culto não tinha
      // acabado — o e-mail com meio sermão não sai; o próximo encerramento reagenda com o PDF
      // completo (a transcrição é do dia inteiro). No set-source a rota já faz isso.
      if (!inicio && c.encerradoEm) cancelarEnvio(c.slug, 'PC do broadcast voltou ao ar');
    }
    if (inicio && !c.serviceId && !c.cultoPromise && [...this.entries.values()].every(e => e.churchId !== church.id)) c.dia = null;   // culto novo: dia novo
    if (!c.dia) this.fixarDia(c);
    c.noAr = true;
    c.operadorVisto = agora;
    if (church.name) c.nome = church.name;
  }

  /** PC do broadcast sumiu há FIM_AUTOMATICO_MS: mesmas rotinas do "End broadcast" (stop-all da rota). */
  async encerrarSozinho(churchId, c) {
    const min = Math.round((Date.now() - c.operadorVisto) / 60000);
    const dia = this.diaDoCulto(churchId);   // o dia em que o culto COMEÇOU (fuso da igreja)
    c.noAr = false;   // já, para a varredura de 5 s não disparar duas vezes
    logSessao(c.slug, `ENCERRAMENTO AUTOMÁTICO: PC do broadcast sem sinal há ${min} min (ninguém clicou End broadcast)`);
    try {
      // estado fresco do cadastro: reunião privada decide se há PDF/e-mail
      const pub = await churchPublic(c.slug).catch(() => null);
      if (pub) c.private = pub.privateMode;
      const feitos = await this.stopAll(churchId, pub?.name ?? c.nome ?? c.slug, `encerramento automático (${min} min sem o PC do broadcast)`, dia);
      if (!c.private) await agendarEnvioSermao({ slug: c.slug, feitos, token: null, dia });
    } catch (e) {
      this.logCusto(c, `ENCERRAMENTO AUTOMÁTICO FALHOU: ${e?.message ?? e}`);
    }
  }

  logCusto(church, line) {
    // minutos/custo NUNCA vão para a tela — só log e relatório final (decisão de 04/08)
    try { appendFileSync('logs/custo.log', `${new Date().toISOString()} [${church.slug}] ${line}\n`); } catch {}
  }

  setSource(church, lang) {
    if (!ORADOR.includes(lang)) throw new Error(`invalid speaker language: ${lang}`);
    const c = this.igreja(church);
    c.sourceLang = lang;
    // ninguém pode "ouvir tradução" para o idioma que já está sendo falado
    if (this.entries.has(this.key(church.id, lang))) this.teardown(church.id, lang, 'virou o idioma do orador');
  }

  setMuted(church, muted) {
    const c = this.igreja(church);
    const mudou = c.muted !== !!muted;
    c.muted = !!muted;
    // Louvor: as pontes desta igreja param de publicar voz e passam a mandar a letra.
    for (const [k, e] of this.entries) {
      if (k.startsWith(`${church.id}:`)) e.bridge.worship = c.muted;
    }
    return mudou;
  }

  valid(church, lang) {
    const c = this.igreja(church);
    return lang !== c.sourceLang && CATALOGO.some(l => l.code === lang);
  }

  /** Pedido de idioma do ouvinte. TRAVA POR igreja+idioma (25/10): dois ouvintes pedindo o
   *  mesmo idioma no mesmo segundo abriam DUAS pontes — os awaits do banco (slug, teto de horas)
   *  ficam antes do `entries.set`, os dois viam "sem ponte" e a segunda sobrescrevia a primeira.
   *  A órfã ficou fora do registro: não contava ouvintes, não caía por ocioso e abriu sessão
   *  Gemini por ~39 h. Agora o segundo pedido espera a abertura do primeiro e usa a mesma ponte. */
  request(church, lang) {
    const k = this.key(church.id, lang);
    const emAndamento = this.abrindo.get(k);
    if (emAndamento) return emAndamento;
    const p = this.#request(church, lang).finally(() => { if (this.abrindo.get(k) === p) this.abrindo.delete(k); });
    this.abrindo.set(k, p);
    return p;
  }

  async #request(church, lang) {
    if (!this.valid(church, lang)) throw new Error(`language not available: ${lang}`);
    const c = this.igreja(church);
    const k = this.key(church.id, lang);
    let e = this.entries.get(k);
    // Sem o PC do broadcast no ar, não abre tradução (08/11: ouvinte entrou 08:21, broadcast 08:50 —
    // abriu culto no banco e o Gemini ficou reconectando sem áudio). A tela do ouvinte espera e
    // entra sozinha quando a transmissão começar.
    if (!e && !c.noAr) {
      throw Object.assign(new Error('the church has not started the broadcast yet'), { code: 'not-live' });
    }
    // ponte morta (reconexão desistiu, processo anterior, etc.) → descarta e recria
    if (e && e.bridge.running === false) {
      await this.teardown(church.id, lang, 'ponte morta detectada — recriando');
      e = null;
    }
    if (!e) {
      // teto de horas-idioma do plano (HANDOFF §24): sem horas e sem pacote → não abre idioma novo
      // idioma com VOZ DO CELULAR (0020): não gasta horas de tradução, então o teto não vale para ele
      const vozCelular = (await idiomasVozCelular(c.slug)).includes(lang);
      const numericId = await churchIdBySlug(c.slug).catch(() => null);
      const teto = vozCelular ? { ok: true } : await podeAbrirIdioma(numericId);
      if (!teto.ok) {
        this.logCusto(c, `BLOQUEADO ${lang}: horas do mês esgotadas (usadas=${teto.uso?.used?.toFixed(1)} teto=${teto.uso?.cap} pacote=${teto.uso?.packsLeft?.toFixed(1)})`);
        throw new Error('monthly translation hours used up — the church needs to add hours or upgrade its plan');
      }
      const bridge = vozCelular
        ? new TextBridge(lang, { tag: c.slug, transcritor: this.transcritorDa(c) })
        : new TranslationBridge(lang, {
          room: c.room,
          speakerIdentity: `organizador-${c.slug}`,
          tag: c.slug,
        });
      // A ponte NASCE sabendo se é louvor. Sem isto, quem escolhia um idioma com o louvor
      // já mutado ganhava uma ponte achando que era pregação até a próxima virada do
      // Worship Sense: ela falava a letra traduzida no fone e gravava a música no texto do
      // sermão (PDF/e-mail de 20/09 saíram com letra — achado em 22/09).
      bridge.worship = !!c.muted;
      bridge.gravar = !c.private;   // reunião privada: traduz, mas não escreve transcrição em disco
      bridge.diaDoCulto = () => this.diaDoCulto(church.id);
      await this.atualizarGlossario(c, { aguardar: true });
      bridge.instrucaoGlossario = () => { this.atualizarGlossario(c); return c.glossario ?? null; };
      e = { bridge, vazioDesde: null, startedAt: Date.now(), churchId: church.id, lang, pico: 0 };
      this.entries.set(k, e);
      // ponte nova = o culto está vivo: zera a "última queda". Culto #48 (CR, 07/12): a anotação
      // velha (23:41) continuou valendo depois que a ponte reabriu às 23:50; na queda seguinte
      // (00:11) o fechamento "sem ponte há 30 min" disparou na hora e partiu o culto em #48/#49.
      c.ultimoTeardown = 0;
      c.eventStartedAt ??= Date.now();
      this.abrirCultoSeNecessario(c);   // sem await: a ponte não espera o banco
      this.logCusto(c, `START ${lang}${vozCelular ? ' (voz do celular)' : ''}`);
      try {
        // teto de 20s: partida travada não pode prender o ouvinte em "Connecting..."
        await Promise.race([
          bridge.start(),
          new Promise((_, rej) => setTimeout(() => rej(new Error('translation engine took too long to start — please try again')), 20000)),
        ]);
      } catch (err) {
        this.entries.delete(k);
        bridge.stop().catch(() => {});
        throw err;
      }
      this.armarTravaDeGasto(church.id, lang, e);
      this.garantirEscriba(church.id);   // depois do start: agora running=true, pode ser a escriba
    }
    e.vazioDesde = null;
    return e;
  }

  /** A escuta única da igreja para os idiomas com voz do celular (criada na primeira ponte). */
  transcritorDa(c) {
    c.transcritor ??= new Transcritor({
      room: c.room, speakerIdentity: `organizador-${c.slug}`, tag: c.slug,
      aoVazio: t => { if (c.transcritor === t) c.transcritor = null; },
    });
    return c.transcritor;
  }

  /** Sinal de vida de quem está num idioma com voz do celular cuja ponte morreu: reabre sozinho
   *  (esse ouvinte não assina áudio, então não perceberia a queda e não pediria de novo). */
  reviver(church, lang) {
    const e = this.entries.get(this.key(church.id, lang));
    if (e?.bridge.vozCelular && e.bridge.running === false) this.request(church, lang).catch(() => {});
  }

  // PRESENÇA — cada ouvinte manda sinal de vida a cada poucos segundos (v1: contador
  // incremental dessincronizava quando o iPhone "saía" ao bloquear a tela).
  heartbeat(churchId, id, lang) {
    if (!id || !lang) return;
    this.presencas.set(id, { churchId, lang, visto: Date.now() });
    const e = this.entries.get(this.key(churchId, lang));
    if (e) e.vazioDesde = null;
  }

  contar(churchId, lang) {
    const limite = Date.now() - 15000; // sem sinal há 15s → considerado desconectado
    let n = 0;
    for (const p of this.presencas.values()) if (p.churchId === churchId && p.lang === lang && p.visto > limite) n++;
    return n;
  }

  release(id) { if (id) this.presencas.delete(id); }

  varrer() {
    const agora = Date.now(), limite = agora - 15000;
    for (const [id, p] of this.presencas) if (p.visto <= limite) this.presencas.delete(id);
    const idleMs = (Number(process.env.IDLE_TIMEOUT_SECONDS) || 120) * 1000;
    for (const [k, e] of this.entries) {
      const c = this.churches.get(e.churchId);
      const ouvintes = this.contar(e.churchId, e.lang);
      if (ouvintes > e.pico) e.pico = ouvintes;   // pico de ouvintes do trecho (vai para service_languages)
      // MUTE (louvor) = ponte NÃO cai por ociosidade — agora por igreja: o louvor de
      // uma igreja não pode segurar (nem derrubar) as pontes de outra.
      if (c?.muted) { e.vazioDesde = null; continue; }
      if (ouvintes > 0) { e.vazioDesde = null; continue; }
      e.vazioDesde ??= agora;
      if (agora - e.vazioDesde > idleMs) this.teardown(e.churchId, e.lang, 'ocioso');
      void k;
    }
    // escriba que morreu sem teardown (reconexão desistiu) ou nunca escolhida → outra assume
    for (const id of new Set([...this.entries.values()].map(e => e.churchId))) this.garantirEscriba(id);
    // culto aberto no banco, sem nenhuma ponte há 30 min e sem "End broadcast" → fecha sozinho
    for (const [id, c] of this.churches) {
      // trava de encerramento: transmissão aberta e o PC do broadcast calado há 15 min
      if (c.noAr) {
        if (agora - c.operadorVisto > FIM_AUTOMATICO_MS) this.encerrarSozinho(id, c);
        // com o operador no ar o culto NÃO fecha por "sem ponte" (08/11: fechou no meio do louvor)
        continue;
      }
      if (!c.serviceId && !c.cultoPromise) continue;
      if ([...this.entries.values()].some(e => e.churchId === id)) continue;
      if (c.ultimoTeardown && agora - c.ultimoTeardown > CULTO_ABANDONADO_MS) {
        this.fecharCultoNoBanco(c, 'sem ponte há 30 min (sem End broadcast)');
      }
    }
  }

  // ── registro do culto no banco: services / service_languages / service_costs (HANDOFF §22) ──
  // Antes só existia logs/custo.log; as tabelas ficaram vazias de 30/08 a 22/09.
  abrirCultoSeNecessario(c) {
    if (c.cultoPromise || !dbAdminConfigurado()) return c.cultoPromise;
    c.cultoPromise = (async () => {
      try {
        const churchId = await churchIdBySlug(c.slug);
        if (!churchId) { this.logCusto(c, 'DB igreja não encontrada pelo slug'); return null; }
        const r = await abrirCulto(churchId);
        if (r?.id) { c.serviceId = r.id; this.logCusto(c, `DB culto #${r.id} ${r.reaproveitado ? 'reaproveitado' : 'aberto'}`); }
        return r?.id ?? null;
      } catch (e) { this.logCusto(c, `DB abrir culto FALHOU: ${e.message}`); return null; }
    })();
    return c.cultoPromise;
  }

  async registrarTrecho(c, e, minutos) {
    if (!dbAdminConfigurado()) return;
    try {
      const serviceId = c.serviceId ?? await this.abrirCultoSeNecessario(c);
      if (!serviceId) return;
      // voz do celular: custo medido pelos tokens e ZERO minutos — as horas do plano são só da voz de IA
      const celular = !!e.bridge.vozCelular;
      const tarifa = celular ? 0 : await tarifaPorMinuto();
      const min = celular ? 0 : Number(minutos), custo = celular ? e.bridge.custoUsd : min * tarifa;
      const st = e.bridge.stats || {};
      await somarIdioma(serviceId, e.lang, { minutos: min, minutosCelular: celular ? Number(minutos) : 0, pico: e.pico, custoUsd: custo, tokensIn: st.tokensIn ?? 0, tokensOut: st.tokensOut ?? 0, tarifa });
      this.logCusto(c, `DB culto #${serviceId} ${e.lang} +${min}min pico=${e.pico} custo≈$${custo.toFixed(3)} (tarifa ${tarifa}/min)`);
      // teto/pacotes/avisos — sem await: contabilidade nunca segura a ponte
      churchIdBySlug(c.slug).then(id => aposTrecho(id)).catch(() => {});
    } catch (err) { this.logCusto(c, `DB somar ${e.lang} FALHOU: ${err.message}`); }
  }

  async fecharCultoNoBanco(c, motivo) {
    if (!c) return;
    const id = c.serviceId ?? (c.cultoPromise ? await c.cultoPromise : null);
    c.serviceId = null; c.cultoPromise = null; c.eventStartedAt = null; c.ultimoTeardown = 0;
    if (!id) return;
    try { await fecharCulto(id, motivo); this.logCusto(c, `DB culto #${id} fechado (${motivo})`); }
    catch (e) { this.logCusto(c, `DB fechar culto #${id} FALHOU: ${e.message}`); }
  }

  armarTravaDeGasto(churchId, lang, e) {
    const maxMin = Number(process.env.MAX_SESSION_MINUTES) || 180;
    e.maxTimer = setTimeout(() => this.teardown(churchId, lang, `trava de ${maxMin} min atingida`), maxMin * 60 * 1000);
  }

  async teardown(churchId, lang, motivo) {
    const k = this.key(churchId, lang);
    const e = this.entries.get(k);
    if (!e) return;
    this.entries.delete(k);
    clearTimeout(e.maxTimer);
    const minutos = ((Date.now() - e.startedAt) / 60000).toFixed(1);
    const c = this.churches.get(churchId) || { slug: String(churchId) };
    this.logCusto(c, `STOP ${lang} minutos=${minutos} motivo="${motivo}"`);
    if (this.churches.has(churchId)) c.ultimoTeardown = Date.now();   // ANTES do await: a varredura de 5 s não pode ler o valor velho
    await e.bridge.stop();
    this.garantirEscriba(churchId);   // se a escriba caiu, outra ponte assume
    if (this.churches.has(churchId)) {
      await this.registrarTrecho(c, e, minutos);   // minutos + pico + custo estimado deste trecho
    }
  }

  async status(church) {
    const c = this.igreja(church);
    // ouvintes veem o catálogo MENOS o idioma que está sendo falado
    const alvos = CATALOGO.filter(l => l.code !== c.sourceLang);
    const vozCelular = await idiomasVozCelular(c.slug);
    return {
      church: { slug: c.slug, name: church.name ?? null },
      languages: alvos,
      catalogo: CATALOGO,
      sourceLang: c.sourceLang,
      muted: c.muted,
      vozCelular,        // idiomas em que o próprio celular lê a legenda (0020)
      live: !!c.noAr,   // PC do broadcast no ar (a tela do ouvinte mostra "ainda não começou" / "terminou")
      active: alvos.map(({ code }) => {
        const e = this.entries.get(this.key(church.id, code));
        return {
          lang: code,
          listeners: this.contar(church.id, code),
          traduzindo: !!e,
          vozCelular: !!e?.bridge.vozCelular,
          firstLatencyMs: e?.bridge.stats.firstLatencyMs ?? null,
          geminiReconnects: e?.bridge.stats.geminiReconnects ?? 0,
        };
      }),
    };
  }

  /** Encerramento por igreja, UM de cada vez (25/10: 4 cliques = PDFs 4x). Um pedido que chega
   *  com outro em andamento recebe o mesmo resultado em vez de gerar tudo de novo. */
  stopAll(churchId, nomeIgreja, motivo = 'encerrado pelo operador', dia = undefined) {
    const emAndamento = this.encerrando.get(churchId);
    if (emAndamento) return emAndamento;
    const p = this.#stopAll(churchId, nomeIgreja, motivo, dia).finally(() => this.encerrando.delete(churchId));
    this.encerrando.set(churchId, p);
    return p;
  }

  async #stopAll(churchId, nomeIgreja, motivo, dia) {
    const c = this.churches.get(churchId);
    dia ??= this.diaDoCulto(churchId);
    if (c) c.dia = null;   // o próximo broadcast começa outro dia de culto
    if (c) { c.noAr = false; c.encerradoEm = Date.now(); }   // antes dos awaits: a trava não dispara por cima
    for (const [, e] of [...this.entries]) {
      if (e.churchId === churchId) await this.teardown(churchId, e.lang, motivo);
    }
    if (c) { c.muted = false; c.eventStartedAt = null; }
    await this.fecharCultoNoBanco(c, motivo);   // depois dos teardowns: todos os trechos já somados

    // Reunião privada (0014): nada de PDF — e sem PDF o e-mail também não sai (agendarEnvioSermao com lista vazia).
    if (c?.private) { this.logCusto(c, 'PDF não gerado: reunião privada'); return []; }

    // Fim do culto: o PDF do sermão sai sozinho, do original e de cada idioma.
    try {
      // logo no cabeçalho do PDF — se o bucket falhar, o PDF sai sem logo, nunca deixa de sair
      const logo = await churchLogo(c?.slug).catch(() => null);
      const feitos = await gerarSermao(c?.slug ?? String(churchId), nomeIgreja ?? c?.slug ?? '', dia, logo, c?.sourceLang);
      for (const f of feitos) this.logCusto(c ?? { slug: churchId }, `PDF ${f.lang} paginas=${f.paginas} palavras=${f.palavras} motor=${f.motor}${f.erro ? ` erro="${f.erro}"` : ''} -> ${f.arquivo}`);
      // Fase 2: resumo + perguntas para a célula — refaz os PDFs em segundo plano (o e-mail espera)
      if (feitos.length) {
        const quem = c ?? { slug: churchId };
        anexarResumos(c?.slug ?? String(churchId), nomeIgreja ?? c?.slug ?? '', dia, logo, c?.sourceLang, msg => this.logCusto(quem, msg))
          .then(refeitos => { for (const f of refeitos) if (f.resumo) this.logCusto(quem, `PDF ${f.lang} COM RESUMO paginas=${f.paginas} motor=${f.motor} -> ${f.arquivo}`); });
      }
      return feitos;
    } catch (e) {
      this.logCusto(c ?? { slug: churchId }, `PDF FALHOU: ${e?.message ?? e}`);
      return [];
    }
  }
}

export const manager = (globalThis.__ltManager ??= new SessionManager());

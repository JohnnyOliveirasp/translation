// TRANSCRITOR — a escuta única da igreja para os idiomas com VOZ DO CELULAR (17/12/2026).
//
// Um só por igreja: entra na sala, corta a fala do orador nas pausas (pausas.js), transcreve cada trecho
// e entrega às pontes de texto (text-bridge.js), uma por idioma. A escuta (~US$0,20/h) é paga UMA vez,
// não importa quantos idiomas. Liga com a primeira ponte e desliga com a última.
//
// Medido em 12 min do sermão de 25/10 (gemini-transcribe-1, trecho a trecho): 0,5 s por trecho (máx. 1 s),
// 1 a 2% de diferença para a transcrição longa. As versões "ao vivo" do Google foram testadas e recusadas:
// o texto provisório INVENTA frases, e o final pode demorar 30 s ou perder trechos entre um corte e outro.

import { Room, RoomEvent, AudioStream, TrackKind } from '@livekit/rtc-node';
import { GoogleGenAI } from '@google/genai';
import { AccessToken } from 'livekit-server-sdk';
import { CortadorPorPausa } from './pausas.js';
import { logSessao } from './translation-bridge.js';

const TAXA = 16000;
const TIMEOUT_MS = 6000;
const PEDIDO = 'Transcribe the speech in this audio word for word, in the language spoken. Output only the transcript. If there is no intelligible speech, output nothing.';
// preço por milhão de tokens (entrada, saída) — só para a estimativa de custo do painel
const MODELOS = [
  { id: process.env.TRANSCRIBE_MODEL || 'gemini-transcribe-1', entrada: 1.25, saida: 7.5, config: {}, texto: null },
  // reserva: segunda tentativa
  { id: 'gemini-3.5-flash-lite', entrada: 0.3, saida: 2.5, config: { temperature: 0, thinkingConfig: { thinkingLevel: 'minimal' } }, texto: PEDIDO },
];

let cliente = null;
const ai = () => (cliente ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }));

function wav(pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(TAXA, 24); h.writeUInt32LE(TAXA * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** PCM16 mono 16 kHz → texto (pode ser vazio: música, tosse). Lança se as duas tentativas falharem. */
export async function transcrever(pcm) {
  const data = wav(pcm).toString('base64');
  let erro;
  for (const m of MODELOS) {
    try {
      const r = await ai().models.generateContent({
        model: m.id,
        contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'audio/wav', data } }, ...(m.texto ? [{ text: m.texto }] : [])] }],
        config: { ...m.config, abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
      });
      // sem `r.text`: ele escreve um aviso no console a cada trecho (a resposta traz partes extras)
      const texto = (r.candidates?.[0]?.content?.parts ?? []).filter(p => p.text && !p.thought).map(p => p.text).join(' ').replace(/\s+/g, ' ').trim();
      const u = r.usageMetadata ?? {};
      const usd = ((u.promptTokenCount ?? 0) * m.entrada + ((u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)) * m.saida) / 1e6;
      return { texto, usd };
    } catch (e) { erro = e; }
  }
  throw erro;
}

export class Transcritor {
  constructor({ room, speakerIdentity, tag, aoVazio }) {
    Object.assign(this, { roomName: room, speakerIdentity, tag, aoVazio });
    this.pontes = new Set();
    this.rodando = false;
    this.abertura = null;
    this.entrega = Promise.resolve();   // as transcrições correm juntas, a entrega sai na ordem da fala
  }

  log(...a) { console.log(`[transcritor:${this.tag}]`, ...a); }

  /** Liga na primeira ponte; as seguintes esperam a mesma abertura. */
  async entrar(ponte) {
    this.pontes.add(ponte);
    try {
      this.abertura ??= this.iniciar();
      await this.abertura;
    } catch (e) {
      this.sair(ponte);
      throw e;
    }
  }

  sair(ponte) {
    this.pontes.delete(ponte);
    if (!this.pontes.size) this.parar();
  }

  async iniciar() {
    this.rodando = true;
    const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, { identity: `translator-${this.tag}-texto`, ttl: '6h' });
    at.addGrant({ room: this.roomName, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
    const room = this.room = new Room();
    room.on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
      if (participant.identity === this.speakerIdentity && track.kind === TrackKind.KIND_AUDIO) this.escutar(track);
    });
    room.on(RoomEvent.TrackPublished, (pub, participant) => {
      if (participant.identity === this.speakerIdentity) pub.setSubscribed(true);
    });
    room.on(RoomEvent.Disconnected, () => { if (this.rodando) this.morrer('sala desconectada'); });
    await room.connect(process.env.LIVEKIT_URL, await at.toJwt(), { autoSubscribe: false, dynacast: false });
    if (!this.rodando) { room.disconnect().catch(() => {}); throw new Error('transcriber stopped while starting'); }
    for (const p of room.remoteParticipants.values()) {
      if (p.identity === this.speakerIdentity) for (const pub of p.trackPublications.values()) pub.setSubscribed(true);
    }
    this.log('escutando a sala', this.roomName);
    logSessao(`${this.tag}:texto`, 'transcritor ligado');
  }

  escutar(track) {
    this.log('áudio do organizador assinado');
    let trecho = [];
    const cortador = new CortadorPorPausa({
      inicio: () => { trecho = []; },
      audio: b => trecho.push(b),
      fim: () => this.processar(Buffer.concat(trecho)),
    });
    (async () => {
      let resto = Buffer.alloc(0);
      for await (const frame of new AudioStream(track, { sampleRate: TAXA, numChannels: 1 })) {
        if (!this.rodando) return;
        resto = Buffer.concat([resto, Buffer.from(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength)]);
        const cheio = resto.length - (resto.length % 640);   // quadros inteiros de 20 ms
        if (!cheio) continue;
        cortador.bloco(resto.subarray(0, cheio));
        resto = resto.subarray(cheio);
      }
      if (this.rodando) cortador.terminar();
      this.log('stream do organizador terminou');
    })().catch(e => this.log('erro no áudio:', e?.message ?? e));
  }

  processar(pcm) {
    // quem estava ouvindo e se era louvor: vale o momento em que foi DITO, não o da entrega
    const ouvindo = [...this.pontes].map(p => ({ p, louvor: p.worship }));
    const pedido = transcrever(pcm).catch(e => {
      logSessao(`${this.tag}:texto`, `transcrição FALHOU (trecho de ${(pcm.length / 32000).toFixed(1)} s perdido): ${String(e?.message ?? e).slice(0, 160)}`);
      return null;
    });
    this.entrega = this.entrega.then(async () => {
      const r = await pedido;
      if (!r) return;
      for (const { p } of ouvindo) p.custoUsd += r.usd / ouvindo.length;   // a escuta é dividida entre os idiomas
      if (/[\p{L}\p{N}]/u.test(r.texto)) for (const { p, louvor } of ouvindo) p.aoOuvir(r.texto, louvor);
    });
  }

  publicar(topic, obj) {
    this.room?.localParticipant?.publishData(new TextEncoder().encode(JSON.stringify(obj)), { reliable: true, topic })
      ?.catch?.(e => this.log('falha ao publicar:', e?.message ?? e));
  }

  /** Sem conserto: marca as pontes como mortas — o manager recria no próximo sinal de vida do ouvinte. */
  morrer(motivo) {
    logSessao(`${this.tag}:texto`, `ERRO FATAL: transcritor parou (${motivo})`);
    for (const p of this.pontes) p.running = false;
    this.pontes.clear();
    this.parar();
  }

  parar() {
    this.aoVazio?.(this);   // já: um pedido novo cria outro transcritor, nunca reusa um desligado
    if (!this.rodando) return;
    this.rodando = false;
    this.room?.disconnect().catch(() => {});
    logSessao(`${this.tag}:texto`, 'transcritor desligado');
  }
}

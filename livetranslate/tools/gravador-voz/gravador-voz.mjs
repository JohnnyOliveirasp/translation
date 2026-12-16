// Gravador de voz do orador — USO ÚNICO (piloto de clonagem de voz, culto de 25/10/2026).
// Entra na sala LiveKit da igreja como participante OCULTO (grant `hidden`: nenhum
// aparelho o vê), assina só a trilha `organizador-{slug}` e grava em WAV 48 kHz mono.
// Não toca na API nem nas pontes: se este processo cair, o culto não sente nada.
//
// O arquivo fica DENTRO de /mnt/volume/livetranslate/api (o ESM resolve pacotes a partir
// da pasta do script → usa o node_modules da API, nada se instala; fora de src/ e scripts/
// o deploy não o toca):
//   cd /mnt/volume/livetranslate/api
//   DESDE=2026-10-25T07:00:00-04:00 ATE=2026-10-25T14:00:00-04:00 \
//     pm2 start gravador-voz.mjs --name gravador-voz --stop-exit-codes 0
//
// Variáveis: SLUG (padrão redeem-community-church), DESDE/ATE (ISO; sem DESDE = agora),
// OUT_DIR (padrão /mnt/volume/livetranslate/gravacao-voz). Credenciais vêm do .env.local
// da API (lido aqui, nunca impresso).

import { Room, RoomEvent, AudioStream, TrackKind } from '@livekit/rtc-node';
import { AccessToken } from 'livekit-server-sdk';
import { readFileSync, openSync, writeSync, closeSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RATE = 48000;
const SLUG = process.env.SLUG || 'redeem-community-church';
const OUT_DIR = process.env.OUT_DIR || '/mnt/volume/livetranslate/gravacao-voz';
const DESDE = process.env.DESDE ? new Date(process.env.DESDE) : new Date();
const ATE = process.env.ATE ? new Date(process.env.ATE) : null;
const SPEAKER = `organizador-${SLUG}`;

// .env.local da API (o Next lê sozinho; node puro não)
for (const linha of readFileSync('.env.local', 'utf8').split('\n')) {
  const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

const log = (...a) => console.log(new Date().toISOString(), '[gravador]', ...a);
const dormir = ms => new Promise(r => setTimeout(r, ms));

if (!ATE || isNaN(ATE) || isNaN(DESDE) || ATE <= DESDE) {
  console.error('DESDE/ATE inválidos — informe ATE (ISO) depois de DESDE');
  process.exit(1);
}
mkdirSync(OUT_DIR, { recursive: true });

async function salaDaIgreja() {
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/church_public`, {
    method: 'POST',
    headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: `Bearer ${process.env.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_slug: SLUG }),
  });
  if (!r.ok) throw new Error(`church_public ${r.status}`);
  const row = (await r.json())?.[0];
  if (!row?.livekit_room) throw new Error(`igreja ${SLUG} sem sala`);
  if (row.private_mode) throw new Error(`igreja ${SLUG} em reunião privada — não gravar`);
  return row.livekit_room;
}

// WAV PCM 16 bits mono; o cabeçalho é regravado a cada 10 s para o arquivo
// continuar válido mesmo se o processo morrer no meio.
function cabecalho(bytes) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + bytes, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(bytes, 40);
  return h;
}

async function gravar(track) {
  const inicio = new Date();
  const nome = `voz-${SLUG}-${inicio.toISOString().replace(/[-:]/g, '').slice(0, 15)}`;
  const fd = openSync(join(OUT_DIR, `${nome}.wav`), 'w');
  writeSync(fd, cabecalho(0), 0, 44, 0);
  let bytes = 0, ultimoCab = Date.now();
  log('gravando', `${nome}.wav`);
  try {
    for await (const frame of new AudioStream(track, { sampleRate: RATE, numChannels: 1 })) {
      const b = Buffer.from(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength);
      writeSync(fd, b, 0, b.length, 44 + bytes);
      bytes += b.length;
      if (Date.now() - ultimoCab > 10_000) { writeSync(fd, cabecalho(bytes), 0, 44, 0); ultimoCab = Date.now(); }
      if (Date.now() >= ATE) break;
    }
  } finally {
    writeSync(fd, cabecalho(bytes), 0, 44, 0);
    closeSync(fd);
    const fim = new Date();
    // início/fim em UTC: base para alinhar com o detector-{slug}-*.log do Worship Sense
    writeFileSync(join(OUT_DIR, `${nome}.json`), JSON.stringify({ slug: SLUG, inicio, fim, segundos: bytes / 2 / RATE, rate: RATE }, null, 2));
    log('fechado', `${nome}.wav`, `${(bytes / 2 / RATE / 60).toFixed(1)} min`);
  }
}

async function sessao(sala) {
  const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, { identity: `gravador-voz-${SLUG}`, ttl: '8h' });
  at.addGrant({ room: sala, roomJoin: true, canSubscribe: true, canPublish: false, canPublishData: false, hidden: true });

  const room = new Room();
  const gravacoes = new Set();
  room.on(RoomEvent.TrackPublished, (pub, p) => { if (p.identity === SPEAKER) pub.setSubscribed(true); });
  room.on(RoomEvent.TrackSubscribed, (track, pub, p) => {
    if (p.identity !== SPEAKER || track.kind !== TrackKind.KIND_AUDIO) return;
    const g = gravar(track).catch(e => log('erro na gravação:', e?.message ?? e)).finally(() => gravacoes.delete(g));
    gravacoes.add(g);
  });
  const caiu = new Promise(r => room.on(RoomEvent.Disconnected, r));

  await room.connect(process.env.LIVEKIT_URL, await at.toJwt(), { autoSubscribe: false, dynacast: false });
  log('na sala', sala, '(oculto) — esperando', SPEAKER);
  for (const p of room.remoteParticipants.values())
    if (p.identity === SPEAKER) for (const pub of p.trackPublications.values()) pub.setSubscribed(true);

  await Promise.race([caiu, dormir(Math.max(0, ATE - Date.now()))]);
  await room.disconnect().catch(() => {});
  await Promise.allSettled([...gravacoes]);
}

if (Date.now() < DESDE) {
  log('aguardando até', DESDE.toISOString());
  await dormir(DESDE - Date.now());
}
while (Date.now() < ATE) {
  try {
    await sessao(await salaDaIgreja());
  } catch (e) {
    log('falha:', e?.message ?? e, '— nova tentativa em 10 s');
    await dormir(10_000);
  }
}
log('janela encerrada — saindo');
process.exit(0);

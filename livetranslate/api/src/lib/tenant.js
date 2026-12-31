// Identidade da igreja (tenant) vinda do Supabase.
// Sem service_role: o operador manda o access token dele e nós consultamos com ESSE token,
// então a RLS do banco é quem decide o que ele pode ver. O ouvinte é anônimo e só
// enxerga o que o RPC público `church_public` expõe.

import { situacaoGratis, bloqueioGratis } from './free-services.js';

const SUPA_URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY;

if (!SUPA_URL || !ANON) console.warn('[tenant] SUPABASE_URL / SUPABASE_ANON_KEY ausentes no .env');

/** Igreja pública pelo slug (anônimo): nome, sala LiveKit, idioma do orador, idiomas ativos. */
export async function churchPublic(slug) {
  const r = await fetch(`${SUPA_URL}/rest/v1/rpc/church_public`, {
    method: 'POST',
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_slug: String(slug || '').toLowerCase() }),
  });
  if (!r.ok) throw new Error(`church_public ${r.status}`);
  const rows = await r.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return null;
  return {
    slug: String(slug).toLowerCase(),
    name: row.name,
    room: row.livekit_room,
    speakerLang: row.speaker_lang,
    languages: row.languages || [],
    logoPath: row.logo_path ?? null,
    logoIsLight: !!row.logo_is_light,
    privateMode: !!row.private_mode,   // 0014: reunião privada — não grava nada
  };
}

/** Idiomas desta igreja em que quem fala é o CELULAR do ouvinte (0020), em vez da voz de IA.
 *  Cache de 15 s (o painel muda e vale no próximo ouvinte). Banco falhou / função não existe → vale o
 *  último valor conhecido; sem nenhum, lista vazia = tudo com voz de IA, como sempre foi.
 *  PHONE_VOICE_LANGS=es,fr força a lista no teste local. */
const vozCelularCache = new Map();
/** Entrou no ar: relê do banco — o operador pode ter trocado a voz segundos antes. */
export const esquecerVozCelular = slug => vozCelularCache.delete(String(slug || '').toLowerCase());
export async function idiomasVozCelular(slug) {
  if (process.env.PHONE_VOICE_LANGS) return process.env.PHONE_VOICE_LANGS.split(',').map(s => s.trim()).filter(Boolean);
  const s = String(slug || '').toLowerCase();
  const c = vozCelularCache.get(s);
  if (c && Date.now() - c.em < 15000) return c.lista;
  let lista = c?.lista ?? [];
  try {
    const r = await fetch(`${SUPA_URL}/rest/v1/rpc/church_phone_voice`, {
      method: 'POST', signal: AbortSignal.timeout(3000),
      headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: s }),
    });
    if (r.ok) { const v = await r.json(); if (Array.isArray(v)) lista = v; }
  } catch {}
  vozCelularCache.set(s, { em: Date.now(), lista });
  return lista;
}

/** Logo da igreja (bytes do bucket público `logos`) para o cabeçalho do PDF do sermão. */
export async function churchLogo(slug) {
  const church = await churchPublic(slug);
  if (!church?.logoPath) return null;
  const r = await fetch(`${SUPA_URL}/storage/v1/object/public/logos/${church.logoPath}`);
  if (!r.ok) return null;
  return { buf: Buffer.from(await r.arrayBuffer()), isLight: church.logoIsLight };
}

/** Operador: valida o access token do Supabase e confirma que ele é membro DESTA igreja.
 *  `inativa: true` (rotas de cobrança) aceita igreja cancelada ou com pagamento recusado — é ali que ela resolve isso. */
export async function requireMember(req, slug, { inativa = false } = {}) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return { error: 'missing token', status: 401 };

  const u = await fetch(`${SUPA_URL}/auth/v1/user`, {
    headers: { apikey: ANON, Authorization: `Bearer ${token}` },
  });
  if (!u.ok) return { error: 'invalid token', status: 401 };
  const user = await u.json();

  // Consulta COM O TOKEN DO USUÁRIO: a RLS só devolve as igrejas dele.
  const q = new URL(`${SUPA_URL}/rest/v1/memberships`);
  q.searchParams.set('select', 'role,churches(id,slug,name,livekit_room,speaker_lang,status,private_mode,trial_ends_at,no_expiry,free_services,free_payment_method,free_ended_at)');
  // Só os vínculos DELE: para o admin da plataforma a RLS devolve os de todo mundo, e o vínculo de
  // outra pessoa fazia ele parecer membro comum (sem viaPlataforma) — 16/12, barrava no teste vencido.
  q.searchParams.set('user_id', `eq.${user.id}`);
  const m = await fetch(q, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
  if (!m.ok) return { error: 'membership lookup failed', status: 403 };
  const rows = await m.json();
  let hit = (rows || []).find(r => r.churches?.slug === String(slug || '').toLowerCase());

  // Admin da PLATAFORMA (Johnny) abre qualquer igreja pelo seletor do /platform como se fosse o admin dela
  // (22/09). A RLS devolve `platform_admins` só para o próprio usuário e `churches` inteira para ele.
  if (!hit) {
    const pa = await fetch(`${SUPA_URL}/rest/v1/platform_admins?select=user_id&limit=1`, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
    const ehPlataforma = pa.ok && (await pa.json()).length > 0;
    if (ehPlataforma) {
      const c = await fetch(`${SUPA_URL}/rest/v1/churches?select=id,slug,name,livekit_room,speaker_lang,status,private_mode,trial_ends_at,no_expiry,free_services,free_payment_method,free_ended_at&slug=eq.${encodeURIComponent(String(slug || '').toLowerCase())}&limit=1`,
        { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
      const igreja = c.ok ? (await c.json())[0] : null;
      if (igreja) hit = { role: 'admin', churches: igreja, viaPlataforma: true };
    }
  }
  if (!hit) return { error: 'not a member of this church', status: 403 };
  if (!inativa && !['trial', 'active'].includes(hit.churches.status)) return { error: 'subscription inactive', status: 402 };

  return {
    user,
    role: hit.role,
    church: {
      id: hit.churches.id,
      slug: hit.churches.slug,
      name: hit.churches.name,
      room: hit.churches.livekit_room,
      speakerLang: hit.churches.speaker_lang,
      privateMode: !!hit.churches.private_mode,
      status: hit.churches.status,
      trialEndsAt: hit.churches.trial_ends_at ?? null,
      noExpiry: !!hit.churches.no_expiry,
      gratis: hit.churches.free_services == null ? null : {
        trial_ends_at: hit.churches.trial_ends_at, free_payment_method: hit.churches.free_payment_method, free_ended_at: hit.churches.free_ended_at,
      },
    },
    viaPlataforma: !!hit.viaPlataforma,
  };
}

/** Pode entrar no ar? null = pode; senão a resposta 402. Igreja nova: por culto (0023); antigas: por data. */
export async function bloqueioDeAcesso(auth) {
  if (auth?.viaPlataforma || auth?.church?.noExpiry) return null;   // 0019: "não expira"
  const c = auth?.church;
  if (c?.status !== 'trial') return null;
  if (!c.gratis) return vencidoPorData(auth) ? RESPOSTA_VENCIDO : null;
  const st = await situacaoGratis(c.id).catch(e => { console.warn(`[gratis] contagem de ${c.slug} falhou: ${e.message}`); return null; });
  return { 'trial-expired': RESPOSTA_VENCIDO, 'card-required': RESPOSTA_SEM_CARTAO }[bloqueioGratis(c.gratis, st)] ?? null;
}

/** Teste grátis vencido (16/12): a igreja não ENTRA NO AR — painel, assinatura e PDFs seguem abertos.
 *  O admin da plataforma passa (abre qualquer igreja para testar/ajudar). */
function vencidoPorData(auth) {   // 0019: "não expira" ligado pelo admin da plataforma
  const c = auth?.church;
  return c?.status === 'trial' && !!c.trialEndsAt && Date.parse(c.trialEndsAt) <= Date.now();
}
export const RESPOSTA_VENCIDO = { error: 'the free trial has ended — subscribe to keep broadcasting', code: 'trial-expired' };
export const RESPOSTA_SEM_CARTAO = { error: 'choose a plan and save a card to start your free services', code: 'card-required' };

/** Links antigos da igreja (0013): os PDFs de antes da troca ficam em sermons/{slug-antigo}. */
export async function slugAliases(req, churchId) {
  const auth = req.headers.get('authorization') || '';
  const r = await fetch(`${SUPA_URL}/rest/v1/church_slug_aliases?select=slug&church_id=eq.${Number(churchId)}`,
    { headers: { apikey: ANON, Authorization: auth } });
  if (!r.ok) return [];
  return (await r.json()).map(x => x.slug).filter(s => /^[a-z0-9-]+$/.test(s));
}

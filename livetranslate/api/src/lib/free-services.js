// Teste grátis por CULTO (30/12/2026, decisão do Johnny). HANDOFF §36, migrations 0023/0024.
//
//   cadastro → escolhe o plano e guarda o cartão (Checkout em modo `setup`: R$0, sem assinatura)
//   → 2 cultos completos, todos os idiomas, sem teto de horas
//   → acabou o último: e-mail avisando o valor e o dia da cobrança
//   → 24 h depois do aviso: a assinatura é criada no Stripe e o cartão é cobrado.
//
// Por que não o `trial` do Stripe: ele só conhece DATA. A tela de pagamento diria "N dias grátis" e
// cobraria quem ainda não fez os cultos.
// Regra de segurança: sem aviso ENTREGUE não há cobrança. Cancelou → o banco esquece o cartão (0023).
// free_services null = igreja do modelo antigo (vence por data): nada aqui toca nela.

import { rest, igrejaPorId, atualizarIgreja, dbAdminConfigurado } from './db-admin.js';
import { enviarEmail, emailConfigurado, logEmail } from './email.js';
import { stripe, priceId, contaDaIgreja, moedaDaConta } from './stripe.js';
import { configTeto, nomeDoPlano } from './usage.js';
import { emailsDaPlataforma } from './trial-alerts.js';

const SITE = (process.env.PUBLIC_URL || 'https://livetranslate.church').replace(/\/$/, '');
const HORA = 3600 * 1000;
export const AVISO_ANTES_MS = 24 * HORA;
// Cartão guardado e grátis esgotado: segue no ar enquanto a cobrança não sai (conferência de vários
// dias não para). Se a cobrança não acontecer nesse prazo, bloqueia — senão ficaria de graça para sempre.
const FOLGA_COBRANCA_MS = 72 * HORA;
const A_CADA_MS = HORA;

/** { total, used, last_start, ended } ou null (igreja do modelo antigo). Lança se o banco falhar. */
export async function situacaoGratis(churchId) {
  return await rest('rpc/free_services_status', { method: 'POST', body: { p_church: Number(churchId) } });
}

/** Grátis em curso = ainda não virou assinante. */
export const emGratis = ig => ig?.free_services != null && !ig.free_ended_at && ig.status === 'trial';

/** Pode entrar no ar? null = pode; senão o código do bloqueio. Função pura (testada em scripts/test-free-services.mjs). */
export function bloqueioGratis(ig, st, agora = Date.now()) {
  if (ig.trial_ends_at && Date.parse(ig.trial_ends_at) > agora) return null;   // dias grátis dados pelo Johnny
  if (ig.free_ended_at) return 'trial-expired';                                 // já foi assinante
  if (!st) return null;                                                         // contagem falhou: nunca parar culto por contabilidade
  if (!st.ended) return ig.free_payment_method ? null : 'card-required';
  if (ig.free_payment_method && agora - Date.parse(st.last_start) < FOLGA_COBRANCA_MS) return null;
  return 'trial-expired';
}

/** O que a rotina de hora em hora faz com a igreja: null | 'avisar' | 'cobrar'. Função pura. */
export function proximoPasso(ig, st, agora = Date.now()) {
  if (!emGratis(ig) || ig.no_expiry || ig.stripe_subscription_id) return null;
  if (ig.trial_ends_at && Date.parse(ig.trial_ends_at) > agora) return null;
  if (!st?.ended) return null;
  if (!ig.free_notice_at) return 'avisar';
  if (!ig.free_payment_method || !ig.free_plan) return null;
  return agora - Date.parse(ig.free_notice_at) >= AVISO_ANTES_MS ? 'cobrar' : null;
}

/** Virou assinante: marca o fim do grátis e deixa ligados só os idiomas que cabem no plano — os mais
 *  usados nos cultos grátis ficam. Voz do celular não conta no limite. */
export async function encerrarGratis(igreja, plano) {
  if (igreja.free_services == null || igreja.free_ended_at) return;
  const limite = (await configTeto()).plan_tiers?.[plano]?.langs ?? null;
  if (limite !== null) {
    const [linhas, cultos] = await Promise.all([
      rest(`church_languages?select=lang_code&church_id=eq.${igreja.id}&enabled=is.true&phone_voice=is.false&order=lang_code`),
      rest(`services?select=service_languages(lang_code,minutes)&church_id=eq.${igreja.id}`),
    ]);
    const min = {};
    for (const s of cultos || []) for (const l of s.service_languages || []) min[l.lang_code] = (min[l.lang_code] || 0) + Number(l.minutes);
    const sobra = (linhas || []).map(l => l.lang_code).sort((a, b) => (min[b] || 0) - (min[a] || 0)).slice(limite);
    if (sobra.length) {
      await rest(`church_languages?church_id=eq.${igreja.id}&lang_code=in.(${sobra.map(encodeURIComponent).join(',')})`,
        { method: 'PATCH', body: { enabled: false }, prefer: 'return=minimal' });
    }
  }
  await atualizarIgreja(igreja.id, { free_ended_at: new Date().toISOString() });
}

const TXT = {
  en: {
    s: '{igreja}: your free services are complete',
    card: 'Your church has used its {n} free services. As agreed when you saved your card, your {plan} plan starts now: we will charge <b>{valor}</b> to your card on or after <b>{quando}</b>, and then every month.',
    langs: 'Your plan covers {plan}. If more are turned on, we keep the ones your church used the most; you can change them in the dashboard.',
    stop: 'Don’t want to continue? Cancel in your dashboard (Subscription tab) before then and nothing is charged.',
    nocard: 'Your church has used its {n} free services. To keep broadcasting, choose a plan in your dashboard.',
    cta: 'Open my dashboard',
  },
  es: {
    s: '{igreja}: sus cultos gratis terminaron',
    card: 'Su iglesia ya usó sus {n} cultos gratis. Como se acordó al guardar la tarjeta, su plan de {plan} empieza ahora: cobraremos <b>{valor}</b> en su tarjeta a partir del <b>{quando}</b>, y después cada mes.',
    langs: 'Su plan cubre {plan}. Si hay más activados, dejamos los que su iglesia más usó; puede cambiarlos en el panel.',
    stop: '¿No quiere continuar? Cancele en su panel (pestaña Suscripción) antes de esa fecha y no se cobra nada.',
    nocard: 'Su iglesia ya usó sus {n} cultos gratis. Para seguir transmitiendo, elija un plan en su panel.',
    cta: 'Abrir mi panel',
  },
  pt: {
    s: '{igreja}: seus cultos grátis acabaram',
    card: 'Sua igreja já usou os {n} cultos grátis. Como combinado quando o cartão foi guardado, seu plano de {plan} começa agora: vamos cobrar <b>{valor}</b> no seu cartão a partir de <b>{quando}</b>, e depois todo mês.',
    langs: 'Seu plano cobre {plan}. Se houver mais ligados, ficam os que a igreja mais usou; dá para trocar no painel.',
    stop: 'Não quer continuar? Cancele no painel (aba Assinatura) antes disso e nada é cobrado.',
    nocard: 'Sua igreja já usou os {n} cultos grátis. Para continuar transmitindo, escolha um plano no painel.',
    cta: 'Abrir meu painel',
  },
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Texto do aviso. Exportada para o teste. */
export function montarAviso(ig, st, tier, agora = Date.now()) {
  const lang = ig.speaker_lang?.startsWith('pt') ? 'pt' : ig.speaker_lang === 'es' ? 'es' : 'en';
  const loc = { pt: 'pt-BR', es: 'es', en: 'en-US' }[lang];
  const t = TXT[lang];
  const moeda = moedaDaConta(contaDaIgreja(ig));
  const comCartao = !!(ig.free_payment_method && ig.free_plan);
  const vars = {
    igreja: ig.name, n: String(st.total), plan: ig.free_plan ? nomeDoPlano(ig.free_plan, lang).toLowerCase() : '',
    valor: comCartao ? new Intl.NumberFormat(loc, { style: 'currency', currency: moeda.toUpperCase() }).format(tier[moeda] / 100) : '',
    quando: new Intl.DateTimeFormat(loc, { dateStyle: 'long', timeStyle: 'short', timeZone: ig.timezone || 'America/New_York' }).format(new Date(agora + AVISO_ANTES_MS)),
  };
  const troca = (s, f = esc) => s.replace(/\{(\w+)\}/g, (_, k) => f(vars[k] ?? ''));
  const partes = comCartao ? [t.card, ...(tier.langs ? [t.langs] : []), t.stop] : [t.nocard];
  const html = `<!doctype html><html lang="${lang}"><body style="font-family:Arial,sans-serif;color:#111;padding:24px">
${partes.map(p => `<p>${troca(p)}</p>`).join('\n')}
<p><a href="${SITE}/admin?church=${ig.id}" style="display:inline-block;background:#0f172a;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none">${t.cta}</a></p>
<p style="color:#666;font-size:12px">LiveTranslate · ${SITE}</p></body></html>`;
  return { assunto: troca(t.s, String), html };
}

async function avisar(ig, st) {
  if (!emailConfigurado()) { logEmail(`[gratis] ${ig.slug} — e-mail não configurado: sem aviso, sem cobrança`); return; }
  const tier = (await configTeto()).plan_tiers?.[ig.free_plan] ?? null;
  if (ig.free_plan && !tier) throw new Error(`plano ${ig.free_plan} sem preço em plan_tiers`);
  const { assunto, html } = montarAviso(ig, st, tier);
  const admins = await rest(`memberships?select=profiles(email)&church_id=eq.${ig.id}&role=eq.admin`);
  let entregues = 0;
  for (const to of (admins || []).map(m => m.profiles?.email).filter(Boolean)) {
    if ((await enviarEmail({ para: to, assunto, html })).ok) entregues++;   // enviarEmail não lança: olhar o ok
  }
  if (!entregues) { logEmail(`[gratis] ${ig.slug} aviso NÃO entregue — tenta de novo em 1 h, sem cobrar`); return; }
  await atualizarIgreja(ig.id, { free_notice_at: new Date().toISOString() });
  logEmail(`[gratis] ${ig.slug} avisada (${st.used}/${st.total} cultos)`);
  for (const to of await emailsDaPlataforma().catch(() => [])) {
    await enviarEmail({ para: to, assunto: `Cultos grátis acabaram: ${ig.name}`,
      html: `<p>${esc(ig.name)} usou os ${st.total} cultos grátis. ${ig.free_payment_method ? 'O cartão será cobrado em 24 h, se ela não cancelar.' : 'Sem cartão guardado: a transmissão fica bloqueada.'}</p><p><a href="${SITE}/platform">Abrir o painel da plataforma</a></p>` });
  }
}

async function cobrar(ig) {
  const conta = contaDaIgreja(ig);
  const price = await priceId(conta, ig.free_plan);
  if (!price) throw new Error(`sem preço ${ig.free_plan} na conta ${conta}`);
  const sub = await stripe(conta, 'POST', 'subscriptions', {
    customer: ig.stripe_customer_id,
    items: [{ price }],
    default_payment_method: ig.free_payment_method,
    off_session: 'true',
    payment_behavior: 'allow_incomplete',   // recusado → past_due pelo webhook, e a igreja troca o cartão
    metadata: { church_id: String(ig.id), slug: ig.slug, plan: ig.free_plan },
  }, { idem: `free-${ig.id}-${ig.free_payment_method}-${ig.free_plan}` });
  // status, plano e idiomas: quem grava é o webhook (invoice.paid / subscription.*), como em toda assinatura
  await atualizarIgreja(ig.id, { stripe_subscription_id: sub.id });
  console.log(`[gratis] ${ig.slug} assinatura ${sub.id} criada (${sub.status})`);
}

let rodando = false;
export async function verificarGratis() {
  if (!dbAdminConfigurado() || rodando) return;
  rodando = true;
  try {
    const igrejas = await rest('churches?select=id&status=eq.trial&free_services=not.is.null&free_ended_at=is.null&stripe_subscription_id=is.null&no_expiry=is.false');
    for (const { id } of igrejas || []) {
      try {
        const st = await situacaoGratis(id);
        if (!st?.ended) continue;
        const ig = await igrejaPorId(id);   // relê agora: pode ter cancelado há um segundo
        const passo = proximoPasso(ig, st);
        if (passo === 'avisar') await avisar(ig, st);
        if (passo === 'cobrar') await cobrar(ig);
      } catch (e) { logEmail(`[gratis] igreja ${id} FALHOU: ${e?.message ?? e}`); }
    }
  } finally { rodando = false; }
}

let ligado = false;
export function ligarCultosGratis() {
  if (ligado) return;
  ligado = true;
  const rodar = () => verificarGratis().catch(e => logEmail(`[gratis] verificação FALHOU: ${e?.message ?? e}`));
  setTimeout(rodar, 90 * 1000).unref?.();
  setInterval(rodar, A_CADA_MS).unref?.();
}

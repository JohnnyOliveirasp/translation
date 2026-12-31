// POST /api/billing/webhook/us | /br — eventos do Stripe (uma URL por conta). HANDOFF §23.
// Corpo CRU + assinatura HMAC; idempotente pela tabela billing_events (provider, event_id);
// grava com service_role (db-admin) porque o Stripe chega sem ninguém logado.
// Erro no tratamento → 500 (o Stripe tenta de novo); assinatura inválida → 400 (não tenta).

import { rest, igrejaPorId, igrejaPorCampo, atualizarIgreja, dbAdminConfigurado } from '@/lib/db-admin';
import { encerrarGratis } from '@/lib/free-services';
import { verificarWebhook, webhookSecret, provider, statusDaIgreja, planoDoPrice, stripe, CONTAS } from '@/lib/stripe';

const json = (data, status = 200) => Response.json(data, { status });
const iso = seg => seg ? new Date(seg * 1000).toISOString() : null;

export async function POST(req, { params }) {
  const { account } = await params;
  if (!CONTAS.includes(account)) return json({ error: 'unknown account' }, 404);
  if (!dbAdminConfigurado()) return json({ error: 'db not configured' }, 503);

  const corpo = await req.text();
  let evento;
  try {
    evento = verificarWebhook(corpo, req.headers.get('stripe-signature'), webhookSecret(account));
  } catch (e) {
    return json({ error: e.message }, e.status || 400);
  }

  const prov = provider(account);
  // idempotência: insere ignorando duplicado; se não voltou linha, já foi processado antes
  const inseridos = await rest('billing_events?on_conflict=provider,event_id', {
    method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation',
    body: { provider: prov, event_id: evento.id, type: evento.type, payload: evento.data?.object ?? null },
  });
  if (!inseridos?.length) return json({ received: true, duplicate: true });
  const registro = inseridos[0];

  try {
    const churchId = await tratar(account, prov, evento);
    await rest(`billing_events?id=eq.${registro.id}`, { method: 'PATCH', prefer: 'return=minimal', body: { processed_at: new Date().toISOString(), church_id: churchId ?? null, error: null } });
    return json({ received: true });
  } catch (e) {
    await rest(`billing_events?id=eq.${registro.id}`, { method: 'PATCH', prefer: 'return=minimal', body: { error: String(e?.message || e).slice(0, 500) } }).catch(() => {});
    console.error(`[webhook ${account}] ${evento.type} ${evento.id}: ${e?.message || e}`);
    return json({ error: 'handler failed' }, 500);
  }
}

/** Acha a igreja pelo que o evento trouxer: metadata.church_id → subscription → customer. Devolve id ou null. */
async function acharIgreja(obj) {
  const metaId = obj?.metadata?.church_id || obj?.subscription_details?.metadata?.church_id || obj?.client_reference_id;
  if (metaId) { const c = await igrejaPorId(metaId); if (c) return c; }
  const sub = typeof obj?.subscription === 'string' ? obj.subscription : obj?.object === 'subscription' ? obj.id : null;
  if (sub) { const c = await igrejaPorCampo('stripe_subscription_id', sub); if (c) return c; }
  const cust = typeof obj?.customer === 'string' ? obj.customer : null;
  if (cust) { const c = await igrejaPorCampo('stripe_customer_id', cust); if (c) return c; }
  return null;
}

async function aplicarAssinatura(account, igreja, sub) {
  const item = sub.items?.data?.[0];
  const plano = planoDoPrice(item?.price);
  const status = statusDaIgreja(sub.status);
  const campos = {
    stripe_account: account,
    stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : igreja.stripe_customer_id,
    stripe_subscription_id: sub.id,
    current_period_end: iso(item?.current_period_end ?? sub.current_period_end),
    // API nova do Stripe (billing_mode flexible): o portal agenda o cancelamento em `cancel_at` (= fim do período)
    // e deixa `cancel_at_period_end: false` — visto no teste de 23/09. Os dois valem como "cancela no fim".
    cancel_at_period_end: !!sub.cancel_at_period_end || (!!sub.cancel_at && sub.status !== 'canceled'),
  };
  // 0012: assinatura paga → o limite de idiomas volta a ser o do plano (override do /platform some)
  if (plano && plano !== 'congregation') { campos.plan = plano; campos.language_limit = null; }
  if (status) campos.status = status;
  // trial da assinatura no Stripe = acesso garantido até lá
  if (sub.status === 'trialing' && sub.trial_end) campos.trial_ends_at = iso(sub.trial_end);
  // ativa: o acesso passa a ser regido pelo período pago
  if (sub.status === 'active' && campos.current_period_end) campos.trial_ends_at = campos.current_period_end;
  // assinatura em dia: acabaram os cultos grátis (corta os idiomas que não cabem no plano)
  if (sub.status === 'active' && plano) await encerrarGratis(igreja, plano);
  await atualizarIgreja(igreja.id, campos);
}

/** Cartão guardado para os cultos grátis (0023): sem cobrança. Trocou de plano → avisa de novo antes de cobrar. */
async function guardarCartao(account, igreja, obj) {
  if (igreja.stripe_subscription_id && igreja.status !== 'canceled') return;   // já é assinante
  const si = await stripe(account, 'GET', `setup_intents/${typeof obj.setup_intent === 'string' ? obj.setup_intent : obj.setup_intent?.id}`);
  const pm = typeof si.payment_method === 'string' ? si.payment_method : si.payment_method?.id;
  if (si.status !== 'succeeded' || !pm) throw new Error(`cartão não confirmado (${si.status})`);
  const plano = obj.metadata.plan;
  const campos = { stripe_account: account, stripe_customer_id: obj.customer, free_payment_method: pm, free_plan: plano };
  if (igreja.free_plan !== plano) campos.free_notice_at = null;
  if (igreja.status === 'canceled') campos.status = 'trial';
  await atualizarIgreja(igreja.id, campos);
}

/** Credita o pacote de horas e registra o pagamento. Idempotente (reference = id da sessão). */
async function creditarPacote(igreja, prov, obj) {
  const horas = Number(obj.metadata?.hours) || 10;
  const meses = Math.max(1, Number(obj.metadata?.valid_months) || 3);
  const expira = new Date(); expira.setMonth(expira.getMonth() + meses);
  await rest('hour_packs?on_conflict=reference', {
    method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
    body: { church_id: igreja.id, hours: horas, source: prov, reference: obj.id, expires_at: expira.toISOString(), note: `Stripe ${obj.id}` },
  });
  if ((obj.amount_total ?? 0) > 0) {
    await rest('payments?on_conflict=invoice_id', {
      method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
      body: {
        church_id: igreja.id, provider: prov, invoice_id: typeof obj.invoice === 'string' ? obj.invoice : obj.id,
        amount_cents: obj.amount_total, currency: String(obj.currency || '').toLowerCase(), paid_at: new Date().toISOString(),
      },
    });
  }
}

async function tratar(account, prov, evento) {
  const obj = evento.data?.object;
  switch (evento.type) {
    case 'checkout.session.completed': {
      const igreja = await acharIgreja(obj);
      if (!igreja) throw new Error('igreja não encontrada para a sessão');
      if (obj.mode === 'setup' && obj.metadata?.kind === 'free_start') { await guardarCartao(account, igreja, obj); return igreja.id; }
      // pacote de horas (pagamento avulso, HANDOFF §24). Cartão chega já pago; Pix/boleto chegam 'unpaid'
      // e a confirmação vem depois em checkout.session.async_payment_succeeded (18/12).
      if (obj.mode === 'payment' && obj.metadata?.kind === 'hour_pack') {
        if (obj.payment_status === 'paid') await creditarPacote(igreja, prov, obj);
        return igreja.id;
      }
      if (obj.mode === 'subscription' && typeof obj.subscription === 'string') {
        const sub = await stripe(account, 'GET', `subscriptions/${obj.subscription}`);
        await aplicarAssinatura(account, igreja, sub);
      }
      return igreja.id;
    }
    case 'checkout.session.async_payment_succeeded': {
      const igreja = await acharIgreja(obj);
      if (!igreja) throw new Error('igreja não encontrada para a sessão');
      if (obj.mode === 'payment' && obj.metadata?.kind === 'hour_pack') await creditarPacote(igreja, prov, obj);
      return igreja.id;   // assinatura: o invoice.paid já cuida
    }
    case 'checkout.session.async_payment_failed': {
      const igreja = await acharIgreja(obj);
      console.warn(`[webhook ${account}] Pix/boleto não pago: sessão ${obj.id} (igreja ${igreja?.id ?? '?'})`);
      return igreja?.id ?? null;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      const igreja = await acharIgreja(obj);
      if (!igreja) throw new Error('igreja não encontrada para a assinatura');
      await aplicarAssinatura(account, igreja, obj);
      return igreja.id;
    }
    case 'customer.subscription.deleted': {
      const igreja = await acharIgreja(obj);
      if (!igreja) return null;
      await atualizarIgreja(igreja.id, { status: 'canceled', cancel_at_period_end: false, current_period_end: iso(obj.ended_at ?? obj.canceled_at) });
      return igreja.id;
    }
    case 'invoice.paid': {
      const igreja = await acharIgreja(obj);
      if (!igreja) throw new Error('igreja não encontrada para a fatura');
      const linha = obj.lines?.data?.[0];
      if ((obj.amount_paid ?? 0) > 0) {
        await rest('payments?on_conflict=invoice_id', {
          method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
          body: {
            church_id: igreja.id, provider: prov, invoice_id: obj.id,
            amount_cents: obj.amount_paid, currency: String(obj.currency || '').toLowerCase(),
            paid_at: iso(obj.status_transitions?.paid_at) ?? new Date().toISOString(),
            period_start: iso(linha?.period?.start), period_end: iso(linha?.period?.end),
            hosted_url: obj.hosted_invoice_url ?? null,
          },
        });
      }
      // fatura paga com valor = assinatura em dia (a fatura de R$0 do início do trial não muda nada)
      if ((obj.amount_paid ?? 0) > 0) {
        const campos = { status: 'active' };
        if (linha?.period?.end) { campos.current_period_end = iso(linha.period.end); campos.trial_ends_at = iso(linha.period.end); }
        await atualizarIgreja(igreja.id, campos);
      }
      return igreja.id;
    }
    case 'invoice.payment_failed': {
      const igreja = await acharIgreja(obj);
      if (!igreja) return null;
      await atualizarIgreja(igreja.id, { status: 'past_due' });
      return igreja.id;
    }
    default:
      return null;
  }
}

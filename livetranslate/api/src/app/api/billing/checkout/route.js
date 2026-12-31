// POST /api/billing/checkout { slug, plan: l2|l3|l4|l5|unlimited } → { url } da tela de pagamento do Stripe (assinatura mensal).
// Só o ADMIN da igreja. A conta Stripe (us|br) vem do país da igreja; o trial que ainda resta
// vira `trial_end` da assinatura (a igreja não paga duas vezes o mês grátis). HANDOFF §23.

import { requireMember } from '@/lib/tenant';
import { igrejaPorSlug, atualizarIgreja, dbAdminConfigurado } from '@/lib/db-admin';
import { stripe, StripeError, contaDaIgreja, priceId, contaConfigurada, moedaDaConta, PLANOS_VENDA } from '@/lib/stripe';
import { configTeto } from '@/lib/usage';
import { situacaoGratis } from '@/lib/free-services';

const json = (data, status = 200) => Response.json(data, { status });
const PIX_API_VERSION = '2026-04-22.dahlia';
const SITE = (process.env.PUBLIC_URL || 'https://livetranslate.church').replace(/\/$/, '');

export async function POST(req) {
  try {
    const { slug, plan, kind = 'subscription', lang: idioma } = await req.json();
    if (!slug) return json({ error: 'missing slug' }, 400);
    const pacote = kind === 'hour_pack';   // compra avulsa de horas extras (HANDOFF §24)
    if (!pacote && !PLANOS_VENDA.includes(plan)) return json({ error: 'invalid plan' }, 400);
    const auth = await requireMember(req, slug, { inativa: true });
    if (auth.error) return json({ error: auth.error }, auth.status);
    if (auth.role !== 'admin') return json({ error: 'church admin only' }, 403);
    if (!dbAdminConfigurado()) return json({ error: 'billing not configured' }, 503);

    const igreja = await igrejaPorSlug(slug);
    if (!igreja) return json({ error: 'church not found' }, 404);
    if (!pacote && igreja.stripe_subscription_id && igreja.status !== 'canceled') return json({ error: 'already subscribed', code: 'already_subscribed' }, 409);

    const conta = contaDaIgreja(igreja);
    if (!contaConfigurada(conta)) return json({ error: `billing for ${conta} not configured` }, 503);
    const moeda = moedaDaConta(conta);
    let price = null, pack = null;
    if (pacote) {
      pack = (await configTeto()).hour_pack;
      if (!pack?.[moeda]) return json({ error: 'hour pack not available yet for your country', code: 'price_pending' }, 409);
    } else {
      price = await priceId(conta, plan);
      if (!price) return json({ error: 'price not available yet for your country', code: 'price_pending' }, 409);
    }

    // customer: um por igreja, por conta
    let customer = igreja.stripe_account === conta ? igreja.stripe_customer_id : null;
    if (!customer) {
      const c = await stripe(conta, 'POST', 'customers', {
        email: auth.user.email, name: igreja.name,
        metadata: { church_id: String(igreja.id), slug: igreja.slug },
      }, { idem: `customer-${conta}-${igreja.id}` });
      customer = c.id;
      await atualizarIgreja(igreja.id, { stripe_customer_id: customer, stripe_account: conta });
    }

    // pacote de horas: pagamento avulso, preço montado na hora (platform_settings.hour_pack)
    if (pacote) {
      const nome = { usd: `LiveTranslate — ${pack.hours} extra translation hours`, brl: `LiveTranslate — ${pack.hours} horas extras de tradução` }[moeda];
      const sessao = await stripe(conta, 'POST', 'checkout/sessions', {
        mode: 'payment',
        customer,
        client_reference_id: String(igreja.id),
        line_items: [{ quantity: 1, price_data: { currency: moeda, unit_amount: pack[moeda], product_data: { name: nome, metadata: { lt_kind: 'hour_pack' } } } }],
        payment_intent_data: { metadata: { church_id: String(igreja.id), slug: igreja.slug, kind: 'hour_pack', hours: String(pack.hours) } },
        locale: 'auto',
        success_url: `${SITE}/admin?church=${igreja.id}&billing=pack`,
        cancel_url: `${SITE}/admin?church=${igreja.id}&billing=cancel`,
        metadata: { church_id: String(igreja.id), slug: igreja.slug, kind: 'hour_pack', hours: String(pack.hours), valid_months: String(pack.valid_months ?? 3) },
      });
      return json({ url: sessao.url });
    }

    // Cultos grátis (0023): só GUARDA o cartão — nada é cobrado e nenhuma assinatura nasce aqui. A cobrança
    // sai de lib/free-services.js depois do último culto. Com cartão já guardado a tela só troca plano/cartão:
    // abrir uma assinatura agora correria o risco de cobrar duas vezes. Só cartão (Pix exige valor na hora).
    if (igreja.free_services != null && !igreja.free_ended_at && !igreja.stripe_subscription_id && ['trial', 'canceled'].includes(igreja.status)) {
      const st = await situacaoGratis(igreja.id);
      if (!st) return json({ error: 'billing not configured' }, 503);
      if (!st.ended || igreja.free_payment_method) {
        const valor = (await configTeto()).plan_tiers?.[plan]?.[moeda];
        if (!valor) return json({ error: 'price not available yet for your country', code: 'price_pending' }, 409);
        const lang = ['pt', 'es'].includes(idioma) ? idioma : 'en';
        const preco = new Intl.NumberFormat({ pt: 'pt-BR', es: 'es', en: 'en-US' }[lang], { style: 'currency', currency: moeda.toUpperCase() }).format(valor / 100);
        const aviso = {
          en: `Nothing is charged today. After your ${st.total} free services, your card is charged ${preco} per month until you cancel. We email you 24 hours before the first charge.`,
          es: `Hoy no se cobra nada. Después de sus ${st.total} cultos gratis, se cobran ${preco} por mes en su tarjeta hasta que cancele. Le avisamos por correo 24 horas antes del primer cobro.`,
          pt: `Hoje nada é cobrado. Depois dos seus ${st.total} cultos grátis, o cartão é cobrado em ${preco} por mês até você cancelar. Avisamos por e-mail 24 horas antes da primeira cobrança.`,
        }[lang];
        const meta = { church_id: String(igreja.id), slug: igreja.slug, kind: 'free_start', plan };
        const guarda = await stripe(conta, 'POST', 'checkout/sessions', {
          mode: 'setup',
          currency: moeda,
          customer,
          client_reference_id: String(igreja.id),
          payment_method_types: ['card'],
          setup_intent_data: { metadata: meta },
          custom_text: { submit: { message: aviso } },
          locale: { en: 'en', es: 'es', pt: 'pt-BR' }[lang],
          success_url: `${SITE}/admin?church=${igreja.id}&billing=card`,
          cancel_url: `${SITE}/admin?church=${igreja.id}&billing=cancel`,
          metadata: meta,
        });
        return json({ url: guarda.url });
      }
    }

    // trial restante (o Stripe exige pelo menos 48 h no futuro)
    const trialEnd = igreja.trial_ends_at ? Math.floor(new Date(igreja.trial_ends_at).getTime() / 1000) : 0;
    const minimo = Math.floor(Date.now() / 1000) + 48 * 3600;
    const subscription_data = { metadata: { church_id: String(igreja.id), slug: igreja.slug, plan } };
    if (igreja.status === 'trial' && trialEnd > minimo) subscription_data.trial_end = trialEnd;

    const corpo = {
      mode: 'subscription',
      customer,
      client_reference_id: String(igreja.id),
      line_items: [{ price, quantity: 1 }],
      subscription_data,
      payment_method_collection: 'always',
      allow_promotion_codes: 'true',
      billing_address_collection: 'auto',
      locale: 'auto',
      success_url: `${SITE}/admin?church=${igreja.id}&billing=success`,
      cancel_url: `${SITE}/admin?church=${igreja.id}&billing=cancel`,
      metadata: { church_id: String(igreja.id), slug: igreja.slug, plan },
    };
    // Brasil: Pix Automático na mensalidade (18/12). A igreja autoriza no banco um TETO mensal; usamos o preço
    // do maior plano para a troca de plano não estourar o teto (amount_type não é aceito em mode=subscription). Precisa da API 2026-04-22.dahlia só nesta chamada.
    // Se o Stripe recusar o Pix por qualquer motivo, a sessão sai sem ele (cartão continua funcionando).
    let sessao;
    if (moeda === 'brl') {
      const tiers = (await configTeto()).plan_tiers || {};
      const teto = Math.max(69900, ...Object.values(tiers).map(x => Number(x?.brl) || 0));
      try {
        sessao = await stripe(conta, 'POST', 'checkout/sessions', {
          ...corpo,
          payment_method_options: { pix: { mandate_options: { amount: teto, payment_schedule: 'monthly' } } },
        }, { version: PIX_API_VERSION });
      } catch (e) {
        if (!(e instanceof StripeError) || e.status >= 500) throw e;
        console.warn(`[checkout ${slug}] sem Pix Automático: ${e.message}`);
      }
    }
    if (!sessao) sessao = await stripe(conta, 'POST', 'checkout/sessions', corpo);
    return json({ url: sessao.url });
  } catch (e) {
    if (e instanceof StripeError) return json({ error: e.message, code: e.code }, e.status >= 500 ? 502 : e.status);
    return json({ error: e.message }, 500);
  }
}

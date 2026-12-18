#!/usr/bin/env node
// Configura o Stripe das DUAS contas (US = JC Business Solutions USA, BR = LiveTranslate Brasil)
// pela API, sem SDK — HANDOFF §22/§23. Idempotente: pode rodar de novo à vontade.
//
//   set -a; . .env.local; set +a; node scripts/stripe-setup.mjs .env.local
//
// Para cada conta com STRIPE_<X>_SECRET_KEY no ambiente:
//   - produto por plano (l2, l3, l4, l5, unlimited), achado por metadata.lt_plan
//   - preço mensal por plano×moeda, achado por lookup_key `lt_<plano>_<moeda>_month`
//     (a API acha o preço pelo lookup_key; não precisa mais de STRIPE_<X>_PRICE_* no env)
//   - Customer Portal com troca de plano (a igreja sobe ou desce o número de idiomas sozinha)
//   - webhook https://livetranslate.church/api/billing/webhook/<us|br>
// Grava no .env.local (argumento) só o que for novo: _PORTAL_CONFIG / _WEBHOOK_SECRET.
// NUNCA imprime chave nem segredo — só ids públicos (prod_…, price_…, we_…).

import { readFileSync, writeFileSync } from 'node:fs';

const ENV_FILE = process.argv[2] || '.env.local';
const SITE = (process.env.PUBLIC_URL || 'https://livetranslate.church').replace(/\/$/, '');
// 18/12/2026 (aprovado pelo Johnny): preço por idioma. Os planos antigos starter/growth ficam no Stripe
// como estão (sem assinante); este script só cuida dos planos novos. Valores em centavos.
const CONTAS = [
  { tag: 'US', moeda: 'usd', valores: { l2: 4990, l3: 6990, l4: 8990, l5: 10990, unlimited: 14990 } },
  { tag: 'BR', moeda: 'brl', valores: { l2: 22900, l3: 31900, l4: 40900, l5: 49900, unlimited: 69900 } },
];
const PLANOS = {
  l2: { nome: 'LiveTranslate — 2 languages', desc: 'Live sermon translation in 2 languages, unlimited listeners, every feature included.' },
  l3: { nome: 'LiveTranslate — 3 languages', desc: 'Live sermon translation in 3 languages, unlimited listeners, every feature included.' },
  l4: { nome: 'LiveTranslate — 4 languages', desc: 'Live sermon translation in 4 languages, unlimited listeners, every feature included.' },
  l5: { nome: 'LiveTranslate — 5 languages', desc: 'Live sermon translation in 5 languages, unlimited listeners, every feature included.' },
  unlimited: { nome: 'LiveTranslate — Unlimited languages', desc: 'Live sermon translation in unlimited languages, unlimited listeners, every feature included.' },
};
const EVENTOS = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'customer.subscription.created', 'customer.subscription.updated',
  'customer.subscription.deleted', 'invoice.paid', 'invoice.payment_failed'];

function num(v) { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; }

function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) v.forEach((x, i) => typeof x === 'object' ? form(x, `${key}[${i}]`, out) : out.append(`${key}[]`, String(x)));
    else if (typeof v === 'object') form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

function cliente(key) {
  return async (method, path, body) => {
    const r = await fetch(`https://api.stripe.com/v1/${path}`, {
      method,
      headers: { Authorization: `Basic ${Buffer.from(key + ':').toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body ? form(body) : undefined,
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.error?.message ?? ''}`);
    return j;
  };
}

const envLinhas = new Map();
function setEnv(k, v) { envLinhas.set(k, v); }

for (const conta of CONTAS) {
  const key = process.env[`STRIPE_${conta.tag}_SECRET_KEY`];
  if (!key) { console.log(`[${conta.tag}] sem STRIPE_${conta.tag}_SECRET_KEY — pulando`); continue; }
  const api = cliente(key);
  console.log(`\n[${conta.tag}] moeda ${conta.moeda}`);

  const precosDoPortal = [];
  // produtos
  const existentes = (await api('GET', 'products?active=true&limit=100')).data;
  for (const [plano, info] of Object.entries(PLANOS)) {
    let prod = existentes.find(p => p.metadata?.lt_plan === plano);
    if (!prod) {
      prod = await api('POST', 'products', { name: info.nome, description: info.desc, metadata: { lt_plan: plano } });
      console.log(`[${conta.tag}] produto ${plano} criado: ${prod.id}`);
    } else console.log(`[${conta.tag}] produto ${plano} já existe: ${prod.id}`);

    // preço mensal
    const lookup = `lt_${plano}_${conta.moeda}_month`;
    const achados = (await api('GET', `prices?lookup_keys[]=${lookup}&active=true&limit=1`)).data;
    let price = achados[0];
    const valor = conta.valores[plano];
    if (!price && !valor) { console.log(`[${conta.tag}] preço ${plano} ${conta.moeda}: valor ainda não definido — pulando`); continue; }
    if (price && valor && price.unit_amount !== valor) {
      // valor mudou: novo preço fica com o lookup_key (transfer_lookup_key) e o antigo continua válido para quem já assina
      price = await api('POST', 'prices', { product: prod.id, currency: conta.moeda, unit_amount: valor, recurring: { interval: 'month' }, lookup_key: lookup, transfer_lookup_key: 'true', metadata: { lt_plan: plano } });
      console.log(`[${conta.tag}] preço ${plano} atualizado para ${valor}: ${price.id}`);
    } else if (!price) {
      price = await api('POST', 'prices', { product: prod.id, currency: conta.moeda, unit_amount: valor, recurring: { interval: 'month' }, lookup_key: lookup, metadata: { lt_plan: plano } });
      console.log(`[${conta.tag}] preço ${plano} criado (${valor} ${conta.moeda}/mês): ${price.id}`);
    } else console.log(`[${conta.tag}] preço ${plano} já existe (${price.unit_amount} ${conta.moeda}): ${price.id}`);
    precosDoPortal.push({ product: prod.id, prices: [price.id] });
  }

  // Customer Portal (trocar cartão, cancelar/reativar, faturas) — precisa de uma configuração
  if (!process.env[`STRIPE_${conta.tag}_PORTAL_CONFIG`]) {
    const configs = (await api('GET', 'billing_portal/configurations?limit=100')).data;
    let cfg = configs.find(c => c.metadata?.lt === 'portal' && c.active);
    if (!cfg) {
      cfg = await api('POST', 'billing_portal/configurations', {
        business_profile: { headline: 'LiveTranslate', privacy_policy_url: `${SITE}/privacy`, terms_of_service_url: `${SITE}/terms` },
        default_return_url: `${SITE}/admin?church=1`,
        features: {
          customer_update: { enabled: 'true', allowed_updates: ['email', 'name', 'address', 'tax_id'] },
          invoice_history: { enabled: 'true' },
          payment_method_update: { enabled: 'true' },
          subscription_cancel: { enabled: 'true', mode: 'at_period_end', cancellation_reason: { enabled: 'true', options: ['too_expensive', 'missing_features', 'switched_service', 'unused', 'other'] } },
        },
        metadata: { lt: 'portal' },
      });
      console.log(`[${conta.tag}] portal criado: ${cfg.id}`);
    } else console.log(`[${conta.tag}] portal já existe: ${cfg.id}`);
    setEnv(`STRIPE_${conta.tag}_PORTAL_CONFIG`, cfg.id);
  }
  // troca de plano no portal: só entre os planos novos, cobrança proporcional no ato
  const cfgId = process.env[`STRIPE_${conta.tag}_PORTAL_CONFIG`] || envLinhas.get(`STRIPE_${conta.tag}_PORTAL_CONFIG`);
  if (cfgId && precosDoPortal.length === Object.keys(PLANOS).length) {
    await api('POST', `billing_portal/configurations/${cfgId}`, {
      features: { subscription_update: { enabled: 'true', default_allowed_updates: ['price'], proration_behavior: 'create_prorations', products: precosDoPortal } },
    });
    console.log(`[${conta.tag}] portal ${cfgId}: troca de plano ligada (${precosDoPortal.length} planos)`);
  }

  // webhook
  const url = `${SITE}/api/billing/webhook/${conta.tag.toLowerCase()}`;
  const hooks = (await api('GET', 'webhook_endpoints?limit=100')).data.filter(w => w.url === url);
  const jaTemSegredo = !!process.env[`STRIPE_${conta.tag}_WEBHOOK_SECRET`];
  if (hooks.length && jaTemSegredo) {
    const faltam = EVENTOS.filter(e => !hooks[0].enabled_events.includes(e) && !hooks[0].enabled_events.includes('*'));
    if (faltam.length) {
      await api('POST', `webhook_endpoints/${hooks[0].id}`, { enabled_events: EVENTOS });
      console.log(`[${conta.tag}] webhook ${hooks[0].id}: eventos novos ${faltam.join(', ')}`);
    } else console.log(`[${conta.tag}] webhook já existe: ${hooks[0].id}`);
  } else {
    // sem o segredo em mãos o endpoint não serve (o Stripe só mostra o segredo na criação) → recria
    for (const w of hooks) { await api('DELETE', `webhook_endpoints/${w.id}`); console.log(`[${conta.tag}] webhook antigo removido: ${w.id}`); }
    const w = await api('POST', 'webhook_endpoints', { url, enabled_events: EVENTOS, description: `LiveTranslate ${conta.tag}`, api_version: '2025-08-27.basil' });
    console.log(`[${conta.tag}] webhook criado: ${w.id} → ${url}`);
    setEnv(`STRIPE_${conta.tag}_WEBHOOK_SECRET`, w.secret);
  }
}

// grava no .env.local (substitui linhas existentes, nunca imprime valores)
if (envLinhas.size) {
  let txt = '';
  try { txt = readFileSync(ENV_FILE, 'utf8'); } catch {}
  const linhas = txt.split('\n').filter(l => !envLinhas.has(l.split('=')[0]));
  while (linhas.length && linhas[linhas.length - 1] === '') linhas.pop();
  for (const [k, v] of envLinhas) linhas.push(`${k}=${v}`);
  writeFileSync(ENV_FILE, linhas.join('\n') + '\n', { mode: 0o600 });
  console.log(`\n${ENV_FILE}: gravadas ${[...envLinhas.keys()].join(', ')}`);
}

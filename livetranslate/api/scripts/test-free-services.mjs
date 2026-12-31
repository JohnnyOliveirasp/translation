// Teste dos cultos grátis (0023) sem rede: banco, Stripe e Resend são simulados em memória.
//   node api/scripts/test-free-services.mjs
import assert from 'node:assert/strict';

Object.assign(process.env, { SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'srk', RESEND_API_KEY: 're', RESEND_FROM_EMAIL: 'x@test',
  STRIPE_US_SECRET_KEY: 'sk', STRIPE_US_PRICE_L2: 'price_l2', TRIAL_ALERT_TO: 'dono@test' });

const H = 3600e3, agora = Date.now(), iso = ms => new Date(ms).toISOString();
let ig, st, emailOk, emails, stripeCalls, langs;
const zera = () => {
  ig = { id: 9, slug: 'nova', name: 'Igreja <Nova>', country: 'US', speaker_lang: 'pt-BR', timezone: 'America/New_York', status: 'trial', no_expiry: false, trial_ends_at: null,
    stripe_account: 'us', stripe_customer_id: 'cus_1', stripe_subscription_id: null, free_services: 2, free_plan: 'l2', free_payment_method: 'pm_1', free_notice_at: null, free_ended_at: null };
  st = { total: 2, used: 2, last_start: iso(agora - 20 * H), ended: true };
  emailOk = true; emails = []; stripeCalls = [];
  langs = ['ar', 'en', 'es', 'fr'];
};
globalThis.fetch = async (url, o = {}) => {
  const u = String(url), json = (b, s = 200) => new Response(b === null ? null : JSON.stringify(b), { status: s });
  if (u.includes('api.resend.com')) { emails.push(JSON.parse(o.body)); return emailOk ? json({ id: 'e' }) : json({ error: 'no' }, 422); }
  if (u.includes('api.stripe.com')) { stripeCalls.push({ u, body: Object.fromEntries(o.body), idem: o.headers['Idempotency-Key'] }); return json({ id: 'sub_1', status: 'active' }); }
  const p = u.split('/rest/v1/')[1];
  if (p.startsWith('rpc/free_services_status')) return json(st);
  if (p.startsWith('platform_settings')) return json([{ key: 'plan_tiers', value: { l2: { langs: 2, usd: 4990, brl: 22900 } } }]);
  if (p.startsWith('memberships')) return json([{ profiles: { email: 'pastor@test' } }]);
  if (p.startsWith('church_languages') && o.method === 'PATCH') { langs = langs.filter(l => !/lang_code=in\.\(([^)]*)\)/.exec(p)[1].split(',').includes(l)); return json(null, 204); }
  if (p.startsWith('church_languages')) return json(langs.map(lang_code => ({ lang_code })));
  if (p.startsWith('services')) return json([{ service_languages: [{ lang_code: 'fr', minutes: 60 }, { lang_code: 'es', minutes: 90 }, { lang_code: 'en', minutes: 5 }] }]);
  if (p.startsWith('churches') && o.method === 'PATCH') { Object.assign(ig, JSON.parse(o.body)); return json(null, 204); }
  if (p.startsWith('churches?select=id&')) return json(ig.status === 'trial' && !ig.stripe_subscription_id && !ig.free_ended_at ? [{ id: 9 }] : []);
  if (p.startsWith('churches')) return json([ig]);
  throw new Error('chamada inesperada: ' + u);
};
const { bloqueioGratis, verificarGratis, encerrarGratis, montarAviso } = await import('../src/lib/free-services.js');
const t = async (nome, f) => { zera(); await f(); console.log('ok  ' + nome); };

await t('sem cartão não entra no ar', () => assert.equal(bloqueioGratis({ ...ig, free_payment_method: null }, { ...st, ended: false }), 'card-required'));
await t('com cartão entra', () => assert.equal(bloqueioGratis(ig, { ...st, ended: false }), null));
await t('grátis acabou sem cartão: bloqueia', () => assert.equal(bloqueioGratis({ ...ig, free_payment_method: null }, st), 'trial-expired'));
await t('grátis acabou, cobrança a caminho: segue; depois de 72 h bloqueia', () => {
  assert.equal(bloqueioGratis(ig, st), null);
  assert.equal(bloqueioGratis(ig, { ...st, last_start: iso(agora - 73 * H) }), 'trial-expired');
});
await t('dias dados pelo Johnny valem sem cartão', () => assert.equal(bloqueioGratis({ ...ig, free_payment_method: null, trial_ends_at: iso(agora + H) }, st), null));
await t('contagem falhou: não para o culto', () => assert.equal(bloqueioGratis(ig, null), null));
await t('ainda tem culto grátis: nem aviso nem cobrança', async () => { st.ended = false; await verificarGratis(); assert.equal(emails.length + stripeCalls.length, 0); });
await t('avisa, espera 24 h, cobra UMA vez', async () => {
  await verificarGratis();
  assert.deepEqual(emails.map(e => e.to[0]), ['pastor@test', 'dono@test']);
  assert.match(emails[0].html, /US\$\s?49,90/); assert.equal(stripeCalls.length, 0);
  await verificarGratis(); assert.equal(stripeCalls.length, 0); assert.equal(emails.length, 2);
  ig.free_notice_at = iso(agora - 25 * H);
  await verificarGratis(); await verificarGratis();
  assert.equal(stripeCalls.length, 1);
  const { body, idem } = stripeCalls[0];
  assert.equal(body['items[0][price]'], 'price_l2'); assert.equal(body.default_payment_method, 'pm_1'); assert.equal(body.trial_end, undefined); assert.ok(idem);
  assert.equal(ig.stripe_subscription_id, 'sub_1');
});
await t('e-mail recusado: não marca aviso e não cobra', async () => { emailOk = false; await verificarGratis(); assert.equal(ig.free_notice_at, null); assert.equal(stripeCalls.length, 0); });
await t('cancelou depois do aviso: não cobra', async () => { ig.free_notice_at = iso(agora - 25 * H); ig.status = 'canceled'; await verificarGratis(); assert.equal(stripeCalls.length, 0); });
await t('"não expira" nunca é cobrada', async () => { ig.free_notice_at = iso(agora - 25 * H); ig.no_expiry = true; await verificarGratis(); assert.equal(stripeCalls.length, 0); });
await t('sem cartão: avisa e nunca cobra', async () => { ig.free_payment_method = null; ig.free_plan = null; await verificarGratis(); assert.match(emails[0].html, /escolha um plano/); ig.free_notice_at = iso(agora - 25 * H); await verificarGratis(); assert.equal(stripeCalls.length, 0); });
await t('virou assinante: ficam os 2 idiomas mais usados', async () => { await encerrarGratis(ig, 'l2'); assert.deepEqual(langs, ['es', 'fr']); assert.ok(ig.free_ended_at); });
await t('igreja antiga (por data) não é tocada', async () => { ig.free_services = null; await encerrarGratis(ig, 'l2'); assert.equal(langs.length, 4); assert.equal(ig.free_ended_at, null); });
await t('aviso nos 3 idiomas, nome escapado, nada por preencher', () => {
  for (const speaker_lang of ['en', 'es', 'pt-BR']) { const a = montarAviso({ ...ig, speaker_lang }, st, { langs: 2, usd: 4990 }); assert.ok(!/\{\w+\}/.test(a.html + a.assunto)); assert.ok(!a.html.includes('<Nova>')); }
});
process.exit(0);

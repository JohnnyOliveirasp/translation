// Aviso de teste grátis vencendo — para o ADMIN DA PLATAFORMA (pedido do Johnny, 16/12/2026).
// Ele libera acesso a igrejas (dias grátis no /platform) e precisa saber ANTES de o acesso acabar,
// para ampliar se quiser. Dois e-mails por data de vencimento: faltando 3 dias e no dia em que venceu.
// Quando ele libera mais dias, trial_ends_at muda e o ciclo recomeça sozinho (0017: trial_alert_until).
// Teste vencido = a igreja não entra no ar (tenant.js `acessoVencido`); o painel continua abrindo.

import { rest, dbAdminConfigurado } from './db-admin.js';
import { enviarEmail, emailConfigurado, logEmail } from './email.js';

const SITE = (process.env.PUBLIC_URL || 'https://livetranslate.church').replace(/\/$/, '');
const ANTES_MS = (Number(process.env.TRIAL_ALERT_DAYS) || 3) * 86400000;
const A_CADA_MS = 60 * 60 * 1000;   // de hora em hora (o registro no banco evita repetir)

export async function emailsDaPlataforma() {
  if (process.env.TRIAL_ALERT_TO) return process.env.TRIAL_ALERT_TO.split(',').map(s => s.trim()).filter(Boolean);
  const admins = await rest('platform_admins?select=user_id');
  const ids = (admins || []).map(a => a.user_id).filter(Boolean);
  if (!ids.length) return [];
  const perfis = await rest(`profiles?select=email&id=in.(${ids.join(',')})`);
  return (perfis || []).map(p => p.email).filter(Boolean);
}

const data = d => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/New_York' });

export async function verificarTestes() {
  if (!dbAdminConfigurado() || !emailConfigurado()) return;
  const igrejas = await rest('churches?select=id,slug,name,trial_ends_at,trial_alert_until,trial_alert_level&status=eq.trial&trial_ends_at=not.is.null&no_expiry=is.false');
  const agora = Date.now();
  for (const ig of igrejas || []) {
    const fim = Date.parse(ig.trial_ends_at);
    const nivel = fim <= agora ? 'vencido' : fim - agora <= ANTES_MS ? 'antes' : null;
    if (!nivel) continue;
    const mesmaData = ig.trial_alert_until && Date.parse(ig.trial_alert_until) === fim;
    if (mesmaData && (ig.trial_alert_level === nivel || ig.trial_alert_level === 'vencido')) continue;   // já avisado

    const para = await emailsDaPlataforma();
    if (!para.length) { logEmail(`[trial] ${ig.slug} ${nivel} — nenhum admin da plataforma com e-mail`); continue; }
    const dias = Math.max(1, Math.ceil((fim - agora) / 86400000));
    const assunto = nivel === 'vencido'
      ? `Teste grátis VENCEU: ${ig.name} (não entra mais no ar)`
      : `Teste grátis vence em ${dias} dia${dias > 1 ? 's' : ''}: ${ig.name}`;
    const corpo = nivel === 'vencido'
      ? `O teste grátis de <b>${ig.name}</b> terminou em <b>${data(fim)}</b>. A partir de agora a igreja <b>não consegue entrar no ar</b> (o painel continua abrindo para ela assinar).`
      : `O teste grátis de <b>${ig.name}</b> termina em <b>${data(fim)}</b> (${dias} dia${dias > 1 ? 's' : ''}). Depois disso a igreja não consegue mais entrar no ar.`;
    const html = `<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;color:#111;padding:24px">
<p>${corpo}</p>
<p>Para ampliar o acesso: /platform → ${ig.name} → <b>Dar dias grátis</b>.</p>
<p><a href="${SITE}/platform" style="display:inline-block;background:#0f172a;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none">Abrir o painel da plataforma</a></p>
<p style="color:#666;font-size:12px">LiveTranslate · aviso automático (${ig.slug})</p></body></html>`;
    let enviados = 0;
    for (const to of para) {
      try { await enviarEmail({ para: to, assunto, html, chave: `trial-${ig.id}-${fim}-${nivel}-${to}` }); enviados++; logEmail(`[trial] ${ig.slug} ${nivel} → ${to}`); }
      catch (e) { logEmail(`[trial] ${ig.slug} ${nivel} FALHOU → ${to}: ${e.message}`); }
    }
    if (enviados) {
      await rest(`churches?id=eq.${ig.id}`, { method: 'PATCH', body: { trial_alert_until: ig.trial_ends_at, trial_alert_level: nivel }, prefer: 'return=minimal' })
        .catch(e => logEmail(`[trial] ${ig.slug} registro do aviso FALHOU: ${e.message}`));
    }
  }
}

let ligado = false;
export function ligarAvisosDeTeste() {
  if (ligado) return;
  ligado = true;
  const rodar = () => verificarTestes().catch(e => logEmail(`[trial] verificação FALHOU: ${e?.message ?? e}`));
  setTimeout(rodar, 60 * 1000).unref?.();   // 1 min depois de subir (não atrapalha o boot)
  setInterval(rodar, A_CADA_MS).unref?.();
}

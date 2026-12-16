-- 0017 — Teste grátis vencido bloqueia + aviso ao admin da plataforma + trava das colunas de cobrança (16/12/2026)
--
-- 1) A API manda e-mail ao admin da plataforma quando o teste está para vencer (3 dias) e quando
--    vence (lib/trial-alerts.js). O registro abaixo evita repetir; liberar mais dias muda
--    trial_ends_at e o ciclo recomeça.
-- 2) FALHA ACHADA EM 16/12: o admin da IGREJA podia, pela API REST do Supabase, gravar
--    status='active' (e campos do Stripe) na própria igreja — pulava o bloqueio do teste e a
--    cobrança. A guarda da 0009/0010 cobria só plan, language_limit e trial_ends_at.
--    Agora tudo que é de cobrança/plataforma só muda pela plataforma ou pelo servidor
--    (service_role: auth.uid() nulo — webhook do Stripe, API). Exceções do próprio usuário:
--    cancelar (→ canceled) e reativar (canceled → trial/past_due, como resume_subscription faz).

alter table public.churches
  add column if not exists trial_alert_until timestamptz,
  add column if not exists trial_alert_level text;

create or replace function private.guard_church_plan_columns()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then return new; end if;            -- servidor (service_role)
  if (select private.is_platform_admin()) then return new; end if;   -- Johnny

  if (new.plan, new.language_limit, new.trial_ends_at,
      new.stripe_account, new.stripe_customer_id, new.stripe_subscription_id,
      new.current_period_end, new.cancel_at_period_end, new.billing_currency, new.country,
      new.timezone, new.livekit_room, new.id, new.created_at,
      new.usage_alert_month, new.usage_alert_level, new.trial_alert_until, new.trial_alert_level)
     is distinct from
     (old.plan, old.language_limit, old.trial_ends_at,
      old.stripe_account, old.stripe_customer_id, old.stripe_subscription_id,
      old.current_period_end, old.cancel_at_period_end, old.billing_currency, old.country,
      old.timezone, old.livekit_room, old.id, old.created_at,
      old.usage_alert_month, old.usage_alert_level, old.trial_alert_until, old.trial_alert_level) then
    raise exception 'platform admin only';
  end if;

  if new.status is distinct from old.status
     and not (new.status = 'canceled')                                         -- cancel_subscription()
     and not (old.status = 'canceled'                                          -- resume_subscription()
              and new.status = case when old.trial_ends_at is null or old.trial_ends_at > now() then 'trial' else 'past_due' end) then
    raise exception 'platform admin only';
  end if;
  return new;
end $$;

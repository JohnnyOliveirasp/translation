-- 0019 — Igreja "não expira" (16/12/2026, pedido do Johnny)
--
-- Chave por igreja que só o admin da plataforma liga (/platform). Ligada:
--   * a igreja entra no ar mesmo com trial_ends_at vencido (api/src/lib/tenant.js `acessoVencido`);
--   * não gera e-mail de teste vencendo (api/src/lib/trial-alerts.js);
--   * o painel dela não mostra "teste vencido" e mostra "Sem vencimento";
--   * reativar depois de cancelar volta para 'trial', nunca 'past_due'.
-- O teto de horas do plano continua valendo.
-- Começa ligada em: Redeem Community Church, Celebrate Recovery Redeem CC, YAH Church Sorocaba.

alter table public.churches
  add column if not exists no_expiry boolean not null default false;

-- A guarda da 0017 + no_expiry (só plataforma/servidor mudam).
create or replace function private.guard_church_plan_columns()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then return new; end if;            -- servidor (service_role)
  if (select private.is_platform_admin()) then return new; end if;   -- Johnny

  if (new.plan, new.language_limit, new.trial_ends_at,
      new.stripe_account, new.stripe_customer_id, new.stripe_subscription_id,
      new.current_period_end, new.cancel_at_period_end, new.billing_currency, new.country,
      new.timezone, new.livekit_room, new.id, new.created_at,
      new.usage_alert_month, new.usage_alert_level, new.trial_alert_until, new.trial_alert_level,
      new.no_expiry)
     is distinct from
     (old.plan, old.language_limit, old.trial_ends_at,
      old.stripe_account, old.stripe_customer_id, old.stripe_subscription_id,
      old.current_period_end, old.cancel_at_period_end, old.billing_currency, old.country,
      old.timezone, old.livekit_room, old.id, old.created_at,
      old.usage_alert_month, old.usage_alert_level, old.trial_alert_until, old.trial_alert_level,
      old.no_expiry) then
    raise exception 'platform admin only';
  end if;

  if new.status is distinct from old.status
     and not (new.status = 'canceled')                                         -- cancel_subscription()
     and not (old.status = 'canceled'                                          -- resume_subscription()
              and new.status = case when old.no_expiry or old.trial_ends_at is null or old.trial_ends_at > now()
                                    then 'trial' else 'past_due' end) then
    raise exception 'platform admin only';
  end if;
  return new;
end $$;

-- Reativar: igreja que não expira volta sempre para 'trial'.
create or replace function public.resume_subscription()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_church bigint;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select church_id into v_church from public.memberships
  where user_id = v_uid and role = 'admin' limit 1;
  if v_church is null then raise exception 'not a church admin'; end if;
  update public.churches
     set status = case when no_expiry or trial_ends_at is null or trial_ends_at > now() then 'trial' else 'past_due' end
   where id = v_church and status = 'canceled';
end $$;
revoke execute on function public.resume_subscription() from public, anon;
grant execute on function public.resume_subscription() to authenticated;

update public.churches set no_expiry = true
 where slug in ('redeem-community-church', 'celebrate-recovery-redeem-cc', 'yah-church-sorocaba');

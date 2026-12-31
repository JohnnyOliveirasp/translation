-- 0023 — Teste grátis por CULTO (30/12/2026, decisão do Johnny): 2 cultos completos, todos os idiomas,
-- cartão antes do primeiro, cobrança só depois que o grátis acaba. HANDOFF §36.
--
-- SÓ ACRESCENTA: com ela aplicada, a produção antiga continua igual. Quem liga a regra para igreja nova
-- é a 0024 (create_church), que só entra JUNTO com o deploy da API e do site.
-- free_services null = igreja do modelo antigo (vence por data). As igrejas de hoje ficam assim.

alter table public.churches
  add column if not exists free_services       integer check (free_services is null or free_services between 0 and 99),
  add column if not exists free_since          timestamptz,   -- cultos antes disto não contam
  add column if not exists free_plan           text check (free_plan is null or free_plan in ('l2', 'l3', 'l4', 'l5', 'unlimited')),
  add column if not exists free_payment_method text,          -- cartão guardado no Stripe (pm_…), ainda sem cobrança
  add column if not exists free_notice_at      timestamptz,   -- quando avisamos a igreja de que a cobrança vem
  add column if not exists free_ended_at       timestamptz;   -- virou assinante

-- voz do celular grava 0 em `minutes` (não gasta horas do plano), mas o culto aconteceu
alter table public.service_languages
  add column if not exists phone_minutes numeric(8,1) not null default 0;

-- 1) Quantos cultos grátis já foram.
--    Culto = um DIA (fuso da igreja) com 15 min ou mais de tradução em algum idioma: teste curto não
--    gasta, e transmissão que caiu e voltou no mesmo dia conta uma vez.
--    ended = o último culto grátis já passou (outro dia E 6 h depois do início): nunca corta no meio,
--    nem quando passa da meia-noite.
create or replace function private.free_services_status(p_church bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
  with ig as (
    select id, free_services, free_since, timezone from public.churches where id = p_church
  ), dias as (
    select dia, max(ultimo) as ultimo
    from (
      select (s.started_at at time zone ig.timezone)::date as dia, l.lang_code,
             max(s.started_at) as ultimo, sum(l.minutes + l.phone_minutes) as minutos
      from ig
      join public.services s on s.church_id = ig.id and s.started_at >= coalesce(ig.free_since, '-infinity')
      join public.service_languages l on l.service_id = s.id
      group by 1, 2
    ) x
    group by dia
    having max(minutos) >= 15
  )
  select jsonb_build_object(
    'total', ig.free_services,
    'used', (select count(*) from dias),
    'last_start', (select max(ultimo) from dias),
    'ended', (select count(*) from dias
               where dia < (now() at time zone ig.timezone)::date
                 and ultimo < now() - interval '6 hours') >= ig.free_services
  )
  from ig where ig.free_services is not null;
$$;
revoke execute on function private.free_services_status(bigint) from public, anon, authenticated;

create or replace function public.free_services_status(p_church bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and not ((select private.is_member(p_church)) or (select private.is_platform_admin())) then
    raise exception 'not a member';
  end if;
  return private.free_services_status(p_church);
end $$;
revoke execute on function public.free_services_status(bigint) from public, anon;
grant execute on function public.free_services_status(bigint) to authenticated, service_role;

-- 2) Guarda da 0019 + colunas do grátis (só plataforma/servidor mudam).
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
      new.no_expiry,
      new.free_services, new.free_since, new.free_plan, new.free_payment_method, new.free_notice_at, new.free_ended_at)
     is distinct from
     (old.plan, old.language_limit, old.trial_ends_at,
      old.stripe_account, old.stripe_customer_id, old.stripe_subscription_id,
      old.current_period_end, old.cancel_at_period_end, old.billing_currency, old.country,
      old.timezone, old.livekit_room, old.id, old.created_at,
      old.usage_alert_month, old.usage_alert_level, old.trial_alert_until, old.trial_alert_level,
      old.no_expiry,
      old.free_services, old.free_since, old.free_plan, old.free_payment_method, old.free_notice_at, old.free_ended_at) then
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

-- 3) Cancelou → esquece o cartão: reativar nunca cobra sozinho, tem de colocar o cartão de novo.
--    (gatilhos BEFORE rodam em ordem alfabética: "zz" garante que vem DEPOIS da guarda)
create or replace function private.forget_free_card()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'canceled' and old.status is distinct from 'canceled' then
    new.free_payment_method := null;
    new.free_notice_at := null;
  end if;
  return new;
end $$;
drop trigger if exists churches_zz_forget_free_card on public.churches;
create trigger churches_zz_forget_free_card before update of status on public.churches
  for each row execute function private.forget_free_card();

-- 4) Cancelar/reativar dizendo QUAL igreja. Sem parâmetro continua como antes (site antigo).
drop function if exists public.cancel_subscription();
create or replace function public.cancel_subscription(p_church bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_church bigint;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select church_id into v_church from public.memberships
  where user_id = v_uid and role = 'admin' and (p_church is null or church_id = p_church) limit 1;
  if v_church is null then raise exception 'not a church admin'; end if;
  update public.churches set status = 'canceled' where id = v_church;
end $$;
revoke execute on function public.cancel_subscription(bigint) from public, anon;
grant execute on function public.cancel_subscription(bigint) to authenticated;

drop function if exists public.resume_subscription();
create or replace function public.resume_subscription(p_church bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_church bigint;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select church_id into v_church from public.memberships
  where user_id = v_uid and role = 'admin' and (p_church is null or church_id = p_church) limit 1;
  if v_church is null then raise exception 'not a church admin'; end if;
  update public.churches
     set status = case when no_expiry or trial_ends_at is null or trial_ends_at > now() then 'trial' else 'past_due' end
   where id = v_church and status = 'canceled';
end $$;
revoke execute on function public.resume_subscription(bigint) from public, anon;
grant execute on function public.resume_subscription(bigint) to authenticated;

-- 5) Horas do mês: o que foi de graça não gasta as horas do plano que a igreja acabou de assinar.
create or replace function public.church_hours_month(p_church bigint, p_month date default date_trunc('month', now())::date)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(l.minutes), 0) / 60.0
  from public.services s
  join public.churches c on c.id = s.church_id
  join public.service_languages l on l.service_id = s.id
  where s.church_id = p_church
    and s.started_at >= date_trunc('month', p_month::timestamptz)
    and s.started_at <  date_trunc('month', p_month::timestamptz) + interval '1 month'
    and (c.free_ended_at is null or s.started_at >= c.free_ended_at);
$$;

-- igual à 0022, mais: durante os cultos grátis não há teto de horas
create or replace function public.usage_summary(p_church bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_plan text; v_cur text; v_cap numeric; v_used numeric; v_packs numeric; v_tol numeric; v_tier jsonb; v_free boolean;
begin
  if not ((select private.is_member(p_church)) or (select private.is_platform_admin())) then
    raise exception 'not a member';
  end if;
  select plan, billing_currency, status = 'trial' and free_services is not null and free_ended_at is null
    into v_plan, v_cur, v_free from public.churches where id = p_church;
  select value -> v_plan into v_tier from public.platform_settings where key = 'plan_tiers';
  if v_free then
    v_cap := null;
  elsif v_tier is not null then
    v_cap := nullif(v_tier -> 'hours' -> coalesce(v_cur, 'usd'), 'null')::numeric;
  else
    select nullif(value -> v_plan, 'null')::numeric into v_cap from public.platform_settings where key = 'plan_hours';
  end if;
  select coalesce(value::numeric, 0.2) into v_tol from public.platform_settings where key = 'overage_tolerance';
  v_used := public.church_hours_month(p_church);
  select coalesce(sum(hours - hours_used), 0) into v_packs
    from public.hour_packs where church_id = p_church and expires_at > now() and hours_used < hours;
  return jsonb_build_object(
    'plan', v_plan, 'cap_hours', v_cap, 'used_hours', round(v_used, 2), 'pack_hours_left', round(v_packs, 2),
    'tolerance', v_tol,
    'blocked', case when v_cap is null then false else v_used >= v_cap * (1 + v_tol) + v_packs end
  );
end $$;

-- 6) Johnny dá cultos grátis pelo /platform. Quem já usou os seus ganha MAIS p_services a partir de agora;
--    igreja do modelo antigo (por data) passa a contar por culto.
create or replace function public.platform_grant_services(p_church bigint, p_services integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_old integer;
begin
  if not (select private.is_platform_admin()) then raise exception 'platform admin only'; end if;
  if p_services is null or p_services < 1 or p_services > 50 then raise exception 'services must be between 1 and 50'; end if;
  select free_services into v_old from public.churches
   where id = p_church and status = 'trial' and free_ended_at is null for update;
  if not found then raise exception 'church is not on a free trial'; end if;
  update public.churches
     set free_since = case when v_old is null then now() else free_since end,
         free_services = least(99, greatest(coalesce(v_old, 0),
           coalesce((private.free_services_status(p_church) ->> 'used')::integer, 0)) + p_services),
         language_limit = 99,
         free_notice_at = null
   where id = p_church;
  return private.free_services_status(p_church);
end $$;
revoke execute on function public.platform_grant_services(bigint, integer) from public, anon;
grant execute on function public.platform_grant_services(bigint, integer) to authenticated;

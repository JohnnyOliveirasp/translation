-- 0022 — Preço por idioma (aprovado pelo Johnny em 18/12/2026). HANDOFF §35.
--
-- Um plano só, o preço sobe por idioma, todos os recursos inclusos:
--   EUA  l2 US$49,90 (10 h) · l3 69,90 (15 h) · l4 89,90 (20 h) · l5 109,90 (25 h) · unlimited 149,90 (35 h)
--   BR   l2 R$229    (8 h)  · l3 319   (12 h) · l4 409   (16 h) · l5 499    (20 h) · unlimited 699    (28 h)
-- "h" = horas de tradução (horas-idioma), como antes.
--
-- SÓ ACRESCENTA: o código que está em produção (main) continua lendo plan_hours[plan] e plan_prices
-- para starter/growth/congregation e não quebra. starter/growth ficam válidos (legado) até a última
-- igreja sair deles; congregation segue sendo o plano sob medida.

-- 1) novos valores de plano
alter table public.churches drop constraint if exists churches_plan_check;
alter table public.churches add constraint churches_plan_check
  check (plan in ('starter', 'growth', 'congregation', 'l2', 'l3', 'l4', 'l5', 'unlimited'));

-- 2) tabela de preços e horas por plano e moeda (editável em /platform → Costs & prices)
insert into public.platform_settings (key, value) values ('plan_tiers', '{
  "l2":        {"langs": 2,    "usd": 4990,  "brl": 22900, "hours": {"usd": 10, "brl": 8}},
  "l3":        {"langs": 3,    "usd": 6990,  "brl": 31900, "hours": {"usd": 15, "brl": 12}},
  "l4":        {"langs": 4,    "usd": 8990,  "brl": 40900, "hours": {"usd": 20, "brl": 16}},
  "l5":        {"langs": 5,    "usd": 10990, "brl": 49900, "hours": {"usd": 25, "brl": 20}},
  "unlimited": {"langs": null, "usd": 14990, "brl": 69900, "hours": {"usd": 35, "brl": 28}}
}'::jsonb)
on conflict (key) do update set value = excluded.value;

-- compatibilidade com o código antigo em produção: se alguma igreja cair num plano novo antes do
-- deploy, o teto antigo (plan_hours[plan]) já existe para ela (valor dos EUA, o mais folgado)
update public.platform_settings
   set value = value || '{"l2":10,"l3":15,"l4":20,"l5":25,"unlimited":35}'::jsonb
 where key = 'plan_hours';

-- 3) leitura pública dos planos (landing e aba Assinatura)
create or replace function public.plan_tiers()
returns jsonb language sql security definer stable set search_path = '' as $$
  select coalesce((select value from public.platform_settings where key = 'plan_tiers'), '{}'::jsonb);
$$;
grant execute on function public.plan_tiers() to anon, authenticated;

-- 4) teto do mês: plano novo → horas da moeda da igreja; plano antigo → plan_hours como antes
create or replace function public.usage_summary(p_church bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_plan text; v_cur text; v_cap numeric; v_used numeric; v_packs numeric; v_tol numeric; v_tier jsonb;
begin
  if not ((select private.is_member(p_church)) or (select private.is_platform_admin())) then
    raise exception 'not a member';
  end if;
  select plan, billing_currency into v_plan, v_cur from public.churches where id = p_church;
  select value -> v_plan into v_tier from public.platform_settings where key = 'plan_tiers';
  if v_tier is not null then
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
revoke execute on function public.usage_summary(bigint) from public, anon;
grant execute on function public.usage_summary(bigint) to authenticated;

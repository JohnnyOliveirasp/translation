-- 0024 — Igreja nova: 2 cultos grátis no lugar de 1 mês (30/12/2026). HANDOFF §36.
--
-- ⚠️ APLICAR SÓ JUNTO COM O DEPLOY da API + site. A API antiga não conhece free_services: com
-- trial_ends_at vazio ela deixaria a igreja nova de graça para sempre.
-- language_limit 99 = todos os idiomas; some sozinho quando a igreja vira assinante (webhook).
create or replace function public.create_church(
  p_name text, p_slug text, p_speaker_lang text default 'en',
  p_languages text[] default array['es','pt-BR'], p_country text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_id  bigint;
  v_country text := nullif(upper(trim(coalesce(p_country, ''))), '');
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  insert into public.churches (name, slug, speaker_lang, livekit_room, trial_ends_at, free_services, free_since, language_limit, country, billing_currency)
  values (p_name, lower(p_slug), p_speaker_lang, 'church-' || lower(p_slug), null, 2, now(), 99,
          v_country, case when v_country = 'BR' then 'brl' else 'usd' end)
  returning id into v_id;
  insert into public.memberships (user_id, church_id, role) values (v_uid, v_id, 'admin');
  insert into public.church_languages (church_id, lang_code)
  select v_id, unnest(p_languages);
  return v_id;
end $$;
revoke execute on function public.create_church(text, text, text, text[], text) from public, anon;
grant execute on function public.create_church(text, text, text, text[], text) to authenticated;

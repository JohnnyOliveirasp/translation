-- 0021 — O operador escolhe a voz de cada idioma (17/12/2026)
-- A RLS de church_languages só deixa o admin escrever. O operador precisa mudar UMA coluna (phone_voice)
-- na tela de transmissão, sem poder ligar/desligar idiomas — por isso uma função, não uma policy.
create or replace function public.set_phone_voice(p_church bigint, p_lang text, p_phone boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_member(p_church) or private.is_platform_admin()) then
    raise exception 'not a member of this church';
  end if;
  update public.church_languages set phone_voice = p_phone
   where church_id = p_church and lang_code = p_lang and enabled;
  if not found then raise exception 'language not enabled'; end if;
end $$;
revoke execute on function public.set_phone_voice(bigint, text, boolean) from public, anon;
grant execute on function public.set_phone_voice(bigint, text, boolean) to authenticated;

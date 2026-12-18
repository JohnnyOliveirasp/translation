-- 0020 — Voz do celular por idioma (17/12/2026)
-- Cada idioma da igreja pode ser "voz de IA" (padrão, como sempre foi) ou "voz do celular": o servidor
-- manda só a legenda e o próprio aparelho do ouvinte lê em voz alta. Não gasta horas do plano.
-- Só ADICIONA: coluna com padrão false + função nova. church_public não muda (a produção usa).
-- Quem liga: o admin da igreja na aba Idiomas (a RLS de church_languages já cobre).

alter table public.church_languages
  add column if not exists phone_voice boolean not null default false;

-- lida pela API com a chave pública, como church_public
create or replace function public.church_phone_voice(p_slug text)
returns text[] language sql security definer stable set search_path = '' as $$
  select coalesce(array_agg(l.lang_code order by l.lang_code), '{}')
  from public.churches c
  join public.church_languages l on l.church_id = c.id
  where c.slug = lower(p_slug) and c.status in ('trial', 'active')
    and l.enabled and not l.blocked_by_platform and l.phone_voice;
$$;
revoke execute on function public.church_phone_voice(text) from public;
grant execute on function public.church_phone_voice(text) to anon, authenticated;

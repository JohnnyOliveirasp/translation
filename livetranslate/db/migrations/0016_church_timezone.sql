-- 0016 — Fuso horário da igreja (16/12/2026)
-- A transcrição do culto ia para um arquivo por dia UTC: culto da noite que passa da meia-noite UTC
-- (19h em NY no inverno, 21h no Brasil) partia o sermão em dois e o PDF saía pela metade. A API agora
-- fixa o "dia do culto" no começo da transmissão, NO FUSO DA IGREJA (vale em qualquer servidor).

alter table public.churches
  add column if not exists timezone text not null default 'America/New_York';

update public.churches set timezone = 'America/Sao_Paulo'
 where country = 'BR' and timezone = 'America/New_York';

-- igreja nova: o país do cadastro decide o fuso (o admin da plataforma pode trocar depois)
create or replace function private.church_default_timezone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.country = 'BR' and new.timezone = 'America/New_York' then
    new.timezone := 'America/Sao_Paulo';
  end if;
  return new;
end $$;
drop trigger if exists churches_default_timezone on public.churches;
create trigger churches_default_timezone before insert on public.churches
  for each row execute function private.church_default_timezone();

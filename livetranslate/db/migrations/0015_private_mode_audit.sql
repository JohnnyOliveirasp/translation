-- 0015 — Histórico da Reunião privada (16/12/2026)
-- Culto de 08/11: às 09:08 NY o End broadcast disse "PDF não gerado: reunião privada" para a
-- Redeem PRINCIPAL e às 11:00 a chave já estava desligada — alguém ligou e desligou, e não havia
-- como saber quem. A partir daqui toda mudança de private_mode fica registrada: quem (login),
-- quando, de que valor para que valor. Mudança feita pelo servidor (service_role) aparece sem login.

create table if not exists public.church_audit (
  id          bigint generated always as identity primary key,
  church_id   bigint not null references public.churches(id) on delete cascade,
  field       text   not null,
  old_value   text,
  new_value   text,
  changed_by  uuid,           -- auth.uid() de quem mudou (null = servidor / SQL direto)
  changed_by_email text,      -- cópia do e-mail no momento (o usuário pode ser apagado depois)
  changed_at  timestamptz not null default now()
);
create index if not exists church_audit_church_idx on public.church_audit (church_id, changed_at desc);

alter table public.church_audit enable row level security;
-- leitura: o admin da igreja vê o histórico da própria igreja; a plataforma vê todos.
-- ninguém escreve pela API: só o gatilho abaixo (security definer).
drop policy if exists church_audit_read on public.church_audit;
create policy church_audit_read on public.church_audit for select to authenticated
  using ((select private.is_church_admin(church_id)) or (select private.is_platform_admin()));

create or replace function private.audit_private_mode()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if new.private_mode is distinct from old.private_mode then
    insert into public.church_audit (church_id, field, old_value, new_value, changed_by, changed_by_email)
    values (new.id, 'private_mode', old.private_mode::text, new.private_mode::text, v_uid,
            (select u.email from auth.users u where u.id = v_uid));
  end if;
  return new;
end $$;
drop trigger if exists churches_audit_private_mode on public.churches;
create trigger churches_audit_private_mode after update of private_mode on public.churches
  for each row execute function private.audit_private_mode();

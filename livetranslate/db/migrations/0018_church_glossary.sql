-- 0018 — Glossário da igreja (16/12/2026)
-- Nomes e termos que a tradução ao vivo precisa acertar (pastor, igreja, bairro, ministério, "célula").
-- Teste de 16/12 com o modelo live-translate: sem glossário saiu "Redim Community Church" e "cell group";
-- com a lista na instrução da sessão saiu "Redeem Community Church" e "small group" — também na
-- transcrição original (base do PDF).
--
-- Formato: [{ "term": "Marcus Livoni", "note": "nome do pastor" }, ...]  (note é opcional)
-- Quem edita: o admin da igreja (a RLS de update em churches já cobre). Quem lê para traduzir: a API,
-- com a service_role (db-admin.js). NÃO entra no church_public: tem nome de membro.

alter table public.churches
  add column if not exists glossary jsonb not null default '[]'::jsonb;

alter table public.churches drop constraint if exists churches_glossary_shape;
alter table public.churches add constraint churches_glossary_shape check (
  jsonb_typeof(glossary) = 'array'
  and jsonb_array_length(glossary) <= 100
  and length(glossary::text) <= 20000
);

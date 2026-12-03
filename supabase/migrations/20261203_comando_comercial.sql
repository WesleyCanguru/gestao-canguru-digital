-- Comando Comercial dentro da Bolsa (aba Comercial > Comando Comercial).
-- Já aplicada no Supabase em 03/12/2026. Arquivo de registro.
-- Desfazer: 20261203_comando_comercial_DESFAZER.sql

-- Fila de primeiras mensagens (uma linha por contato; item = JSON com nome, telefone, mensagem etc.)
create table if not exists public.comercial_fila (
  agency_id  integer     not null,
  k          text        not null,
  item       jsonb       not null,
  ordem      integer     not null default 0,
  created_at timestamptz not null default now(),
  primary key (agency_id, k)
);

-- Estado do Comando: marcas de enviado (fila), tarefas feitas (checks), caixa do dia (placar),
-- roteiros, plano do dia e meta (config).
create table if not exists public.comercial_kv (
  agency_id  integer     not null,
  collection text        not null,
  doc_id     text        not null,
  data       jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (agency_id, collection, doc_id)
);

alter table public.comercial_fila enable row level security;
alter table public.comercial_kv   enable row level security;

drop policy if exists staff_all on public.comercial_fila;
create policy staff_all on public.comercial_fila for all
  using (agency_id = any (app.staff_agencies())) with check (agency_id = any (app.staff_agencies()));

drop policy if exists staff_all on public.comercial_kv;
create policy staff_all on public.comercial_kv for all
  using (agency_id = any (app.staff_agencies())) with check (agency_id = any (app.staff_agencies()));

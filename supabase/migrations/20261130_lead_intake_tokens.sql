-- Chaves de entrada de leads por robô (ex.: Codex da Sarah cadastrando leads da Kanoa).
-- Cada chave vale para UM quadro de CRM. Guardamos só o hash (sha256 em hex); a chave em si nunca fica no banco.
-- Só a Edge Function prospect-intake (service_role) lê esta tabela: RLS ligado e nenhuma regra para anon/authenticated.
create table if not exists public.lead_intake_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  agency_id integer not null references public.agencies(id),
  crm_id uuid not null references public.agency_crms(id) on delete cascade,
  label text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table public.lead_intake_tokens enable row level security;
revoke all on public.lead_intake_tokens from anon, authenticated;

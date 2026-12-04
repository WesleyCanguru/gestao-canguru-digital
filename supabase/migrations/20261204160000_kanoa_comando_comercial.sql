alter table public.lead_intake_tokens
  add column if not exists agency_wide boolean not null default false;

update public.lead_intake_tokens
set agency_wide = true
where agency_id = 2 and label = 'Codex Sarah' and revoked_at is null
  and crm_id = 'c4a6a205-0000-4000-8000-0000000000f2';

create or replace function public.kanoa_comando_email(
  p_crm_id uuid, p_lead_id uuid, p_action text, p_payload jsonb
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  lead public.agency_leads%rowtype;
  stages jsonb;
  initial_stage text;
  sent_stage text;
  address text;
  subject text;
  body text;
  provider_id text;
  thread_id text;
  log_step integer;
  stage_history integer;
  cadence jsonb;
  sent_at timestamptz;
  draft jsonb;
begin
  select kanban_stages into stages from public.agency_crms
    where id = p_crm_id and agency_id = 2;
  if not found then return 'not_found'; end if;

  select * into lead from public.agency_leads
    where id = p_lead_id and crm_id = p_crm_id and agency_id = 2 for update;
  if not found then return 'not_found'; end if;

  initial_stage := stages->0->>'name';
  sent_stage := stages->1->>'name';
  if nullif(initial_stage, '') is null or nullif(sent_stage, '') is null
    or initial_stage = sent_stage
    or stages->1->>'id' in ('fechado', 'perdido') then return 'invalid_crm'; end if;

  if coalesce(lead.form_data->>'email_bounce', '') not in ('', 'false', '0') then return 'email_bounced'; end if;

  if p_action = 'draft' then
    if lead.stage is distinct from initial_stage then return 'stage_changed'; end if;
    address := btrim(coalesce(p_payload->>'email', ''));
    subject := btrim(coalesce(p_payload->>'subject', ''));
    body := btrim(coalesce(p_payload->>'body', ''));
    if length(address) > 254 or address !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$'
      or length(subject) not between 1 and 250 or subject ~ '[[:cntrl:]]'
      or length(body) not between 1 and 12000 then return 'invalid_draft'; end if;
    draft := jsonb_build_object('email', address, 'subject', subject, 'body', body);
    update public.agency_leads
      set form_data = coalesce(form_data, '{}'::jsonb) || jsonb_build_object('email', address, 'comando_email', draft)
      where id = lead.id;
    return 'saved';
  end if;

  if p_action not in ('sent', 'followup') or p_action is null then return 'invalid_action'; end if;
  provider_id := nullif(btrim(coalesce(p_payload->>'message_id', '')), '');
  thread_id := nullif(btrim(coalesce(p_payload->>'thread_id', '')), '');
  if length(provider_id) > 512 or length(thread_id) > 512 then return 'invalid_receipt'; end if;

  if p_action = 'followup' then
    if provider_id is null or (p_payload->>'step') is null or (p_payload->>'step') !~ '^[0-5]$' then return 'invalid_receipt'; end if;
    if exists (select 1 from public.agency_lead_followups
      where lead_id = lead.id and note = 'Comando Comercial · ' || provider_id) then return 'already_recorded'; end if;
    if lead.stage is distinct from sent_stage or lead.stage is distinct from (p_payload->>'stage')
      or lead.stage_entered_at is distinct from (p_payload->>'stage_entered_at')::timestamptz
      or lead.form_data->>'prospeccao_canal_enviado' is distinct from 'email' then return 'stage_changed'; end if;
    log_step := (p_payload->>'step')::integer;
    cadence := coalesce(stages->1->'email_followup', stages->1->'followup');
    if coalesce(cadence->'days'->>log_step, '') = ''
      or coalesce(cadence->'templates'->>log_step, '') = '' then return 'invalid_step'; end if;
    select count(*) into stage_history from public.agency_lead_followups
      where lead_id = lead.id and stage = lead.stage
        and created_at >= lead.stage_entered_at - interval '1 minute';
    if stage_history <> log_step then return 'step_changed'; end if;
    insert into public.agency_lead_followups (agency_id, crm_id, lead_id, stage, step, outcome, note)
      values (2, p_crm_id, lead.id, lead.stage, log_step, 'feito', 'Comando Comercial · ' || provider_id);
    return 'recorded';
  end if;

  if lead.form_data->>'comando_email_sent_at' is not null then
    if provider_id is null or lead.form_data->>'comando_email_message_id' = provider_id then
      return 'already_recorded';
    end if;
    return 'stage_changed';
  end if;
  if lead.stage is distinct from initial_stage then return 'stage_changed'; end if;
  draft := lead.form_data->'comando_email';
  if coalesce(draft->>'email', '') = '' or coalesce(draft->>'subject', '') = ''
    or coalesce(draft->>'body', '') = '' then return 'invalid_draft'; end if;
  if p_payload->>'email' is distinct from draft->>'email'
    or p_payload->>'subject' is distinct from draft->>'subject' then return 'draft_changed'; end if;

  sent_at := statement_timestamp();
  update public.agency_leads
    set stage = sent_stage, stage_entered_at = sent_at, updated_at = sent_at, next_stage_at = null,
      form_data = coalesce(form_data, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
        'email', draft->>'email', 'canal', 'E-mail', 'prospeccao_canal_enviado', 'email',
        'email_enviado_em', to_char(sent_at at time zone 'Europe/Paris', 'YYYY-MM-DD'),
        'email_thread', thread_id, 'comando_email_sent_at', sent_at,
        'comando_email_message_id', provider_id
      ))
    where id = lead.id;
  return 'recorded';
end;
$$;

revoke all on function public.kanoa_comando_email(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.kanoa_comando_email(uuid, uuid, text, jsonb) to authenticated, service_role;

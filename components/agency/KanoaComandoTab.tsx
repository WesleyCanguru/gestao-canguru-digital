import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, Copy, RefreshCw } from 'lucide-react';
import { computeFollowUp, renderFollowUpTemplate } from '../../lib/followups';
import { supabase } from '../../lib/supabase';
import type { AgencyCRM, AgencyLead } from '../../types';
import type { FollowUpDue, FollowUpRecord } from '../../lib/followups';

export const KANOA_AGENCY_ID = 2;

type Draft = { email: string; subject: string; body: string };
type Board = Pick<AgencyCRM, 'id' | 'name' | 'kanban_stages'>;
type Lead = Pick<AgencyLead, 'id' | 'name' | 'stage' | 'stage_entered_at' | 'created_at' | 'form_data'>;
const secondary = 'rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-50';
const primary = 'rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50';
const card = 'rounded-2xl border border-slate-200 bg-white p-4';
const copyFields = [
  ['email', 'Para', 'Copiar e-mail'],
  ['subject', 'Assunto', 'Copiar assunto'],
  ['body', 'Texto', 'Copiar texto'],
] as const;

async function copyEmailBody(text: string) {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard.write) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const container = document.createElement('div');
  for (const [index, line] of text.split('\n').entries()) {
    if (index > 0) container.append(document.createElement('br'));
    for (const part of line.split(/(https?:\/\/[^\s<>()]+)/g)) {
      if (/^https?:\/\//.test(part)) {
        const link = document.createElement('a');
        link.href = part;
        link.textContent = part;
        container.append(link);
      } else {
        container.append(part);
      }
    }
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({
      'text/plain': new Blob([text], { type: 'text/plain' }),
      'text/html': new Blob([container.outerHTML], { type: 'text/html' }),
    })]);
  } catch {
    await navigator.clipboard.writeText(text);
  }
}

function getDraft(lead: Lead): Draft | null {
  const draft = lead.form_data?.comando_email;
  return draft && typeof draft.email === 'string' && typeof draft.subject === 'string' &&
    typeof draft.body === 'string' && draft.email && draft.subject && draft.body ? draft : null;
}

async function allRows<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await read(from, from + 499);
    if (error || !data) throw error || new Error('Dados indisponíveis');
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

function LeadEmail({ lead, crmId, onSaved }: { lead: Lead; crmId: string; onSaved: () => void }) {
  const draft = getDraft(lead);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [copied, setCopied] = useState<keyof Draft>();
  const [fields, setFields] = useState<Draft>(() => draft || {
    email: String(lead.form_data?.email || ''), subject: '', body: '',
  });

  async function write(action: 'draft' | 'sent', payload: Partial<Draft>) {
    setBusy(true);
    setFeedback('');
    try {
      const { data, error } = await supabase.rpc('kanoa_comando_email', {
        p_crm_id: crmId, p_lead_id: lead.id, p_action: action, p_payload: payload,
      });
      if (error || !['saved', 'recorded', 'already_recorded'].includes(data)) {
        setFeedback(data === 'invalid_draft' ? 'Confira o e-mail, o assunto e o texto.'
          : 'A Bolsa não confirmou a alteração. Atualize a fila e confira o lead no CRM.');
        return;
      }
      if (action === 'draft') setOpen(false);
      onSaved();
    } catch {
      setFeedback('Não foi possível confirmar a alteração. Atualize a fila antes de repetir.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className={card}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold text-slate-900">{lead.name}</h3>
          <p className="break-words text-xs text-slate-500">{draft?.email || fields.email || 'E-mail a preencher'}</p>
        </div>
        <button type="button" className="shrink-0 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
          aria-expanded={open} aria-label={`Ver mensagem de ${lead.name}`} aria-controls={`email-${lead.id}`}
          onClick={() => setOpen(value => !value)}>
          <ChevronDown size={18} className={open ? 'rotate-180 transition-transform' : 'transition-transform'} aria-hidden="true" />
        </button>
      </div>
      <div id={`email-${lead.id}`} hidden={!open} className="mt-4 space-y-3">
        {!draft ? (
          <form className="grid gap-3" onSubmit={event => {
            event.preventDefault();
            void write('draft', fields);
          }}>
            <label className="grid gap-1 text-sm">Para
              <input className="rounded-lg border p-2" required type="email" maxLength={254} value={fields.email}
                onChange={event => setFields({ ...fields, email: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">Assunto
              <input className="rounded-lg border p-2" required maxLength={250} value={fields.subject}
                onChange={event => setFields({ ...fields, subject: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">Texto
              <textarea className="rounded-lg border p-2" required rows={7} maxLength={12000} value={fields.body}
                onChange={event => setFields({ ...fields, body: event.target.value })} />
            </label>
            <div className="flex gap-2">
              <button className={primary} disabled={busy}>Salvar rascunho</button>
            </div>
          </form>
        ) : copyFields.map(([field, label, copyLabel]) => (
              <div key={field} className="rounded-lg bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-600">{label}</span>
                  <button type="button" className={secondary} onClick={async () => {
                    try {
                      if (field === 'body') await copyEmailBody(draft.body);
                      else await navigator.clipboard.writeText(draft[field]);
                      setCopied(field);
                    } catch { setFeedback('Selecione o conteúdo para copiar.'); }
                  }}>
                    <Copy className="mr-1 inline h-3 w-3" aria-hidden="true" />
                    {copied === field ? 'Copiado' : copyLabel}
                  </button>
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-900">{draft[field]}</p>
              </div>
            ))}
      </div>
      {draft && <button className={`mt-3 ${primary}`} disabled={busy} onClick={() => void write('sent', {
        email: draft.email, subject: draft.subject,
      })}>Enviado</button>}
      {feedback && <p role="status" className="mt-2 text-sm text-slate-600">{feedback}</p>}
    </article>
  );
}

function BoardQueue({ crm }: { crm: Board }) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [history, setHistory] = useState<FollowUpRecord[]>([]);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openFollowups, setOpenFollowups] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState('');
  const refresh = () => setVersion(v => v + 1);

  useEffect(() => {
    const onFocus = () => setVersion(v => v + 1);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  useEffect(() => {
    let current = true;
    const scopedLeads = (from: number, to: number) => supabase.from('agency_leads')
      .select('id,name,stage,stage_entered_at,created_at,form_data')
      .eq('agency_id', KANOA_AGENCY_ID).eq('crm_id', crm.id).order('created_at').order('id').range(from, to);
    const scopedHistory = (from: number, to: number) => supabase.from('agency_lead_followups')
      .select('lead_id,stage,step,outcome,created_at')
      .eq('agency_id', KANOA_AGENCY_ID).eq('crm_id', crm.id).order('id').range(from, to);
    Promise.all([allRows<Lead>(scopedLeads), allRows<FollowUpRecord>(scopedHistory)])
      .then(([nextLeads, nextHistory]) => {
        if (!current) return;
        setLeads(nextLeads);
        setHistory(nextHistory);
        setError('');
      })
      .catch(() => { if (current) setError('Não foi possível carregar a fila.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [crm.id, version]);

  const firstStage = crm.kanban_stages?.[0]?.name;
  const sentStage = crm.kanban_stages?.[1]?.name;
  const initial = leads.filter(lead => lead.stage === firstStage && !lead.form_data?.comando_email_sent_at && !lead.form_data?.email_bounce);
  const rank = (lead: Lead) => typeof lead.form_data?.comando_ordem === 'number' ? lead.form_data.comando_ordem : Infinity;
  const ready = initial.filter(getDraft).sort((a, b) => rank(a) - rank(b));
  const unprepared = initial.filter(lead => !getDraft(lead));
  const next = useMemo(() => leads.flatMap(lead => {
    if (lead.stage !== sentStage || lead.form_data?.prospeccao_canal_enviado !== 'email' || lead.form_data?.email_bounce || !getDraft(lead)) return [];
    const due = computeFollowUp(lead, crm.kanban_stages, history);
    return due && due.status !== 'proximo' && !due.isEnd && due.template ? [{ lead, due }] : [];
  }), [crm.kanban_stages, history, leads, sentStage]);

  async function markFollowup(lead: Lead, due: FollowUpDue) {
    setBusy(lead.id);
    try {
      const { data, error } = await supabase.rpc('kanoa_comando_email', {
        p_crm_id: crm.id, p_lead_id: lead.id, p_action: 'followup',
        p_payload: { message_id: `manual:${lead.stage_entered_at}:${due.step}`, step: due.step,
          stage: lead.stage, stage_entered_at: lead.stage_entered_at },
      });
      setFeedback(!error && ['recorded', 'already_recorded'].includes(data)
        ? 'Follow-up registrado no CRM.' : 'A Bolsa não confirmou o follow-up. Confira o histórico no CRM.');
      refresh();
    } catch {
      setFeedback('Não foi possível confirmar o follow-up. Confira o histórico antes de repetir.');
    } finally { setBusy(''); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <a className={secondary} href={`?tab=prospeccao&crm=${encodeURIComponent(crm.id)}`}>
          Abrir CRM <ArrowUpRight className="inline h-4 w-4" aria-hidden="true" />
        </a>
        <button className={secondary} onClick={refresh}>
          <RefreshCw className="mr-1 inline h-4 w-4" aria-hidden="true" /> Atualizar fila
        </button>
      </div>
      {loading ? <p role="status">Carregando fila…</p> : error ? <p role="alert">{error}</p> : (
        <>
          {(!firstStage || !sentStage) && <p role="alert">Configure no CRM as etapas de entrada e de primeiro contato enviado.</p>}
          <section aria-label="Primeiro contato" className="space-y-2">
            <h2 className="font-semibold">Primeiro contato · {ready.length} prontos</h2>
            <p className="text-sm text-slate-600">Copie os campos, envie pela caixa da Kanoa e clique em Enviado para avançar o lead.</p>
            {ready.length === 0 && <p className="text-sm text-slate-600">Nenhum rascunho pronto neste quadro.</p>}
            {ready.map(lead => <LeadEmail key={lead.id} lead={lead} crmId={crm.id} onSaved={refresh} />)}
            {unprepared.length > 0 && <details className={card}>
              <summary className="cursor-pointer text-sm font-semibold">{unprepared.length} aguardando rascunho</summary>
              <div className="mt-3 space-y-2">
                {unprepared.map(lead => <LeadEmail key={lead.id} lead={lead} crmId={crm.id} onSaved={refresh} />)}
              </div>
            </details>}
          </section>
          <section aria-label="Follow-ups" className={card}>
            <button type="button" className="text-left font-semibold" aria-expanded={openFollowups} onClick={() => setOpenFollowups(v => !v)}>
              Follow-ups de e-mail · {next.length} pendentes {openFollowups ? '▴' : '▾'}
            </button>
            <p className="mt-1 text-sm text-slate-600">Use a conversa original. O CRM reúne a cadência dos demais canais e dos contatos anteriores.</p>
            {openFollowups && next.map(({ lead, due }) => {
              const body = renderFollowUpTemplate(due.template, lead, new Date(), due);
              return <details key={lead.id} className={`mt-3 ${card}`}>
                <summary className="cursor-pointer text-sm font-semibold">{lead.name} · {due.label}</summary>
                <p className="my-3 whitespace-pre-wrap break-words text-sm">{body}</p>
                <div className="flex flex-wrap gap-2">
                  <button className={secondary} onClick={async () => {
                    try { await navigator.clipboard.writeText(body); setFeedback('Texto copiado.'); }
                    catch { setFeedback('Selecione o texto para copiar.'); }
                  }}>Copiar texto</button>
                  <button className={primary} disabled={busy === lead.id} onClick={() => void markFollowup(lead, due)}>Enviado</button>
                </div>
              </details>;
            })}
            <p role="status" className="mt-2 text-sm text-slate-600">{feedback}</p>
          </section>
        </>
      )}
    </div>
  );
}

export function KanoaComandoTab() {
  const [boards, setBoards] = useState<Board[]>([]);
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get('crm') || '');
  const [status, setStatus] = useState('Carregando quadros…');

  useEffect(() => {
    let current = true;
    allRows<Board>((from, to) => supabase.from('agency_crms').select('id,name,kanban_stages')
      .eq('agency_id', KANOA_AGENCY_ID).order('position').order('id').range(from, to))
      .then(crms => {
        if (!current) return;
        setBoards(crms);
        setStatus(crms.length ? '' : 'Crie um CRM em Prospecção para começar.');
      })
      .catch(() => { if (current) setStatus('Não foi possível carregar os CRMs.'); });
    return () => { current = false; };
  }, []);

  const crm = boards.find(board => board.id === selected) || boards[0];
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-slate-900">Comando Comercial</h1>
      {status && <p role="status">{status}</p>}
      <nav aria-label="Quadros de prospecção" className="flex flex-wrap gap-2">
        {boards.map(board => (
          <button key={board.id} className={crm?.id === board.id ? primary : secondary}
            aria-pressed={crm?.id === board.id} onClick={() => setSelected(board.id)}>{board.name}</button>
        ))}
      </nav>
      {crm && <BoardQueue key={crm.id} crm={crm} />}
    </div>
  );
}

// prospect-intake: entrada de leads por robô (ex.: o Codex da Sarah cadastrando leads da Kanoa no quadro "Prospecção França").
// (Não confundir com lead-intake, que recebe os formulários dos sites: Joey, isca de advogados, Carioca.)
// Sem login da Bolsa: autentica pela chave no header x-intake-token (só o hash fica em lead_intake_tokens).
// Chaves por quadro continuam restritas a crm_id. Chaves agency_wide podem escolher um quadro da própria agência.
//
// GET  -> mostra o quadro, as etapas e os campos aceitos (para o robô conferir).
// POST {"leads":[{ "name": "...", "telefone": "...", "email": "...", "instagram": "...", ... }]}  (até 100 por vez)
//   -> cria cada lead na primeira etapa. Pula duplicado (mesmo telefone, e-mail, Instagram, site ou nome no quadro).
//   Resposta: { created: [{name,id}], skipped: [{name, reason}], errors: [{index, error}] }
// POST {"followups":[{ "stage": "Primeiro contato enviado", "labels": [...], "templates": [...], "days": [3,7] }]}
//   -> troca as mensagens de follow-up de uma etapa do quadro (o resto da etapa fica igual). Devolve a versão anterior.
//   Variáveis: {empresa} (nome do lead), {tratamento} (form_data.tratamento ou nome do lead), {nota}. Sem {saudacao}
//   (ela sai em português). Não vale para Fechado / Perdido.
import { computeFollowUp, renderFollowUpTemplate } from "../_shared/followups-core.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-intake-token",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b, null, 2), { status: s, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

const sha256 = async (s: string) => {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
};
const str = (v: unknown, n = 500) => (v == null ? "" : String(v).trim().slice(0, n));

// Mesmo critério do app (lib/followups.ts): francês 0X XX XX XX XX -> 33..., brasileiro sem DDI -> 55...
const phoneKey = (raw: unknown) => {
  const t = String(raw ?? "").trim();
  const d = t.replace(/\D/g, "");
  if (t.startsWith("+")) return d;
  if (d.startsWith("00")) return d.slice(2);
  if (d.length === 10 && d.startsWith("0")) return "33" + d.slice(1);
  if (d.length === 10 || d.length === 11) return "55" + d;
  return d;
};
const igKey = (v: unknown) => str(v).toLowerCase().replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/^@/, "").split(/[/?#]/)[0];
const siteKey = (v: unknown) => str(v).toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
const nameKey = (v: unknown) => str(v).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");

// Campos aceitos -> chave no form_data do quadro.
const FIELD_ALIASES: Record<string, string> = {
  telefone: "whatsapp", phone: "whatsapp", whatsapp: "whatsapp", tel: "whatsapp",
  email: "email", "e-mail": "email",
  instagram: "instagram", facebook: "facebook", site: "site", website: "site",
  diretorio: "diretorio", directory: "diretorio", annuaire: "diretorio",
  segmento: "segmento", segment: "segmento", cidade: "cidade", city: "cidade", ville: "cidade",
  origem: "origem", source: "origem", gancho: "gancho", hook: "gancho", canal: "canal",
};

// Troca só labels/templates/days/end_lose_after do followup de cada etapa pedida. Tudo validado; se algo falhar, nada é gravado.
async function updateFollowups(db: any, crm: any, items: any[], tokenId: string) {
  if (!items.length || items.length > 20) return json({ error: "send 1 to 20 items in followups" }, 400);
  const stages = structuredClone(crm.kanban_stages || []) as any[];
  const previous: Record<string, unknown> = {};
  const problems: string[] = [];
  for (const [i, it] of items.entries()) {
    const ref = str(it?.stage, 80);
    const st = stages.find((s) => s.name === ref || s.id === ref);
    if (!st) { problems.push(`#${i}: etapa "${ref}" não existe`); continue; }
    if (["fechado", "perdido"].includes(st.id)) { problems.push(`#${i}: etapa "${st.name}" não tem follow-up`); continue; }
    const templates = Array.isArray(it.templates) ? it.templates.map((t: unknown) => String(t ?? "").trim()) : [];
    const labels = Array.isArray(it.labels) ? it.labels.map((t: unknown) => str(t, 80)) : [];
    const isDate = st.followup?.mode === "date";
    if (!templates.length || templates.length > 6 || templates.some((t: string) => !t || t.length > 1500)) { problems.push(`#${i}: templates precisa de 1 a 6 textos (até 1500 caracteres)`); continue; }
    if (templates.some((t: string) => t.includes("{saudacao}"))) { problems.push(`#${i}: não use {saudacao} (sai em português); escreva a saudação no texto`); continue; }
    if (isDate && templates.length !== 1) { problems.push(`#${i}: "${st.name}" é por data marcada: só 1 template`); continue; }
    let days: number[] | undefined = st.followup?.days;
    if (!isDate) {
      days = Array.isArray(it.days) ? it.days.map(Number) : st.followup?.days;
      if (!Array.isArray(days) || days.length !== templates.length || days.some((d) => !Number.isInteger(d) || d < 0 || d > 60) || days.some((d, k) => k > 0 && d <= days![k - 1])) {
        problems.push(`#${i}: days precisa ter um número de dias úteis (0 a 60, crescente) para cada template`); continue;
      }
    }
    if (labels.length && labels.length !== templates.length) { problems.push(`#${i}: labels precisa ter o mesmo tamanho de templates`); continue; }
    let endLose = st.followup?.end_lose_after ?? null;
    if (it.end_lose_after !== undefined) {
      endLose = it.end_lose_after === null ? null : Number(it.end_lose_after);
      if (endLose !== null && (!Number.isInteger(endLose) || endLose < 0 || endLose > 30)) { problems.push(`#${i}: end_lose_after de 0 a 30 ou null`); continue; }
    }
    previous[st.name] = st.followup ?? null;
    st.followup = {
      ...(st.followup || {}),
      ...(isDate ? {} : { days }),
      labels: labels.length ? labels : templates.map((_: string, k: number) => `Follow-up ${k + 1}`),
      templates,
      ...(isDate ? {} : { end_lose_after: endLose }),
    };
  }
  if (problems.length) return json({ error: "nada foi gravado", problems }, 400);
  const { error } = await db.from("agency_crms").update({ kanban_stages: stages }).eq("id", crm.id);
  if (error) return json({ error: error.message }, 500);
  await db.from("lead_intake_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", tokenId);
  return json({ crm: crm.name, updated: Object.keys(previous), previous, followups: Object.fromEntries(stages.filter((s) => s.followup).map((s) => [s.name, s.followup])) });
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const validEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function readDraft(raw: any) {
  const email = typeof raw?.email === "string" ? raw.email.trim() : "";
  const subject = typeof raw?.subject === "string" ? raw.subject.trim() : "";
  const body = typeof raw?.body === "string" ? raw.body.trim() : "";
  if (!validEmail.test(email) || email.length > 254 || !subject || subject.length > 250 ||
      /[\x00-\x1f\x7f]/.test(subject) || !body || body.length > 12000) return null;
  return { email, subject, body };
}

async function listQueue(db: any, crm: any) {
  const [initial, sent] = crm.kanban_stages || [];
  if (!initial?.name || !sent?.name) return json({ error: "CRM needs two stages" }, 409);
  const ready: any[] = [];
  const unprepared: any[] = [];
  const followups: any[] = [];
  const columns = "id,name,stage,stage_entered_at,created_at,form_data";
  const parisDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());
  const today = new Date(parisDay + "T12:00:00Z");
  const stages = [initial.name, sent.name];
  for (let offset = 0; ; offset += 200) {
    const { data: leads, error } = await db.from("agency_leads").select(columns)
      .eq("agency_id", crm.agency_id).eq("crm_id", crm.id).in("stage", stages)
      .order("created_at").order("id").range(offset, offset + 199);
    if (error) return json({ error: "queue unavailable" }, 500);
    const sentIds = leads.filter((lead: any) => lead.stage === sent.name &&
      lead.form_data?.prospeccao_canal_enviado === "email" && !lead.form_data?.email_bounce)
      .map((lead: any) => lead.id);
    const history = [];
    if (sentIds.length) {
      for (let from = 0; ; from += 500) {
        const { data, error: historyError } = await db.from("agency_lead_followups")
          .select("lead_id,stage,step,outcome,created_at").eq("agency_id", crm.agency_id)
          .eq("crm_id", crm.id).in("lead_id", sentIds).order("id").range(from, from + 499);
        if (historyError) return json({ error: "follow-up history unavailable" }, 500);
        history.push(...data);
        if (data.length < 500) break;
      }
    }
    const eligible = new Set(sentIds);
    for (const lead of leads) {
      const fields = lead.form_data || {};
      const draft = readDraft(fields.comando_email);
      if (fields.email_bounce) continue;
      if (lead.stage === initial.name && !fields.comando_email_sent_at) {
        if (draft) ready.push({ lead_id: lead.id, name: lead.name, ...draft });
        else unprepared.push({ lead_id: lead.id, name: lead.name, email: fields.email || null, site: fields.site || null,
          cidade: fields.cidade || null, gancho: fields.gancho || null, segmento: fields.segmento || null });
      }
      if (!draft || !eligible.has(lead.id)) continue;
      const due = computeFollowUp(lead, crm.kanban_stages, history, today);
      if (due && due.status !== "proximo" && !due.isEnd && due.template) {
        followups.push({
          lead_id: lead.id, name: lead.name, email: draft.email, subject: draft.subject,
          body: renderFollowUpTemplate(due.template, lead, today), step: due.step,
          stage: lead.stage, stage_entered_at: lead.stage_entered_at, thread_id: fields.email_thread || null,
        });
      }
    }
    if (leads.length < 200) break;
  }
  return json({ crm: crm.name, crm_id: crm.id, ready, unprepared, followups });
}

async function writeQueue(db: any, crm: any, action: string, raw: any) {
  if (!uuid.test(raw?.lead_id || "")) return json({ error: "valid lead_id required" }, 400);
  const payload = action === "draft" ? readDraft(raw) : {
    email: raw.email, subject: raw.subject, message_id: raw.message_id, thread_id: raw.thread_id,
    step: raw.step, stage: raw.stage, stage_entered_at: raw.stage_entered_at,
  };
  if (!payload) return json({ error: "valid email, subject and body required" }, 400);
  if (action !== "draft" && (typeof raw.message_id !== "string" || !raw.message_id.trim() ||
      raw.message_id.length > 512 || (raw.thread_id !== undefined &&
      (typeof raw.thread_id !== "string" || raw.thread_id.length > 512)))) {
    return json({ error: "provider message_id required" }, 400);
  }
  if (action === "followup" && (typeof raw.stage !== "string" || typeof raw.stage_entered_at !== "string" ||
      !Number.isFinite(Date.parse(raw.stage_entered_at)) || !Number.isInteger(raw.step) || raw.step < 0 || raw.step > 5)) {
    return json({ error: "stage, stage_entered_at and step from queue required" }, 400);
  }
  const { data, error } = await db.rpc("kanoa_comando_email", {
    p_crm_id: crm.id, p_lead_id: raw.lead_id, p_action: action, p_payload: payload,
  });
  if (error) return json({ error: "queue write failed" }, 500);
  if (!["saved", "recorded", "already_recorded"].includes(data)) {
    return json({ error: data }, data === "not_found" ? 404 : 409);
  }
  return json({ crm_id: crm.id, lead_id: raw.lead_id, result: data });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const token = req.headers.get("x-intake-token")?.trim() || "";
  if (token.length < 32) return json({ error: "missing or invalid x-intake-token" }, 401);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: tk } = await db.from("lead_intake_tokens").select("id, agency_id, crm_id, label, revoked_at, agency_wide").eq("token_hash", await sha256(token)).maybeSingle();
  if (!tk || tk.revoked_at) return json({ error: "invalid token" }, 401);

  const url = new URL(req.url);
  const requestedCRM = url.searchParams.get("crm_id");
  const isKanoa = tk.agency_id === 2;
  if (requestedCRM && (!uuid.test(requestedCRM) ||
      (requestedCRM !== tk.crm_id && !(isKanoa && tk.agency_wide)))) {
    return json({ error: "crm not found" }, 404);
  }
  if (req.method === "GET" && url.searchParams.get("view") === "crms" && isKanoa && tk.agency_wide) {
    const { data, error } = await db.from("agency_crms").select("id,name,kanban_stages")
      .eq("agency_id", tk.agency_id).order("position").order("id");
    if (error) return json({ error: "CRM list unavailable" }, 500);
    return json({ crms: data.map((c: any) => ({
      id: c.id, name: c.name, first_stage: c.kanban_stages?.[0]?.name,
      sent_stage: c.kanban_stages?.[1]?.name,
    })) });
  }
  const { data: crm } = await db.from("agency_crms").select("id, name, agency_id, kanban_stages, form_fields")
    .eq("agency_id", tk.agency_id).eq("id", requestedCRM || tk.crm_id).maybeSingle();
  if (!crm) return json({ error: "crm not found" }, 404);
  if (req.method === "GET" && url.searchParams.get("view") === "queue" && isKanoa) return listQueue(db, crm);
  const stages = (crm.kanban_stages || []) as { id: string; name: string }[];
  const firstStage = stages[0]?.name || "A Contatar";
  const fieldKeys = new Set(((crm.form_fields || []) as { key: string }[]).map((f) => f.key));
  const canalOptions = (((crm.form_fields || []) as any[]).find((f) => f.key === "canal")?.options || []) as string[];

  if (req.method === "GET") {
    return json({
      crm: crm.name, crm_id: crm.id, first_stage: firstStage, stages: stages.map((s) => s.name),
      followups: Object.fromEntries((crm.kanban_stages as any[]).filter((s) => s.followup).map((s) => [s.name, s.followup])),
      fields: { name: "nome da empresa (obrigatório)", ...Object.fromEntries(((crm.form_fields || []) as any[]).map((f) => [f.key, f.label])), notas: "observações livres" },
      canal_options: canalOptions,
      aliases: FIELD_ALIASES,
      ...(isKanoa ? { comando_email: { fields: ["email", "subject", "body"], queue: "?view=queue", crm_selection: "?crm_id=<id>" } } : {}),
    });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
  if (isKanoa) {
    if (body?.draft) return writeQueue(db, crm, "draft", body.draft);
    if (body?.sent) return writeQueue(db, crm, "sent", body.sent);
    if (body?.followup_sent) return writeQueue(db, crm, "followup", body.followup_sent);
  }
  if (Array.isArray(body?.followups)) return updateFollowups(db, crm, body.followups, tk.id);
  const input = Array.isArray(body) ? body : Array.isArray(body?.leads) ? body.leads : body?.name ? [body] : null;
  if (!input || !input.length) return json({ error: "send {\"leads\": [ {\"name\": \"...\"} ]}" }, 400);
  if (input.length > 100) return json({ error: "max 100 leads per request" }, 400);

  // Chaves de duplicidade do que já está no quadro.
  const existing: any[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await db.from("agency_leads").select("name, form_data")
      .eq("agency_id", crm.agency_id).eq("crm_id", crm.id).order("id").range(start, start + 499);
    if (error) return json({ error: "could not check existing leads" }, 500);
    existing.push(...data);
    if (data.length < 500) break;
  }
  const seen = new Set<string>();
  const addKeys = (name: unknown, fd: Record<string, unknown>) => {
    const ks = [
      nameKey(name) && `n:${nameKey(name)}`,
      phoneKey(fd.whatsapp || fd.telefone).length >= 11 && `p:${phoneKey(fd.whatsapp || fd.telefone)}`,
      str(fd.email) && `e:${str(fd.email).toLowerCase()}`,
      igKey(fd.instagram) && `i:${igKey(fd.instagram)}`,
      siteKey(fd.site) && `s:${siteKey(fd.site)}`,
    ].filter(Boolean) as string[];
    return ks;
  };
  for (const l of existing || []) addKeys(l.name, (l.form_data || {}) as any).forEach((k) => seen.add(k));

  const created: { name: string; id: string }[] = [];
  const skipped: { name: string; reason: string }[] = [];
  const errors: { index: number; error: string }[] = [];

  for (let i = 0; i < input.length; i++) {
    const raw = input[i] || {};
    const name = str(raw.name || raw.nome || raw.empresa, 200);
    if (!name) { errors.push({ index: i, error: "name required" }); continue; }
    const fd: Record<string, unknown> = {};
    if (isKanoa && raw.comando_email !== undefined) {
      const draft = readDraft(raw.comando_email);
      if (!draft) { errors.push({ index: i, error: "comando_email requires valid email, subject and body" }); continue; }
      fd.comando_email = draft;
    }
    for (const [k, v] of Object.entries(raw)) {
      const key = FIELD_ALIASES[k.toLowerCase()];
      const val = str(v);
      if (key && val && (fieldKeys.has(key) || key === "whatsapp")) fd[key] = val;
    }
    if (fd.comando_email) fd.email = (fd.comando_email as NonNullable<ReturnType<typeof readDraft>>).email;
    const canal = str(fd.canal);
    if (canal && canalOptions.length && !canalOptions.includes(canal)) {
      const hit = canalOptions.find((o) => o.toLowerCase().startsWith(canal.toLowerCase().slice(0, 5)));
      if (hit) fd.canal = hit;
    }
    if (!fd.origem) fd.origem = `Codex (${tk.label})`;
    const keys = addKeys(name, fd);
    const dup = keys.find((k) => seen.has(k));
    if (dup) { skipped.push({ name, reason: `duplicado (${dup.split(":")[0] === "n" ? "nome" : dup.split(":")[0] === "p" ? "telefone" : dup.split(":")[0] === "e" ? "e-mail" : dup.split(":")[0] === "i" ? "instagram" : "site"})` }); continue; }

    const { data: ins, error } = await db.from("agency_leads").insert({
      crm_id: crm.id, agency_id: crm.agency_id, name, stage: firstStage, form_data: fd,
      notes: str(raw.notas || raw.notes, 4000) || null, kanban_position: 0, stage_entered_at: new Date().toISOString(),
    }).select("id").single();
    if (error || !ins) { errors.push({ index: i, error: error?.message || "insert failed" }); continue; }
    keys.forEach((k) => seen.add(k));
    created.push({ name, id: ins.id });
  }

  await db.from("lead_intake_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", tk.id);
  return json({ crm: crm.name, created, skipped, errors });
});

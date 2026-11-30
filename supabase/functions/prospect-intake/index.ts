// prospect-intake: entrada de leads por robô (ex.: o Codex da Sarah cadastrando leads da Kanoa no quadro "Prospecção França").
// (Não confundir com lead-intake, que recebe os formulários dos sites: Joey, isca de advogados, Carioca.)
// Sem login da Bolsa: autentica pela chave no header x-intake-token (só o hash fica em lead_intake_tokens).
// Cada chave só grava no quadro (crm_id) dela. Não lê nem mexe em nada além disso.
//
// GET  -> mostra o quadro, as etapas e os campos aceitos (para o robô conferir).
// POST {"leads":[{ "name": "...", "telefone": "...", "email": "...", "instagram": "...", ... }]}  (até 100 por vez)
//   -> cria cada lead na primeira etapa. Pula duplicado (mesmo telefone, e-mail, Instagram, site ou nome no quadro).
//   Resposta: { created: [{name,id}], skipped: [{name, reason}], errors: [{index, error}] }
// POST {"followups":[{ "stage": "Primeiro contato enviado", "labels": [...], "templates": [...], "days": [3,7] }]}
//   -> troca as mensagens de follow-up de uma etapa do quadro (o resto da etapa fica igual). Devolve a versão anterior.
//   Variáveis: {empresa} (nome do lead), {tratamento} (form_data.tratamento ou nome do lead), {nota}. Sem {saudacao}
//   (ela sai em português). Não vale para Fechado / Perdido.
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const token = req.headers.get("x-intake-token")?.trim() || "";
  if (token.length < 32) return json({ error: "missing or invalid x-intake-token" }, 401);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: tk } = await db.from("lead_intake_tokens").select("id, agency_id, crm_id, label, revoked_at").eq("token_hash", await sha256(token)).maybeSingle();
  if (!tk || tk.revoked_at) return json({ error: "invalid token" }, 401);

  const { data: crm } = await db.from("agency_crms").select("id, name, agency_id, kanban_stages, form_fields").eq("id", tk.crm_id).maybeSingle();
  if (!crm || crm.agency_id !== tk.agency_id) return json({ error: "crm not found" }, 404);
  const stages = (crm.kanban_stages || []) as { id: string; name: string }[];
  const firstStage = stages[0]?.name || "A Contatar";
  const fieldKeys = new Set(((crm.form_fields || []) as { key: string }[]).map((f) => f.key));
  const canalOptions = (((crm.form_fields || []) as any[]).find((f) => f.key === "canal")?.options || []) as string[];

  if (req.method === "GET") {
    return json({
      crm: crm.name, first_stage: firstStage, stages: stages.map((s) => s.name),
      followups: Object.fromEntries((crm.kanban_stages as any[]).filter((s) => s.followup).map((s) => [s.name, s.followup])),
      fields: { name: "nome da empresa (obrigatório)", ...Object.fromEntries(((crm.form_fields || []) as any[]).map((f) => [f.key, f.label])), notas: "observações livres" },
      canal_options: canalOptions,
      aliases: FIELD_ALIASES,
    });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
  if (Array.isArray(body?.followups)) return updateFollowups(db, crm, body.followups, tk.id);
  const input = Array.isArray(body) ? body : Array.isArray(body?.leads) ? body.leads : body?.name ? [body] : null;
  if (!input || !input.length) return json({ error: "send {\"leads\": [ {\"name\": \"...\"} ]}" }, 400);
  if (input.length > 100) return json({ error: "max 100 leads per request" }, 400);

  // Chaves de duplicidade do que já está no quadro.
  const { data: existing } = await db.from("agency_leads").select("name, form_data").eq("crm_id", crm.id);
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
    const fd: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      const key = FIELD_ALIASES[k.toLowerCase()];
      const val = str(v);
      if (key && val && (fieldKeys.has(key) || key === "whatsapp")) fd[key] = val;
    }
    if (fd.canal && canalOptions.length && !canalOptions.includes(fd.canal)) {
      const hit = canalOptions.find((o) => o.toLowerCase().startsWith(fd.canal.toLowerCase().slice(0, 5)));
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

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

// v12 (19/11/2026): Joey form (site v2) sends ad_budget (monthly ad budget range) -> form_data.verba_anuncios + Telegram.
// v11 (19/11/2026): Joey form sends sells_to (who the business sells to: consumers / businesses / both) -> form_data.vende_para + Telegram.
// v10 (18/11/2026): adds the Canguru lead magnet LP (Provimento 205, advogados) -> agency CRM "Isca Provimento 205 (advogados)" (agency 1).
// v9 (17/11/2026): adds the Joey Growth site (joeygrowth.com) -> agency CRM "Site joeygrowth.com" (agency 7)
// + Telegram alert. The nailspaavenda flow below is unchanged from v8.

// Each public landing page maps to one Bolsa client. Add new sites here.
const SITES: Record<string, { clientId: string; agencyId: number; origins: string[] }> = {
  nailspaavenda: {
    clientId: "ffaa2f6c-0452-429e-b202-5b6d991fd38e",
    agencyId: 1,
    origins: ["https://nailspaavenda.com.br", "https://www.nailspaavenda.com.br"],
  },
};

// Agency's own sites -> agency_crms / agency_leads (the agency's own pipeline, not a client's CRM).
const AGENCY_SITES: Record<string, { agencyId: number; crmId: string; label: string; origins: string[]; previewRe?: RegExp }> = {
  "canguru-uk": {
    agencyId: 1,
    crmId: "c4a6a205-0000-4000-8000-0000000000e4",
    label: "Canguru · Reino Unido",
    origins: [
      "https://cangurudigitalgroup.com",
      "https://www.cangurudigitalgroup.com",
      "https://site-canguru-digital-ingl-1g0dlzo68-wesleys-projects-38b0d2c5.vercel.app",
    ],
  },
  joeygrowth: {
    agencyId: 7,
    crmId: "a7e0c0de-0000-4000-8000-000000000007",
    label: "Joey Growth",
    origins: ["https://joeygrowth.com", "https://www.joeygrowth.com"],
    previewRe: /^https:\/\/joeygrowth(-[a-z0-9-]+)?\.vercel\.app$/,
  },
  advogados: {
    agencyId: 1,
    crmId: "c4a6a205-0000-4000-8000-000000000001",
    label: "Canguru · Isca Provimento 205",
    origins: ["https://advogados.cangurudigital.com.br"],
    previewRe: /^https:\/\/canguru-advogados(-[a-z0-9-]+)?\.vercel\.app$/,
  },
};

const ALL_ORIGINS = [
  ...Object.values(SITES).flatMap((s) => s.origins),
  ...Object.values(AGENCY_SITES).flatMap((s) => s.origins),
];
const originAllowed = (origin: string | null) =>
  !!origin && (ALL_ORIGINS.includes(origin) || Object.values(AGENCY_SITES).some((s) => s.previewRe?.test(origin)));

function cors(origin: string | null) {
  const allow = originAllowed(origin) ? origin! : ALL_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  };
}

const clean = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function sourceFrom(utm: Record<string, string>, ref: string) {
  const s = (utm.utm_source || "").toLowerCase();
  if (utm.fbclid || /facebook|instagram|^fb$|^ig$|meta/.test(s)) return "Meta Ads";
  if (utm.gclid || utm.gbraid || utm.wbraid || /google/.test(s)) return "Google Ads";
  if (utm.ttclid || /tiktok/.test(s)) return "TikTok Ads";
  if (utm.li_fat_id || /linkedin/.test(s)) return "LinkedIn";
  if (s) return s;
  if (/google\./.test(ref)) return "Google orgânico";
  if (/bing\.|duckduckgo|chatgpt|perplexity/.test(ref)) return "Busca / IA";
  if (/instagram|facebook/.test(ref)) return "Redes sociais";
  return "Direto";
}

// Bolsa only accepts 'alto' | 'baixo'. Capital from R$ 250 mil up = alto.
function potentialFrom(capital: string): string | null {
  if (!capital) return null;
  if (/250 mil a R\$ 350|350 mil|500 mil/.test(capital)) return "alto";
  return "baixo";
}

function readUtm(body: Record<string, unknown>) {
  const utmIn = (body.utm && typeof body.utm === "object") ? body.utm as Record<string, unknown> : {};
  const utm: Record<string, string> = {};
  for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "gbraid", "wbraid", "fbclid", "ttclid", "li_fat_id", "referrer", "landing", "entry_url"]) {
    const v = clean(utmIn[k], 500); if (v) utm[k === "entry_url" ? "landing" : k] = v;
  }
  return utm;
}

async function telegram(text: string) {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN"), chat = Deno.env.get("TELEGRAM_CHAT_ID");
  if (!token || !chat) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    });
  } catch (e) { console.error("telegram", e); }
}

async function handleAgencySite(
  body: Record<string, unknown>, site: typeof AGENCY_SITES[string], headers: Record<string, string>, requirePhone = true,
) {
  if (clean(body.hp)) return new Response(JSON.stringify({ ok: true }), { status: 200, headers }); // honeypot

  const name = clean(body.name, 120);
  const email = clean(body.email, 160);
  const phone = clean(body.phone, 30).replace(/[^0-9+]/g, "");
  const company = clean(body.company, 160);
  if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || (requirePhone && phone.replace(/\D/g, "").length < 10) || !company) {
    return new Response(JSON.stringify({ ok: false, error: "fields" }), { status: 422, headers });
  }
  if (!requirePhone && !clean(body.message, 2000)) {
    return new Response(JSON.stringify({ ok: false, error: "fields" }), { status: 422, headers });
  }
  const utm = readUtm(body);
  const source = sourceFrom(utm, utm.referrer || "");
  const form = {
    empresa: company,
    tipo_negocio: clean(body.business_type, 80),
    vende_para: clean(body.sells_to, 40),
    verba_anuncios: clean(body.ad_budget, 40),
    email, telefone: phone,
    cidade: clean(body.city, 120),
    site: clean(body.site_url, 300),
    mensagem: clean(body.message, 2000),
    sms_consent: body.sms_consent === true ? "sim" : "não",
    origem: source,
    utm,
    event_id: clean(body.event_id, 60),
    consent_text_version: "2026-11-17",
    submitted_at: new Date().toISOString(),
  };

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Same email in the last 10 minutes = double submit.
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: dup } = await supabase.from("agency_leads").select("id")
    .eq("crm_id", site.crmId).eq("form_data->>email", email).gte("created_at", since).limit(1);
  if (dup && dup.length) return new Response(JSON.stringify({ ok: true, duplicate: true }), { status: 200, headers });

  const { error } = await supabase.from("agency_leads").insert({
    crm_id: site.crmId, agency_id: site.agencyId, name: `${name} · ${company}`,
    stage: "Novo (site)", form_data: form, notes: form.mensagem || null,
  });
  if (error) { console.error(error); return new Response(JSON.stringify({ ok: false, error: "db" }), { status: 500, headers }); }

  if (site !== AGENCY_SITES["canguru-uk"]) await telegram(
    `🦘 ${site.label} · novo lead do site\n${name} · ${company}\n${form.tipo_negocio}${form.vende_para ? " · vende para: " + form.vende_para : ""}${form.cidade ? " · " + form.cidade : ""}${form.verba_anuncios ? "\nVerba: " + form.verba_anuncios : ""}\n` +
    `${phone ? `📞 ${phone} · ` : ""}✉️ ${email}\nOrigem: ${source} · SMS: ${form.sms_consent}` +
    (form.mensagem ? `\n“${form.mensagem.slice(0, 300)}”` : ""),
  );
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = { ...cors(origin), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return new Response(JSON.stringify({ ok: false }), { status: 405, headers });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return new Response(JSON.stringify({ ok: false, error: "json" }), { status: 400, headers }); }

  const siteKey = clean(body.site, 40);

  const agencySite = AGENCY_SITES[siteKey];
  if (agencySite) {
    const ok = !!origin && (agencySite.origins.includes(origin) || !!agencySite.previewRe?.test(origin));
    if (!ok) return new Response(JSON.stringify({ ok: false, error: "origin" }), { status: 403, headers });
    return handleAgencySite(body, agencySite, headers, siteKey !== "canguru-uk");
  }

  // ---- v8 flow (client landing pages -> client_leads), unchanged ----
  const site = SITES[siteKey];
  if (!site || !origin || !site.origins.includes(origin)) {
    return new Response(JSON.stringify({ ok: false, error: "origin" }), { status: 403, headers });
  }
  if (clean(body.website)) return new Response(JSON.stringify({ ok: true }), { status: 200, headers });

  const nome = clean(body.nome, 120);
  const whatsapp = clean(body.whatsapp, 30).replace(/[^0-9+]/g, "");
  if (nome.length < 2 || whatsapp.replace(/\D/g, "").length < 10) {
    return new Response(JSON.stringify({ ok: false, error: "campos" }), { status: 422, headers });
  }

  const utm = readUtm(body);

  // Keys match client_lead_configs.lead_fields for this client.
  const f = {
    perfil: clean(body.perfil), ja_tem_negocio: clean(body.jaPossuiNegocio), experiencia: clean(body.experienciaSetor),
    operar_investir: clean(body.operar), capital: clean(body.capital), prazo: clean(body.quando), mensagem: clean(body.mensagem, 1500),
  };
  const email = clean(body.email, 160);
  const cidade = clean(body.cidade, 120);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: dup } = await supabase.from("client_leads").select("id").eq("client_id", site.clientId).eq("phone", whatsapp).gte("created_at", since).limit(1);
  if (dup && dup.length) return new Response(JSON.stringify({ ok: true, duplicate: true }), { status: 200, headers });

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const { error } = await supabase.from("client_leads").insert({
    client_id: site.clientId, agency_id: site.agencyId, lead_date: today,
    lead_name: nome, phone: whatsapp, email: email || null, city: cidade || null,
    origin: "Site", source: sourceFrom(utm, utm.referrer || ""), potential: potentialFrom(f.capital),
    kanban_stage: "Novo Lead", notes: null, form_data: f, utm,
  });
  if (error) { console.error(error); return new Response(JSON.stringify({ ok: false, error: "db" }), { status: 500, headers }); }
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
});

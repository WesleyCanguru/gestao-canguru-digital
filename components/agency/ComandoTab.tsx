import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard, Send, MessageSquareText, Trophy, Copy, Check, Search, Undo2, ChevronDown,
  Clock, Flame, Wallet, ListTodo, ArrowRight, RefreshCw, ExternalLink,
} from 'lucide-react';
import { supabase, useAuth } from '../../lib/supabase';
import { KANOA_AGENCY_ID, KanoaComandoTab } from './KanoaComandoTab';
import { computeFollowUp, FollowUpDue, renderFollowUpTemplate, followUpChannels } from '../../lib/followups';

/**
 * Comercial > Comando Comercial.
 * Dados: comercial_fila (mensagens prontas por lead), comercial_kv (enviados, tarefas, placar, roteiros, plano),
 * agency_leads e agency_lead_followups dos quadros de prospecção. Tudo com o login da Bolsa (RLS staff_all).
 */

export const COMANDO_AGENCIES = [1, KANOA_AGENCY_ID];
const CRM_ADV = 'c4a6a205-0000-4000-8000-0000000000a5';
const CRM_EU = 'c4a6a205-0000-4000-8000-0000000000e1';
const CRM_UK = 'c4a6a205-0000-4000-8000-0000000000e4'; // Reino Unido (nativos)
const CRM_CD = 'b1880b07-be62-453b-b5e7-5d77b877dbc8'; // CRM Condomínio
const CRM_UK_BR = 'c4a6a205-0000-4000-8000-0000000000e2';
const CRM_IE_BR = 'c4a6a205-0000-4000-8000-0000000000e3';
const CRM_IE = 'c4a6a205-0000-4000-8000-0000000000e5';
const CRMS = [CRM_ADV, CRM_EU, CRM_UK, CRM_CD, CRM_UK_BR, CRM_IE_BR, CRM_IE];
const LIMITE_UK = 20;
const LIMITE_WHATSAPP_BR = 10;
const CONVERSA = ['Em Conversa', 'Pediu e-mail', 'Repassado ao decisor', 'Reunião Marcada', 'Diagnóstico Vendido', 'Proposta Enviada'];
const ABORDADOS = ['Mensagem Enviada', 'Retomar depois', 'Fechado', 'Sem Interesse / Perdido', ...CONVERSA];

const FRENTES = {
  br: { nome: 'Advocacia · WhatsApp', canal: 'WhatsApp manual · follow-ups no CRM', crm: CRM_ADV, email: false },
  br_direct: { nome: 'Advocacia · Direct', canal: 'Instagram · envio manual', crm: CRM_ADV, email: false },
  br_email: { nome: 'Advocacia · e-mail', canal: 'Português pelo contato@cangurudigital.com.br', crm: CRM_ADV, email: true },
  cd: { nome: 'Condomínio', canal: 'WhatsApp manual · textos para direct ou e-mail quando não há número', crm: CRM_CD, email: false },
  eu: { nome: 'Portugal · Direct', canal: 'Instagram · envio manual', crm: CRM_EU, email: false },
  eu_email: { nome: 'Portugal · E-mail', canal: 'Gmail Canguru BR · envio sob pedido', crm: CRM_EU, email: true },
  uk_br: { nome: 'Reino Unido · brasileiros', canal: 'Português pelo contato@cangurudigital.com.br', crm: CRM_UK_BR, email: true },
  uk: { nome: 'Reino Unido · empresas locais', canal: 'Inglês pelo Zoho · cangurudigitalgroup.com', crm: CRM_UK, email: true },
  ie_br: { nome: 'Irlanda · brasileiros', canal: 'Português pelo contato@cangurudigital.com.br', crm: CRM_IE_BR, email: true },
  ie: { nome: 'Irlanda · empresas locais', canal: 'Inglês pelo Zoho · cangurudigitalgroup.com', crm: CRM_IE, email: true },
} as const;
type Mercado = keyof typeof FRENTES;
type Item = { k: string; n: string; m: string; g?: string; p: string; b?: string; t?: string; eu?: number; uk?: number; cd?: number; em?: string; s?: string; lid?: string; sal?: string; r?: number; o?: number; mercado?: Mercado; ig?: string; instagram?: string; instagram_url?: string };
const MERCADOS = Object.keys(FRENTES) as Mercado[];
const mk = (o: Item): Mercado => {
  const m = o?.mercado as string | undefined;
  if (m && Object.prototype.hasOwnProperty.call(FRENTES, m)) return m as Mercado;
  if (m === 'pt') return 'eu';
  return o?.uk ? 'uk' : o?.eu ? 'eu' : o?.cd ? 'cd' : 'br';
};
const isDirect = (market: Mercado) => market === 'br_direct' || market === 'eu';
const crmHref = (id: string) => `?tab=prospeccao&crm=${id}`;
const cleanIg = (v: unknown): string => {
  const raw = String(v ?? '').trim();
  if (!raw) return '';
  const cleaned = raw
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '')
    .replace(/^@+/, '')
    .split(/[/?#\s]/)[0]
    .trim();
  return /^[a-zA-Z0-9._]{2,30}$/.test(cleaned) ? cleaned : '';
};
const normText = (s: unknown) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const isToContactStageName = (stage?: string): boolean => {
  const name = normText(stage);
  if (!name) return true;
  return (
    /\ba\s*contatar\b/.test(name) ||
    /\bpara\s*contatar\b/.test(name) ||
    /\bsem\s*contato\b/.test(name) ||
    /\bna\s*fila\b/.test(name) ||
    /\baguardando\s*contato\b/.test(name) ||
    /\bem\s*preparacao\b/.test(name) ||
    /\bnovo\s*\(?\s*site\s*\)?/.test(name) ||
    /\bleads?\s*(do\s*)?site\b/.test(name) ||
    /^novos?(\s+(leads?|contatos?))?$/.test(name)
  );
};
type Kv = Record<string, any>;
type Aba = 'painel' | 'fila' | 'followups' | 'roteiros' | 'placar';

const parisDay = (d: Date | string = new Date()) => {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(d)); } catch { return String(d).slice(0, 10); }
};
const greet = (tz: string) => {
  let h = 12;
  try { h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(new Date())); } catch { /* */ }
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
};
const mensagem = (o: Item) => {
  const market = mk(o);
  const body = o.b || '';
  if (FRENTES[market].email || /^Olá(?:[,.!]|\s)/i.test(body)) return body;
  if (market === 'eu') return greet('Europe/Lisbon') + (o.sal ? ', ' : '! ') + body;
  return greet('America/Sao_Paulo') + ', ' + body;
};
const brl = (n: number) => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR');
const dm = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const ORD: Record<string, number> = { 'sem-tag': 0, 'sem-whatsapp': 1, pergunta: 2, 'nao-anuncia': 3 };
const TAG: Record<string, string> = { 'sem-tag': 'anuncia · sem tag', 'sem-whatsapp': 'anuncia · sem WhatsApp', pergunta: 'anuncia', 'nao-anuncia': 'não anuncia', europa: 'Portugal' };

const card = 'bg-white rounded-2xl border border-gray-200/80 shadow-sm';
const label = 'text-[11px] uppercase tracking-wider font-semibold text-gray-500';

export const ComandoTab: React.FC<{ onOpenCRM?: () => void }> = (props) => {
  const { agencyId } = useAuth();
  if (agencyId === KANOA_AGENCY_ID) return <KanoaComandoTab />;
  return agencyId === 1 ? <CanguruComandoTab {...props} /> : null;
};

const CanguruComandoTab: React.FC<{ onOpenCRM?: () => void }> = ({ onOpenCRM }) => {
  const { agencyId } = useAuth();
  const [aba, setAba] = useState<Aba>('painel');
  const [modoFila, setModoFila] = useState<Mercado | 'env'>('cd');
  const abrirFila = (mercado: Mercado) => { setModoFila(mercado); setAba('fila'); };
  const [fila, setFila] = useState<Item[]>([]);
  const [kv, setKv] = useState<Record<string, Kv>>({});
  const [leads, setLeads] = useState<any[]>([]);
  const [crms, setCrms] = useState<any[]>([]);
  const [hist, setHist] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Record<string, string>>({});
  const hoje = parisDay();

  const carregar = useCallback(async () => {
    if (!agencyId) return;
    const [f, k, l, c, h] = await Promise.all([
      supabase.from('comercial_fila').select('item').eq('agency_id', agencyId).order('ordem'),
      supabase.from('comercial_kv').select('collection,doc_id,data').eq('agency_id', agencyId).limit(5000),
      supabase.from('agency_leads').select('id,crm_id,name,stage,stage_entered_at,updated_at,created_at,form_data').in('crm_id', CRMS).limit(5000),
      supabase.from('agency_crms').select('id,name,kanban_stages').in('id', CRMS).order('position', { ascending: true }).order('created_at', { ascending: true }),
      supabase.from('agency_lead_followups').select('crm_id,lead_id,stage,step,outcome,created_at').in('crm_id', CRMS).limit(10000),
    ]);
    const e = f.error || k.error || l.error || c.error || h.error;
    if (e) { setErro('Não consegui carregar o Comando agora. Tente de novo em instantes.'); setCarregando(false); return; }
    setFila((f.data || []).map((r: any) => r?.item).filter((x: any) => x && typeof x === 'object'));
    const m: Record<string, Kv> = {};
    (k.data || []).forEach((r: any) => { (m[r.collection] = m[r.collection] || {})[r.doc_id] = r.data; });
    setKv(m); setLeads(l.data || []); setCrms(c.data || []); setHist(h.data || []);
    setErro(null); setCarregando(false);
  }, [agencyId]);
  useEffect(() => { carregar(); }, [carregar]);

  const kvSet = async (col: string, id: string, data: any | null) => {
    const q = data === null
      ? supabase.from('comercial_kv').delete().eq('agency_id', agencyId).eq('collection', col).eq('doc_id', id)
      : supabase.from('comercial_kv').upsert({ agency_id: agencyId, collection: col, doc_id: id, data, updated_at: new Date().toISOString() });
    const { error } = await q;
    if (error) {
      setAviso(a => ({ ...a, _: 'Não foi possível salvar. Tente novamente.' }));
      return false;
    }
    setKv(prev => {
      const docs = { ...prev[col] };
      if (data === null) delete docs[id];
      else docs[id] = data;
      return { ...prev, [col]: docs };
    });
    setAviso(a => ({ ...a, _: '' }));
    return true;
  };

  const registrarFollowUp = async (lead: any, due: FollowUpDue, outcome: 'feito' | 'pulado' = 'feito') => {
    if (!agencyId) return;
    const row = {
      agency_id: agencyId,
      crm_id: lead.crm_id,
      lead_id: lead.id,
      stage: due.stageName,
      step: due.step,
      outcome,
      note: null,
    };
    const { data, error } = await supabase.from('agency_lead_followups').insert(row).select().single();
    if (error) {
      setAviso(a => ({ ...a, _: 'Não foi possível registrar o follow-up. Tente novamente.' }));
      return;
    }
    if (data) setHist(prev => [...prev, data]);
    setAviso(a => ({ ...a, _: outcome === 'feito' ? `Follow-up registrado para ${lead.name}.` : `Passo pulado para ${lead.name}.` }));
  };

  const enviados = kv.fila || {};
  const marcar = async (o: Item, forceDesfazer?: boolean) => {
    const desfazer = forceDesfazer ?? !!enviados[o.k];
    const destino = desfazer ? 'A Contatar' : 'Mensagem Enviada';
    const origem = desfazer ? 'Mensagem Enviada' : 'A Contatar';
    const mercado = mk(o);
    const telefone = '+' + String(o.p).replace(/\D/g, '');
    const vinculada = supabase.from('agency_leads').select('id,stage,form_data,updated_at').eq('crm_id', FRENTES[mercado].crm).eq('agency_id', agencyId);
    if (!o.lid && mercado !== 'eu') {
      setAviso(a => ({ ...a, [o.k]: 'Lead sem vínculo no CRM. Abra o quadro para conferir.' }));
      return;
    }
    const { data: lead, error: erroLead } = await (o.lid
      ? vinculada.eq('id', o.lid)
      : vinculada.eq('form_data->>whatsapp', telefone)).maybeSingle();
    if (erroLead || !lead) {
      setAviso(a => ({ ...a, [o.k]: 'Não foi possível confirmar o vínculo com o CRM.' }));
      return;
    }
    if (lead.stage !== origem && lead.stage !== destino) {
      setAviso(a => ({ ...a, [o.k]: 'O lead está em outra etapa do CRM. Atualize o Comando.' }));
      return;
    }
    const at = new Date().toISOString();
    const formData = { ...(lead.form_data || {}) };
    if (desfazer) {
      delete formData.prospeccao_canal_enviado;
    } else {
      const instagram = isDirect(mercado) || (mercado === 'cd' && !o.p && !!n.igOf(o));
      formData.prospeccao_canal_enviado = FRENTES[mercado].email ? 'email' : instagram ? 'instagram' : 'whatsapp';
    }
    if (lead.stage === origem) {
      const { data, error } = await supabase.from('agency_leads')
        .update({ stage: destino, stage_entered_at: at, updated_at: at, form_data: formData })
        .eq('id', lead.id).eq('agency_id', agencyId).eq('stage', origem).eq('updated_at', lead.updated_at).select('id').maybeSingle();
      if (error || !data) {
        setAviso(a => ({ ...a, [o.k]: 'Não foi possível atualizar o CRM. Tente novamente.' }));
        return;
      }
    }
    if (await kvSet('fila', o.k, desfazer ? null : { at, nome: o.n })) {
      setLeads(ls => ls.map(l => l.id === lead.id && l.stage !== destino ? { ...l, stage: destino, stage_entered_at: at, form_data: formData } : l));
      setAviso(a => ({ ...a, [o.k]: '', _: desfazer ? 'Lead voltou para A Contatar.' : 'Lead em Mensagem Enviada.' }));
    } else {
      setAviso(a => ({ ...a, [o.k]: 'CRM atualizado. Clique novamente para salvar o registro da fila.' }));
    }
  };

  // ---------- números ----------
  const n = useMemo(() => {
    const leadsById = new Map(leads.map(l => [l.id, l]));
    const leadsByCrm = new Map<string, { byPhone: Map<string, any>; byEmail: Map<string, any>; byName: Map<string, any> }>();
    CRMS.forEach(crmId => leadsByCrm.set(crmId, { byPhone: new Map(), byEmail: new Map(), byName: new Map() }));
    leads.forEach(l => {
      const bucket = leadsByCrm.get(l.crm_id);
      if (!bucket) return;
      const fd = l.form_data || {};
      [fd.whatsapp, fd.telefone, fd.phone, fd.celular].forEach(val => {
        const digits = String(val ?? '').replace(/\D/g, '');
        if (digits.length >= 8 && !bucket.byPhone.has(digits)) bucket.byPhone.set(digits, l);
      });
      const em = String(fd.email ?? '').trim().toLowerCase();
      if (em && !bucket.byEmail.has(em)) bucket.byEmail.set(em, l);
      const nm = normText(l.name);
      if (nm && !bucket.byName.has(nm)) bucket.byName.set(nm, l);
    });
    const leadsPortugal = new Map(leads.filter(l => l.crm_id === CRM_EU && l.form_data?.whatsapp)
      .map(l => [String(l.form_data.whatsapp).replace(/\D/g, ''), l]));
    const leadOf = (o: Item) => {
      const m = mk(o);
      if (o.lid && leadsById.has(o.lid)) return leadsById.get(o.lid);
      if (m === 'eu') {
        const lp = leadsPortugal.get(String(o.p || '').replace(/\D/g, ''));
        if (lp) return lp;
      }
      const bucket = leadsByCrm.get(FRENTES[m].crm);
      const tel = String(o.p || '').replace(/\D/g, '');
      const em = String(o.em || '').trim().toLowerCase();
      return (tel.length >= 8 ? bucket?.byPhone.get(tel) : undefined)
        || (em ? bucket?.byEmail.get(em) : undefined)
        || bucket?.byName.get(normText(o.n));
    };
    const isSentItem = (o: Item) => {
      if (enviados[o.k]) return true;
      const lead = leadOf(o);
      if (!lead?.stage || isToContactStageName(lead.stage)) return false;
      const market = mk(o);
      const channel = lead.form_data?.prospeccao_canal_enviado;
      if (isDirect(market)) return channel === 'instagram';
      if (market === 'eu_email') return channel === 'email' || !!lead.form_data?.email_enviado_em;
      if (market === 'br') return !channel || channel === 'whatsapp';
      return true;
    };
    const sentAtOf = (o: Item): string | null => {
      if (enviados[o.k]?.at) return String(enviados[o.k].at);
      const lead = leadOf(o);
      if (lead && isSentItem(o)) {
        return lead.stage_entered_at || lead.updated_at || lead.created_at || null;
      }
      return null;
    };
    const stageOf = (o: Item): string | undefined => {
      const st = leadOf(o)?.stage;
      return st ? String(st) : undefined;
    };
    const igOf = (o: Item): string => {
      const direct = cleanIg(o.ig || o.instagram || o.instagram_url);
      if (direct) return direct;
      const lead = leadOf(o);
      const fd = lead?.form_data || {};
      const fromLead = cleanIg(fd.instagram || fd.instagram_url || fd.ig || fd.insta);
      if (fromLead) return fromLead;
      const metaMatch = String(o.m || '').match(/(?:^|\s)@([a-zA-Z0-9._]{2,30})(?=[\s·,;]|$)/);
      return metaMatch ? metaMatch[1] : '';
    };
    const pend = (m: Mercado) => fila.filter(o => {
      if (mk(o) !== m || enviados[o.k]) return false;
      const lead = leadOf(o);
      if (isDirect(m) || m === 'eu_email') {
        if (lead?.crm_id !== FRENTES[m].crm || lead.stage !== 'A Contatar' || !o.b) return false;
        if (m === 'br_direct') return !!igOf(o);
        const fd = lead.form_data || {};
        const address = String(fd.email || '').trim().toLowerCase();
        const eligibleEmail = !fd.email_bounce && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address);
        if (m === 'eu_email') return eligibleEmail && address === o.em?.trim().toLowerCase() && !!o.s && !fd.email_thread;
        return !eligibleEmail && !!igOf(o);
      }
      return !lead?.stage || isToContactStageName(lead.stage);
    });
    const porCrm = (crm: string) => {
      const c: Record<string, number> = {};
      leads.filter(l => l.crm_id === crm).forEach(l => { c[l.stage] = (c[l.stage] || 0) + 1; });
      return c;
    };
    const pendM = Object.fromEntries(MERCADOS.map(m => [m, pend(m)])) as Record<Mercado, Item[]>;
    const statsM = Object.fromEntries(MERCADOS.map(m => {
      const itensFrente = fila.filter(o => mk(o) === m);
      const matchedIds = new Set<string>();
      itensFrente.forEach(o => { const l = leadOf(o); if (l?.id) matchedIds.add(l.id); });
      const sentItems = itensFrente.filter(isSentItem);
      let contatados = sentItems.length;
      let hojeCount = sentItems.filter(o => {
        const at = sentAtOf(o);
        return !!at && parisDay(at) === hoje;
      }).length;
      // Para frentes 1:1 com um único CRM, somar leads movidos direto no CRM fora da fila carregada
      if (m !== 'br' && m !== 'br_email' && m !== 'eu_email' && !isDirect(m)) {
        const crmId = FRENTES[m].crm;
        leads.forEach(l => {
          if (l.crm_id !== crmId || matchedIds.has(l.id)) return;
          if (!isToContactStageName(l.stage)) {
            contatados++;
            const at = l.stage_entered_at || l.updated_at || l.created_at;
            if (at && parisDay(at) === hoje) hojeCount++;
          }
        });
      }
      const pendCount = pendM[m].length;
      const crmPend = (porCrm(FRENTES[m].crm)['A Contatar'] || 0);
      return [m, {
        pend: pendCount,
        crmPend,
        contatados,
        hoje: hojeCount,
        total: pendCount + contatados,
      }];
    })) as Record<Mercado, { pend: number; crmPend: number; contatados: number; hoje: number; total: number }>;
    const hojeM = Object.fromEntries(MERCADOS.map(m => [m, statsM[m].hoje])) as Record<Mercado, number>;
    const enviadosFila = fila
      .filter(isSentItem)
      .sort((a, b) => String(sentAtOf(b) || '').localeCompare(String(sentAtOf(a) || '')));
    const fu = { hoje: 0, atrasado: 0 };
    const today = new Date();
    leads.forEach(l => {
      const crm = crms.find(c => c.id === l.crm_id);
      const due = crm ? computeFollowUp(l, crm.kanban_stages || [], hist, today) : null;
      if (due && (due.status === 'hoje' || due.status === 'atrasado')) fu[due.status]++;
    });
    const placar = kv.placar || {};
    const caixaTotal = Object.values(placar).reduce((s: number, p: any) => s + (Number(p?.caixa) || 0), 0);
    const pendTotal = MERCADOS.reduce((sum, m) => sum + pendM[m].length, 0);
    const hojeTotal = MERCADOS.reduce((sum, m) => sum + hojeM[m], 0);
    const contatadosTotal = MERCADOS.reduce((sum, m) => sum + statsM[m].contatados, 0);
    return { pendM, hojeM, statsM, enviadosFila, stageOf, sentAtOf, pendTotal, hojeTotal, contatadosTotal, porCrm, igOf, pendBR: pendM.br, pendEU: pendM.eu, pendUK: pendM.uk, hojeBR: hojeM.br, hojeEU: hojeM.eu, hojeUK: hojeM.uk, adv: porCrm(CRM_ADV), cd: porCrm(CRM_CD), eu: porCrm(CRM_EU), uk: porCrm(CRM_UK), pendCD: pendM.cd, hojeCD: hojeM.cd, fu, caixaTotal, caixaHoje: Number(placar[hoje]?.caixa) || 0 };
  }, [fila, enviados, leads, crms, hist, kv.placar, hoje]);

  const meta = { valor: Number(kv.config?.meta?.valor) || 20000, ate: kv.config?.meta?.ate || '2026-12-11' };

  if (carregando) return <div className="p-10 text-center text-sm text-gray-500">Carregando o Comando...</div>;
  if (erro) return <div className={`${card} p-10 text-center text-sm text-gray-600`}>{erro}</div>;

  const fuPendentes = n.fu.hoje + n.fu.atrasado;
  const abas: { id: Aba; nome: string; icon: any; badge?: number; alert?: boolean }[] = [
    { id: 'painel', nome: 'Painel', icon: LayoutDashboard },
    { id: 'fila', nome: 'Fila', icon: Send, badge: n.pendTotal },
    { id: 'followups', nome: 'Follow-ups', icon: Clock, badge: fuPendentes, alert: n.fu.atrasado > 0 },
    { id: 'roteiros', nome: 'Roteiros', icon: MessageSquareText },
    { id: 'placar', nome: 'Placar', icon: Trophy },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 tracking-tight">Comando Comercial</h2>
          <p className="text-sm text-gray-500 mt-1">Prospecção do dia: quem abordar, o que responder e quanto entrou.</p>
        </div>
        <button onClick={() => { setCarregando(true); carregar(); }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors">
          <RefreshCw size={14} /> Atualizar
        </button>
      </div>

      <nav className="flex gap-1 bg-white rounded-2xl border border-gray-200/80 shadow-sm p-1 w-fit max-w-full overflow-x-auto" aria-label="Seções do Comando">
        {abas.map(a => (
          <button key={a.id} onClick={() => setAba(a.id)} aria-current={aba === a.id ? 'page' : undefined}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${aba === a.id ? 'bg-[#0f1115] text-white' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'}`}>
            <a.icon size={15} /> {a.nome}
            {!!a.badge && (
              <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full tabular-nums leading-none ${
                aba === a.id
                  ? 'bg-white/20 text-white'
                  : a.alert
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-gray-100 text-gray-700'
              }`}>
                {a.badge}
              </span>
            )}
          </button>
        ))}
      </nav>

      {aviso._ && <p role="status" className="text-xs font-medium text-[#20364d] bg-gray-50 border border-gray-200/80 rounded-xl px-3.5 py-2 w-fit">{aviso._}</p>}

      {aba === 'painel' && <Painel n={n} fila={fila} enviados={enviados} kv={kv} hoje={hoje} meta={meta} leads={leads}
        marcar={marcar} aviso={aviso} kvSet={kvSet} abrirFila={abrirFila} abrirFollowUps={() => setAba('followups')} onOpenCRM={onOpenCRM} />}
      {aba === 'fila' && <Fila fila={fila} enviados={enviados} marcar={marcar} aviso={aviso} n={n} modo={modoFila} setModo={setModoFila} />}
      {aba === 'followups' && <FollowUpsTab leads={leads} crms={crms} hist={hist} hoje={hoje} onRecord={registrarFollowUp} onOpenCRM={onOpenCRM} />}
      {aba === 'roteiros' && <Roteiros kv={kv} />}
      {aba === 'placar' && <Placar kv={kv} kvSet={kvSet} hoje={hoje} meta={meta} n={n} enviados={enviados} hist={hist} />}
    </div>
  );
};

// ================= Painel =================
const Painel: React.FC<any> = ({ n, kv, hoje, meta, leads, marcar, aviso, kvSet, abrirFila, abrirFollowUps, onOpenCRM }) => {
  const [mercado, setMercado] = useState<Mercado>('br');
  const lista: Item[] = ordenar(n.pendM[mercado]);
  const prox = lista[0];
  const plano = kv.plano?.[hoje];
  const checks = kv.checks || {};
  const emConversa = leads.filter((l: any) => CONVERSA.includes(l.stage))
    .map((l: any) => ({ ...l, dias: Math.floor((Date.now() - new Date(l.stage_entered_at || l.created_at).getTime()) / 864e5) }))
    .sort((a: any, b: any) => b.dias - a.dias);
  const pct = Math.min(100, Math.round(n.caixaTotal * 100 / meta.valor));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi icon={Send} titulo="Registradas hoje no Comando" valor={`${n.hojeTotal}`} sub={`WhatsApp Brasil ${n.hojeBR + n.hojeCD}/${LIMITE_WHATSAPP_BR} · Zoho UK ${n.hojeUK}/${LIMITE_UK}`}
          alerta={n.hojeBR + n.hojeCD >= LIMITE_WHATSAPP_BR || n.hojeUK >= LIMITE_UK ? 'Limite diário atingido em um canal' : undefined} />
        <Kpi icon={ListTodo} titulo="Na fila" valor={`${n.pendTotal}`} sub={MERCADOS.map(m => `${FRENTES[m].nome} ${n.pendM[m].length}`).join(' · ')} />
        <Kpi icon={Clock} titulo="Follow-ups para hoje" valor={`${n.fu.hoje + n.fu.atrasado}`} sub={n.fu.atrasado ? `${n.fu.atrasado} atrasados` : 'nenhum atrasado'}
          alerta={n.fu.atrasado ? 'Tem follow-up atrasado' : undefined} acao={{ txt: 'Ver follow-ups', fn: abrirFollowUps }} />
        <Kpi icon={Wallet} titulo="Caixa" valor={brl(n.caixaTotal)} sub={`meta ${brl(meta.valor)} até ${dm(meta.ate)}`} barra={pct} />
      </div>

      <div className="grid lg:grid-cols-5 gap-6">
        <section className={`${card} p-6 lg:col-span-2`}>
          <p className={label}>Tarefas de hoje</p>
          {plano ? (
            <>
              <h3 className="text-base font-bold text-gray-900 mt-1 mb-3">{plano.t}</h3>
              <ul className="space-y-2">
                {(plano.items || []).map((it: any[]) => {
                  const feito = !!checks[it[0]];
                  return (
                    <li key={it[0]}>
                      <label className={`flex gap-3 items-start p-3 rounded-2xl cursor-pointer transition-colors ${feito ? 'bg-emerald-50' : 'bg-gray-50 hover:bg-gray-100'}`}>
                        <input type="checkbox" checked={feito} className="mt-1 w-4 h-4 accent-emerald-700"
                          onChange={() => kvSet('checks', it[0], feito ? null : { done: true, at: new Date().toISOString() })} />
                        <span className="min-w-0">
                          <span className={`block text-sm font-semibold ${feito ? 'line-through text-gray-500' : 'text-gray-900'}`}>{it[1]}</span>
                          <span className="text-xs text-gray-500">{[it[2] && `${it[2]} Paris`, it[3]].filter(Boolean).join(' · ')}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : <p className="text-sm text-gray-500 mt-2">Sem plano para hoje. Foque na fila e nos follow-ups.</p>}
        </section>

        <section className={`${card} p-6 lg:col-span-3`}>
          <div className="flex flex-col gap-3 mb-4">
            <div>
              <p className={label}>{FRENTES[mercado].email ? 'Próximo e-mail' : 'Próxima mensagem'}</p>
              <h3 className="text-lg font-bold text-gray-900 mt-1">{prox ? prox.n : 'Fila zerada'}</h3>
            </div>
            <Seg valor={mercado} set={setMercado} opcoes={MERCADOS.map(m => [m, `${FRENTES[m].nome} · ${n.pendM[m].length}`] as [string, string])} />
          </div>
          {prox ? <LeadCard key={prox.k} o={prox} ig={n.igOf(prox)} enviado={false} marcar={marcar} aviso={aviso[prox.k]} aberto /> :
            <p className="text-sm text-gray-500">Nenhuma mensagem pendente nesta frente.</p>}
          {lista.length > 1 && (
            <button onClick={() => abrirFila(mercado)} className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#20364d] hover:underline">
              Ver as outras {lista.length - 1} na fila <ArrowRight size={14} />
            </button>
          )}
        </section>
      </div>

      <section aria-labelledby="frentes-title">
        <h3 id="frentes-title" className="mb-3 text-lg font-bold text-gray-900 tracking-tight">Frentes de prospecção</h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {MERCADOS.map(m => {
            const frente = FRENTES[m];
            const pendentes = m === 'br' || m === 'br_email' || m === 'eu_email' || isDirect(m)
              ? n.pendM[m].length : n.porCrm(frente.crm)['A Contatar'] || 0;
            return (
              <article key={m} className={`${card} flex flex-col gap-3 p-4`}>
                <div>
                  <h4 className="font-bold text-gray-900">{frente.nome}</h4>
                  <p className="mt-1 text-sm text-gray-500">{frente.canal}</p>
                </div>
                <p className="text-sm font-semibold text-[#20364d] tabular-nums">
                  {pendentes} a contatar{n.hojeM[m] > 0 ? ` · ${n.hojeM[m]} hoje` : ''}
                </p>
                <div className="mt-auto flex flex-wrap items-center gap-3">
                  <button onClick={() => abrirFila(m)} className="rounded-xl bg-[#20364d] hover:bg-[#13284D] px-3.5 py-2 text-xs font-semibold text-white transition-colors">
                    {isDirect(m) ? 'Ver fila de direct' : `Abrir fila (${n.pendM[m].length})`}
                  </button>
                  <a href={crmHref(frente.crm)} className="text-xs font-semibold text-[#20364d] hover:underline">Abrir CRM</a>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="grid md:grid-cols-2 gap-6">
        <Funil titulo="Advocacia (Brasil)" c={n.adv} />
        <Funil titulo="Condomínio (Brasil)" c={n.cd} />
        <Funil titulo="Portugal (brasileiros)" c={n.eu} />
        <Funil titulo="Reino Unido (nativos)" c={n.uk} />
      </div>

      <section className={`${card} p-6`}>
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2"><Flame size={17} className="text-orange-600" /><p className={label}>Em conversa agora ({emConversa.length})</p></div>
          <div className="flex items-center gap-4">
            <button onClick={abrirFollowUps} className="text-xs font-semibold text-[#20364d] hover:underline">Ver no menu Follow-ups</button>
            {onOpenCRM && <button onClick={onOpenCRM} className="text-xs font-semibold text-gray-600 hover:text-gray-900 hover:underline">Abrir CRM</button>}
          </div>
        </div>
        {emConversa.length ? (
          <div className="divide-y divide-gray-100">
            {emConversa.slice(0, 12).map((l: any) => (
              <div key={l.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">{l.name}</p>
                  <p className="text-xs text-gray-500">{l.crm_id === CRM_ADV ? 'Advocacia' : Object.values(FRENTES).find(frente => frente.crm === l.crm_id)?.nome} · {l.stage}</p>
                </div>
                <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap ${l.dias >= 3 ? 'bg-amber-50 text-amber-800' : 'bg-gray-100 text-gray-600'}`}>
                  {l.dias === 0 ? 'hoje' : `há ${l.dias} ${l.dias === 1 ? 'dia' : 'dias'}`}
                </span>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-gray-500">Ninguém em conversa agora.</p>}
      </section>
    </div>
  );
};

const Kpi: React.FC<{ icon: any; titulo: string; valor: string; sub: string; alerta?: string; barra?: number; acao?: { txt: string; fn: () => void } }> =
  ({ icon: Icon, titulo, valor, sub, alerta, barra, acao }) => (
    <div className={`${card} p-4`}>
      <div className="flex items-center gap-2 text-gray-500"><Icon size={15} /><span className={label}>{titulo}</span></div>
      <p className="text-2xl font-bold tracking-tight text-gray-900 mt-2 tabular-nums">{valor}</p>
      <p className="text-xs text-gray-500 mt-1 leading-relaxed">{sub}</p>
      {barra != null && <div className="h-1.5 rounded-full bg-gray-100 mt-2.5 overflow-hidden"><div className="h-full bg-[#20364d] rounded-full" style={{ width: `${barra}%` }} /></div>}
      {alerta && <p className="text-xs font-semibold text-amber-700 mt-2">{alerta}</p>}
      {acao && <button onClick={acao.fn} className="text-xs font-semibold text-[#20364d] hover:underline mt-2">{acao.txt}</button>}
    </div>
  );

const Funil: React.FC<{ titulo: string; c: Record<string, number> }> = ({ titulo, c }) => {
  const soma = (ks: string[]) => ks.reduce((s, k) => s + (c[k] || 0), 0);
  const total = Object.values(c).reduce((s, v) => s + v, 0);
  const abord = soma(ABORDADOS);
  const conv = soma(CONVERSA) + (c['Fechado'] || 0) + (c['Retomar depois'] || 0);
  const linhas: [string, number][] = [
    ['A contatar', c['A Contatar'] || 0],
    ['Abordados', abord],
    ['Responderam', conv],
    ['Reunião ou proposta', soma(['Reunião Marcada', 'Diagnóstico Vendido', 'Proposta Enviada'])],
    ['Fechados', c['Fechado'] || 0],
  ];
  const max = Math.max(1, ...linhas.map(l => l[1]));
  return (
    <section className={`${card} p-6`}>
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <h3 className="text-base font-bold text-gray-900">{titulo}</h3>
        <span className="text-xs text-gray-500 tabular-nums">{total} leads · resposta {abord ? Math.round(conv * 100 / abord) : 0}%</span>
      </div>
      <div className="space-y-2.5">
        {linhas.map(([nome, v]) => (
          <div key={nome} className="grid grid-cols-[135px_1fr_40px] items-center gap-3 text-sm">
            <span className="text-gray-600">{nome}</span>
            <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden"><div className="h-full rounded-full bg-[#20364d]" style={{ width: `${v * 100 / max}%` }} /></div>
            <span className="font-bold text-gray-900 text-right tabular-nums">{v}</span>
          </div>
        ))}
      </div>
    </section>
  );
};

const Seg: React.FC<{ valor: string; set: (v: any) => void; opcoes: [string, string][] }> = ({ valor, set, opcoes }) => (
  <div className="flex flex-wrap gap-1 bg-gray-50 rounded-xl p-1 border border-gray-100" role="group">
    {opcoes.map(([v, t]) => (
      <button key={v} onClick={() => set(v)} aria-pressed={valor === v}
        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${valor === v ? 'bg-white shadow-sm text-gray-900' : 'text-gray-600 hover:text-gray-900'}`}>{t}</button>
    ))}
  </div>
);

const ordenar = (l: Item[]) => [...l].sort((a, b) => ((a.r || 1) - (b.r || 1)) || ((a.o || 0) - (b.o || 0)) || ((ORD[a.t || ''] || 0) - (ORD[b.t || ''] || 0)));

const LeadCard: React.FC<{ o: Item; ig?: string; crmStage?: string; enviado: boolean; marcar: (o: Item, forceDesfazer?: boolean) => void; aviso?: string; aberto?: boolean }> = ({ o, ig, crmStage, enviado, marcar, aviso, aberto }) => {
  const [open, setOpen] = useState(!!aberto);
  const [copiado, setCopiado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const temMsg = !!o.b;
  const market = mk(o);
  const email = FRENTES[market].email;
  const direct = isDirect(market);
  const telefone = String(o.p || '').replace(/\D/g, '');
  const msg = temMsg ? String(mensagem(o) || '') : '';
  const igUrl = ig ? `https://instagram.com/${encodeURIComponent(ig)}` : '';
  const hasWhatsApp = !enviado && temMsg && !email && !direct && !!telefone;
  const showInstagram = (direct || market === 'cd') && !!ig;
  const podeDesfazer = !enviado || !crmStage || crmStage === 'Mensagem Enviada' || isToContactStageName(crmStage);
  const copiarMsg = () => {
    if (!msg) return;
    navigator.clipboard?.writeText(msg).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); });
  };
  return (
    <div className={`rounded-2xl border p-4 ${enviado ? 'bg-emerald-50/60 border-emerald-100' : 'bg-white border-gray-200/80'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {!aberto && <p className="font-bold text-gray-900">{String(o.n || '')}</p>}
            {enviado && crmStage && !isToContactStageName(crmStage) && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">{crmStage}</span>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-0.5">{String(o.m || '')}{o.t && TAG[o.t] ? ` · ${TAG[o.t]}` : ''}</p>
          {o.g && <p className="text-xs text-gray-500 mt-0.5">Gancho: {String(o.g)}</p>}
          {showInstagram && (
            <a
              href={igUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#20364d] hover:underline mt-1"
            >
              instagram.com/{ig} <ExternalLink size={11} />
            </a>
          )}
        </div>
        {!aberto && !enviado && temMsg && (
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900" aria-label="Ver mensagem">
            <ChevronDown size={18} className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
          </button>
        )}
      </div>
      {!enviado && !temMsg && <p className="mt-3 text-xs text-gray-500">Mensagem não guardada nesta fila. Pegue o texto na aba Roteiros.</p>}
      {open && !enviado && temMsg && email && (
        <div className="mt-3 space-y-2">
          <CampoCopia rotulo="Para" valor={o.em || ''} />
          <CampoCopia rotulo="Assunto" valor={o.s || ''} />
          <CampoCopia rotulo="Texto" valor={msg} longo />
        </div>
      )}
      {open && !enviado && temMsg && !email && <pre className="mt-3 whitespace-pre-wrap font-sans text-sm text-gray-800 bg-gray-50 border border-gray-100 rounded-xl p-3">{msg}</pre>}
      {!enviado && (direct || (market === 'cd' && !telefone)) && !ig && (
        <p className="mt-3 text-sm text-gray-500">Instagram não encontrado no CRM. Confira o e-mail ou @ no CRM e copie o texto para enviar.</p>
      )}
      <div className="flex flex-wrap items-center gap-2 mt-3">
        {hasWhatsApp && (
          <a href={`https://wa.me/${telefone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer"
            className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors">Abrir WhatsApp</a>
        )}
        {!enviado && showInstagram && (
          <a
            href={igUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={copiarMsg}
            className={hasWhatsApp
              ? 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors'
              : 'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#20364d] text-white text-xs font-semibold hover:bg-[#13284D] transition-colors'}
          >
            Abrir Instagram <ExternalLink size={12} />
          </a>
        )}
        {!enviado && temMsg && !email && (
          <button onClick={copiarMsg}
            className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors flex items-center gap-1.5">
            {copiado ? <Check size={14} /> : <Copy size={14} />} {copiado ? 'Copiado' : 'Copiar'}
          </button>
        )}
        {podeDesfazer && (
          <button disabled={ocupado} onClick={async () => { setOcupado(true); try { await marcar(o, enviado); } finally { setOcupado(false); } }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 ${enviado ? 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50' : 'bg-[#0f1115] text-white hover:bg-gray-800'}`}>
            {enviado ? <><Undo2 size={14} /> Desfazer</> : <><Check size={14} /> Enviado</>}
          </button>
        )}
        {aviso && <span className="text-xs text-gray-500">{aviso}</span>}
      </div>
    </div>
  );
};

const CampoCopia: React.FC<{ rotulo: string; valor: string; longo?: boolean }> = ({ rotulo, valor, longo }) => {
  const [ok, setOk] = useState(false);
  return (
    <div className="rounded-xl bg-gray-50 border border-gray-100 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className={label}>{rotulo}</span>
        <button onClick={() => navigator.clipboard?.writeText(valor).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors ${ok ? 'bg-emerald-700 text-white' : 'bg-[#0f1115] text-white hover:bg-gray-800'}`}
          aria-label={`Copiar ${rotulo.toLowerCase()}`}>
          {ok ? <Check size={12} /> : <Copy size={12} />} {ok ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      {longo ? <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-gray-800">{valor}</pre>
        : <p className="mt-1 text-sm font-semibold text-gray-900 break-all">{valor}</p>}
    </div>
  );
};

// ================= Fila =================
const Fila: React.FC<any> = ({ fila, enviados, marcar, aviso, n, modo, setModo }: { fila: Item[]; enviados: Kv; marcar: (item: Item, forceDesfazer?: boolean) => void; aviso: Record<string, string>; n: any; modo: Mercado | 'env'; setModo: (modo: Mercado | 'env') => void }) => {
  const [busca, setBusca] = useState('');
  const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const q = norm(busca.trim());
  let itens: Item[] = modo === 'env' ? n.enviadosFila : ordenar(n.pendM[modo]);
  if (q) itens = itens.filter(o => norm(`${o.n || ''} ${o.m || ''} ${o.g || ''} ${o.em || ''}`).includes(q));
  const hojeBR = n.hojeBR + n.hojeCD;
  const limite = modo === 'uk' ? LIMITE_UK : LIMITE_WHATSAPP_BR;
  const registrados = modo === 'uk' ? n.hojeUK : hojeBR;
  const enviadosCount = n.enviadosFila.length;
  const stats = modo === 'env' ? null : n.statsM[modo];
  return (
    <div className="space-y-4">
      <div className={`${card} p-4 space-y-3`}>
        <div className="flex flex-wrap items-center gap-1.5 bg-gray-50/80 rounded-xl p-1.5 border border-gray-100" role="group" aria-label="Frentes da fila">
          {MERCADOS.map(m => {
            const ativo = modo === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setModo(m)}
                aria-pressed={ativo}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  ativo
                    ? 'bg-[#0f1115] text-white shadow-sm'
                    : 'text-gray-600 hover:bg-white hover:text-gray-900'
                }`}
              >
                <span>{FRENTES[m].nome}</span>
                <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full tabular-nums leading-none ${
                  ativo ? 'bg-white/20 text-white' : 'bg-gray-200/70 text-gray-700'
                }`}>
                  {n.pendM[m].length}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setModo('env')}
            aria-pressed={modo === 'env'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              modo === 'env'
                ? 'bg-[#0f1115] text-white shadow-sm'
                : 'text-gray-600 hover:bg-white hover:text-gray-900'
            }`}
          >
            <span>Enviados</span>
            <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full tabular-nums leading-none ${
              modo === 'env' ? 'bg-white/20 text-white' : 'bg-gray-200/70 text-gray-700'
            }`}>
              {enviadosCount}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar nome, cidade ou área" aria-label="Buscar na fila"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-black/5" />
          </div>
          <div className="flex items-center gap-3">
            {(modo === 'uk' || modo === 'br' || modo === 'cd') && (
              <span className={`text-xs font-bold tabular-nums whitespace-nowrap ${registrados >= limite ? 'text-amber-700' : 'text-gray-600'}`}>
                Limite canal hoje: {registrados}/{limite}
              </span>
            )}
            {modo !== 'env' && (
              <a href={crmHref(FRENTES[modo].crm)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 whitespace-nowrap">
                Abrir CRM <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>
      </div>

      {stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3" aria-label={`Resumo da fila ${FRENTES[modo as Mercado].nome}`}>
          <div className={`${card} px-4 py-3`}>
            <p className={label}>Enviados hoje</p>
            <p className="text-xl font-bold text-gray-900 mt-1 tabular-nums">{stats.hoje}</p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {modo === 'uk' ? `limite ${LIMITE_UK}/dia` : (modo === 'br' || modo === 'cd') ? `WhatsApp BR ${hojeBR}/${LIMITE_WHATSAPP_BR}` : 'cliques + movidos no CRM'}
            </p>
          </div>
          <div className={`${card} px-4 py-3`}>
            <p className={label}>Faltam na fila</p>
            <p className="text-xl font-bold text-gray-900 mt-1 tabular-nums">{stats.pend}</p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {modo !== 'br' && modo !== 'br_email' && stats.crmPend > stats.pend
                ? `${stats.crmPend} em A Contatar no CRM`
                : 'prontos para enviar'}
            </p>
          </div>
          <div className={`${card} px-4 py-3 col-span-2 lg:col-span-1`}>
            <p className={label}>Já contatados</p>
            <p className="text-xl font-bold text-[#20364d] mt-1 tabular-nums">{stats.contatados}</p>
            <p className="text-[11px] text-gray-500 mt-0.5">em Mensagem Enviada ou adiante</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3" aria-label="Resumo geral de enviados">
          <div className={`${card} px-4 py-3`}>
            <p className={label}>Enviados hoje</p>
            <p className="text-xl font-bold text-gray-900 mt-1 tabular-nums">{n.hojeTotal}</p>
            <p className="text-[11px] text-gray-500 mt-0.5">somando todas as frentes</p>
          </div>
          <div className={`${card} px-4 py-3`}>
            <p className={label}>Faltam nas filas</p>
            <p className="text-xl font-bold text-gray-900 mt-1 tabular-nums">{n.pendTotal}</p>
            <p className="text-[11px] text-gray-500 mt-0.5">aguardando abordagem</p>
          </div>
          <div className={`${card} px-4 py-3 col-span-2 lg:col-span-1`}>
            <p className={label}>Já contatados</p>
            <p className="text-xl font-bold text-[#20364d] mt-1 tabular-nums">{n.contatadosTotal}</p>
            <p className="text-[11px] text-gray-500 mt-0.5">{enviadosCount} registrados nesta fila</p>
          </div>
        </div>
      )}

      {modo !== 'env' && FRENTES[modo].email ?
        <p className="text-sm text-gray-500">{FRENTES[modo].canal}. Copie destinatário, assunto e texto. Registre em “Enviado” depois de mandar.</p>
        : modo !== 'env' && isDirect(modo) ? <p className="text-sm text-gray-500">Copie a mensagem e envie pelo Instagram. Depois clique em “Enviado” para atualizar o CRM.</p>
        : modo !== 'env' ? <p className="text-sm text-gray-500">Envie manualmente e clique em “Enviado” para atualizar o CRM.</p> : null}
      <div className="grid gap-3">
        {itens.length ? itens.slice(0, 80).map((o, idx) => (
          <LeadCard
            key={o.k || idx}
            o={o}
            ig={n.igOf(o)}
            crmStage={n.stageOf(o)}
            enviado={modo === 'env' || !!enviados[o.k]}
            marcar={marcar}
            aviso={aviso[o.k]}
          />
        )) : <p className={`${card} p-8 text-center text-sm text-gray-500`}>{modo === 'env' ? 'Nenhum enviado ainda.' : 'Nada pendente aqui.'}</p>}
        {itens.length > 80 && <p className="text-xs text-gray-500 text-center">Mostrando 80 de {itens.length}. Use a busca para achar outro.</p>}
      </div>
    </div>
  );
};

// ================= Follow-ups =================
const frenteFallbackByCrm: Record<string, Mercado> = {
  [CRM_ADV]: 'br',
  [CRM_CD]: 'cd',
  [CRM_EU]: 'eu',
  [CRM_UK_BR]: 'uk_br',
  [CRM_UK]: 'uk',
  [CRM_IE_BR]: 'ie_br',
  [CRM_IE]: 'ie',
};

const frenteOfLead = (lead: any): Mercado => {
  const crmId = String(lead?.crm_id || '');
  const fd = lead?.form_data || {};
  const sentChannel = String(fd.prospeccao_canal_enviado || '').toLowerCase();
  const canal = String(fd.canal || '').trim();
  const isEmailChannel = sentChannel
    ? sentChannel === 'email'
    : Boolean(fd.email_thread || fd.email_enviado_em || /^e-?mail\b/i.test(canal));

  if (crmId === CRM_ADV) {
    if (isEmailChannel) return 'br_email';
    const hasIg = !!(cleanIg(fd.instagram || fd.instagram_url || fd.ig || fd.insta));
    const hasWa = !!(fd.whatsapp || fd.telefone || fd.phone || fd.celular);
    if (sentChannel === 'instagram' || /instagram/i.test(canal) || (!hasWa && hasIg)) {
      return 'br_direct';
    }
    return 'br';
  }
  if (crmId === CRM_EU) {
    return isEmailChannel ? 'eu_email' : 'eu';
  }
  return frenteFallbackByCrm[crmId] || 'br';
};

const FollowUpsTab: React.FC<{
  leads: any[];
  crms: any[];
  hist: any[];
  hoje: string;
  onRecord: (lead: any, due: FollowUpDue, outcome: 'feito' | 'pulado') => Promise<void>;
  onOpenCRM?: () => void;
}> = ({ leads, crms, hist, hoje, onRecord, onOpenCRM }) => {
  const [visao, setVisao] = useState<'pendentes' | 'conversa' | 'proximos'>('pendentes');
  const [frenteFiltro, setFrenteFiltro] = useState<'todos' | Mercado>('todos');
  const [busca, setBusca] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const {
    pendentes,
    proximos,
    emConversa,
    lateCount,
    todayCount,
    countsByFrente,
    sentTodayByFrente,
    sentTotalByFrente,
    sentTodayTotal,
    sentTotalAll,
  } = useMemo(() => {
    const today = new Date();
    const weekAhead = new Date();
    weekAhead.setDate(weekAhead.getDate() + 7);
    const crmById = new Map(crms.map(c => [c.id, c]));
    const leadMap = new Map(leads.map(l => [l.id, l]));

    const dueList: { lead: any; due: FollowUpDue; frente: Mercado }[] = [];
    const nextList: { lead: any; due: FollowUpDue; frente: Mercado }[] = [];
    const perFrente = Object.fromEntries(
      MERCADOS.map(m => [m, { late: 0, today: 0, pendentes: 0, proximos: 0, conversa: 0 }])
    ) as Record<Mercado, { late: number; today: number; pendentes: number; proximos: number; conversa: number }>;

    leads.forEach(lead => {
      const crm = crmById.get(lead.crm_id);
      if (!crm) return;
      const due = computeFollowUp(lead, crm.kanban_stages || [], hist, today);
      if (!due) return;
      const frente = frenteOfLead(lead);
      const b = perFrente[frente];
      if (due.status === 'atrasado' || due.status === 'hoje') {
        dueList.push({ lead, due, frente });
        b.pendentes++;
        if (due.status === 'atrasado') b.late++;
        else b.today++;
      } else if (due.status === 'proximo' && due.dueAt <= weekAhead) {
        nextList.push({ lead, due, frente });
        b.proximos++;
      }
    });

    dueList.sort((a, b) => b.due.daysLate - a.due.daysLate || a.lead.name.localeCompare(b.lead.name));
    nextList.sort((a, b) => a.due.dueAt.getTime() - b.due.dueAt.getTime());

    const conversaList = leads
      .filter(l => CONVERSA.includes(l.stage))
      .map(l => {
        const frente = frenteOfLead(l);
        perFrente[frente].conversa++;
        return {
          lead: l,
          frente,
          dias: Math.floor((Date.now() - new Date(l.stage_entered_at || l.created_at).getTime()) / 864e5),
        };
      })
      .sort((a, b) => b.dias - a.dias);

    const todayByFrente = Object.fromEntries(MERCADOS.map(m => [m, 0])) as Record<Mercado, number>;
    const totalByFrente = Object.fromEntries(MERCADOS.map(m => [m, 0])) as Record<Mercado, number>;
    let todayAll = 0;
    let totalAll = 0;
    hist.forEach(h => {
      if (h.outcome !== 'feito') return;
      const lead = leadMap.get(h.lead_id);
      const frente = lead ? frenteOfLead(lead) : (frenteFallbackByCrm[String(h.crm_id || '')] || 'br');
      totalAll++;
      totalByFrente[frente] = (totalByFrente[frente] || 0) + 1;
      if (h.created_at && parisDay(h.created_at) === hoje) {
        todayAll++;
        todayByFrente[frente] = (todayByFrente[frente] || 0) + 1;
      }
    });

    return {
      pendentes: dueList,
      proximos: nextList,
      emConversa: conversaList,
      lateCount: dueList.filter(x => x.due.status === 'atrasado').length,
      todayCount: dueList.filter(x => x.due.status === 'hoje').length,
      countsByFrente: perFrente,
      sentTodayByFrente: todayByFrente,
      sentTotalByFrente: totalByFrente,
      sentTodayTotal: todayAll,
      sentTotalAll: totalAll,
    };
  }, [leads, crms, hist, hoje]);

  const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const q = norm(busca.trim());
  const matchItem = (lead: any, frente: Mercado) =>
    (frenteFiltro === 'todos' || frente === frenteFiltro) &&
    (!q || norm(`${lead.name} ${lead.stage} ${FRENTES[frente].nome} ${lead.form_data?.email || ''}`).includes(q));

  const visibleDue = (visao === 'pendentes' ? pendentes : proximos).filter(x => matchItem(x.lead, x.frente));
  const visibleConversa = emConversa.filter(x => matchItem(x.lead, x.frente));

  const badgeCountForFrente = (m: Mercado) => {
    const c = countsByFrente[m];
    return visao === 'pendentes' ? c.pendentes : visao === 'conversa' ? c.conversa : c.proximos;
  };
  const allVisaoCount = visao === 'pendentes' ? pendentes.length : visao === 'conversa' ? emConversa.length : proximos.length;

  const scopedStats = frenteFiltro === 'todos'
    ? {
        nome: 'todas as frentes',
        sentToday: sentTodayTotal,
        pendingDue: lateCount + todayCount,
        late: lateCount,
        today: todayCount,
        sentTotal: sentTotalAll,
        inConversation: emConversa.length,
        proximos: proximos.length,
      }
    : {
        nome: FRENTES[frenteFiltro].nome,
        sentToday: sentTodayByFrente[frenteFiltro] || 0,
        pendingDue: countsByFrente[frenteFiltro].pendentes,
        late: countsByFrente[frenteFiltro].late,
        today: countsByFrente[frenteFiltro].today,
        sentTotal: sentTotalByFrente[frenteFiltro] || 0,
        inConversation: countsByFrente[frenteFiltro].conversa,
        proximos: countsByFrente[frenteFiltro].proximos,
      };

  const fmtDay = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const copy = async (key: string, text: string) => {
    try { await navigator.clipboard?.writeText(text); setCopied(key); setTimeout(() => setCopied(null), 1500); } catch { /* ignore */ }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi icon={Clock} titulo="Atrasados" valor={`${lateCount}`} sub={lateCount > 0 ? 'pedem retorno imediato' : 'tudo em dia'} alerta={lateCount > 0 ? 'Prioridade máxima hoje' : undefined} />
        <Kpi icon={Send} titulo="Para hoje" valor={`${todayCount}`} sub="programados para hoje" />
        <Kpi icon={Flame} titulo="Em conversa" valor={`${emConversa.length}`} sub="negociações e retornos ativos" />
        <Kpi icon={ListTodo} titulo="Próximos 7 dias" valor={`${proximos.length}`} sub="follow-ups na agenda" />
      </div>

      <div className={`${card} p-4 space-y-3`}>
        <div className="flex flex-wrap items-center gap-1.5 bg-gray-50/80 rounded-xl p-1.5 border border-gray-100" role="group" aria-label="Frentes de follow-up">
          <button
            type="button"
            onClick={() => setFrenteFiltro('todos')}
            aria-pressed={frenteFiltro === 'todos'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              frenteFiltro === 'todos'
                ? 'bg-[#0f1115] text-white shadow-sm'
                : 'text-gray-600 hover:bg-white hover:text-gray-900'
            }`}
          >
            <span>Todos</span>
            <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full tabular-nums leading-none ${
              frenteFiltro === 'todos' ? 'bg-white/20 text-white' : 'bg-gray-200/70 text-gray-700'
            }`}>
              {allVisaoCount}
            </span>
          </button>
          {MERCADOS.map(m => {
            const ativo = frenteFiltro === m;
            const count = badgeCountForFrente(m);
            return (
              <button
                key={m}
                type="button"
                onClick={() => setFrenteFiltro(m)}
                aria-pressed={ativo}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  ativo
                    ? 'bg-[#0f1115] text-white shadow-sm'
                    : 'text-gray-600 hover:bg-white hover:text-gray-900'
                }`}
              >
                <span>{FRENTES[m].nome}</span>
                <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full tabular-nums leading-none ${
                  ativo ? 'bg-white/20 text-white' : 'bg-gray-200/70 text-gray-700'
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Seg
            valor={visao}
            set={setVisao}
            opcoes={[
              ['pendentes', `Hoje e atrasados · ${scopedStats.pendingDue}`],
              ['conversa', `Em conversa · ${scopedStats.inConversation}`],
              ['proximos', `Próximos 7 dias · ${scopedStats.proximos}`],
            ]}
          />
          <div className="flex flex-wrap items-center gap-3 flex-1 justify-end min-w-[220px]">
            <div className="relative flex-1 min-w-[180px] max-w-md">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={busca}
                onChange={e => setBusca(e.target.value)}
                placeholder="Buscar lead ou etapa"
                aria-label="Buscar em follow-ups"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-black/5"
              />
            </div>
            {frenteFiltro !== 'todos' && (
              <a href={crmHref(FRENTES[frenteFiltro].crm)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 whitespace-nowrap">
                Abrir CRM <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3" aria-label={`Resumo de follow-ups ${scopedStats.nome}`}>
        <div className={`${card} px-4 py-3`}>
          <p className={label}>Enviados hoje</p>
          <p className="text-xl font-bold text-gray-900 mt-1 tabular-nums">{scopedStats.sentToday}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            {frenteFiltro === 'todos' ? 'somando todas as frentes' : 'follow-ups feitos hoje'}
          </p>
        </div>
        <div className={`${card} px-4 py-3`}>
          <p className={label}>Faltam nos follow-ups</p>
          <p className="text-xl font-bold text-gray-900 mt-1 tabular-nums">{scopedStats.pendingDue}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            {scopedStats.pendingDue === 0
              ? 'tudo em dia'
              : `${scopedStats.late} atrasados · ${scopedStats.today} para hoje`}
          </p>
        </div>
        <div className={`${card} px-4 py-3 col-span-2 lg:col-span-1`}>
          <p className={label}>Já enviados</p>
          <p className="text-xl font-bold text-[#20364d] mt-1 tabular-nums">{scopedStats.sentTotal}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            {scopedStats.inConversation} em conversa · {scopedStats.proximos} nos próximos 7d
          </p>
        </div>
      </div>

      {frenteFiltro !== 'todos' && (
        <p className="text-sm text-gray-500">{FRENTES[frenteFiltro].canal}.</p>
      )}

      {visao === 'conversa' ? (
        visibleConversa.length === 0 ? (
          <div className={`${card} p-8 text-center text-sm text-gray-500`}>Nenhum lead em conversa encontrado para este filtro.</div>
        ) : (
          <div className={`${card} divide-y divide-gray-100`}>
            {visibleConversa.map(({ lead, frente, dias }) => {
              const preferredCh = FRENTES[frente].email ? 'email' : isDirect(frente) ? 'instagram' : undefined;
              const scopedChannels = followUpChannels(lead, '', preferredCh);
              const channels = scopedChannels.length ? scopedChannels : followUpChannels(lead, '');
              return (
                <div key={lead.id} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-gray-50/40 transition-colors">
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold text-sm text-gray-900 truncate">{lead.name}</p>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">{FRENTES[frente].nome}</span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700">{lead.stage}</span>
                    </div>
                    {lead.form_data?.retomar_nota && (
                      <p className="text-xs text-gray-500 mt-1">{String(lead.form_data.retomar_nota)}</p>
                    )}
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${dias >= 3 ? 'bg-amber-50 text-amber-800' : 'bg-gray-100 text-gray-600'}`}>
                    {dias === 0 ? 'entrou hoje' : `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {channels.slice(0, 1).map(ch => (
                      <a key={ch.key} href={ch.href} target="_blank" rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors">
                        {ch.label}
                      </a>
                    ))}
                    <a href={crmHref(lead.crm_id)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                      Abrir CRM <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : visibleDue.length === 0 ? (
        <div className={`${card} p-8 text-center text-sm text-gray-500`}>
          {visao === 'pendentes' ? 'Nenhum follow-up atrasado ou para hoje.' : 'Nenhum follow-up programado para os próximos 7 dias.'}
          {onOpenCRM && (
            <button onClick={onOpenCRM} className="block mx-auto mt-3 text-xs font-semibold text-[#20364d] hover:underline">
              Abrir quadros do CRM
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {visibleDue.map(({ lead, due, frente }) => {
            const key = `${lead.id}:${due.stageName}:${due.step}`;
            const text = edits[key] ?? (due.template ? renderFollowUpTemplate(due.template, lead, new Date(), due) : '');
            const preferredCh = due.channel || (FRENTES[frente].email ? 'email' : isDirect(frente) ? 'instagram' : undefined);
            const scopedChannels = followUpChannels(lead, text, preferredCh);
            const channels = scopedChannels.length ? scopedChannels : followUpChannels(lead, text);
            const igHandle = cleanIg(lead.form_data?.instagram || lead.form_data?.instagram_url || lead.form_data?.ig || lead.form_data?.insta);
            return (
              <div key={key} className={`${card} p-4 flex flex-col gap-3`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold text-sm text-gray-900">{lead.name}</p>
                      {due.status === 'atrasado' ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700">Atrasado {due.daysLate}d</span>
                      ) : due.status === 'hoje' ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">Hoje</span>
                      ) : (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">{fmtDay(due.dueAt)}</span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      {FRENTES[frente].nome} · {due.stageName} · {due.isEnd ? 'Sem resposta após follow-ups' : due.isReturn ? `Retomar em ${fmtDay(due.dueAt)}` : `${due.label} (${due.step + 1}/${due.total})`}
                    </p>
                    {(isDirect(frente) || due.channel === 'instagram') && igHandle && (
                      <a
                        href={`https://instagram.com/${encodeURIComponent(igHandle)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#20364d] hover:underline mt-1"
                      >
                        instagram.com/{igHandle} <ExternalLink size={11} />
                      </a>
                    )}
                    {FRENTES[frente].email && lead.form_data?.email && (
                      <p className="text-xs text-gray-500 mt-0.5">{String(lead.form_data.email)}</p>
                    )}
                  </div>
                  <a href={crmHref(lead.crm_id)} className="text-xs font-semibold text-[#20364d] hover:underline shrink-0">Abrir CRM</a>
                </div>

                {due.isReturn && lead.form_data?.retomar_nota && (
                  <p className="text-xs text-gray-700 bg-sky-50 border border-sky-100 rounded-xl px-3 py-2">{String(lead.form_data.retomar_nota)}</p>
                )}

                {!due.isEnd && text && (
                  <textarea
                    value={text}
                    onChange={e => setEdits(prev => ({ ...prev, [key]: e.target.value }))}
                    rows={Math.min(5, Math.max(2, Math.ceil(text.length / 68)))}
                    className="w-full text-sm text-gray-800 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-black/5"
                  />
                )}

                <div className="mt-auto flex flex-wrap items-center gap-2">
                  {channels.map(ch => (
                    <a
                      key={ch.key}
                      href={ch.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => { if (ch.key !== 'whatsapp' && ch.key !== 'email' && text) copy(key, text); }}
                      className={ch.preferred
                        ? 'px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors'
                        : 'px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors'}
                    >
                      {ch.label}
                    </a>
                  ))}
                  {text && (
                    <button onClick={() => copy(key, text)} className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-1.5">
                      {copied === key ? <Check size={13} /> : <Copy size={13} />} {copied === key ? 'Copiado' : 'Copiar'}
                    </button>
                  )}
                  {visao === 'pendentes' && (
                    <>
                      <button
                        disabled={busy === key}
                        onClick={async () => { setBusy(key); try { await onRecord(lead, due, 'feito'); } finally { setBusy(null); } }}
                        className="px-3.5 py-2 rounded-xl bg-[#0f1115] text-white text-xs font-semibold hover:bg-gray-800 transition-colors disabled:opacity-50"
                      >
                        Feito
                      </button>
                      <button
                        disabled={busy === key}
                        onClick={async () => { setBusy(key); try { await onRecord(lead, due, 'pulado'); } finally { setBusy(null); } }}
                        className="px-2.5 py-2 rounded-xl text-xs font-semibold text-gray-500 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
                      >
                        Pular
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ================= Roteiros =================
const Roteiros: React.FC<{ kv: Record<string, Kv> }> = ({ kv }) => {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [aberto, setAberto] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const todos = Object.entries(kv.roteiros || {}).map(([id, r]: [string, any]) => ({ id, ...r })).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  const q = norm(busca.trim());
  const lista = todos.filter(r => (filtro === 'todos' || r.mercado === filtro) && (!q || norm(r.titulo + ' ' + r.texto + ' ' + r.dica + ' ' + r.grupo).includes(q)));
  const grupos: [string, any[]][] = [];
  lista.forEach(r => { const g = grupos.find(x => x[0] === r.grupo); if (g) g[1].push(r); else grupos.push([r.grupo, [r]]); });
  return (
    <div className="space-y-4">
      <div className={`${card} p-4 flex flex-wrap items-center justify-between gap-3`}>
        <Seg valor={filtro} set={setFiltro} opcoes={[['todos', 'Todos'], ['advocacia', 'Advocacia'], ['portugal', 'Portugal'], ['caixa', 'Fechar venda']]} />
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder='O que a pessoa disse? Ex.: "temos agência", robô, preço' aria-label="Buscar roteiro"
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-black/5" />
        </div>
      </div>
      {!grupos.length && <p className={`${card} p-8 text-center text-sm text-gray-500`}>Nenhum roteiro encontrado.</p>}
      {grupos.map(([g, rs]) => (
        <section key={g} className={`${card} overflow-hidden`}>
          <div className="px-5 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
            <p className={label}>{g}</p>
            <span className="text-[11px] font-semibold text-gray-400 tabular-nums">{rs.length} {rs.length === 1 ? 'roteiro' : 'roteiros'}</span>
          </div>
          <div className="divide-y divide-gray-100">
            {rs.map(r => {
              const open = aberto === r.id || !!q;
              return (
                <div key={r.id}>
                  <div className="flex items-center gap-2 px-3 hover:bg-gray-50/50 transition-colors">
                    <button onClick={() => setAberto(open && aberto === r.id ? null : r.id)} aria-expanded={open}
                      className="flex-1 flex items-center gap-2.5 text-left px-2 py-3.5 min-w-0">
                      <ChevronDown size={16} className={`flex-none text-gray-400 transition-transform ${open ? '' : '-rotate-90'}`} />
                      <span className="text-sm font-semibold text-gray-900">{r.titulo}</span>
                      {r.canal && <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 hidden sm:inline">{r.canal}</span>}
                    </button>
                    <button onClick={() => navigator.clipboard?.writeText(r.texto).then(() => { setCopiado(r.id); setTimeout(() => setCopiado(null), 1500); })}
                      className={`flex-none px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${copiado === r.id ? 'bg-emerald-700 text-white' : 'bg-[#0f1115] text-white hover:bg-gray-800'}`}>
                      {copiado === r.id ? <Check size={12} /> : <Copy size={12} />} {copiado === r.id ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  {open && (
                    <div className="px-5 pb-4 pt-1 space-y-2">
                      <pre className="whitespace-pre-wrap font-sans text-sm text-gray-800 bg-gray-50 border border-gray-100 rounded-xl p-3.5 leading-relaxed">{r.texto}</pre>
                      {r.dica && <p className="text-xs text-gray-500 leading-relaxed">{r.dica}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
};

// ================= Placar =================
const Placar: React.FC<any> = ({ kv, kvSet, hoje, meta, n, enviados, hist }) => {
  const placar = kv.placar || {};
  const [valor, setValor] = useState<string>(n.caixaHoje ? String(n.caixaHoje) : '');
  const [salvo, setSalvo] = useState('');
  const dias: Record<string, { msg: number; fu: number; caixa: number }> = {};
  const add = (d: string) => (dias[d] = dias[d] || { msg: 0, fu: 0, caixa: 0 });
  Object.values(enviados).forEach((e: any) => { if (e?.at) add(parisDay(e.at)).msg++; });
  hist.filter((h: any) => h.outcome === 'feito').forEach((h: any) => add(parisDay(h.created_at)).fu++);
  Object.entries(placar).forEach(([d, p]: [string, any]) => { add(d).caixa = Number(p?.caixa) || 0; });
  const ordem = Object.keys(dias).sort().reverse();
  const salvar = async () => {
    const v = valor === '' ? 0 : Number(valor);
    await kvSet('placar', hoje, { ...(placar[hoje] || {}), caixa: v });
    setSalvo('Salvo.'); setTimeout(() => setSalvo(''), 1500);
  };
  return (
    <div className="space-y-6">
      <div className="grid md:grid-cols-3 gap-4">
        <div className={`${card} p-6 md:col-span-2`}>
          <p className={label}>Caixa recebido</p>
          <p className="text-3xl font-bold tracking-tight text-gray-900 mt-2 tabular-nums">{brl(n.caixaTotal)}</p>
          <div className="h-2 rounded-full bg-gray-100 mt-4 overflow-hidden"><div className="h-full bg-[#20364d] rounded-full" style={{ width: `${Math.min(100, n.caixaTotal * 100 / meta.valor)}%` }} /></div>
          <p className="text-xs text-gray-500 mt-2">Meta {brl(meta.valor)} até {dm(meta.ate)} · faltam {brl(Math.max(0, meta.valor - n.caixaTotal))}</p>
        </div>
        <div className={`${card} p-6`}>
          <label htmlFor="caixa-hoje" className={label}>Caixa de hoje ({dm(hoje)})</label>
          <div className="flex gap-2 mt-3">
            <input id="caixa-hoje" type="number" min={0} inputMode="numeric" value={valor} onChange={e => setValor(e.target.value)}
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-gray-200 text-base font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-black/5" placeholder="0" />
            <button onClick={salvar} className="px-4 py-2 rounded-xl bg-[#0f1115] hover:bg-gray-800 text-white text-xs font-semibold transition-colors">Salvar</button>
          </div>
          <p className="text-xs text-gray-500 mt-2 min-h-[1rem]">{salvo || 'Só o que caiu na conta.'}</p>
        </div>
      </div>
      <section className={`${card} p-6 overflow-x-auto`}>
        <p className={`${label} mb-3`}>Por dia</p>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            <th className="py-2 pr-4">Dia</th><th className="py-2 pr-4 text-right">1ª mensagem</th><th className="py-2 pr-4 text-right">Follow-ups</th><th className="py-2 text-right">Caixa</th>
          </tr></thead>
          <tbody>
            {ordem.map(d => (
              <tr key={d} className="border-t border-gray-100">
                <td className="py-2.5 pr-4 font-semibold text-gray-900 tabular-nums">{dm(d)}</td>
                <td className="py-2.5 pr-4 text-right tabular-nums">{dias[d].msg}</td>
                <td className="py-2.5 pr-4 text-right tabular-nums">{dias[d].fu}</td>
                <td className="py-2.5 text-right tabular-nums font-medium text-gray-900">{brl(dias[d].caixa)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
};

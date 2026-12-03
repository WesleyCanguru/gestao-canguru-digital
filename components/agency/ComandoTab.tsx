import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard, Send, MessageSquareText, Trophy, Copy, Check, Search, Undo2, ChevronDown,
  Clock, Flame, Wallet, ListTodo, ArrowRight, RefreshCw,
} from 'lucide-react';
import { supabase, useAuth } from '../../lib/supabase';
import { computeFollowUp } from '../../lib/followups';

/**
 * Comercial > Comando Comercial (antes era um artifact do Claude).
 * Dados: comercial_fila (mensagens prontas por lead), comercial_kv (enviados, tarefas, placar, roteiros, plano),
 * agency_leads e agency_lead_followups dos quadros de prospecção. Tudo com o login da Bolsa (RLS staff_all).
 */

export const COMANDO_AGENCIES = [1];
const CRM_ADV = 'c4a6a205-0000-4000-8000-0000000000a5';
const CRM_EU = 'c4a6a205-0000-4000-8000-0000000000e1';
const CRM_UK = 'c4a6a205-0000-4000-8000-0000000000e4'; // Reino Unido (nativos)
const CRM_CD = 'b1880b07-be62-453b-b5e7-5d77b877dbc8'; // CRM Condomínio
const CRM_UK_BR = 'c4a6a205-0000-4000-8000-0000000000e2';
const CRM_IE = 'c4a6a205-0000-4000-8000-0000000000e3';
const CRMS = [CRM_ADV, CRM_EU, CRM_UK, CRM_CD, CRM_UK_BR, CRM_IE];
const LIMITE_UK = 20;
const LIMITE_WHATSAPP_BR = 10;
const CONVERSA = ['Em Conversa', 'Pediu e-mail', 'Repassado ao decisor', 'Reunião Marcada', 'Diagnóstico Vendido', 'Proposta Enviada'];
const ABORDADOS = ['Mensagem Enviada', 'Retomar depois', 'Fechado', 'Sem Interesse / Perdido', ...CONVERSA];

// uk=1: e-mail para nativo do Reino Unido (em = destinatário, s = assunto, b = corpo inteiro). O Wesley copia e envia à mão pelo Zoho.
type Item = { k: string; n: string; m: string; g?: string; p: string; b?: string; t?: string; eu?: number; uk?: number; cd?: number; em?: string; s?: string; lid?: string; sal?: string; r?: number; o?: number };
// cd=1: CRM Condomínio (WhatsApp, Brasil, ligado pelo lid).
type Mercado = 'br' | 'cd' | 'eu' | 'uk';
const MERCADOS: Mercado[] = ['br', 'cd', 'eu', 'uk'];
const mk = (o: Item): Mercado => (o.uk ? 'uk' : o.eu ? 'eu' : o.cd ? 'cd' : 'br');
const CRM_DE: Record<Mercado, string> = { br: CRM_ADV, cd: CRM_CD, eu: CRM_EU, uk: CRM_UK };
const NOME: Record<Mercado, string> = { br: 'Advocacia', cd: 'Condomínio', eu: 'Portugal', uk: 'UK nativos' };
const FRENTES: { titulo: string; canal: string; crm: string; fila?: Mercado; status?: string }[] = [
  { titulo: 'Condomínio', canal: 'WhatsApp manual · textos para direct ou e-mail quando não há número', crm: CRM_CD, fila: 'cd' },
  { titulo: 'Advocacia ativa', canal: 'WhatsApp manual · follow-ups no CRM', crm: CRM_ADV, fila: 'br' },
  { titulo: 'Portugal · brasileiros', canal: 'E-mail pelo contato@cangurudigital.com.br · até 20/dia', crm: CRM_EU, fila: 'eu' },
  { titulo: 'Reino Unido · brasileiros', canal: 'Português pelo contato@cangurudigital.com.br', crm: CRM_UK_BR, status: 'Em preparação' },
  { titulo: 'Reino Unido · empresas locais', canal: 'Inglês pelo Zoho · cangurudigitalgroup.com', crm: CRM_UK, fila: 'uk' },
  { titulo: 'Irlanda', canal: 'Público e canal a definir', crm: CRM_IE, status: 'Em pausa' },
];
const crmHref = (id: string) => `?tab=prospeccao&crm=${id}`;
type Kv = Record<string, any>;
type Aba = 'painel' | 'fila' | 'roteiros' | 'placar';

const parisDay = (d: Date | string = new Date()) => {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(d)); } catch { return String(d).slice(0, 10); }
};
const greet = (tz: string) => {
  let h = 12;
  try { h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(new Date())); } catch { /* */ }
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
};
const mensagem = (o: Item) => (o.uk ? (o.b || '') : o.eu ? greet('Europe/Lisbon') + (o.sal ? ', ' : '! ') + o.b : greet('America/Sao_Paulo') + ', ' + o.b);
const brl = (n: number) => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR');
const dm = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const ORD: Record<string, number> = { 'sem-tag': 0, 'sem-whatsapp': 1, pergunta: 2, 'nao-anuncia': 3 };
const TAG: Record<string, string> = { 'sem-tag': 'anuncia · sem tag', 'sem-whatsapp': 'anuncia · sem WhatsApp', pergunta: 'anuncia', 'nao-anuncia': 'não anuncia', europa: 'Portugal' };

const card = 'bg-white rounded-3xl border border-black/[0.04] shadow-[0_4px_20px_rgba(0,0,0,0.03)]';
const label = 'text-[10px] uppercase tracking-[0.2em] font-bold text-gray-500';

export const ComandoTab: React.FC<{ onOpenCRM?: () => void }> = ({ onOpenCRM }) => {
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
      supabase.from('agency_leads').select('id,crm_id,name,stage,stage_entered_at,created_at,form_data').in('crm_id', CRMS).limit(5000),
      supabase.from('agency_crms').select('id,name,kanban_stages').in('id', CRMS),
      supabase.from('agency_lead_followups').select('lead_id,stage,step,outcome,created_at').in('crm_id', CRMS).limit(10000),
    ]);
    const e = f.error || k.error || l.error || c.error || h.error;
    if (e) { setErro('Não consegui carregar o Comando agora. Tente de novo em instantes.'); setCarregando(false); return; }
    setFila((f.data || []).map((r: any) => r.item));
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

  const enviados = kv.fila || {};
  const marcar = async (o: Item) => {
    const desfazer = !!enviados[o.k];
    const destino = desfazer ? 'A Contatar' : 'Mensagem Enviada';
    const origem = desfazer ? 'Mensagem Enviada' : 'A Contatar';
    const mercado = mk(o);
    const telefone = '+' + String(o.p).replace(/\D/g, '');
    const vinculada = supabase.from('agency_leads').select('id,stage').eq('crm_id', CRM_DE[mercado]).eq('agency_id', agencyId);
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
    if (lead.stage === origem) {
      const { data, error } = await supabase.from('agency_leads')
        .update({ stage: destino, stage_entered_at: at, updated_at: at })
        .eq('id', lead.id).eq('agency_id', agencyId).eq('stage', origem).select('id').maybeSingle();
      if (error || !data) {
        setAviso(a => ({ ...a, [o.k]: 'Não foi possível atualizar o CRM. Tente novamente.' }));
        return;
      }
    }
    if (await kvSet('fila', o.k, desfazer ? null : { at, nome: o.n })) {
      setLeads(ls => ls.map(l => l.id === lead.id && l.stage !== destino ? { ...l, stage: destino, stage_entered_at: at } : l));
      setAviso(a => ({ ...a, [o.k]: '', _: desfazer ? 'Lead voltou para A Contatar.' : 'Lead em Mensagem Enviada.' }));
    } else {
      setAviso(a => ({ ...a, [o.k]: 'CRM atualizado. Clique novamente para salvar o registro da fila.' }));
    }
  };

  // ---------- números ----------
  const n = useMemo(() => {
    const etapasPorId = new Map(leads.map(l => [l.id, l.stage]));
    const leadsPortugal = new Map(leads.filter(l => l.crm_id === CRM_EU && l.form_data?.whatsapp)
      .map(l => [String(l.form_data.whatsapp).replace(/\D/g, ''), l]));
    const pend = (m: Mercado) => fila.filter(o => {
      if (mk(o) !== m || enviados[o.k]) return false;
      const leadPortugal = m === 'eu' ? leadsPortugal.get(String(o.p).replace(/\D/g, '')) : undefined;
      if (leadPortugal?.form_data?.email && !leadPortugal.form_data.email_bounce) return false;
      const etapa = o.lid ? etapasPorId.get(o.lid) : leadPortugal?.stage;
      return !etapa || etapa === 'A Contatar';
    });
    const hojeDe = (m: Mercado) => fila.filter(o => mk(o) === m && enviados[o.k] && parisDay(enviados[o.k].at) === hoje).length;
    const porCrm = (crm: string) => {
      const c: Record<string, number> = {};
      leads.filter(l => l.crm_id === crm).forEach(l => { c[l.stage] = (c[l.stage] || 0) + 1; });
      return c;
    };
    const fu = { hoje: 0, atrasado: 0 };
    const today = new Date();
    leads.forEach(l => {
      const crm = crms.find(c => c.id === l.crm_id);
      const due = crm ? computeFollowUp(l, crm.kanban_stages || [], hist, today) : null;
      if (due && (due.status === 'hoje' || due.status === 'atrasado')) fu[due.status]++;
    });
    const placar = kv.placar || {};
    const caixaTotal = Object.values(placar).reduce((s: number, p: any) => s + (Number(p?.caixa) || 0), 0);
    const pendM = { br: pend('br'), cd: pend('cd'), eu: pend('eu'), uk: pend('uk') };
    const hojeM = { br: hojeDe('br'), cd: hojeDe('cd'), eu: hojeDe('eu'), uk: hojeDe('uk') };
    return { pendM, hojeM, porCrm, pendBR: pendM.br, pendEU: pendM.eu, pendUK: pendM.uk, hojeBR: hojeM.br, hojeEU: hojeM.eu, hojeUK: hojeM.uk, adv: porCrm(CRM_ADV), cd: porCrm(CRM_CD), eu: porCrm(CRM_EU), uk: porCrm(CRM_UK), pendCD: pendM.cd, hojeCD: hojeM.cd, fu, caixaTotal, caixaHoje: Number(placar[hoje]?.caixa) || 0 };
  }, [fila, enviados, leads, crms, hist, kv.placar, hoje]);

  const meta = { valor: Number(kv.config?.meta?.valor) || 20000, ate: kv.config?.meta?.ate || '2026-12-11' };

  if (carregando) return <div className="p-10 text-center text-sm text-gray-500">Carregando o Comando…</div>;
  if (erro) return <div className={`${card} p-10 text-center text-sm text-gray-600`}>{erro}</div>;

  const abas: { id: Aba; nome: string; icon: any; badge?: number }[] = [
    { id: 'painel', nome: 'Painel', icon: LayoutDashboard },
    { id: 'fila', nome: 'Fila', icon: Send, badge: n.pendBR.length + n.pendCD.length + n.pendEU.length + n.pendUK.length },
    { id: 'roteiros', nome: 'Roteiros', icon: MessageSquareText },
    { id: 'placar', nome: 'Placar', icon: Trophy },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-serif font-bold text-gray-900 tracking-tight">Comando Comercial</h2>
          <p className="text-sm text-gray-600 mt-1">Prospecção do dia: quem abordar, o que responder e quanto entrou.</p>
        </div>
        <button onClick={() => { setCarregando(true); carregar(); }} className="flex items-center gap-2 text-sm font-semibold text-gray-600 hover:text-gray-900">
          <RefreshCw size={16} /> Atualizar
        </button>
      </div>

      <nav className="flex gap-1 bg-white rounded-2xl border border-black/[0.05] p-1 w-fit max-w-full overflow-x-auto" aria-label="Seções do Comando">
        {abas.map(a => (
          <button key={a.id} onClick={() => setAba(a.id)} aria-current={aba === a.id ? 'page' : undefined}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${aba === a.id ? 'bg-[#0f1115] text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
            <a.icon size={16} /> {a.nome}
            {!!a.badge && <span className={`text-[11px] px-1.5 rounded-full ${aba === a.id ? 'bg-white/20' : 'bg-gray-100'}`}>{a.badge}</span>}
          </button>
        ))}
      </nav>
      {aviso._ && <p role="status" className="text-sm text-[#20364d]">{aviso._}</p>}

      {aba === 'painel' && <Painel n={n} fila={fila} enviados={enviados} kv={kv} hoje={hoje} meta={meta} leads={leads}
        marcar={marcar} aviso={aviso} kvSet={kvSet} abrirFila={abrirFila} onOpenCRM={onOpenCRM} />}
      {aba === 'fila' && <Fila fila={fila} enviados={enviados} marcar={marcar} aviso={aviso} n={n} modo={modoFila} setModo={setModoFila} />}
      {aba === 'roteiros' && <Roteiros kv={kv} />}
      {aba === 'placar' && <Placar kv={kv} kvSet={kvSet} hoje={hoje} meta={meta} n={n} enviados={enviados} hist={hist} />}
    </div>
  );
};

// ================= Painel =================
const Painel: React.FC<any> = ({ n, kv, hoje, meta, leads, marcar, aviso, kvSet, abrirFila, onOpenCRM }) => {
  const [mercado, setMercado] = useState<Mercado>('cd');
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
        <Kpi icon={Send} titulo="Registradas hoje no Comando" valor={`${n.hojeBR + n.hojeCD + n.hojeEU + n.hojeUK}`} sub={`WhatsApp Brasil ${n.hojeBR + n.hojeCD}/${LIMITE_WHATSAPP_BR} · Zoho UK ${n.hojeUK}/${LIMITE_UK}`}
          alerta={n.hojeBR + n.hojeCD >= LIMITE_WHATSAPP_BR || n.hojeUK >= LIMITE_UK ? 'Limite diário atingido em um canal' : undefined} />
        <Kpi icon={ListTodo} titulo="Na fila" valor={`${n.pendBR.length + n.pendCD.length + n.pendEU.length + n.pendUK.length}`} sub={MERCADOS.map(m => `${NOME[m]} ${n.pendM[m].length}`).join(' · ')} />
        <Kpi icon={Clock} titulo="Follow-ups para hoje" valor={`${n.fu.hoje + n.fu.atrasado}`} sub={n.fu.atrasado ? `${n.fu.atrasado} atrasados` : 'nenhum atrasado'}
          alerta={n.fu.atrasado ? 'Tem follow-up atrasado' : undefined} acao={onOpenCRM ? { txt: 'Abrir no CRM', fn: onOpenCRM } : undefined} />
        <Kpi icon={Wallet} titulo="Caixa" valor={brl(n.caixaTotal)} sub={`meta ${brl(meta.valor)} até ${dm(meta.ate)}`} barra={pct} />
      </div>

      <section aria-labelledby="frentes-title">
        <h3 id="frentes-title" className="mb-3 text-xl font-serif font-bold text-gray-900">Frentes de prospecção</h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {FRENTES.map(frente => {
            const mercado = frente.fila;
            const pendentes = n.porCrm(frente.crm)['A Contatar'] || 0;
            return (
              <article key={frente.crm} className={`${card} flex flex-col gap-3 p-4`}>
                <div>
                  <h4 className="font-bold text-gray-900">{frente.titulo}</h4>
                  <p className="mt-1 text-sm text-gray-600">{frente.canal}</p>
                </div>
                <p className="text-sm font-semibold text-[#20364d]">{[frente.status, `${pendentes} a contatar`].filter(Boolean).join(' · ')}</p>
                <div className="mt-auto flex flex-wrap items-center gap-3">
                  {mercado && (
                    <button onClick={() => abrirFila(mercado)} className="rounded-xl bg-[#20364d] px-3 py-2 text-sm font-bold text-white">
                      {mercado === 'eu' ? 'Ver fila de direct' : `Abrir fila (${n.pendM[mercado].length})`}
                    </button>
                  )}
                  <a href={crmHref(frente.crm)} className="text-sm font-bold text-[#20364d] hover:underline">Abrir CRM</a>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="grid lg:grid-cols-5 gap-6">
        <section className={`${card} p-6 lg:col-span-3`}>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <p className={label}>{mercado === 'uk' ? 'Próximo e-mail' : 'Próxima mensagem'}</p>
              <h3 className="text-xl font-serif font-bold text-gray-900 mt-1">{prox ? prox.n : 'Fila zerada'}</h3>
            </div>
            <Seg valor={mercado} set={setMercado} opcoes={MERCADOS.map(m => [m, `${NOME[m]} · ${n.pendM[m].length}`] as [string, string])} />
          </div>
          {prox ? <LeadCard key={prox.k} o={prox} enviado={false} marcar={marcar} aviso={aviso[prox.k]} aberto /> :
            <p className="text-sm text-gray-600">Nenhuma mensagem pendente nesta frente.</p>}
          {lista.length > 1 && (
            <button onClick={() => abrirFila(mercado)} className="mt-4 flex items-center gap-1 text-sm font-bold text-[#20364d] hover:underline">
              Ver as outras {lista.length - 1} na fila <ArrowRight size={14} />
            </button>
          )}
        </section>

        <section className={`${card} p-6 lg:col-span-2`}>
          <p className={label}>Tarefas de hoje</p>
          {plano ? (
            <>
              <h3 className="text-lg font-serif font-bold text-gray-900 mt-1 mb-3">{plano.t}</h3>
              <ul className="space-y-2">
                {(plano.items || []).map((it: any[]) => {
                  const feito = !!checks[it[0]];
                  return (
                    <li key={it[0]}>
                      <label className={`flex gap-3 items-start p-3 rounded-2xl cursor-pointer ${feito ? 'bg-emerald-50' : 'bg-gray-50 hover:bg-gray-100'}`}>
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
          ) : <p className="text-sm text-gray-600 mt-2">Sem plano para hoje. Foque na fila e nos follow-ups.</p>}
        </section>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <Funil titulo="Advocacia (Brasil)" c={n.adv} />
        <Funil titulo="Condomínio (Brasil)" c={n.cd} />
        <Funil titulo="Portugal (brasileiros)" c={n.eu} />
        <Funil titulo="Reino Unido (nativos)" c={n.uk} />
      </div>

      <section className={`${card} p-6`}>
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2"><Flame size={18} className="text-orange-600" /><p className={label}>Em conversa agora ({emConversa.length})</p></div>
          {onOpenCRM && <button onClick={onOpenCRM} className="text-sm font-bold text-[#20364d] hover:underline">Abrir CRM</button>}
        </div>
        {emConversa.length ? (
          <div className="divide-y divide-gray-100">
            {emConversa.slice(0, 12).map((l: any) => (
              <div key={l.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">{l.name}</p>
                  <p className="text-xs text-gray-500">{l.crm_id === CRM_EU ? 'Portugal' : l.crm_id === CRM_UK ? 'UK nativos' : l.crm_id === CRM_CD ? 'Condomínio' : 'Advocacia'} · {l.stage}</p>
                </div>
                <span className={`text-xs font-bold px-2 py-1 rounded-full whitespace-nowrap ${l.dias >= 3 ? 'bg-amber-50 text-amber-800' : 'bg-gray-50 text-gray-600'}`}>
                  {l.dias === 0 ? 'hoje' : `há ${l.dias} ${l.dias === 1 ? 'dia' : 'dias'}`}
                </span>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-gray-600">Ninguém em conversa agora.</p>}
      </section>
    </div>
  );
};

const Kpi: React.FC<{ icon: any; titulo: string; valor: string; sub: string; alerta?: string; barra?: number; acao?: { txt: string; fn: () => void } }> =
  ({ icon: Icon, titulo, valor, sub, alerta, barra, acao }) => (
    <div className={`${card} p-5`}>
      <div className="flex items-center gap-2 text-gray-500"><Icon size={16} /><span className={label}>{titulo}</span></div>
      <p className="text-3xl font-extrabold tracking-tight text-gray-900 mt-3 tabular-nums">{valor}</p>
      <p className="text-xs text-gray-600 mt-1">{sub}</p>
      {barra != null && <div className="h-1.5 rounded-full bg-gray-100 mt-3 overflow-hidden"><div className="h-full bg-[#20364d]" style={{ width: `${barra}%` }} /></div>}
      {alerta && <p className="text-xs font-semibold text-amber-700 mt-2">{alerta}</p>}
      {acao && <button onClick={acao.fn} className="text-xs font-bold text-[#20364d] hover:underline mt-2">{acao.txt}</button>}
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
        <h3 className="text-lg font-serif font-bold text-gray-900">{titulo}</h3>
        <span className="text-xs text-gray-600">{total} leads · resposta {abord ? Math.round(conv * 100 / abord) : 0}%</span>
      </div>
      <div className="space-y-2.5">
        {linhas.map(([nome, v]) => (
          <div key={nome} className="grid grid-cols-[130px_1fr_40px] items-center gap-3 text-sm">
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
  <div className="flex flex-wrap gap-1 bg-gray-50 rounded-xl p-1" role="group">
    {opcoes.map(([v, t]) => (
      <button key={v} onClick={() => set(v)} aria-pressed={valor === v}
        className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${valor === v ? 'bg-white shadow-sm text-gray-900' : 'text-gray-600'}`}>{t}</button>
    ))}
  </div>
);

const ordenar = (l: Item[]) => [...l].sort((a, b) => ((a.r || 1) - (b.r || 1)) || ((a.o || 0) - (b.o || 0)) || ((ORD[a.t || ''] || 0) - (ORD[b.t || ''] || 0)));

const LeadCard: React.FC<{ o: Item; enviado: boolean; marcar: (o: Item) => void; aviso?: string; aberto?: boolean }> = ({ o, enviado, marcar, aviso, aberto }) => {
  const [open, setOpen] = useState(!!aberto);
  const [copiado, setCopiado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const temMsg = !!o.b;
  const telefone = String(o.p || '').replace(/\D/g, '');
  const msg = temMsg ? mensagem(o) : '';
  return (
    <div className={`rounded-2xl border p-4 ${enviado ? 'bg-emerald-50/60 border-transparent' : 'bg-white border-black/[0.06]'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {!aberto && <p className="font-bold text-gray-900">{o.n}</p>}
          <p className="text-xs text-gray-600 mt-0.5">{o.m}{o.t && TAG[o.t] ? ` · ${TAG[o.t]}` : ''}</p>
          {o.g && <p className="text-xs text-gray-500 mt-0.5">Gancho: {o.g}</p>}
        </div>
        {!aberto && !enviado && temMsg && (
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="p-1 text-gray-500 hover:text-gray-900" aria-label="Ver mensagem">
            <ChevronDown size={18} className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
          </button>
        )}
      </div>
      {!enviado && !temMsg && <p className="mt-3 text-xs text-gray-600">Mensagem não guardada nesta fila. Pegue o texto na aba Roteiros.</p>}
      {open && !enviado && temMsg && o.uk && (
        <div className="mt-3 space-y-2">
          <CampoCopia rotulo="Para" valor={o.em || ''} />
          <CampoCopia rotulo="Assunto" valor={o.s || ''} />
          <CampoCopia rotulo="Texto" valor={msg} longo />
        </div>
      )}
      {open && !enviado && temMsg && !o.uk && <pre className="mt-3 whitespace-pre-wrap font-sans text-sm text-gray-800 bg-[#fcfbf9] rounded-xl p-3">{msg}</pre>}
      {!enviado && (o.eu || (o.cd && !telefone)) && <p className="mt-3 text-sm text-gray-600">Confira o Instagram ou e-mail no CRM e copie o texto para enviar.</p>}
      <div className="flex flex-wrap items-center gap-2 mt-3">
        {!enviado && temMsg && !o.uk && !o.eu && telefone && (
          <a href={`https://wa.me/${telefone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer"
            className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800">Abrir WhatsApp</a>
        )}
        {!enviado && temMsg && !o.uk && (
          <button onClick={() => { navigator.clipboard?.writeText(msg).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); }); }}
            className="px-3 py-2 rounded-xl border border-black/[0.08] text-sm font-bold text-gray-700 hover:bg-gray-50 flex items-center gap-1.5">
            {copiado ? <Check size={14} /> : <Copy size={14} />} {copiado ? 'Copiado' : 'Copiar'}
          </button>
        )}
        <button disabled={ocupado} onClick={async () => { setOcupado(true); try { await marcar(o); } finally { setOcupado(false); } }}
          className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-1.5 disabled:opacity-50 ${enviado ? 'border border-black/[0.08] text-gray-700 hover:bg-white' : 'bg-[#0f1115] text-white hover:bg-gray-800'}`}>
          {enviado ? <><Undo2 size={14} /> Desfazer</> : <><Check size={14} /> Enviado</>}
        </button>
        {aviso && <span className="text-xs text-gray-600">{aviso}</span>}
      </div>
    </div>
  );
};

const CampoCopia: React.FC<{ rotulo: string; valor: string; longo?: boolean }> = ({ rotulo, valor, longo }) => {
  const [ok, setOk] = useState(false);
  return (
    <div className="rounded-xl bg-[#fcfbf9] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className={label}>{rotulo}</span>
        <button onClick={() => navigator.clipboard?.writeText(valor).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 ${ok ? 'bg-emerald-700 text-white' : 'bg-[#0f1115] text-white hover:bg-gray-800'}`}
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
const Fila: React.FC<any> = ({ fila, enviados, marcar, aviso, n, modo, setModo }: { fila: Item[]; enviados: Kv; marcar: (item: Item) => void; aviso: Record<string, string>; n: any; modo: Mercado | 'env'; setModo: (modo: Mercado | 'env') => void }) => {
  const [busca, setBusca] = useState('');
  const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const q = norm(busca.trim());
  let itens: Item[] = modo === 'env'
    ? fila.filter((o: Item) => enviados[o.k]).sort((a: Item, b: Item) => String(enviados[b.k].at).localeCompare(String(enviados[a.k].at)))
    : ordenar(n.pendM[modo]);
  if (q) itens = itens.filter(o => norm(o.n + ' ' + o.m + ' ' + (o.g || '') + ' ' + (o.em || '')).includes(q));
  const hojeBR = n.hojeBR + n.hojeCD;
  const limite = modo === 'uk' ? LIMITE_UK : LIMITE_WHATSAPP_BR;
  const registrados = modo === 'uk' ? n.hojeUK : hojeBR;
  return (
    <div className="space-y-4">
      <div className={`${card} p-4 flex flex-wrap items-center gap-3 justify-between`}>
        <Seg valor={modo} set={setModo} opcoes={[...MERCADOS.map(m => [m, `${NOME[m]} · ${n.pendM[m].length}`] as [string, string]), ['env', 'Enviados']]} />
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar nome, cidade ou área" aria-label="Buscar na fila"
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-black/[0.08] text-sm bg-white" />
        </div>
        {modo !== 'env' && modo !== 'eu' && <span className={`text-xs font-bold ${registrados >= limite ? 'text-amber-700' : 'text-gray-600'}`}>Hoje: {registrados}/{limite}</span>}
      </div>
      {modo === 'uk' ? <p className="text-xs text-gray-600">E-mail 1:1 para empresas locais do Reino Unido. Copie destinatário, assunto e texto e envie pelo Zoho (wesley@cangurudigitalgroup.com), um por vez, até {LIMITE_UK} por dia. "Enviado" move o lead para Mensagem Enviada no CRM Reino Unido.</p> : modo === 'eu' ?
        <p className="text-sm text-gray-600">Os textos abaixo são da fila de direct. Os lotes de e-mail saem pelo contato@cangurudigital.com.br após aprovação.</p>
        : modo === 'cd' || modo === 'br' ? <p className="text-sm text-gray-600">Envie manualmente e clique em “Enviado” para atualizar o CRM.</p> : null}
      <div className="grid gap-3">
        {itens.length ? itens.slice(0, 80).map(o => <LeadCard key={o.k} o={o} enviado={!!enviados[o.k]} marcar={marcar} aviso={aviso[o.k]} />)
          : <p className={`${card} p-8 text-center text-sm text-gray-600`}>{modo === 'env' ? 'Nenhum enviado ainda.' : 'Nada pendente aqui.'}</p>}
        {itens.length > 80 && <p className="text-xs text-gray-500 text-center">Mostrando 80 de {itens.length}. Use a busca para achar outro.</p>}
      </div>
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
      <div className={`${card} p-4 flex flex-wrap items-center gap-3`}>
        <Seg valor={filtro} set={setFiltro} opcoes={[['todos', 'Todos'], ['advocacia', 'Advocacia'], ['portugal', 'Portugal'], ['caixa', 'Fechar venda']]} />
        <div className="relative flex-1 min-w-[200px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder='O que a pessoa disse? Ex.: "temos agência", robô, preço' aria-label="Buscar roteiro"
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-black/[0.08] text-sm bg-white" />
        </div>
      </div>
      {!grupos.length && <p className={`${card} p-8 text-center text-sm text-gray-600`}>Nenhum roteiro encontrado.</p>}
      {grupos.map(([g, rs]) => (
        <section key={g} className={`${card} p-2`}>
          <p className={`${label} px-4 pt-3 pb-2`}>{g}</p>
          {rs.map(r => {
            const open = aberto === r.id || !!q;
            return (
              <div key={r.id} className="border-t border-gray-100 first:border-t-0">
                <div className="flex items-center gap-2 px-2">
                  <button onClick={() => setAberto(open && aberto === r.id ? null : r.id)} aria-expanded={open}
                    className="flex-1 flex items-center gap-2 text-left px-2 py-3 min-w-0">
                    <ChevronDown size={16} className={`flex-none text-gray-400 transition-transform ${open ? '' : '-rotate-90'}`} />
                    <span className="text-sm font-semibold text-gray-900">{r.titulo}</span>
                    {r.canal && <span className="text-xs text-gray-500 hidden sm:inline">· {r.canal}</span>}
                  </button>
                  <button onClick={() => navigator.clipboard?.writeText(r.texto).then(() => { setCopiado(r.id); setTimeout(() => setCopiado(null), 1500); })}
                    className={`flex-none px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 ${copiado === r.id ? 'bg-emerald-700 text-white' : 'bg-[#0f1115] text-white hover:bg-gray-800'}`}>
                    {copiado === r.id ? <Check size={12} /> : <Copy size={12} />} {copiado === r.id ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
                {open && (
                  <div className="px-4 pb-4 space-y-2">
                    <pre className="whitespace-pre-wrap font-sans text-sm text-gray-800 bg-[#fcfbf9] rounded-xl p-3">{r.texto}</pre>
                    {r.dica && <p className="text-xs text-gray-600 leading-relaxed">{r.dica}</p>}
                  </div>
                )}
              </div>
            );
          })}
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
          <p className="text-4xl font-extrabold tracking-tight text-gray-900 mt-2 tabular-nums">{brl(n.caixaTotal)}</p>
          <div className="h-2 rounded-full bg-gray-100 mt-4 overflow-hidden"><div className="h-full bg-[#20364d]" style={{ width: `${Math.min(100, n.caixaTotal * 100 / meta.valor)}%` }} /></div>
          <p className="text-xs text-gray-600 mt-2">Meta {brl(meta.valor)} até {dm(meta.ate)} · faltam {brl(Math.max(0, meta.valor - n.caixaTotal))}</p>
        </div>
        <div className={`${card} p-6`}>
          <label htmlFor="caixa-hoje" className={label}>Caixa de hoje ({dm(hoje)})</label>
          <div className="flex gap-2 mt-3">
            <input id="caixa-hoje" type="number" min={0} inputMode="numeric" value={valor} onChange={e => setValor(e.target.value)}
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-black/[0.08] text-lg font-bold tabular-nums" placeholder="0" />
            <button onClick={salvar} className="px-4 py-2 rounded-xl bg-[#0f1115] text-white text-sm font-bold">Salvar</button>
          </div>
          <p className="text-xs text-gray-600 mt-2 min-h-[1rem]">{salvo || 'Só o que caiu na conta.'}</p>
        </div>
      </div>
      <section className={`${card} p-6 overflow-x-auto`}>
        <p className={`${label} mb-3`}>Por dia</p>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wider text-gray-500">
            <th className="py-2 pr-4">Dia</th><th className="py-2 pr-4 text-right">1ª mensagem</th><th className="py-2 pr-4 text-right">Follow-ups</th><th className="py-2 text-right">Caixa</th>
          </tr></thead>
          <tbody>
            {ordem.map(d => (
              <tr key={d} className="border-t border-gray-100">
                <td className="py-2 pr-4 font-semibold text-gray-900">{dm(d)}</td>
                <td className="py-2 pr-4 text-right tabular-nums">{dias[d].msg}</td>
                <td className="py-2 pr-4 text-right tabular-nums">{dias[d].fu}</td>
                <td className="py-2 text-right tabular-nums">{brl(dias[d].caixa)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
};

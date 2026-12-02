import React, { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { Loader2, Save, RotateCcw, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../lib/supabase';
import { CurrencyCode, FxRates, formatMoney } from '../../lib/money';
import { loadFinanceRange, computeMonths, getAgencySetting, setAgencySetting, monthLabel } from '../../lib/financeRange';

/**
 * Projeção de 12 meses (Joey). Mesmo modelo da planilha "12-Month Revenue & Profit Projection" do Marcelo:
 * verba de anúncio da própria agência → impressões → cliques → leads → clientes novos; clientes do mês anterior × retenção.
 * Acrescenta custos fixos e clientes-vitrine grátis. Premissas salvas em agency_settings (chave 'projecao_premissas').
 * A receita real de cada mês vem do Resultado do mês (competência), para comparar com o projetado.
 */

type Premissas = {
  inicio: string; // YYYY-MM do mês 1
  budget: number; growth: number; cpm: number; ctr: number; lead: number; close: number;
  ticket: number; ret: number; other: number;
  fixed: number; free: number; freeCost: number; freeConv: number;
};
type Saved = Premissas & { saved_at?: string };

const SETTING_KEY = 'projecao_premissas';
const nextMonth = () => dayjs().add(1, 'month').format('YYYY-MM');

export const PRESETS: Record<'marcelo' | 'realista', Omit<Premissas, 'inicio'>> = {
  marcelo: { budget: 5000, growth: 0.05, cpm: 15, ctr: 0.01, lead: 0.01, close: 0.1, ticket: 3000, ret: 0.8, other: 0.2, fixed: 0, free: 0, freeCost: 0, freeConv: 0 },
  realista: { budget: 2500, growth: 0.05, cpm: 25, ctr: 0.01, lead: 0.03, close: 0.08, ticket: 2000, ret: 0.9, other: 0.35, fixed: 400, free: 7, freeCost: 300, freeConv: 0.4 },
};

type Kind = 'money' | 'pct' | 'pct1' | 'int';
const GROUPS: { title: string; items: [keyof Premissas, string, number, number, number, Kind][] }[] = [
  { title: 'Mídia da própria agência', items: [
    ['budget', 'Verba de anúncio no mês 1', 500, 20000, 250, 'money'],
    ['growth', 'Crescimento da verba por mês', 0, 0.2, 0.01, 'pct'],
    ['cpm', 'CPM (custo por mil impressões)', 5, 60, 1, 'money'],
    ['ctr', 'Taxa de clique (impressão → clique)', 0.003, 0.03, 0.001, 'pct1'],
    ['lead', 'Taxa de lead (clique → lead)', 0.005, 0.1, 0.005, 'pct1'],
    ['close', 'Fechamento (lead → cliente)', 0.02, 0.4, 0.01, 'pct'],
  ] },
  { title: 'Cliente pagante', items: [
    ['ticket', 'Ticket médio mensal (fee)', 500, 8000, 100, 'money'],
    ['ret', 'Retenção mensal', 0.5, 0.98, 0.01, 'pct'],
    ['other', 'Outros custos (% da receita)', 0, 0.6, 0.01, 'pct'],
  ] },
  { title: 'Custos fixos e clientes-vitrine', items: [
    ['fixed', 'Custos fixos por mês', 0, 3000, 50, 'money'],
    ['free', 'Clientes-vitrine grátis no mês 1', 0, 12, 1, 'int'],
    ['freeCost', 'Custo de entrega por cliente-vitrine', 0, 1500, 50, 'money'],
    ['freeConv', '% dos vitrine que viram pagantes no mês 2', 0, 1, 0.05, 'pct'],
  ] },
];

export type ProjRow = { m: number; month: string; leads: number; nw: number; kept: number; total: number; rev: number; spend: number; other: number; fixed: number; profit: number; cum: number };

export function projetar(p: Premissas): ProjRow[] {
  const rows: ProjRow[] = [];
  let prevTotal = 0, cum = 0;
  for (let m = 1; m <= 12; m++) {
    const spend = p.budget * Math.pow(1 + p.growth, m - 1);
    const leads = (spend / p.cpm) * 1000 * p.ctr * p.lead;
    const nw = leads * p.close;
    let kept = m === 1 ? 0 : prevTotal * p.ret;
    if (m === 2) kept += p.free * p.freeConv;
    const total = nw + kept;
    const rev = total * p.ticket;
    const other = rev * p.other;
    const fixed = p.fixed + (m === 1 ? p.free * p.freeCost : 0);
    const profit = rev - spend - other - fixed;
    cum += profit;
    rows.push({ m, month: dayjs(p.inicio + '-01').add(m - 1, 'month').format('YYYY-MM'), leads, nw, kept, total, rev, spend, other, fixed, profit, cum });
    prevTotal = total;
  }
  return rows;
}

export const ProjecaoTab: React.FC<{ baseCurrency: CurrencyCode; fxRates: FxRates | null; hideValues?: boolean }> = ({ baseCurrency, fxRates, hideValues }) => {
  const { agencyId, can } = useAuth();
  const canEdit = can('edit_finance');
  const [p, setP] = useState<Premissas>({ inicio: nextMonth(), ...PRESETS.marcelo });
  const [saved, setSaved] = useState<Saved | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [real, setReal] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!agencyId) return;
    let alive = true;
    (async () => {
      setLoading(true);
      const s = await getAgencySetting<Saved>(agencyId, SETTING_KEY);
      if (!alive) return;
      if (s) { setSaved(s); setP({ ...PRESETS.marcelo, ...s }); }
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [agencyId]);

  // Receita real (competência) dos meses da projeção que já começaram.
  useEffect(() => {
    if (!agencyId) return;
    const thisMonth = dayjs().format('YYYY-MM');
    if (p.inicio > thisMonth) { setReal({}); return; }
    const end = dayjs(p.inicio + '-01').add(11, 'month').format('YYYY-MM');
    let alive = true;
    (async () => {
      const data = await loadFinanceRange(agencyId, p.inicio, end < thisMonth ? end : thisMonth);
      if (!alive) return;
      const out: Record<string, number> = {};
      computeMonths(data, baseCurrency, fxRates).forEach(r => { out[r.month] = r.revTotal; });
      setReal(out);
    })();
    return () => { alive = false; };
  }, [agencyId, p.inicio, baseCurrency, fxRates]);

  const rows = useMemo(() => projetar(p), [p]);
  const sum = (k: keyof ProjRow) => rows.reduce((a, r) => a + (r[k] as number), 0);
  const money = (v: number) => (hideValues ? '••••••' : formatMoney(v, baseCurrency, { compact: true }));
  const fmt = (v: number, k: Kind) => k === 'money' ? money(v) : k === 'pct' ? `${Math.round(v * 100)}%` : k === 'pct1' ? `${(v * 100).toFixed(1)}%` : String(v);

  const cpc = p.cpm / (1000 * p.ctr);
  const cpl = cpc / p.lead;
  const cac = cpl / p.close;
  const vida = 1 / (1 - p.ret);
  const breakEven = rows.findIndex(r => r.cum > 0);
  const rev = sum('rev'), profit = sum('profit'), spend = sum('spend');
  const dirty = saved ? (Object.keys(PRESETS.marcelo) as (keyof Premissas)[]).concat('inicio').some(k => (saved as any)[k] !== p[k]) : true;
  const presetOn = (k: keyof typeof PRESETS) => (Object.keys(PRESETS[k]) as (keyof Premissas)[]).every(x => Math.abs((PRESETS[k] as any)[x] - (p[x] as number)) < 1e-9);

  const save = async () => {
    if (!agencyId) return;
    setSaving(true); setMsg('');
    const value: Saved = { ...p, saved_at: new Date().toISOString() };
    const e = await setAgencySetting(agencyId, SETTING_KEY, value);
    setSaving(false);
    if (e) { setMsg('Não salvou: ' + e); return; }
    setSaved(value); setMsg('Premissas salvas.');
  };

  const alerts: string[] = [];
  if (cpc < 3) alerts.push(`Clique a ${formatMoney(cpc, baseCurrency)} é barato para anunciar serviço de marketing nos EUA. Teste um CPM maior ou uma taxa de clique menor.`);
  if (p.lead <= 0.015) alerts.push(`Taxa de lead de ${(p.lead * 100).toFixed(1)}% é baixa para uma página com X-Ray grátis; 3% a 5% é um alvo razoável.`);
  if (p.ret <= 0.85) alerts.push(`Retenção de ${Math.round(p.ret * 100)}% ao mês faz o cliente ficar ${vida.toFixed(1)} meses, em média. Agência com contrato mensal costuma reter 90% ou mais.`);
  if (p.other < 0.3) alerts.push(`Outros custos em ${Math.round(p.other * 100)}% não cobrem a entrega da equipe. Defina quanto a operação recebe por cliente antes de mostrar o lucro.`);

  const chart = rows.map(r => ({ name: monthLabel(r.month), Receita: Math.round(r.rev), Mídia: Math.round(r.spend), Lucro: Math.round(r.profit), ...(real[r.month] !== undefined ? { 'Receita real': Math.round(real[r.month]) } : {}) }));
  const hasReal = Object.keys(real).length > 0;

  if (loading) return <div className="py-16 flex justify-center"><Loader2 className="animate-spin text-gray-300" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-900">Projeção de 12 meses</h3>
          <p className="text-sm text-gray-500 max-w-2xl">Quanto a agência fatura se investir em anúncio para captar os próprios clientes. Mexa nas premissas; quando o tráfego rodar, compare com a receita real de cada mês.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setP(x => ({ ...x, ...PRESETS.marcelo }))} className={`px-3 py-2 rounded-xl border text-xs font-semibold ${presetOn('marcelo') ? 'border-brand-dark text-brand-dark bg-white' : 'border-gray-200 text-gray-500 bg-white hover:text-brand-dark'}`}>Planilha do Marcelo</button>
          <button type="button" onClick={() => setP(x => ({ ...x, ...PRESETS.realista }))} className={`px-3 py-2 rounded-xl border text-xs font-semibold ${presetOn('realista') ? 'border-brand-dark text-brand-dark bg-white' : 'border-gray-200 text-gray-500 bg-white hover:text-brand-dark'}`}>Cenário realista</button>
          {saved && dirty && (
            <button type="button" onClick={() => setP({ ...PRESETS.marcelo, ...saved })} className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-500 bg-white hover:text-brand-dark inline-flex items-center gap-1.5"><RotateCcw size={13} />Voltar ao salvo</button>
          )}
          {canEdit && (
            <button type="button" disabled={saving || !dirty} onClick={save} className="px-4 py-2 rounded-xl bg-brand-dark text-white text-xs font-bold disabled:opacity-40 inline-flex items-center gap-1.5">
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}Salvar premissas
            </button>
          )}
        </div>
      </div>
      {(msg || saved) && (
        <p className="text-xs text-gray-500 -mt-3">{msg || (saved?.saved_at ? `Premissas salvas em ${dayjs(saved.saved_at).format('DD/MM/YYYY HH:mm')}.` : '')}{!canEdit && ' Você pode mexer nos números, mas só quem edita o financeiro salva.'}</p>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[320px_minmax(0,1fr)] gap-6 items-start">
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
            <label htmlFor="proj-inicio" className="text-xs font-semibold text-gray-500">Mês 1 da projeção</label>
            <input id="proj-inicio" type="month" value={p.inicio} onChange={e => e.target.value && setP(x => ({ ...x, inicio: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm" />
          </div>
          {GROUPS.map(g => (
            <div key={g.title} className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
              <p className="text-[11px] uppercase tracking-wider font-bold text-gray-400">{g.title}</p>
              {g.items.map(([k, label, min, max, step, kind]) => (
                <div key={k} className="space-y-1">
                  <label htmlFor={`proj-${k}`} className="flex justify-between gap-2 text-xs text-gray-600">
                    <span>{label}</span>
                    <span className="font-semibold tabular-nums text-gray-900">{fmt(p[k] as number, kind)}</span>
                  </label>
                  <input id={`proj-${k}`} type="range" min={min} max={max} step={step} value={p[k] as number}
                    onChange={e => setP(x => ({ ...x, [k]: Number(e.target.value) }))} className="w-full accent-brand-dark" />
                </div>
              ))}
              {g.title.startsWith('Mídia') && (
                <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-[11px] text-gray-500 pt-2 border-t border-gray-100">
                  <span>Custo por clique</span><span className="text-right tabular-nums text-gray-800">{hideValues ? '••' : formatMoney(cpc, baseCurrency)}</span>
                  <span>Custo por lead</span><span className="text-right tabular-nums text-gray-800">{money(cpl)}</span>
                  <span>Custo por cliente (CAC)</span><span className="text-right tabular-nums text-gray-800">{money(cac)}</span>
                  <span>Vida média do cliente</span><span className="text-right tabular-nums text-gray-800">{vida.toFixed(1)} meses</span>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="space-y-6 min-w-0">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              { l: 'Receita em 12 meses', v: money(rev), n: `${money(rows[11].rev)} no mês 12` },
              { l: 'Lucro em 12 meses', v: money(profit), n: 'depois de mídia e custos', neg: profit < 0 },
              { l: 'Clientes no mês 12', v: rows[11].total.toFixed(1), n: `${sum('nw').toFixed(0)} novos via anúncio` },
              { l: 'Mídia investida', v: money(spend), n: `receita ${spend ? (rev / spend).toFixed(1) : '0'}× a mídia` },
              { l: 'Caixa positivo', v: breakEven < 0 ? 'não no ano' : `mês ${breakEven + 1}`, n: breakEven < 0 ? '' : monthLabel(rows[breakEven].month, true) },
              { l: 'CAC se paga em', v: `${(cac / (p.ticket * (1 - p.other) || 1)).toFixed(1)} meses`, n: 'margem do ticket sobre o CAC' },
            ].map(k => (
              <div key={k.l} className="bg-white rounded-2xl border border-gray-100 p-5">
                <p className="text-xs font-medium text-gray-500">{k.l}</p>
                <p className={`mt-1 text-2xl font-bold tabular-nums ${k.neg ? 'text-rose-700' : 'text-gray-900'}`}>{k.v}</p>
                <p className="text-xs text-gray-400 mt-0.5">{k.n}</p>
              </div>
            ))}
          </div>

          {!hideValues && (
            <div className="bg-white rounded-2xl border border-gray-100 p-4 sm:p-5">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} width={64} tickFormatter={v => formatMoney(v, baseCurrency, { compact: true }).replace(/\s/g, '')} />
                    <Tooltip formatter={(v: any) => formatMoney(Number(v), baseCurrency, { compact: true })} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Mídia" fill="#cbd5e1" radius={[4, 4, 0, 0]} maxBarSize={22} />
                    <Bar dataKey="Lucro" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={22} />
                    <Line type="monotone" dataKey="Receita" stroke="#456da1" strokeWidth={2} dot={{ r: 2.5 }} />
                    {hasReal && <Line type="monotone" dataKey="Receita real" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-gray-400 border-b border-gray-100">
                  {['Mês', 'Leads', 'Novos', 'Mantidos', 'Clientes', 'Receita', ...(hasReal ? ['Receita real'] : []), 'Mídia', 'Outros custos', 'Fixos', 'Lucro', 'Acumulado'].map((h, i) => (
                    <th key={h} className={`px-4 py-3 font-semibold whitespace-nowrap ${i === 0 ? 'text-left' : 'text-right'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {rows.map(r => (
                  <tr key={r.m}>
                    <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{r.m} · {monthLabel(r.month)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.leads.toFixed(1)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.nw.toFixed(1)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.kept.toFixed(1)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{r.total.toFixed(1)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{money(r.rev)}</td>
                    {hasReal && <td className="px-4 py-2.5 text-right tabular-nums text-amber-700">{real[r.month] !== undefined ? money(real[r.month]) : '—'}</td>}
                    <td className="px-4 py-2.5 text-right tabular-nums text-gray-500">{money(r.spend)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-gray-500">{money(r.other)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-gray-500">{money(r.fixed)}</td>
                    <td className={`px-4 py-2.5 text-right tabular-nums font-semibold ${r.profit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{money(r.profit)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-gray-600">{money(r.cum)}</td>
                  </tr>
                ))}
                <tr className="bg-gray-50 font-bold">
                  <td className="px-4 py-2.5">Total</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{sum('leads').toFixed(1)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{sum('nw').toFixed(1)}</td>
                  <td /><td />
                  <td className="px-4 py-2.5 text-right tabular-nums">{money(rev)}</td>
                  {hasReal && <td className="px-4 py-2.5 text-right tabular-nums text-amber-700">{money(Object.values(real).reduce((a, b) => a + b, 0))}</td>}
                  <td className="px-4 py-2.5 text-right tabular-nums">{money(spend)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{money(sum('other'))}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{money(sum('fixed'))}</td>
                  <td className={`px-4 py-2.5 text-right tabular-nums ${profit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{money(profit)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

          {alerts.length > 0 && (
            <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 space-y-2">
              {alerts.map(a => <p key={a} className="text-xs text-amber-900 flex gap-2"><AlertTriangle size={14} className="shrink-0 mt-0.5" />{a}</p>)}
            </div>
          )}
          <p className="text-xs text-gray-400">A verba é da própria agência para captar clientes, não a mídia dos clientes. Receita é só o fee. Receita real vem do Resultado do mês (competência). Números de planejamento, não promessa.</p>
        </div>
      </div>
    </div>
  );
};

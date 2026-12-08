import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  AlertCircle,
  Inbox,
} from 'lucide-react';
import { supabase, useAuth } from '../../lib/supabase';
import { AgencyCRM, AgencyLead } from '../../types';
import { FollowUpRecord } from '../../lib/followups';
import { CRMCurrencyCode, formatCRMCompactMoney, formatCRMMoney } from '../../lib/crmCurrency';
import {
  computeGlobalCRMOverview,
  CRMFunnelMetrics,
  CRMOverviewPeriod,
  CRMTypeFilter,
} from '../../lib/crmAnalytics';

interface CRMOverviewDashboardProps {
  crms: AgencyCRM[];
  onSelectCRM: (crmId: string) => void;
  onOpenReorder?: () => void;
}

type ChartMode = 'volume' | 'rates' | 'trend';
type BreakdownTab = 'outcomes' | 'channels';

const PERIOD_OPTIONS: { id: CRMOverviewPeriod; label: string }[] = [
  { id: 'all', label: 'Tudo' },
  { id: 'month', label: 'Este mês' },
  { id: '30d', label: '30 dias' },
  { id: '7d', label: '7 dias' },
];

const TYPE_OPTIONS: { id: CRMTypeFilter; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'outbound', label: 'Prospecção Ativa' },
  { id: 'inbound', label: 'Inbound / Sites' },
];

async function fetchAllRows<T>(
  table: string,
  agencyId: number,
  orderBy: string
): Promise<{ data: T[]; error: any }> {
  const PAGE = 1000;
  let all: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('agency_id', agencyId)
      .order(orderBy, { ascending: true })
      .range(from, from + PAGE - 1);

    if (error) return { data: all, error };
    const batch = (data || []) as T[];
    all = all.concat(batch);
    if (batch.length < PAGE) break;
    from += PAGE;
    if (from >= 20000) break;
  }

  return { data: all, error: null };
}

const shortCrmLabel = (name: string) => {
  const clean = name.replace(/^CRM\s+/i, '').trim();
  return clean.length > 18 ? clean.slice(0, 17) + '…' : clean;
};

const fmtCompactMoney = (val: number, currency: CRMCurrencyCode = 'BRL') =>
  formatCRMCompactMoney(val, currency);

export const CRMOverviewDashboard: React.FC<CRMOverviewDashboardProps> = ({
  crms,
  onSelectCRM,
  onOpenReorder,
}) => {
  const { agencyId } = useAuth();
  const [leads, setLeads] = useState<AgencyLead[]>([]);
  const [followUps, setFollowUps] = useState<(FollowUpRecord & { crm_id?: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [period, setPeriod] = useState<CRMOverviewPeriod>('all');
  const [typeFilter, setTypeFilter] = useState<CRMTypeFilter>('all');
  const [chartMode, setChartMode] = useState<ChartMode>('volume');
  const [breakdownTab, setBreakdownTab] = useState<BreakdownTab>('outcomes');
  const [expandedCrmIds, setExpandedCrmIds] = useState<Record<string, boolean>>({});

  const loadData = useCallback(async () => {
    if (!agencyId) return;
    setLoading(true);
    setError(null);
    try {
      const [leadsRes, fuRes] = await Promise.all([
        fetchAllRows<AgencyLead>('agency_leads', agencyId, 'created_at'),
        fetchAllRows<FollowUpRecord & { crm_id?: string }>('agency_lead_followups', agencyId, 'created_at'),
      ]);
      if (leadsRes.error) throw leadsRes.error;
      setLeads(leadsRes.data);
      // agency_lead_followups pode não existir em alguma conta antiga; falha silenciosa segura
      setFollowUps(fuRes.error ? [] : fuRes.data);
    } catch (err: any) {
      console.error('Erro ao carregar visão geral dos CRMs:', err);
      setError('Não foi possível carregar os dados consolidados dos CRMs.');
    } finally {
      setLoading(false);
    }
  }, [agencyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const overview = useMemo(
    () => computeGlobalCRMOverview(crms, leads, followUps, period, typeFilter),
    [crms, leads, followUps, period, typeFilter]
  );

  const toggleExpandCRM = (crmId: string) => {
    setExpandedCrmIds((prev) => ({ ...prev, [crmId]: !prev[crmId] }));
  };

  const volumeChartData = useMemo(
    () =>
      overview.perCRM.map((m) => ({
        crmId: m.crm.id,
        name: shortCrmLabel(m.crm.name),
        fullName: m.crm.name,
        Abordados: m.contactedCount,
        Responderam: m.repliedCount,
        Avancaram: m.activeEngagedCount + m.closedCount,
        EmConversa: m.activeEngagedCount,
        Retomar: m.retomarCount,
        Negativos: m.negativeRepliesCount,
        Fechados: m.closedCount,
        followUps: m.followUpsDoneCount,
        noReply: m.noReplyLostCount,
        toContact: m.toContactCount,
        replyRate: m.replyRate,
        projectedRevenue: m.projectedRevenue,
        currency: m.currency,
      })),
    [overview.perCRM]
  );

  const rateChartData = useMemo(
    () =>
      overview.perCRM.map((m) => ({
        crmId: m.crm.id,
        name: shortCrmLabel(m.crm.name),
        fullName: m.crm.name,
        TaxaResposta: Number(m.replyRate.toFixed(1)),
        TaxaFechamento: Number(m.closeRate.toFixed(1)),
        target: m.responseTarget,
        replied: m.repliedCount,
        contacted: m.contactedCount,
        closed: m.closedCount,
      })),
    [overview.perCRM]
  );

  const negativeOnlyLosses = useMemo(
    () => overview.lossBreakdown.filter((l) => !l.isNoReply),
    [overview.lossBreakdown]
  );

  const noReplyLosses = useMemo(
    () => overview.lossBreakdown.filter((l) => l.isNoReply),
    [overview.lossBreakdown]
  );

  if (loading && leads.length === 0) {
    return (
      <div className="space-y-6 py-4">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 bg-white rounded-2xl border border-gray-200/80 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-80 bg-white rounded-2xl border border-gray-200/80 animate-pulse" />
          <div className="lg:col-span-4 h-80 bg-white rounded-2xl border border-gray-200/80 animate-pulse" />
        </div>
        <div className="h-64 bg-white rounded-2xl border border-gray-200/80 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
        <p className="text-sm font-semibold text-gray-900">{error}</p>
        <button
          type="button"
          onClick={loadData}
          className="px-4 py-2 rounded-xl bg-brand-dark text-white text-xs font-semibold hover:bg-black transition-colors"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (crms.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200/80 p-12 text-center space-y-2">
        <Inbox className="w-8 h-8 text-gray-300 mx-auto" />
        <h3 className="text-base font-bold text-gray-900">Nenhum CRM criado ainda</h3>
        <p className="text-sm text-gray-500">Crie seu primeiro CRM para acompanhar o desempenho consolidado aqui.</p>
      </div>
    );
  }

  const totalPendingFU = overview.followUpsOverdue + overview.followUpsDueToday;

  return (
    <div className="space-y-6">
      {/* Toolbar & Filters */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-white rounded-2xl border border-gray-200/80 px-5 py-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900 tracking-tight">
            Painel Consolidado dos CRMs
          </h3>
          <p className="text-xs text-gray-500 mt-0.5 tabular-nums">
            {overview.totalCRMs} {overview.totalCRMs === 1 ? 'funil' : 'funis'}
            <span aria-hidden="true"> · </span>
            {overview.validLeads} contatos válidos
            {overview.invalidCount > 0 && ` (${overview.invalidCount} inválidos)`}
            <span aria-hidden="true"> · </span>
            {totalPendingFU > 0
              ? `${totalPendingFU} follow-ups pendentes (${overview.followUpsOverdue} atrasados)`
              : 'Nenhum follow-up pendente hoje'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Filtro Tipo */}
          <div className="inline-flex items-center gap-0.5 p-1 bg-gray-100 rounded-xl">
            {TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  typeFilter === opt.id
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Filtro Período */}
          <div className="inline-flex items-center gap-0.5 p-1 bg-gray-100 rounded-xl">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  period === opt.id
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {onOpenReorder && crms.length > 1 && (
            <button
              type="button"
              onClick={onOpenReorder}
              className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors whitespace-nowrap shrink-0"
            >
              Reordenar
            </button>
          )}

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {/* KPI Strip (5 columns) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-gray-200/80 p-5 flex flex-col justify-between">
          <span className="text-xs font-medium text-gray-500">Contatos Abordados</span>
          <div className="mt-2">
            <div className="text-2xl font-bold text-gray-900 tabular-nums">
              {overview.contactedCount.toLocaleString('pt-BR')}
            </div>
            <p className="text-xs text-gray-500 mt-1 tabular-nums">
              {overview.toContactCount} na fila <span aria-hidden="true">·</span> {overview.validLeads} válidos
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200/80 p-5 flex flex-col justify-between">
          <span className="text-xs font-medium text-gray-500">Taxa de Resposta</span>
          <div className="mt-2">
            <div className="text-2xl font-bold text-emerald-700 tabular-nums">
              {overview.replyRate.toFixed(1)}%
            </div>
            <p className="text-xs text-gray-500 mt-1 tabular-nums">
              {overview.repliedCount} responderam <span aria-hidden="true">·</span> {overview.waitingReplyCount} aguardando
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200/80 p-5 flex flex-col justify-between">
          <span className="text-xs font-medium text-gray-500">Em Conversa e Negociação</span>
          <div className="mt-2">
            <div className="text-2xl font-bold text-sky-700 tabular-nums">
              {overview.activeEngagedCount.toLocaleString('pt-BR')}
            </div>
            <p className="text-xs text-gray-500 mt-1 tabular-nums">
              {overview.meetingsReachedCount} reuniões/prop. <span aria-hidden="true">·</span> {overview.retomarCount} retomar
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200/80 p-5 flex flex-col justify-between">
          <span className="text-xs font-medium text-gray-500">Negativos e Sem Resposta</span>
          <div className="mt-2">
            <div className="text-2xl font-bold text-rose-700 tabular-nums">
              {overview.negativeRepliesCount.toLocaleString('pt-BR')}
            </div>
            <p className="text-xs text-gray-500 mt-1 tabular-nums">
              {overview.noReplyLostCount} sem resposta <span aria-hidden="true">·</span> {overview.followUpsDoneCount} follow-ups
            </p>
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-[#0f1115] text-white rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-neutral-400">Receita Projetada</span>
            <span className="text-[11px] text-neutral-400 tabular-nums">
              {overview.closedCount} fechados
            </span>
          </div>
          {overview.revenueByCurrency.length <= 1 ? (
            (() => {
              const single = overview.revenueByCurrency[0];
              const cur: CRMCurrencyCode = single?.currency || 'BRL';
              const proj = single?.projectedRevenue || 0;
              const pip = single?.pipelineTotal || 0;
              return (
                <div className="mt-2">
                  <div className="text-2xl font-bold text-emerald-400 tabular-nums">
                    {formatCRMMoney(proj, cur)}
                  </div>
                  <p className="text-xs text-neutral-400 mt-1 tabular-nums">
                    Pipeline {fmtCompactMoney(pip, cur)}
                  </p>
                </div>
              );
            })()
          ) : (
            <div className="mt-2.5 space-y-1.5">
              {overview.revenueByCurrency.map((rev) => (
                <div
                  key={rev.currency}
                  className="flex items-baseline justify-between gap-2 text-xs tabular-nums"
                  title={`${rev.label}: Receita projetada ${formatCRMMoney(rev.projectedRevenue, rev.currency)} · Pipeline ${formatCRMMoney(rev.pipelineTotal, rev.currency)}`}
                >
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <span className="text-[10px] font-semibold uppercase text-neutral-400 w-7 shrink-0">
                      {rev.currency}
                    </span>
                    <span className="text-sm font-bold text-emerald-400 truncate">
                      {formatCRMMoney(rev.projectedRevenue, rev.currency, { compactDecimals: true })}
                    </span>
                  </div>
                  <span className="text-[11px] text-neutral-400 shrink-0">
                    Pip. {fmtCompactMoney(rev.pipelineTotal, rev.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Analytics Split: 8 cols Chart + 4 cols Outcomes/Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Interactive Multi-CRM Recharts Panel */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-gray-200/80 p-6 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h4 className="text-base font-bold text-gray-900">
                {chartMode === 'volume' && 'Desempenho Comparativo por CRM'}
                {chartMode === 'rates' && 'Taxa de Resposta e Conversão por CRM'}
                {chartMode === 'trend' && 'Evolução Mensal Consolidada (6 meses)'}
              </h4>
              <p className="text-xs text-gray-500 mt-0.5">
                {chartMode === 'volume' && 'Compare abordados, respostas e leads em conversa/fechados em cada CRM (passe o mouse para ver tudo)'}
                {chartMode === 'rates' && 'Eficiência de resposta sobre abordados e taxa de fechamento por funil'}
                {chartMode === 'trend' && 'Cadência de entrada, abordagem, respostas e fechamentos nos últimos 6 meses'}
              </p>
            </div>

            <div className="inline-flex items-center gap-0.5 p-1 bg-gray-100 rounded-xl self-start sm:self-auto">
              {[
                { id: 'volume', label: 'Funil por CRM' },
                { id: 'rates', label: 'Taxas (%)' },
                { id: 'trend', label: 'Evolução' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChartMode(m.id as ChartMode)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    chartMode === m.id
                      ? 'bg-white text-gray-900 shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-[300px] w-full">
            {overview.perCRM.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-gray-400">
                Nenhum funil corresponde ao filtro selecionado.
              </div>
            ) : chartMode === 'volume' ? (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart
                  data={volumeChartData}
                  margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                  onClick={(state: any) => {
                    const crmId = state?.activePayload?.[0]?.payload?.crmId;
                    if (crmId) onSelectCRM(crmId);
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#475569', fontWeight: 500 }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f8fafc' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-[#0f1115] text-white rounded-xl px-4 py-3 text-xs shadow-xl border border-neutral-800 min-w-[220px] space-y-1.5">
                          <div className="font-bold text-sm text-white border-b border-neutral-800 pb-1.5">
                            {d.fullName}
                          </div>
                          <div className="flex justify-between gap-4 tabular-nums">
                            <span className="text-neutral-400">Na fila (a contatar)</span>
                            <span className="font-semibold">{d.toContact}</span>
                          </div>
                          <div className="flex justify-between gap-4 tabular-nums">
                            <span className="text-neutral-300">Abordados</span>
                            <span className="font-semibold">{d.Abordados}</span>
                          </div>
                          <div className="flex justify-between gap-4 tabular-nums">
                            <span className="text-neutral-400">Follow-ups feitos</span>
                            <span className="font-semibold">{d.followUps}</span>
                          </div>
                          <div className="flex justify-between gap-4 tabular-nums text-sky-300">
                            <span>Responderam ({d.replyRate.toFixed(1)}%)</span>
                            <span className="font-bold">{d.Responderam}</span>
                          </div>
                          <div className="flex justify-between gap-4 tabular-nums text-emerald-300">
                            <span>Em conversa / negociação</span>
                            <span className="font-semibold">{d.EmConversa}</span>
                          </div>
                          {d.Retomar > 0 && (
                            <div className="flex justify-between gap-4 tabular-nums text-indigo-300">
                              <span>Retomar depois</span>
                              <span className="font-semibold">{d.Retomar}</span>
                            </div>
                          )}
                          <div className="flex justify-between gap-4 tabular-nums text-rose-300">
                            <span>Negativos (recusaram)</span>
                            <span className="font-semibold">{d.Negativos}</span>
                          </div>
                          <div className="flex justify-between gap-4 tabular-nums text-neutral-400">
                            <span>Sem resposta</span>
                            <span className="font-semibold">{d.noReply}</span>
                          </div>
                          <div className="flex justify-between gap-4 tabular-nums text-emerald-400 border-t border-neutral-800 pt-1.5">
                            <span>Fechados</span>
                            <span className="font-bold">{d.Fechados}</span>
                          </div>
                          {d.projectedRevenue > 0 && (
                            <div className="flex justify-between gap-4 tabular-nums text-emerald-300">
                              <span>Receita projetada</span>
                              <span className="font-bold">{formatCRMMoney(d.projectedRevenue, d.currency)}</span>
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="Abordados" name="Abordados" fill="#334155" radius={[4, 4, 0, 0]} maxBarSize={30} className="cursor-pointer" />
                  <Bar dataKey="Responderam" name="Responderam" fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={30} className="cursor-pointer" />
                  <Bar dataKey="Avancaram" name="Em conversa / Fechados" fill="#16a34a" radius={[4, 4, 0, 0]} maxBarSize={30} className="cursor-pointer" />
                </BarChart>
              </ResponsiveContainer>
            ) : chartMode === 'rates' ? (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={rateChartData} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#475569', fontWeight: 500 }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
                  />
                  <Tooltip
                    cursor={{ fill: '#f8fafc' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-[#0f1115] text-white rounded-xl px-4 py-3 text-xs shadow-xl border border-neutral-800 space-y-1.5">
                          <div className="font-bold text-sm">{d.fullName}</div>
                          <div className="flex justify-between gap-5 tabular-nums text-sky-300">
                            <span>Taxa de resposta</span>
                            <span className="font-bold">{d.TaxaResposta}% ({d.replied}/{d.contacted})</span>
                          </div>
                          {d.target !== null && (
                            <div className="flex justify-between gap-5 tabular-nums text-neutral-400">
                              <span>Meta configurada</span>
                              <span>{d.target}%</span>
                            </div>
                          )}
                          <div className="flex justify-between gap-5 tabular-nums text-emerald-400">
                            <span>Taxa de fechamento</span>
                            <span className="font-bold">{d.TaxaFechamento}% ({d.closed}/{d.contacted})</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="TaxaResposta" name="Taxa de resposta (%)" radius={[6, 6, 0, 0]} maxBarSize={38}>
                    {rateChartData.map((entry) => {
                      const color =
                        entry.target !== null
                          ? entry.TaxaResposta >= entry.target
                            ? '#16a34a'
                            : '#d97706'
                          : '#0284c7';
                      return <Cell key={entry.crmId} fill={color} />;
                    })}
                  </Bar>
                  <Bar dataKey="TaxaFechamento" name="Taxa de fechamento (%)" fill="#0f172a" radius={[6, 6, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <ComposedChart data={overview.monthlyTrend} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#475569', fontWeight: 500 }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f8fafc' }}
                    contentStyle={{
                      backgroundColor: '#0f1115',
                      border: '1px solid #262626',
                      borderRadius: '12px',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="leads" name="Leads captados" fill="#cbd5e1" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="contacted" name="Abordados" fill="#334155" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Line type="monotone" dataKey="replied" name="Responderam" stroke="#0284c7" strokeWidth={2.5} dot={{ r: 3.5 }} />
                  <Line type="monotone" dataKey="closed" name="Fechados" stroke="#16a34a" strokeWidth={2.5} dot={{ r: 3.5 }} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-4 mt-2 border-t border-gray-100 text-xs text-gray-600">
            {chartMode === 'volume' && (
              <>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#334155]" /> Abordados</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#0284c7]" /> Responderam</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#16a34a]" /> Em conversa / Fechados</span>
              </>
            )}
            {chartMode === 'rates' && (
              <>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#0284c7]" /> Taxa de resposta (verde = na meta, âmbar = abaixo)</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#0f172a]" /> Taxa de fechamento</span>
              </>
            )}
            {chartMode === 'trend' && (
              <>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#cbd5e1]" /> Captados</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#334155]" /> Abordados</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-0.5 bg-[#0284c7]" /> Responderam</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-0.5 bg-[#16a34a]" /> Fechados</span>
              </>
            )}
          </div>
        </div>

        {/* Right: Raio-X das Respostas & Por Canal */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-gray-200/80 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-5">
              <h4 className="text-base font-bold text-gray-900">
                {breakdownTab === 'outcomes' ? 'Destino dos Abordados' : 'Por Canal'}
              </h4>
              <div className="inline-flex items-center gap-0.5 p-1 bg-gray-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setBreakdownTab('outcomes')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    breakdownTab === 'outcomes' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Respostas
                </button>
                <button
                  type="button"
                  onClick={() => setBreakdownTab('channels')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    breakdownTab === 'channels' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Canais
                </button>
              </div>
            </div>

            {breakdownTab === 'outcomes' ? (
              <div className="space-y-3.5">
                {[
                  {
                    label: 'Em conversa / negociação',
                    count: overview.activeEngagedCount,
                    color: 'bg-sky-600',
                    textColor: 'text-sky-700',
                  },
                  {
                    label: 'Retomar depois',
                    count: overview.retomarCount,
                    color: 'bg-indigo-500',
                    textColor: 'text-indigo-700',
                  },
                  {
                    label: 'Fechados',
                    count: overview.closedCount,
                    color: 'bg-emerald-600',
                    textColor: 'text-emerald-700',
                  },
                  {
                    label: 'Aguardando resposta',
                    count: overview.waitingReplyCount,
                    color: 'bg-slate-400',
                    textColor: 'text-slate-700',
                  },
                  {
                    label: 'Negativos (recusaram)',
                    count: overview.negativeRepliesCount,
                    color: 'bg-rose-600',
                    textColor: 'text-rose-700',
                  },
                  {
                    label: 'Sem resposta (perdidos)',
                    count: overview.noReplyLostCount,
                    color: 'bg-amber-500',
                    textColor: 'text-amber-700',
                  },
                ].map((row) => {
                  const pct = overview.contactedCount > 0 ? (row.count / overview.contactedCount) * 100 : 0;
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-gray-700">{row.label}</span>
                        <span className={`font-bold tabular-nums ${row.textColor}`}>
                          {row.count} <span className="text-gray-400 font-normal">({pct.toFixed(1)}%)</span>
                        </span>
                      </div>
                      <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.color}`}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3.5">
                {overview.channelBreakdown.length === 0 ? (
                  <p className="text-sm text-gray-400 py-8 text-center">Sem dados de canal no período.</p>
                ) : (
                  overview.channelBreakdown.map((ch) => (
                    <div key={ch.channel} className="space-y-1 pb-2.5 border-b border-gray-100 last:border-b-0 last:pb-0">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-gray-900">{ch.channel}</span>
                        <span className="font-bold text-sky-700 tabular-nums">
                          {ch.replyRate.toFixed(1)}% resp.
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-gray-500 tabular-nums">
                        <span>{ch.contacted} abordados · {ch.followUpsDone} follow-ups</span>
                        <span>{ch.replied} resp. · {ch.inConversation} conv. · {ch.negative} neg.</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="pt-4 mt-5 border-t border-gray-100 space-y-1.5">
            <div className="text-xs font-semibold text-gray-700">Quando os leads responderam</div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600 tabular-nums">
              <span>1ª mensagem: <strong className="text-gray-900">{overview.repliesByStep[0]}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Follow-up 1: <strong className="text-gray-900">{overview.repliesByStep[1]}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Follow-up 2+: <strong className="text-gray-900">{overview.repliesByStep[2]}</strong></span>
            </div>
          </div>
        </div>
      </div>

      {/* Full CRM-by-CRM Comparison Table */}
      <div className="bg-white rounded-2xl border border-gray-200/80 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-base font-bold text-gray-900">Comparativo de Todos os CRMs</h4>
            <p className="text-xs text-gray-500">
              Clique na seta ao lado do funil para ver o total em cada etapa, ou no nome para abrir o quadro.
            </p>
          </div>
          <span className="text-xs text-gray-500 tabular-nums">
            {overview.perCRM.length} {overview.perCRM.length === 1 ? 'CRM' : 'CRMs'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-gray-100 text-[11px] font-semibold uppercase tracking-wider text-gray-500 bg-gray-50/70">
                <th className="py-3 pl-5 pr-3 text-left">Funil / CRM</th>
                <th className="py-3 px-3 text-right">Na Fila</th>
                <th className="py-3 px-3 text-right">Abordados</th>
                <th className="py-3 px-3 text-right">Responderam</th>
                <th className="py-3 px-3 text-right">Em Conversa</th>
                <th className="py-3 px-3 text-right">Neg. / Sem Resp.</th>
                <th className="py-3 px-3 text-right">Fechados</th>
                <th className="py-3 pl-3 pr-5 text-right">Receita Projetada</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {overview.perCRM.map((m) => {
                const isExpanded = !!expandedCrmIds[m.crm.id];
                const fuCount = m.followUpsOverdue + m.followUpsDueToday;
                return (
                  <CRMTableRow
                    key={m.crm.id}
                    m={m}
                    isExpanded={isExpanded}
                    fuCount={fuCount}
                    onToggleExpand={() => toggleExpandCRM(m.crm.id)}
                    onSelectCRM={() => onSelectCRM(m.crm.id)}
                  />
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-bold text-gray-900 text-xs">
                <td className="py-3.5 pl-5 pr-3">Total Consolidado ({overview.totalCRMs} CRMs)</td>
                <td className="py-3.5 px-3 text-right tabular-nums text-gray-700">
                  {overview.toContactCount}
                  <span className="block text-[10px] font-normal text-gray-500">a contatar</span>
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums">
                  {overview.contactedCount}
                  <span className="block text-[10px] font-normal text-gray-500">
                    {overview.followUpsDoneCount} follow-ups
                  </span>
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums text-sky-700">
                  {overview.repliedCount} ({overview.replyRate.toFixed(1)}%)
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums text-emerald-700">
                  {overview.activeEngagedCount}
                  {overview.retomarCount > 0 && (
                    <span className="block text-[10px] font-normal text-indigo-700">
                      {overview.retomarCount} retomar
                    </span>
                  )}
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums">
                  <span className="text-rose-700">{overview.negativeRepliesCount} neg.</span>
                  <span className="block text-[10px] font-normal text-amber-700">
                    {overview.noReplyLostCount} sem resp.
                  </span>
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums text-emerald-700 align-top">
                  <div>{overview.closedCount}</div>
                  {overview.revenueByCurrency
                    .filter((rev) => rev.closedValue > 0)
                    .map((rev) => (
                      <span key={rev.currency} className="block text-[10px] font-normal text-emerald-700">
                        {fmtCompactMoney(rev.closedValue, rev.currency)}
                      </span>
                    ))}
                </td>
                <td className="py-3.5 pl-3 pr-5 text-right tabular-nums align-top">
                  {overview.revenueByCurrency.length === 0 ? (
                    <span className="text-gray-400">—</span>
                  ) : (
                    <div className="space-y-1">
                      {overview.revenueByCurrency.map((rev) => (
                        <div key={rev.currency} className="leading-tight">
                          <span className="font-bold text-gray-900">
                            {fmtCompactMoney(rev.projectedRevenue, rev.currency)}
                          </span>
                          <span className="text-[10px] font-normal text-gray-500 ml-1.5">
                            Pip. {fmtCompactMoney(rev.pipelineTotal, rev.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Bottom 3-Column Operational & Insights Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 1. Em Conversa Agora */}
        <div className="bg-white rounded-2xl border border-gray-200/80 p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h4 className="text-sm font-bold text-gray-900">Em Conversa e Negociação</h4>
              <p className="text-xs text-gray-500 tabular-nums">
                {overview.activeConversations.length} leads ativos nos funis
              </p>
            </div>
          </div>

          {overview.activeConversations.length === 0 ? (
            <div className="py-10 text-center text-xs text-gray-400">
              Nenhum lead em conversa ativa no período.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {overview.activeConversations.slice(0, 8).map((item) => (
                <button
                  key={item.lead.id}
                  type="button"
                  onClick={() => onSelectCRM(item.crmId)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-gray-50/80 rounded-lg px-2 -mx-2 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">{item.lead.name}</p>
                    <p className="text-xs text-gray-500 truncate">
                      {item.crmName} <span aria-hidden="true">·</span> {item.lead.stage}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    {item.value > 0 && (
                      <p className="text-xs font-bold text-emerald-700">{fmtCompactMoney(item.value, item.currency)}</p>
                    )}
                    <p className={`text-xs ${item.daysInStage >= 3 ? 'text-amber-700 font-semibold' : 'text-gray-500'}`}>
                      {item.daysInStage}d na etapa
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 2. Follow-ups Pendentes */}
        <div className="bg-white rounded-2xl border border-gray-200/80 p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h4 className="text-sm font-bold text-gray-900">Follow-ups Pendentes</h4>
              <p className="text-xs text-gray-500 tabular-nums">
                {overview.followUpsOverdue} atrasados <span aria-hidden="true">·</span> {overview.followUpsDueToday} para hoje
              </p>
            </div>
          </div>

          {overview.urgentFollowUps.length === 0 ? (
            <div className="py-10 text-center text-xs text-gray-400">
              Todos os follow-ups estão em dia.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {overview.urgentFollowUps.slice(0, 8).map((item) => (
                <button
                  key={`${item.lead.id}:${item.due.step}`}
                  type="button"
                  onClick={() => onSelectCRM(item.crmId)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-gray-50/80 rounded-lg px-2 -mx-2 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">{item.lead.name}</p>
                    <p className="text-xs text-gray-500 truncate">
                      {item.crmName} <span aria-hidden="true">·</span> {item.due.label}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 tabular-nums ${
                      item.due.status === 'atrasado' ? 'text-rose-700' : 'text-amber-700'
                    }`}
                  >
                    {item.due.status === 'atrasado' ? `${item.due.daysLate}d atrasado` : 'Hoje'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 3. Motivos Negativos e Sem Resposta */}
        <div className="bg-white rounded-2xl border border-gray-200/80 p-6 flex flex-col justify-between">
          <div>
            <div className="mb-4">
              <h4 className="text-sm font-bold text-gray-900">Motivos de Negativa e Perda</h4>
              <p className="text-xs text-gray-500 tabular-nums">
                {overview.negativeRepliesCount} recusas reais <span aria-hidden="true">·</span> {overview.noReplyLostCount} sem resposta
              </p>
            </div>

            {overview.lossBreakdown.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-400">
                Nenhuma perda registrada no período.
              </div>
            ) : (
              <div className="space-y-4">
                {negativeOnlyLosses.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
                      Responderam negativo
                    </div>
                    {negativeOnlyLosses.slice(0, 5).map((item) => {
                      const pct =
                        overview.negativeRepliesCount > 0
                          ? Math.round((item.count / overview.negativeRepliesCount) * 100)
                          : 0;
                      return (
                        <div key={item.reason} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-gray-700 font-medium truncate pr-2">{item.reason}</span>
                            <span className="font-bold text-gray-900 tabular-nums shrink-0">
                              {item.count} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-full bg-rose-500 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {noReplyLosses.length > 0 && (
                  <div className="pt-3 border-t border-gray-100 space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                      Sem resposta / Vácuo
                    </div>
                    {noReplyLosses.map((item) => (
                      <div key={item.reason} className="flex justify-between text-xs text-gray-600 tabular-nums">
                        <span>{item.reason}</span>
                        <span className="font-semibold text-gray-900">{item.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {overview.invalidCount > 0 && (
            <div className="pt-3 mt-4 border-t border-gray-100 flex justify-between text-xs text-gray-500 tabular-nums">
              <span>Contatos inválidos (fora da taxa)</span>
              <span className="font-semibold">{overview.invalidCount}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface CRMTableRowProps {
  m: CRMFunnelMetrics;
  isExpanded: boolean;
  fuCount: number;
  onToggleExpand: () => void;
  onSelectCRM: () => void;
}

const CRMTableRow: React.FC<CRMTableRowProps> = ({
  m,
  isExpanded,
  fuCount,
  onToggleExpand,
  onSelectCRM,
}) => {
  const targetOk = m.responseTarget !== null && m.replyRate >= m.responseTarget;

  return (
    <>
      <tr className="hover:bg-gray-50/70 transition-colors">
        <td className="py-3.5 pl-5 pr-3">
          <div className="flex items-start gap-2">
            <button
              type="button"
              onClick={onToggleExpand}
              className="mt-0.5 p-1 rounded-md text-gray-400 hover:text-gray-800 hover:bg-gray-100 transition-colors shrink-0"
              aria-label={`Expandir detalhes de ${m.crm.name}`}
              aria-expanded={isExpanded}
            >
              {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            <div className="min-w-0">
              <button
                type="button"
                onClick={onSelectCRM}
                className="font-bold text-gray-900 hover:text-sky-700 transition-colors text-left inline-flex items-center gap-1 group"
              >
                <span className="truncate">{m.crm.name}</span>
                <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
              </button>
              <div className="text-xs text-gray-500 mt-0.5">
                {m.isOutbound ? 'Prospecção ativa' : 'Inbound'}
                <span aria-hidden="true"> · </span>
                {m.primaryChannel}
                <span aria-hidden="true"> · </span>
                <span className="font-medium text-gray-600">{m.currency}</span>
                {fuCount > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className={m.followUpsOverdue > 0 ? 'text-rose-700 font-semibold' : 'text-amber-700 font-semibold'}>
                      {fuCount} follow-up{fuCount > 1 ? 's' : ''}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </td>

        <td className="py-3.5 px-3 text-right tabular-nums">
          <div className={`font-semibold ${m.toContactCount > 0 ? 'text-gray-900' : 'text-gray-400'}`}>
            {m.toContactCount}
          </div>
          <div className="text-[11px] text-gray-500">{m.validLeads} total</div>
        </td>

        <td className="py-3.5 px-3 text-right tabular-nums">
          <div className="font-semibold text-gray-900">{m.contactedCount}</div>
          <div className="text-[11px] text-gray-500">
            {m.followUpsDoneCount} follow-ups
          </div>
        </td>

        <td className="py-3.5 px-3 text-right tabular-nums">
          <div className="font-bold text-sky-700">{m.repliedCount}</div>
          <div
            className={`text-[11px] font-semibold ${
              m.responseTarget !== null
                ? targetOk
                  ? 'text-emerald-700'
                  : 'text-amber-700'
                : 'text-gray-500'
            }`}
          >
            {m.replyRate.toFixed(1)}%
            {m.responseTarget !== null && ` / ${m.responseTarget}%`}
          </div>
        </td>

        <td className="py-3.5 px-3 text-right tabular-nums">
          <div className="font-bold text-emerald-700">{m.activeEngagedCount}</div>
          <div className="text-[11px] text-gray-500">
            {m.retomarCount > 0
              ? `${m.retomarCount} retomar`
              : m.meetingsReachedCount > 0
              ? `${m.meetingsReachedCount} reuniões`
              : `${m.waitingReplyCount} aguard.`}
          </div>
        </td>

        <td className="py-3.5 px-3 text-right tabular-nums">
          <div className={`font-semibold ${m.negativeRepliesCount > 0 ? 'text-rose-700' : 'text-gray-400'}`}>
            {m.negativeRepliesCount} neg.
          </div>
          <div className={`text-[11px] ${m.noReplyLostCount > 0 ? 'text-amber-700' : 'text-gray-400'}`}>
            {m.noReplyLostCount} sem resp.
          </div>
        </td>

        <td className="py-3.5 px-3 text-right tabular-nums">
          <div className={`font-bold ${m.closedCount > 0 ? 'text-emerald-700' : 'text-gray-400'}`}>
            {m.closedCount}
          </div>
          {m.closedValue > 0 && (
            <div className="text-[11px] text-emerald-700">{fmtCompactMoney(m.closedValue, m.currency)}</div>
          )}
        </td>

        <td className="py-3.5 pl-3 pr-5 text-right tabular-nums">
          <div className="font-bold text-gray-900">{fmtCompactMoney(m.projectedRevenue, m.currency)}</div>
          <div className="text-[11px] text-gray-500">Pipeline {fmtCompactMoney(m.pipelineTotal, m.currency)}</div>
        </td>
      </tr>

      {isExpanded && (
        <tr className="bg-gray-50/70">
          <td colSpan={8} className="px-6 py-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Etapas do funil */}
              <div className="md:col-span-2 space-y-2">
                <div className="text-xs font-bold text-gray-700">Etapas atuais do funil</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {m.stageBreakdown.map((st) => (
                    <div
                      key={st.id}
                      className="flex items-center justify-between bg-white border border-gray-200/80 rounded-xl px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: st.color || '#94a3b8' }}
                        />
                        <span className="text-gray-700 truncate">{st.name}</span>
                      </span>
                      <span className="font-bold text-gray-900 tabular-nums ml-2">{st.count}</span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-gray-500 tabular-nums">
                  <span>Respostas na 1ª msg: <strong className="text-gray-900">{m.repliesByStep[0]}</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>Após follow-up 1: <strong className="text-gray-900">{m.repliesByStep[1]}</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>Após follow-up 2+: <strong className="text-gray-900">{m.repliesByStep[2]}</strong></span>
                </div>
              </div>

              {/* Objeções e ação */}
              <div className="flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-gray-700">Principais motivos de perda</div>
                  {m.lossReasons.length === 0 ? (
                    <p className="text-xs text-gray-400">Sem perdas registradas.</p>
                  ) : (
                    <div className="space-y-1">
                      {m.lossReasons.slice(0, 4).map((lr) => (
                        <div key={lr.reason} className="flex items-center justify-between text-xs tabular-nums">
                          <span className={lr.isNoReply ? 'text-gray-500' : 'text-rose-700 font-medium'}>
                            {lr.reason}
                          </span>
                          <span className="font-bold text-gray-800">{lr.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onSelectCRM}
                  className="self-start inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-dark text-white text-xs font-semibold hover:bg-black transition-colors"
                >
                  <span>Abrir quadro {m.crm.name}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
};

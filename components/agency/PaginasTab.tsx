import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { supabase, useAuth } from '../../lib/supabase';
import {
  PAGES, PageGroup, PageVisitRow, PageVisitsPanel, groupVisitsByPerson, pagesForAgency,
} from './PageVisitsPanel';

const card = 'bg-white rounded-2xl border border-gray-200/80 shadow-sm';
const label = 'text-[11px] uppercase tracking-wider font-semibold text-gray-500';
const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const GROUP_INFO: { id: PageGroup; title: string; subtitle: string }[] = [
  { id: 'brasil', title: 'Brasil · Advocacia', subtitle: 'Apresentação institucional para escritórios de advocacia' },
  { id: 'exterior', title: 'Exterior · Campanha no ar dia 12', subtitle: 'Páginas por país e condição para brasileiros no exterior' },
  { id: 'personalizadas', title: 'Apresentações personalizadas', subtitle: 'Páginas preparadas para cada negócio' },
];

/** Comercial > Páginas de apresentação: resumo geral, busca/filtro por mercado e lista recolhida por página. */
export const PaginasTab: React.FC = () => {
  const { agencyId } = useAuth();
  const pages = useMemo(() => pagesForAgency(agencyId), [agencyId]);

  const [rows, setRows] = useState<PageVisitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [groupFilter, setGroupFilter] = useState<'todas' | PageGroup>('todas');
  const [search, setSearch] = useState('');

  const carregar = useCallback(async () => {
    if (!agencyId || pages.length === 0) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data } = await supabase
      .from('page_visits')
      .select('*')
      .eq('agency_id', agencyId)
      .order('created_at', { ascending: false })
      .limit(5000);
    setRows((data as PageVisitRow[]) || []);
    setLoading(false);
  }, [agencyId, pages.length]);

  useEffect(() => { carregar(); }, [carregar]);

  const rowsBySlug = useMemo(() => {
    const map: Record<string, PageVisitRow[]> = {};
    pages.forEach(([slug]) => { map[slug] = []; });
    rows.forEach(r => {
      if (map[r.page_slug]) map[r.page_slug].push(r);
    });
    return map;
  }, [pages, rows]);

  const totals = useMemo(() => {
    let peopleCount = 0;
    let visitsCount = 0;
    let waCount = 0;
    let siteCount = 0;
    pages.forEach(([slug]) => {
      const people = groupVisitsByPerson(rowsBySlug[slug] || []);
      peopleCount += people.length;
      visitsCount += people.reduce((acc, p) => acc + p.visits.length, 0);
      waCount += people.filter(p => p.wa > 0).length;
      siteCount += people.filter(p => p.site > 0).length;
    });
    return { peopleCount, visitsCount, waCount, siteCount };
  }, [pages, rowsBySlug]);

  const q = norm(search.trim());
  const visiblePages = useMemo(() => {
    return pages.filter(([slug, meta]) => {
      if (groupFilter !== 'todas' && meta.group !== groupFilter) return false;
      if (!q) return true;
      const inMeta = norm(`${meta.label} ${meta.niche} ${meta.audience} ${meta.path}`).includes(q);
      if (inMeta) return true;
      const pageRows = rowsBySlug[slug] || [];
      return pageRows.some(r => norm(`${r.visitor_name || ''} ${r.city || ''} ${r.region || ''} ${r.country || ''}`).includes(q));
    });
  }, [pages, groupFilter, q, rowsBySlug]);

  const groupCounts = useMemo(() => ({
    todas: pages.length,
    brasil: pages.filter(([, m]) => m.group === 'brasil').length,
    exterior: pages.filter(([, m]) => m.group === 'exterior').length,
    personalizadas: pages.filter(([, m]) => m.group === 'personalizadas').length,
  }), [pages]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 tracking-tight">Páginas de apresentação</h2>
          <p className="text-sm text-gray-500 mt-1">
            Apresentações por mercado e por negócio. Abra uma página para acompanhar os acessos e o tempo de leitura.
          </p>
        </div>
        <button
          type="button"
          onClick={carregar}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Atualizar
        </button>
      </div>

      {pages.length === 0 ? (
        <div className={`${card} p-10 text-center text-sm text-gray-500`}>
          Nenhuma página de apresentação configurada para esta agência.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className={`${card} p-4`}>
              <span className={label}>Pessoas que abriram</span>
              <p className="text-2xl font-bold text-gray-900 mt-2 tabular-nums">{totals.peopleCount}</p>
              <p className="text-xs text-gray-500 mt-1">visitantes identificados</p>
            </div>
            <div className={`${card} p-4`}>
              <span className={label}>Total de acessos</span>
              <p className="text-2xl font-bold text-gray-900 mt-2 tabular-nums">{totals.visitsCount}</p>
              <p className="text-xs text-gray-500 mt-1">aberturas registradas</p>
            </div>
            <div className={`${card} p-4`}>
              <span className={label}>Chamaram no WhatsApp</span>
              <p className={`text-2xl font-bold mt-2 tabular-nums ${totals.waCount > 0 ? 'text-emerald-700' : 'text-gray-900'}`}>{totals.waCount}</p>
              <p className="text-xs text-gray-500 mt-1">cliques no botão do WhatsApp</p>
            </div>
            <div className={`${card} p-4`}>
              <span className={label}>Foram para o site</span>
              <p className={`text-2xl font-bold mt-2 tabular-nums ${totals.siteCount > 0 ? 'text-sky-700' : 'text-gray-900'}`}>{totals.siteCount}</p>
              <p className="text-xs text-gray-500 mt-1">cliques para ver o site</p>
            </div>
          </div>

          <div className={`${card} p-3 flex flex-wrap items-center justify-between gap-3`}>
            <div className="flex flex-wrap items-center gap-1 bg-gray-50 rounded-xl p-1 border border-gray-100" role="group" aria-label="Filtrar apresentações">
              {([
                ['todas', `Todas (${groupCounts.todas})`],
                ['brasil', `Brasil · Advocacia (${groupCounts.brasil})`],
                ['exterior', `Exterior · Campanha dia 12 (${groupCounts.exterior})`],
                ['personalizadas', `Personalizadas (${groupCounts.personalizadas})`],
              ] as const).map(([id, text]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setGroupFilter(id)}
                  aria-pressed={groupFilter === id}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    groupFilter === id ? 'bg-[#0f1115] text-white shadow-sm' : 'text-gray-600 hover:text-gray-900 hover:bg-white'
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar página, país ou pessoa"
                aria-label="Buscar página ou visitante"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-black/5"
              />
            </div>
          </div>

          {visiblePages.length === 0 ? (
            <div className={`${card} p-8 text-center text-sm text-gray-500`}>
              Nenhuma página ou pessoa encontrada para este filtro.
            </div>
          ) : (
            <div className="space-y-6">
              {GROUP_INFO.map(g => {
                const items = visiblePages.filter(([, meta]) => meta.group === g.id);
                if (items.length === 0) return null;
                return (
                  <div key={g.id} className="space-y-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                      <h3 className="text-base font-bold text-gray-900 tracking-tight">{g.title}</h3>
                      <p className="text-xs text-gray-500">{g.subtitle}</p>
                    </div>
                    <div className={`${card} overflow-hidden divide-y divide-gray-100`}>
                      {items.map(([slug]) => (
                        <PageVisitsPanel
                          key={slug}
                          slug={slug}
                          externalRows={rowsBySlug[slug] || []}
                          externalLoading={loading}
                          onRefresh={carregar}
                          initialFilter={q && !norm(`${PAGES[slug]?.label || ''} ${PAGES[slug]?.niche || ''} ${PAGES[slug]?.audience || ''}`).includes(q) ? search : ''}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

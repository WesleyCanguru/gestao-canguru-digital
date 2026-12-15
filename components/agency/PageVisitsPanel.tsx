import React, { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import {
  Eye, Clock, MessageCircle, ChevronDown, Copy, Check, ExternalLink,
  Monitor, Smartphone, RotateCw, Globe, Search, Users,
} from 'lucide-react';
import { supabase, useAuth } from '../../lib/supabase';
import { getAppUrl } from '../../lib/appUrl';
import { geoLabel } from '../../lib/geo';

export type PageGroup = 'brasil' | 'exterior' | 'personalizadas';

export interface PageMeta {
  agency: number;
  path: string;
  label: string;
  niche: string;
  audience: string;
  group: PageGroup;
  code: string;
  tone: string;
  trackVisits?: boolean;
}

/** Páginas comerciais com portão de nome (arquivos em public/paginas, rastreio pela função page-track).
 *  Uma página por nicho. Página nova: duplicar o HTML e acrescentar o slug aqui E em PAGES da função page-track. */
export const PAGES: Record<string, PageMeta> = {
  'marcenaria-bm': {
    agency: 1,
    path: '/apresentacao/marcenaria-bm',
    label: 'Marcenaria BM',
    niche: 'Móveis planejados',
    audience: 'Apresentação personalizada · Guarulhos',
    group: 'personalizadas',
    code: 'BM',
    tone: 'bg-[#20364d]/10 text-[#20364d] border border-[#20364d]/15',
  },
  londonhelp4u: {
    agency: 1,
    path: '/apresentacao/londonhelp4u',
    label: 'LondonHelp4U',
    niche: 'Imigração · Londres',
    audience: 'Apresentação personalizada em slides · Reino Unido',
    group: 'personalizadas',
    code: 'LH',
    tone: 'bg-[#20364d]/10 text-[#20364d] border border-[#20364d]/15',
  },
  'cintia-januario': {
    agency: 1,
    path: '/apresentacao/cintia-januario',
    label: 'Cíntia Januário',
    niche: 'InterFaCi · Harmonização facial',
    audience: 'Apresentação personalizada · Guarulhos',
    group: 'personalizadas',
    code: 'CJ',
    trackVisits: false,
    tone: 'bg-[#20364d]/10 text-[#20364d] border border-[#20364d]/15',
  },
  advocacia: {
    agency: 1,
    path: '/advocacia',
    label: 'Como trabalhamos (Advocacia)',
    niche: 'Advocacia',
    audience: 'Escritórios de advocacia no Brasil · sem valores',
    group: 'brasil',
    code: 'BR',
    tone: 'bg-[#20364d]/10 text-[#20364d] border border-[#20364d]/15',
  },
  portugal: {
    agency: 1,
    path: '/portugal',
    label: 'Portugal · Campanha no ar dia 12 (€300)',
    niche: 'Portugal',
    audience: 'Brasileiros em Portugal · de €490 por €300',
    group: 'exterior',
    code: 'PT',
    tone: 'bg-emerald-50 text-emerald-800 border border-emerald-200/80',
  },
  'portugal-oferta': {
    agency: 1,
    path: '/portugal-oferta',
    label: 'Portugal · Oferta €400 (quem recebeu €490)',
    niche: 'Portugal €400',
    audience: 'Brasileiros em Portugal · condição de €400',
    group: 'exterior',
    code: 'PT €',
    tone: 'bg-amber-50 text-amber-800 border border-amber-200/80',
  },
  'reino-unido': {
    agency: 1,
    path: '/reino-unido',
    label: 'Reino Unido · Campanha no ar dia 12 (£400)',
    niche: 'Reino Unido',
    audience: 'Brasileiros no Reino Unido · de £490 por £400',
    group: 'exterior',
    code: 'UK',
    tone: 'bg-sky-50 text-sky-800 border border-sky-200/80',
  },
  irlanda: {
    agency: 1,
    path: '/irlanda',
    label: 'Irlanda · Campanha no ar dia 12 (€400)',
    niche: 'Irlanda',
    audience: 'Brasileiros na Irlanda · de €490 por €400',
    group: 'exterior',
    code: 'IE',
    tone: 'bg-violet-50 text-violet-800 border border-violet-200/80',
  },
};

export const pagesForAgency = (agencyId?: number | null) =>
  Object.entries(PAGES).filter(([, p]) => p.agency === agencyId);

export type PageVisitRow = {
  id: number;
  page_slug: string;
  visitor_id: string;
  visitor_name: string | null;
  session_id: string;
  event_type: 'open' | 'read_time' | 'whatsapp_click' | 'site_click';
  seconds: number | null;
  slides?: Record<string, number> | null;
  max_slide?: number | null;
  visit_number: number | null;
  user_agent: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  created_at: string;
};

type Visit = { session: string; at: string; geo: string; ua: string | null; seconds: number; wa: boolean; site: boolean; slides?: Record<string, number> | null; maxSlide?: number | null };
export type VisitorPerson = { id: string; name: string; page: string; visits: Visit[]; total: number; wa: number; site: number; last: string };

const fmtDur = (s: number) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min${Math.round(s % 60) ? ` ${Math.round(s % 60)} s` : ''}`);

const device = (ua?: string | null) => {
  const u = ua || '';
  const mobile = /iPhone|Android.+Mobile|Mobile Safari/i.test(u);
  const name = /iPhone/i.test(u) ? 'iPhone' : /iPad/i.test(u) ? 'iPad' : /Android/i.test(u) ? 'Android' : /Mac OS X|Macintosh/i.test(u) ? 'Mac' : /Windows/i.test(u) ? 'Windows' : 'Outro';
  const browser = /Instagram/i.test(u) ? 'Instagram' : /FBAN|FBAV/i.test(u) ? 'Facebook' : /WhatsApp/i.test(u) ? 'WhatsApp' : /Edg\//i.test(u) ? 'Edge'
    : /OPR\//i.test(u) ? 'Opera' : /SamsungBrowser/i.test(u) ? 'Samsung' : /CriOS|Chrome\//i.test(u) ? 'Chrome' : /FxiOS|Firefox/i.test(u) ? 'Firefox' : /Safari/i.test(u) ? 'Safari' : 'Outro';
  return { mobile, name, browser };
};

export function groupVisitsByPerson(rows: PageVisitRow[]): VisitorPerson[] {
  const readBy: Record<string, number> = {};
  const waBy: Record<string, boolean> = {};
  const siteBy: Record<string, boolean> = {};
  const slidesBy: Record<string, { slides: Record<string, number> | null; max: number | null }> = {};
  rows.forEach(r => {
    if (r.event_type === 'read_time' && r.slides) slidesBy[r.session_id] = { slides: r.slides, max: r.max_slide ?? null };
    if (r.event_type === 'site_click') siteBy[r.session_id] = true;
    if (r.event_type === 'read_time') readBy[r.session_id] = Math.max(readBy[r.session_id] || 0, r.seconds || 0);
    if (r.event_type === 'whatsapp_click') waBy[r.session_id] = true;
  });
  const map = new Map<string, VisitorPerson>();
  rows.filter(r => r.event_type === 'open').forEach(r => {
    const key = `${r.page_slug}|${r.visitor_id}`;
    if (!map.has(key)) map.set(key, { id: key, name: r.visitor_name || 'Sem nome', page: r.page_slug, visits: [], total: 0, wa: 0, site: 0, last: r.created_at });
    const p = map.get(key)!;
    const secs = readBy[r.session_id] || 0;
    p.visits.push({ session: r.session_id, at: r.created_at, geo: geoLabel(r), ua: r.user_agent, seconds: secs, wa: !!waBy[r.session_id], site: !!siteBy[r.session_id], slides: slidesBy[r.session_id]?.slides ?? null, maxSlide: slidesBy[r.session_id]?.max ?? null });
    p.total += secs;
    if (waBy[r.session_id]) p.wa += 1;
    if (siteBy[r.session_id]) p.site += 1;
    if (r.created_at > p.last) p.last = r.created_at;
  });
  return [...map.values()].sort((a, b) => (a.last < b.last ? 1 : -1));
}

const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

interface PageVisitsPanelProps {
  slug: string;
  externalRows?: PageVisitRow[];
  externalLoading?: boolean;
  onRefresh?: () => void;
  defaultExpanded?: boolean;
  initialFilter?: string;
}

/** Comercial > Páginas de apresentação: linha recolhida por página com ações rápidas (Ver, Copiar link)
 *  e dois níveis expansíveis: 1) pessoas que abriram a página, 2) visitas individuais de cada pessoa. */
export const PageVisitsPanel: React.FC<PageVisitsPanelProps> = ({
  slug,
  externalRows,
  externalLoading,
  onRefresh,
  defaultExpanded = false,
  initialFilter = '',
}) => {
  const { agencyId } = useAuth();
  const page = PAGES[slug];
  const isAllowed = !!page && page.agency === agencyId;
  const trackVisits = page?.trackVisits !== false;

  const [ownRows, setOwnRows] = useState<PageVisitRow[]>([]);
  const [ownLoading, setOwnLoading] = useState(externalRows === undefined);
  const [reload, setReload] = useState(0);

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [openPerson, setOpenPerson] = useState<string | null>(null);
  const [personQuery, setPersonQuery] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialFilter && trackVisits) setExpanded(true);
  }, [initialFilter, trackVisits]);

  useEffect(() => {
    if (externalRows !== undefined || !agencyId || !isAllowed || !trackVisits) return;
    let active = true;
    (async () => {
      setOwnLoading(true);
      const { data } = await supabase
        .from('page_visits')
        .select('*')
        .eq('agency_id', agencyId)
        .eq('page_slug', slug)
        .order('created_at', { ascending: false })
        .limit(2000);
      if (!active) return;
      setOwnRows((data as PageVisitRow[]) || []);
      setOwnLoading(false);
    })();
    return () => { active = false; };
  }, [agencyId, slug, isAllowed, reload, externalRows, trackVisits]);

  const rows = externalRows !== undefined ? externalRows : ownRows;
  const loading = externalRows !== undefined ? !!externalLoading : ownLoading;

  const people = useMemo(() => groupVisitsByPerson(rows), [rows]);

  const activeQuery = norm((personQuery || initialFilter).trim());
  const filteredPeople = useMemo(() => {
    if (!activeQuery) return people;
    return people.filter(p =>
      norm(`${p.name} ${p.visits.map(v => v.geo).join(' ')}`).includes(activeQuery)
    );
  }, [people, activeQuery]);

  if (!isAllowed) return null;

  const totalVisits = people.reduce((acc, p) => acc + p.visits.length, 0);
  const waCount = people.filter(p => p.wa > 0).length;
  const siteCount = people.filter(p => p.site > 0).length;
  const fullUrl = `${getAppUrl()}${page.path}`;
  const Heading = trackVisits ? 'button' : 'div';

  const copyLink = () => {
    navigator.clipboard?.writeText(fullUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const handleRefresh = () => {
    if (onRefresh) onRefresh();
    else setReload(r => r + 1);
  };

  return (
    <section aria-label={page.label}>
      <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-gray-50/40 transition-colors">
        <Heading
          {...(trackVisits ? { type: 'button' as const, onClick: () => setExpanded(prev => !prev), 'aria-expanded': expanded } : {})}
          className="flex items-start gap-3.5 text-left min-w-0 flex-1 group"
        >
          <span className={`w-10 h-10 rounded-xl text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${page.tone}`}>
            {page.code}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h3 className="text-[15px] font-bold text-gray-900 group-hover:text-[#20364d] transition-colors">
                {page.label}
              </h3>
              <span className="font-mono text-xs text-gray-400">{page.path}</span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">{page.audience}</p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 mt-2 tabular-nums">
              {!trackVisits ? (
                <span>Acesso direto · estatísticas indisponíveis</span>
              ) : loading ? (
                <span>Carregando visitas...</span>
              ) : people.length === 0 ? (
                <span>Nenhum acesso registrado ainda</span>
              ) : (
                <>
                  <span className="font-semibold text-gray-800">{people.length} {people.length === 1 ? 'pessoa' : 'pessoas'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{totalVisits} {totalVisits === 1 ? 'acesso' : 'acessos'}</span>
                  <span aria-hidden="true">·</span>
                  <span className={waCount > 0 ? 'font-semibold text-emerald-700' : ''}>{waCount} WhatsApp</span>
                  <span aria-hidden="true">·</span>
                  <span className={siteCount > 0 ? 'font-semibold text-sky-700' : ''}>{siteCount} no site</span>
                </>
              )}
            </div>
          </div>
        </Heading>

        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-14 lg:pl-0">
          <a
            href={trackVisits ? `${page.path}?preview` : page.path}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink size={14} /> Ver
          </a>
          <button
            type="button"
            onClick={copyLink}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              copied ? 'bg-emerald-700 text-white' : 'bg-[#0f1115] text-white hover:bg-gray-800'
            }`}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Link copiado' : 'Copiar link'}
          </button>
          {trackVisits && <button
            type="button"
            onClick={() => setExpanded(prev => !prev)}
            aria-expanded={expanded}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              expanded
                ? 'bg-[#20364d] border-[#20364d] text-white'
                : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            <Users size={14} />
            <span className="tabular-nums">{people.length}</span>
            <ChevronDown size={14} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>}
        </div>
      </div>

      {trackVisits && expanded && (
        <div className="border-t border-gray-100 bg-gray-50/50">
          <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100">
            <div className="flex items-center gap-2 text-xs text-gray-600">
              <span className="font-semibold text-gray-800">Quem abriu esta página</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{filteredPeople.length} de {people.length}</span>
            </div>
            <div className="flex items-center gap-2 flex-1 justify-end max-w-sm">
              {people.length > 3 && (
                <div className="relative flex-1 min-w-[160px]">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    value={personQuery}
                    onChange={e => setPersonQuery(e.target.value)}
                    placeholder="Buscar pessoa ou cidade"
                    aria-label={`Buscar visitante em ${page.label}`}
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-black/5"
                  />
                </div>
              )}
              <button
                type="button"
                onClick={handleRefresh}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RotateCw size={13} className={loading ? 'animate-spin' : ''} /> Atualizar
              </button>
            </div>
          </div>

          {loading ? (
            <p className="px-5 py-6 text-sm text-gray-500">Carregando acessos...</p>
          ) : filteredPeople.length === 0 ? (
            <div className="px-5 py-7 text-sm text-gray-500">
              {people.length === 0 ? 'Ninguém abriu esta página ainda.' : 'Nenhuma pessoa encontrada para essa busca.'}
            </div>
          ) : (
            <ul className="divide-y divide-gray-100 bg-white">
              {filteredPeople.map(p => {
                const isOpen = openPerson === p.id;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setOpenPerson(isOpen ? null : p.id)}
                      aria-expanded={isOpen}
                      className="w-full text-left px-5 py-3.5 flex flex-wrap items-center gap-x-6 gap-y-2.5 hover:bg-gray-50/70 transition-colors"
                    >
                      <div className="min-w-0 flex-1 basis-52">
                        <p className="font-semibold text-sm text-gray-900 truncate">{p.name}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{p.visits[0]?.geo || 'Localização não identificada'}</p>
                      </div>
                      <div className="text-xs">
                        <p className="text-[11px] text-gray-400">Visitas</p>
                        <p className="font-semibold text-gray-900 inline-flex items-center gap-1 tabular-nums mt-0.5"><Eye size={13} /> {p.visits.length}</p>
                      </div>
                      <div className="text-xs">
                        <p className="text-[11px] text-gray-400">Última visita</p>
                        <p className="font-semibold text-gray-900 tabular-nums mt-0.5">{dayjs(p.last).format('DD/MM [às] HH:mm')}</p>
                      </div>
                      <div className="text-xs">
                        <p className="text-[11px] text-gray-400">Tempo total</p>
                        <p className="font-semibold text-gray-900 inline-flex items-center gap-1 tabular-nums mt-0.5"><Clock size={13} /> {fmtDur(p.total)}</p>
                      </div>
                      <div className="text-xs">
                        <p className="text-[11px] text-gray-400">WhatsApp</p>
                        <p className={`font-semibold inline-flex items-center gap-1 mt-0.5 ${p.wa ? 'text-emerald-700' : 'text-gray-700'}`}>
                          <MessageCircle size={13} /> {p.wa ? 'Clicou' : 'Não clicou'}
                        </p>
                      </div>
                      <div className="text-xs">
                        <p className="text-[11px] text-gray-400">Site</p>
                        <p className={`font-semibold inline-flex items-center gap-1 mt-0.5 ${p.site ? 'text-sky-700' : 'text-gray-700'}`}>
                          <Globe size={13} /> {p.site ? 'Clicou' : 'Não clicou'}
                        </p>
                      </div>
                      <span className="p-1.5 rounded-lg text-gray-500 ml-auto">
                        <ChevronDown size={16} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                      </span>
                    </button>

                    {isOpen && (
                      <div className="border-t border-gray-100 overflow-x-auto bg-gray-50/70">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-[11px] text-gray-400 uppercase tracking-wider text-left">
                              <th className="px-5 py-2.5 font-semibold">Quando</th>
                              <th className="px-5 py-2.5 font-semibold">De onde</th>
                              <th className="px-5 py-2.5 font-semibold">Aparelho</th>
                              <th className="px-5 py-2.5 font-semibold">Navegador</th>
                              <th className="px-5 py-2.5 font-semibold">Ficou</th>
                              <th className="px-5 py-2.5 font-semibold">WhatsApp</th>
                              <th className="px-5 py-2.5 font-semibold">Site</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {p.visits.map(v => {
                              const d = device(v.ua);
                              return (
                                <tr key={v.session}>
                                  <td className="px-5 py-2.5 whitespace-nowrap tabular-nums text-gray-900">{dayjs(v.at).format('DD/MM/YYYY [às] HH:mm')}</td>
                                  <td className="px-5 py-2.5 whitespace-nowrap text-gray-600">{v.geo || '–'}</td>
                                  <td className="px-5 py-2.5 whitespace-nowrap text-gray-800"><span className="inline-flex items-center gap-1.5">{d.mobile ? <Smartphone size={14} /> : <Monitor size={14} />} {d.name}</span></td>
                                  <td className="px-5 py-2.5 whitespace-nowrap text-gray-600">{d.browser}</td>
                                  <td className="px-5 py-2.5 tabular-nums text-gray-800">
                                    <span className="whitespace-nowrap">{v.seconds ? fmtDur(v.seconds) : '–'}</span>
                                    {v.slides && (
                                      <span className="block text-[11px] text-gray-500 mt-0.5 max-w-[260px]" title="Tempo em cada slide">
                                        {v.maxSlide ? `Até o slide ${v.maxSlide} · ` : ''}
                                        {Object.entries(v.slides).sort((a, b) => Number(a[0]) - Number(b[0])).map(([k, n]) => `${k}: ${fmtDur(n)}`).join(' · ')}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-5 py-2.5">{v.wa ? <span className="text-emerald-700 font-semibold">Clicou</span> : '–'}</td>
                                  <td className="px-5 py-2.5">{v.site ? <span className="text-sky-700 font-semibold">Clicou</span> : '–'}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

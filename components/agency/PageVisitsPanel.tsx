import React, { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Eye, Clock, MessageCircle, ChevronDown, Copy, ExternalLink, Monitor, Smartphone, RotateCw, Globe } from 'lucide-react';
import { supabase, useAuth } from '../../lib/supabase';
import { getAppUrl } from '../../lib/appUrl';
import { geoLabel } from '../../lib/geo';

/** Páginas comerciais com portão de nome (arquivos em public/paginas, rastreio pela função page-track).
 *  Uma página por nicho. Página nova: duplicar o HTML e acrescentar o slug aqui E em PAGES da função page-track. */
export const PAGES: Record<string, { agency: number; path: string; label: string; niche: string }> = {
  advocacia: { agency: 1, path: '/advocacia', label: 'Como trabalhamos (advocacia)', niche: 'Advocacia' },
  portugal: { agency: 1, path: '/portugal', label: 'Campanha no ar dia 12', niche: 'Portugal' },
  'reino-unido': { agency: 1, path: '/reino-unido', label: 'Campanha no ar dia 12', niche: 'Reino Unido' },
  irlanda: { agency: 1, path: '/irlanda', label: 'Campanha no ar dia 12', niche: 'Irlanda' },
  'portugal-oferta': { agency: 1, path: '/portugal-oferta', label: 'Oferta €400 (quem recebeu €490)', niche: 'Portugal €400' },
};
export const pagesForAgency = (agencyId?: number | null) => Object.entries(PAGES).filter(([, p]) => p.agency === agencyId);

type Row = {
  id: number; page_slug: string; visitor_id: string; visitor_name: string | null; session_id: string;
  event_type: 'open' | 'read_time' | 'whatsapp_click' | 'site_click'; seconds: number | null; visit_number: number | null;
  user_agent: string | null; city: string | null; region: string | null; country: string | null; created_at: string;
};
type Visit = { session: string; at: string; geo: string; ua: string | null; seconds: number; wa: boolean; site: boolean };
type Person = { id: string; name: string; page: string; visits: Visit[]; total: number; wa: number; site: number; last: string };

const fmtDur = (s: number) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min${Math.round(s % 60) ? ` ${Math.round(s % 60)} s` : ''}`);
const device = (ua?: string | null) => {
  const u = ua || '';
  const mobile = /iPhone|Android.+Mobile|Mobile Safari/i.test(u);
  const name = /iPhone/i.test(u) ? 'iPhone' : /iPad/i.test(u) ? 'iPad' : /Android/i.test(u) ? 'Android' : /Mac OS X|Macintosh/i.test(u) ? 'Mac' : /Windows/i.test(u) ? 'Windows' : 'Outro';
  const browser = /Instagram/i.test(u) ? 'Instagram' : /FBAN|FBAV/i.test(u) ? 'Facebook' : /WhatsApp/i.test(u) ? 'WhatsApp' : /Edg\//i.test(u) ? 'Edge'
    : /OPR\//i.test(u) ? 'Opera' : /SamsungBrowser/i.test(u) ? 'Samsung' : /CriOS|Chrome\//i.test(u) ? 'Chrome' : /FxiOS|Firefox/i.test(u) ? 'Firefox' : /Safari/i.test(u) ? 'Safari' : 'Outro';
  return { mobile, name, browser };
};

/** Comercial > Páginas de apresentação: um quadro por página (nicho). Quem abriu, quantas vezes, por quanto tempo,
 *  se chamou no WhatsApp e se clicou no site da Canguru. */
export const PageVisitsPanel: React.FC<{ slug: string }> = ({ slug }) => {
  const { agencyId } = useAuth();
  const page = PAGES[slug];
  const pages = useMemo(() => (page && page.agency === agencyId ? [[slug, page] as const] : []), [slug, page, agencyId]);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!agencyId || !pages.length) return;
    (async () => {
      setLoading(true);
      const { data } = await supabase.from('page_visits').select('*').eq('agency_id', agencyId).eq('page_slug', slug).order('created_at', { ascending: false }).limit(2000);
      setRows((data as Row[]) || []);
      setLoading(false);
    })();
  }, [agencyId, slug, pages.length, reload]);

  const people = useMemo<Person[]>(() => {
    const readBy: Record<string, number> = {};
    const waBy: Record<string, boolean> = {};
    const siteBy: Record<string, boolean> = {};
    rows.forEach(r => {
      if (r.event_type === 'site_click') siteBy[r.session_id] = true;
      if (r.event_type === 'read_time') readBy[r.session_id] = Math.max(readBy[r.session_id] || 0, r.seconds || 0);
      if (r.event_type === 'whatsapp_click') waBy[r.session_id] = true;
    });
    const map = new Map<string, Person>();
    rows.filter(r => r.event_type === 'open').forEach(r => {
      const key = `${r.page_slug}|${r.visitor_id}`;
      if (!map.has(key)) map.set(key, { id: key, name: r.visitor_name || 'Sem nome', page: r.page_slug, visits: [], total: 0, wa: 0, site: 0, last: r.created_at });
      const p = map.get(key)!;
      const secs = readBy[r.session_id] || 0;
      p.visits.push({ session: r.session_id, at: r.created_at, geo: geoLabel(r), ua: r.user_agent, seconds: secs, wa: !!waBy[r.session_id], site: !!siteBy[r.session_id] });
      p.total += secs;
      if (waBy[r.session_id]) p.wa += 1;
      if (siteBy[r.session_id]) p.site += 1;
      if (r.created_at > p.last) p.last = r.created_at;
    });
    return [...map.values()].sort((a, b) => (a.last < b.last ? 1 : -1));
  }, [rows]);

  if (!pages.length) return null;

  const totalVisits = people.reduce((acc, p) => acc + p.visits.length, 0);
  const waCount = people.filter(p => p.wa > 0).length;
  const siteCount = people.filter(p => p.site > 0).length;

  const copy = (path: string) => {
    navigator.clipboard?.writeText(`${getAppUrl()}${path}`);
    setToast('Link copiado.'); setTimeout(() => setToast(''), 1800);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-gray-200/80 p-5 flex flex-col justify-between">
          <span className="text-xs font-medium text-gray-500">Pessoas que abriram</span>
          <div className="mt-2">
            <div className="text-2xl font-bold text-gray-900 tabular-nums">{people.length}</div>
            <p className="text-xs text-gray-500 mt-1">visitantes identificados</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200/80 p-5 flex flex-col justify-between">
          <span className="text-xs font-medium text-gray-500">Total de acessos</span>
          <div className="mt-2">
            <div className="text-2xl font-bold text-gray-900 tabular-nums">{totalVisits}</div>
            <p className="text-xs text-gray-500 mt-1">aberturas registradas</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200/80 p-5 flex flex-col justify-between">
          <span className="text-xs font-medium text-gray-500">Chamaram no WhatsApp</span>
          <div className="mt-2">
            <div className={`text-2xl font-bold tabular-nums ${waCount > 0 ? 'text-emerald-700' : 'text-gray-900'}`}>{waCount}</div>
            <p className="text-xs text-gray-500 mt-1">clicaram no botão do WhatsApp</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200/80 p-5 flex flex-col justify-between">
          <span className="text-xs font-medium text-gray-500">Foram para o site</span>
          <div className="mt-2">
            <div className={`text-2xl font-bold tabular-nums ${siteCount > 0 ? 'text-sky-700' : 'text-gray-900'}`}>{siteCount}</div>
            <p className="text-xs text-gray-500 mt-1">clicaram para ver o site</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 mb-1.5">{page.niche}</span>
            <h3 className="text-base font-bold text-gray-900">{page.label}</h3>
            <p className="text-xs text-gray-500 mt-0.5 truncate">{getAppUrl()}{page.path}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            {pages.map(([pSlug, p]) => (
              <React.Fragment key={pSlug}>
                <a href={`${p.path}?preview`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors">
                  <ExternalLink size={14} /> Ver
                </a>
                <button onClick={() => copy(p.path)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-900 text-white text-xs font-semibold hover:bg-gray-800 transition-colors">
                  <Copy size={14} /> Copiar link
                </button>
              </React.Fragment>
            ))}
            <button onClick={() => setReload(r => r + 1)} disabled={loading} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50" aria-label="Atualizar" title="Atualizar">
              <RotateCw size={14} className={loading ? 'animate-spin' : ''} /> Atualizar
            </button>
          </div>
        </div>

        {loading ? (
          <p className="px-5 pb-5 text-sm text-gray-400">Carregando...</p>
        ) : people.length === 0 ? (
          <div className="border-t border-gray-100 px-5 py-8 text-sm text-gray-500">Ninguém abriu esta página ainda.</div>
        ) : (
          <ul className="border-t border-gray-100 divide-y divide-gray-100">
            {people.map(p => {
              const isOpen = open === p.id;
              return (
                <li key={p.id}>
                  <div className="px-5 py-4 flex flex-wrap items-center gap-x-6 gap-y-3 hover:bg-gray-50/40 transition-colors">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-semibold text-gray-900 truncate">{p.name}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{p.visits[0]?.geo || 'Localização não identificada'}</p>
                    </div>
                    <div className="text-sm"><p className="text-[11px] text-gray-400">Visitas</p><p className="font-semibold text-gray-900 inline-flex items-center gap-1 tabular-nums"><Eye size={14} /> {p.visits.length}</p></div>
                    <div className="text-sm"><p className="text-[11px] text-gray-400">Última visita</p><p className="font-semibold text-gray-900 tabular-nums">{dayjs(p.last).format('DD/MM [às] HH:mm')}</p></div>
                    <div className="text-sm"><p className="text-[11px] text-gray-400">Tempo total</p><p className="font-semibold text-gray-900 inline-flex items-center gap-1 tabular-nums"><Clock size={14} /> {fmtDur(p.total)}</p></div>
                    <div className="text-sm"><p className="text-[11px] text-gray-400">WhatsApp</p><p className={`font-semibold inline-flex items-center gap-1 ${p.wa ? 'text-emerald-700' : 'text-gray-900'}`}><MessageCircle size={14} /> {p.wa ? 'Clicou' : 'Não clicou'}</p></div>
                    <div className="text-sm"><p className="text-[11px] text-gray-400">Site</p><p className={`font-semibold inline-flex items-center gap-1 ${p.site ? 'text-sky-700' : 'text-gray-900'}`}><Globe size={14} /> {p.site ? 'Clicou' : 'Não clicou'}</p></div>
                    <button onClick={() => setOpen(isOpen ? null : p.id)} className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 ml-auto" aria-label="Ver cada visita">
                      <ChevronDown size={16} className={isOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
                    </button>
                  </div>
                  {isOpen && (
                    <div className="border-t border-gray-100 overflow-x-auto bg-gray-50/40">
                      <table className="w-full text-sm">
                        <thead><tr className="text-[11px] text-gray-400 uppercase tracking-wider text-left">
                          <th className="px-5 py-2.5 font-semibold">Quando</th>
                          <th className="px-5 py-2.5 font-semibold">De onde</th>
                          <th className="px-5 py-2.5 font-semibold">Aparelho</th>
                          <th className="px-5 py-2.5 font-semibold">Navegador</th>
                          <th className="px-5 py-2.5 font-semibold">Ficou</th>
                          <th className="px-5 py-2.5 font-semibold">WhatsApp</th>
                          <th className="px-5 py-2.5 font-semibold">Site</th>
                        </tr></thead>
                        <tbody className="divide-y divide-gray-100">
                          {p.visits.map(v => {
                            const d = device(v.ua);
                            return (
                              <tr key={v.session}>
                                <td className="px-5 py-2.5 whitespace-nowrap tabular-nums">{dayjs(v.at).format('DD/MM/YYYY [às] HH:mm')}</td>
                                <td className="px-5 py-2.5 whitespace-nowrap text-gray-600">{v.geo || '–'}</td>
                                <td className="px-5 py-2.5 whitespace-nowrap"><span className="inline-flex items-center gap-1.5">{d.mobile ? <Smartphone size={14} /> : <Monitor size={14} />} {d.name}</span></td>
                                <td className="px-5 py-2.5 whitespace-nowrap text-gray-600">{d.browser}</td>
                                <td className="px-5 py-2.5 whitespace-nowrap tabular-nums">{v.seconds ? fmtDur(v.seconds) : '–'}</td>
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
      {toast && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-sm px-4 py-2.5 rounded-full shadow-lg z-50">{toast}</div>}
    </div>
  );
};

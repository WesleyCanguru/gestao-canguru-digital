import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Copy, MessageCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getAppUrl } from '../../lib/appUrl';
import { Client } from '../../types';
import { firstNameOf } from '../../lib/names';
import { clientAdPlatforms } from '../../lib/adPlatforms';
import { DEFAULT_ACCESS_EMAIL, META_ACCESS_EMAIL } from '../../lib/accessGuides';
import { MsgFacts, MsgId, MsgLang, Pending, buildMessages, nextMessageId } from '../../lib/onboardingMessages';

type AccessRow = { platform: 'meta' | 'google'; status: string };
type StrategyLite = { status: string; public_token?: string | null } | null;
type ChkItem = { id: string; title: string; is_completed: boolean };

// Itens do checklist da equipe ligados às mensagens (pelo começo do título do modelo da Joey)
const CHK = {
  welcome: /^Mandar a mensagem de boas-vindas/i,
  adAccess: /^\[Cliente\] Dar acesso às plataformas/i,
  tracking: /^\[Cliente\] Dar acesso ao GA4/i,
  strategySent: /^Mandar o link da estratégia/i,
  liveSent: /^Avisar no grupo que está no ar/i,
};
const MARKS: Partial<Record<MsgId, RegExp>> = { boas_vindas: CHK.welcome, estrategia: CHK.strategySent, no_ar: CHK.liveSent };

/**
 * Mensagens prontas para o grupo de WhatsApp, montadas com o que já aconteceu.
 * O que o Pouch já sabe (acesso conferido, estratégia enviada) ou o que a equipe ticou no checklist não é pedido de novo.
 */
export const GroupMessagesCard: React.FC<{
  client: Client; lang: MsgLang; access: AccessRow[]; strategy: StrategyLite; liveAt: string | null;
  refreshKey: number; onChecklistChanged: () => void;
}> = ({ client, lang, access, strategy, liveAt, refreshKey, onChecklistChanged }) => {
  const [items, setItems] = useState<ChkItem[]>([]);
  const [agencyEmail, setAgencyEmail] = useState<string | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [open, setOpen] = useState<MsgId | 'none' | null>(null); // null = abre a da vez
  const [copied, setCopied] = useState<MsgId | null>(null);

  useEffect(() => {
    supabase.from('onboarding_checklist').select('id, title, is_completed').eq('client_id', client.id).is('parent_id', null)
      .then(({ data }) => setItems((data as ChkItem[]) || []));
  }, [client.id, refreshKey]);
  useEffect(() => {
    supabase.from('agencies').select('access_email').eq('id', client.agency_id).maybeSingle()
      .then(({ data }) => setAgencyEmail((data as any)?.access_email || null));
    supabase.from('client_members').select('email').eq('client_id', client.id).eq('is_active', true).limit(1)
      .then(({ data }) => setLoginEmail(((data as any[]) || [])[0]?.email || ''));
  }, [client.id, client.agency_id]);

  const chkDone = (re: RegExp) => items.some(i => re.test(i.title) && i.is_completed);
  const tsd = (client as any).traffic_strategy_data || {};
  const hasTraffic = ((client.services as string[]) || []).includes('Tráfego Pago');

  const facts: MsgFacts = useMemo(() => {
    const pending: Pending[] = [];
    const weCreate: Pending[] = [];
    if (hasTraffic) {
      const adDone = chkDone(CHK.adAccess);
      clientAdPlatforms(client as any).forEach(p => {
        const key: Pending = p === 'google' ? 'google_ads' : 'meta';
        const st = access.find(a => a.platform === p)?.status;
        if (st === 'agency_creating') weCreate.push(key);
        else if (st !== 'verified' && !adDone) pending.push(key);
      });
      const trackDone = chkDone(CHK.tracking);
      (['ga4', 'gtm'] as const).forEach(t => {
        const r = (tsd.acessos_rastreamento || {})[t];
        if (r?.status === 'agency_creating' || r?.situation === 'needs_account') weCreate.push(t);
        else if (!trackDone) pending.push(t);
      });
    }
    const sentLike = !!strategy && strategy.status !== 'draft' && !!strategy.public_token;
    return {
      lang, clientName: client.name, firstName: firstNameOf(client.responsible) || client.name,
      portalUrl: getAppUrl(), loginEmail: loginEmail || client.email || '',
      accessEmail: agencyEmail || DEFAULT_ACCESS_EMAIL, metaAccessEmail: META_ACCESS_EMAIL,
      pending, weCreate,
      strategyLink: sentLike ? `${getAppUrl()}/e/${strategy!.public_token}` : '',
      strategyApproved: strategy?.status === 'approved', liveAt,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, lang, access, strategy, liveAt, items, agencyEmail, loginEmail]);

  const messages = buildMessages(facts);
  const nextId = nextMessageId(facts, chkDone(CHK.welcome));
  const shown = open === null ? nextId : open;

  const markSent = async (id: MsgId) => {
    const re = MARKS[id];
    const it = re && items.find(i => re.test(i.title) && !i.is_completed);
    if (!it) return;
    setItems(list => list.map(x => (x.id === it.id ? { ...x, is_completed: true } : x)));
    await supabase.from('onboarding_checklist').update({ is_completed: true, completed_at: new Date().toISOString() }).eq('id', it.id);
    onChecklistChanged();
  };
  const copy = (id: MsgId, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(id); setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div className="p-5 rounded-2xl border border-gray-200 bg-white">
      <div className="flex items-center gap-2 mb-1">
        <MessageCircle size={16} className="text-emerald-600" />
        <h4 className="text-sm font-bold text-gray-900">Mensagens para o grupo</h4>
        <span className="ml-auto text-[11px] font-semibold uppercase text-gray-400">{lang}</span>
      </div>
      <p className="text-xs text-gray-500 mb-3">
        Montadas com o que já aconteceu. O que estiver conferido no Pouch ou ticado no checklist não é pedido de novo.
        {facts.weCreate.length > 0 && ` Nós criamos: ${facts.weCreate.map(p => ({ google_ads: 'Google Ads', meta: 'Meta', ga4: 'GA4', gtm: 'GTM' })[p]).join(', ')}.`}
      </p>
      <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
        {messages.map(m => {
          const isOpen = shown === m.id;
          const markRe = MARKS[m.id];
          const alreadyMarked = markRe ? chkDone(markRe) : false;
          return (
            <li key={m.id}>
              <button type="button" onClick={() => setOpen(isOpen ? 'none' : m.id)}
                className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50">
                <span className="min-w-0 flex-1">
                  <span className="text-sm font-semibold text-gray-900">{m.title}</span>
                  {m.id === nextId && <span className="ml-2 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-gray-900 text-white">Da vez</span>}
                  {alreadyMarked && <span className="ml-2 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">Enviada</span>}
                  <span className="block text-xs text-gray-500">{m.when}</span>
                </span>
                <ChevronDown size={15} className={`shrink-0 text-gray-400 transition ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="px-3 pb-3">
                  <pre className="whitespace-pre-wrap font-sans text-sm text-gray-800 bg-gray-50 rounded-lg p-3 border border-gray-100">{m.text}</pre>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" onClick={() => copy(m.id, m.text)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gray-900 text-white text-xs font-semibold">
                      {copied === m.id ? <Check size={13} /> : <Copy size={13} />} {copied === m.id ? 'Copiada' : 'Copiar'}
                    </button>
                    {markRe && !alreadyMarked && items.some(i => markRe.test(i.title)) && (
                      <button type="button" onClick={() => markSent(m.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                        <Check size={13} /> Marcar como enviada no checklist
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

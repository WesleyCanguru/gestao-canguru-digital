import React, { useEffect, useState } from 'react';
import { Check, Copy, Eye, Loader2 } from 'lucide-react';
import { supabase, useAuth } from '../../lib/supabase';
import { getAppUrl } from '../../lib/appUrl';
import { Client } from '../../types';
import { ClientMenuKey, CLIENT_MENU_OPTIONS, isClientMenuOn } from '../../lib/clientMenu';
import { ClientMenuToggles } from './ClientMenuToggles';

/**
 * Card do onboarding: "o que o cliente vê no portal".
 * O cliente já cria login e senha no cadastro, então os menus valem desde o primeiro dia.
 * Aqui a equipe confere os menus pelo serviço, vê como cliente e copia a mensagem com o link do painel.
 */
export const ClientPortalAccessCard: React.FC<{ client: Client; lang: 'pt' | 'en' | 'es'; onChanged: () => void }> = ({ client, lang, onChanged }) => {
  const { viewAsClient } = useAuth();
  const [fs, setFs] = useState<Record<string, any>>((client as any).features_settings || {});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [logins, setLogins] = useState<{ email: string | null; is_active: boolean }[] | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => { setFs((client as any).features_settings || {}); }, [client]);
  useEffect(() => {
    supabase.from('client_members').select('email, is_active').eq('client_id', client.id)
      .then(({ data }) => setLogins((data as any[]) || []));
  }, [client.id]);

  const current = { services: client.services as string[], features_settings: fs };
  const visible = CLIENT_MENU_OPTIONS.filter(o => isClientMenuOn(current, o.key)).map(o => o.label);

  const save = async (next: Record<string, any>) => {
    const before = fs;
    setFs(next); setSaving(true); setErr('');
    // Lê o valor atual do banco para não apagar o que outra tela gravou em features_settings
    const { data } = await supabase.from('clients').select('features_settings').eq('id', client.id).maybeSingle();
    const base = { ...((data as any)?.features_settings || {}) };
    CLIENT_MENU_OPTIONS.forEach(o => { delete base[o.key]; });
    delete base.is_lead_tracking_enabled;
    CLIENT_MENU_OPTIONS.forEach(o => { if (typeof next[o.key] === 'boolean') base[o.key] = next[o.key]; });
    if (typeof next.is_lead_tracking_enabled === 'boolean') base.is_lead_tracking_enabled = next.is_lead_tracking_enabled;
    const { error } = await supabase.from('clients').update({ features_settings: base }).eq('id', client.id);
    setSaving(false);
    if (error) { setFs(before); setErr(error.message); return; }
    onChanged();
  };
  const toggle = (key: ClientMenuKey, val: boolean) => save({ ...fs, [key]: val });
  const reset = (key: ClientMenuKey) => {
    const next = { ...fs }; delete next[key];
    if (key === 'crm') delete next.is_lead_tracking_enabled;
    save(next);
  };

  const url = getAppUrl();
  const activeLogins = (logins || []).filter(l => l.is_active);
  const email = activeLogins[0]?.email || client.email || '';
  const message = lang === 'pt'
    ? `Seu painel da ${client.name} está pronto: ${url}\nEntre com o e-mail${email ? ` (${email})` : ''} e a senha que você criou no cadastro. Se não lembrar a senha, clique em "Esqueci minha senha".`
    : lang === 'es'
      ? `Tu panel de ${client.name} está listo: ${url}\nEntra con el correo${email ? ` (${email})` : ''} y la contraseña que creaste en el registro. Si no la recuerdas, haz clic en "Olvidé mi contraseña".`
      : `Your ${client.name} dashboard is ready: ${url}\nLog in with your email${email ? ` (${email})` : ''} and the password you created at sign-up. If you don't remember it, click "Forgot password".`;
  const copy = () => { navigator.clipboard?.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 1800); };

  return (
    <div className="p-5 rounded-2xl border border-gray-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-1">
        <div className="min-w-0">
          <h4 className="text-sm font-bold text-gray-900">O que o cliente vê no portal</h4>
          <p className="text-xs text-gray-500 mt-0.5">
            {logins === null ? 'Conferindo o login…'
              : activeLogins.length
                ? `Já tem login (${activeLogins.map(l => l.email).filter(Boolean).join(', ')}). O que estiver marcado aqui já aparece para ele.`
                : 'Ainda sem login. Ele é criado no cadastro ou em Editar cliente › Acesso.'}
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          {viewAsClient && (
            <button type="button" onClick={() => viewAsClient(client)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100">
              <Eye size={14} /> Ver como cliente
            </button>
          )}
          <button type="button" onClick={copy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-900 text-white text-xs font-semibold">
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copiada' : 'Copiar mensagem do acesso'}
          </button>
        </div>
      </div>

      <p className="text-xs text-gray-600 mt-3 mb-3">
        <span className="font-semibold">No menu dele hoje:</span> Início{visible.length ? `, ${visible.join(', ')}` : ''}.
        {saving && <Loader2 size={12} className="inline ml-2 animate-spin text-gray-400" />}
      </p>
      {err && <p className="text-xs text-rose-600 mb-2">{err}</p>}
      <ClientMenuToggles client={current} onChange={toggle} onReset={reset} disabled={saving} compact />
    </div>
  );
};

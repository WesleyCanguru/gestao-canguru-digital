import React from 'react';
import { CLIENT_MENU_OPTIONS, ClientMenuKey, isClientMenuCustom, isClientMenuOn } from '../../lib/clientMenu';

/**
 * Caixas "o que o cliente vê". Mostra o estado real (o mesmo do menu lateral do cliente),
 * de onde vem o padrão e quando a equipe mudou à mão.
 */
export const ClientMenuToggles: React.FC<{
  client: { services?: string[] | null; features_settings?: Record<string, any> | null; is_lead_tracking_enabled?: boolean | null };
  onChange: (key: ClientMenuKey, value: boolean) => void;
  onReset?: (key: ClientMenuKey) => void;
  disabled?: boolean;
  compact?: boolean;
}> = ({ client, onChange, onReset, disabled, compact }) => (
  <div className={`grid gap-2 ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3'}`}>
    {CLIENT_MENU_OPTIONS.map(opt => {
      const on = isClientMenuOn(client, opt.key);
      const custom = isClientMenuCustom(client, opt.key);
      return (
        <label key={opt.key}
          className={`flex items-start gap-3 p-3 border rounded-xl cursor-pointer transition ${on ? 'border-gray-900 bg-gray-900/[0.03]' : 'border-gray-200 bg-white hover:bg-gray-50'} ${disabled ? 'opacity-60 pointer-events-none' : ''}`}>
          <input type="checkbox" checked={on} onChange={e => onChange(opt.key, e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900" />
          <span className="min-w-0">
            <span className={`block text-sm font-semibold ${on ? 'text-gray-900' : 'text-gray-500'}`}>{opt.label}</span>
            <span className="block text-[11px] text-gray-400">
              {custom ? 'Mudado à mão' : `Padrão: ${opt.rule.toLowerCase()}`}
              {custom && onReset && (
                <button type="button" onClick={e => { e.preventDefault(); onReset(opt.key); }} className="ml-1.5 underline hover:text-gray-700">voltar ao padrão</button>
              )}
            </span>
          </span>
        </label>
      );
    })}
  </div>
);

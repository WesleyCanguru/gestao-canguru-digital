/**
 * Menus que o cliente vê no portal.
 *
 * Regra única, usada pelo menu lateral, pelo Início do cliente, pelo "Controle de Exibição"
 * (editar cliente) e pelo card de onboarding:
 *   1. Se a equipe marcou ou desmarcou o menu (clients.features_settings[chave]), vale o que foi marcado.
 *   2. Se ninguém mexeu, vale o padrão pelo serviço contratado (clientMenuDefault).
 *
 * Os clientes que já existiam em 30/11/2026 (fora da Joey) tiveram o que viam "congelado" em
 * features_settings pela migração 20261130_01_congelar_menus_cliente.sql, então o padrão novo
 * só vale para clientes novos e para os da Joey.
 */

export type ClientMenuKey =
  | 'relatorios' | 'trafego' | 'criativos' | 'mapa' | 'organico' | 'briefings' | 'roteiros'
  | 'marca' | 'ai_photos' | 'drive' | 'password_vault' | 'nps' | 'tutorials' | 'crm';

type ClientLike = { services?: string[] | null; features_settings?: Record<string, any> | null; is_lead_tracking_enabled?: boolean | null } | null | undefined;

export const CLIENT_MENU_OPTIONS: { key: ClientMenuKey; label: string; rule: string }[] = [
  { key: 'trafego', label: 'Tráfego Pago', rule: 'Tráfego Pago' },
  { key: 'relatorios', label: 'Relatórios', rule: 'Tráfego Pago ou Social Media' },
  { key: 'mapa', label: 'Painel de Conteúdo', rule: 'Social Media' },
  { key: 'organico', label: 'Redes Sociais', rule: 'Social Media' },
  { key: 'briefings', label: 'Briefings', rule: 'Social Media' },
  { key: 'roteiros', label: 'Roteiros', rule: 'Social Media' },
  { key: 'marca', label: 'Marca', rule: 'Social Media ou Identidade Visual' },
  { key: 'ai_photos', label: 'Fotos com IA', rule: 'Fotos com IA' },
  { key: 'tutorials', label: 'Tutoriais', rule: 'Sempre' },
  { key: 'drive', label: 'Documentos (no Início)', rule: 'Sempre' },
  { key: 'criativos', label: 'Criativos de anúncio', rule: 'Liga à mão' },
  { key: 'password_vault', label: 'Senhas', rule: 'Liga à mão' },
  { key: 'nps', label: 'NPS', rule: 'Liga à mão' },
  { key: 'crm', label: 'CRM / Leads', rule: 'Liga à mão' },
];

/** Padrão quando a equipe não marcou nada para esse menu. */
export const clientMenuDefault = (key: ClientMenuKey, services: string[] = []): boolean => {
  const has = (s: string) => services.includes(s);
  const social = has('Social Media');
  const traffic = has('Tráfego Pago');
  switch (key) {
    case 'trafego': return traffic;
    case 'relatorios': return traffic || social;
    case 'mapa':
    case 'organico':
    case 'briefings':
    case 'roteiros': return social;
    case 'marca': return social || has('Identidade Visual');
    case 'ai_photos': return has('Fotos com IA');
    case 'tutorials':
    case 'drive': return true;
    default: return false; // criativos, senhas, NPS, CRM: a equipe liga quando fizer sentido
  }
};

/** O cliente vê esse menu? */
export const isClientMenuOn = (client: ClientLike, key: ClientMenuKey): boolean => {
  const fs = client?.features_settings || {};
  if (key === 'crm') {
    const v = fs.crm ?? fs.is_lead_tracking_enabled ?? client?.is_lead_tracking_enabled;
    if (typeof v === 'boolean') return v;
  } else if (typeof fs[key] === 'boolean') {
    return fs[key];
  }
  return clientMenuDefault(key, (client?.services as string[]) || []);
};

/** A equipe mexeu nesse menu (não está no padrão do serviço)? */
export const isClientMenuCustom = (client: ClientLike, key: ClientMenuKey): boolean => {
  const fs = client?.features_settings || {};
  if (key === 'crm') return typeof (fs.crm ?? fs.is_lead_tracking_enabled ?? client?.is_lead_tracking_enabled) === 'boolean';
  return typeof fs[key] === 'boolean';
};

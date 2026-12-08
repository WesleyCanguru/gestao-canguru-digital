import { AgencyCRM } from '../types';
import { parseCurrencyInput } from './currencyUtils';

export type CRMCurrencyCode = 'BRL' | 'EUR' | 'GBP' | 'USD';

export interface CRMCurrencyMeta {
  code: CRMCurrencyCode;
  label: string;
  shortLabel: string;
  symbol: string;
}

export const CRM_CURRENCY_ORDER: CRMCurrencyCode[] = ['BRL', 'EUR', 'GBP', 'USD'];

export const CRM_CURRENCIES: Record<CRMCurrencyCode, CRMCurrencyMeta> = {
  BRL: { code: 'BRL', label: 'Real (R$)', shortLabel: 'Real', symbol: 'R$' },
  EUR: { code: 'EUR', label: 'Euro (€)', shortLabel: 'Euro', symbol: '€' },
  GBP: { code: 'GBP', label: 'Libra (£)', shortLabel: 'Libra', symbol: '£' },
  USD: { code: 'USD', label: 'Dólar (US$)', shortLabel: 'Dólar', symbol: 'US$' },
};

/**
 * Mapa explícito dos IDs de CRM da Canguru.
 * Outros CRMs (ex.: CRM Conhecidos) ou futuros seguem as regras por nome/configuração com padrão BRL.
 */
export const CRM_CURRENCY_BY_ID: Record<string, CRMCurrencyCode> = {
  'c4a6a205-0000-4000-8000-0000000000a5': 'BRL', // Prospecção Advocacia Ativa
  'b1880b07-be62-453b-b5e7-5d77b877dbc8': 'BRL', // CRM Condomínio
  'c4a6a205-0000-4000-8000-0000000000e1': 'EUR', // Prospecção Portugal brasileiros
  'c4a6a205-0000-4000-8000-0000000000e2': 'GBP', // Prospecção Reino Unido brasileiros
  'c4a6a205-0000-4000-8000-0000000000e3': 'EUR', // Prospecção Irlanda brasileiros
  'c4a6a205-0000-4000-8000-0000000000e4': 'GBP', // Prospecção Reino Unido nativos
  'c4a6a205-0000-4000-8000-0000000000e5': 'EUR', // Prospecção Irlanda nativos
};

export const isCRMCurrencyCode = (val?: string | null): val is CRMCurrencyCode =>
  val === 'BRL' || val === 'EUR' || val === 'GBP' || val === 'USD';

const normText = (v?: string | null): string =>
  String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

export function resolveCRMCurrency(
  crm?: (Pick<AgencyCRM, 'id' | 'name'> & { currency?: string | null; kanban_stages?: { currency?: string | null }[] }) | null
): CRMCurrencyCode {
  if (!crm) return 'BRL';

  if (isCRMCurrencyCode(crm.currency)) {
    return crm.currency;
  }

  const stageCurrency = crm.kanban_stages?.find(s => isCRMCurrencyCode(s?.currency))?.currency;
  if (isCRMCurrencyCode(stageCurrency)) {
    return stageCurrency;
  }

  if (crm.id && CRM_CURRENCY_BY_ID[crm.id]) {
    return CRM_CURRENCY_BY_ID[crm.id];
  }

  const n = normText(crm.name);
  if (/reino\s*unido|\buk\b|inglaterra|londres|libra|\bgbp\b/.test(n)) {
    return 'GBP';
  }
  if (/portugal|irlanda|europa|\beuro\b|\beur\b/.test(n)) {
    return 'EUR';
  }
  if (/\busa\b|\beua\b|estados\s*unidos|dolar|\busd\b/.test(n)) {
    return 'USD';
  }

  return 'BRL';
}

export const getCRMCurrencyMeta = (currency: CRMCurrencyCode): CRMCurrencyMeta =>
  CRM_CURRENCIES[currency] || CRM_CURRENCIES.BRL;

export const getCRMCurrencySymbol = (currency: CRMCurrencyCode): string =>
  getCRMCurrencyMeta(currency).symbol;

export function formatCRMMoney(
  value: number | string | null | undefined,
  currency: CRMCurrencyCode = 'BRL',
  opts: { compactDecimals?: boolean; zeroDecimals?: boolean } = {}
): string {
  const num = parseCurrencyInput(value);
  const cur = isCRMCurrencyCode(currency) ? currency : 'BRL';
  const dropDecimals = opts.zeroDecimals || (opts.compactDecimals && Number.isInteger(num));
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: cur,
    minimumFractionDigits: dropDecimals ? 0 : 2,
    maximumFractionDigits: dropDecimals ? 0 : 2,
  }).format(num);
}

export function formatCRMCompactMoney(
  value: number | string | null | undefined,
  currency: CRMCurrencyCode = 'BRL'
): string {
  const val = parseCurrencyInput(value);
  const cur = isCRMCurrencyCode(currency) ? currency : 'BRL';
  const symbol = getCRMCurrencySymbol(cur);
  if (!val) return `${symbol} 0`;
  if (val >= 1_000_000) return `${symbol} ${(val / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (val >= 1_000) return `${symbol} ${(val / 1_000).toFixed(1).replace('.', ',')}k`;
  return formatCRMMoney(val, cur, { compactDecimals: true });
}

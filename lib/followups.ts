// Follow-ups do CRM da agência (lado do app). A lógica de prazos fica no núcleo compartilhado
// com a Edge Function telegram-briefing.
export * from '../supabase/functions/_shared/followups-core';
import type { AgencyLead } from '../types';

/**
 * Telefone em dígitos com DDI, para wa.me.
 * - Francês no formato nacional (10 dígitos começando com 0, ex.: 06 12 34 56 78) vira 33 + número sem o 0.
 *   DDD brasileiro nunca começa com 0, então não confunde.
 * - Brasileiro sem DDI (10 ou 11 dígitos) ganha 55.
 * - Com "+" ou "00" na frente já tem DDI: fica como está (sem o 00).
 */
export const phoneToWaDigits = (raw: unknown): string => {
  const str = String(raw ?? '').trim();
  let digits = str.replace(/\D/g, '');
  if (str.startsWith('+')) return digits; // já tem DDI
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.length === 10 && digits.startsWith('0')) return '33' + digits.slice(1);
  if (digits.length === 10 || digits.length === 11) return '55' + digits;
  return digits;
};

/** Número para wa.me: só dígitos, com DDI (55 ou 33) quando vier sem. */
export const leadWhatsappNumber = (lead: AgencyLead): string | null => {
  const fd = lead.form_data || {};
  const raw = fd.whatsapp || fd.telefone || fd.phone || fd.celular || '';
  const digits = phoneToWaDigits(raw);
  return digits.length >= 11 ? digits : null;
};

const cleanHandle = (v: unknown) => String(v ?? '').trim()
  .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@+/, '').split(/[/?#\s]/)[0];

const withHttp = (v: unknown) => {
  const s = String(v ?? '').trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

export type FollowUpChannel = { key: 'whatsapp' | 'instagram' | 'email' | 'facebook' | 'diretorio'; label: string; href: string; preferred: boolean };

/**
 * Botões para mandar o follow-up pelo canal do lead. O canal escolhido em form_data.canal
 * ("Instagram (Direct)", "E-mail", "WhatsApp", "Facebook (Messenger)", "Diretório ...") vem primeiro e destacado.
 * Instagram e Facebook não aceitam texto pronto no link: a mensagem é copiada antes de abrir.
 */
export const followUpChannels = (lead: AgencyLead, text: string, channel?: 'email' | 'instagram'): FollowUpChannel[] => {
  const fd = lead.form_data || {};
  if (channel === 'email') {
    const thread = String(fd.email_thread || '');
    return /^[a-f0-9]+$/i.test(thread)
      ? [{ key: 'email', label: 'Abrir conversa no Gmail', href: `https://mail.google.com/mail/u/0/#all/${thread}`, preferred: true }]
      : [];
  }
  if (channel === 'instagram') {
    const handle = cleanHandle(fd.instagram || fd.instagram_url || fd.ig || fd.insta);
    if (!/^[a-zA-Z0-9._]{2,30}$/.test(handle)) return [];
    return [{ key: 'instagram', label: 'Abrir Instagram', href: `https://instagram.com/${encodeURIComponent(handle)}`, preferred: true }];
  }
  const canal = String(fd.canal || '').toLowerCase();
  const out: FollowUpChannel[] = [];
  const wa = whatsappLink(lead, text);
  if (wa) out.push({ key: 'whatsapp', label: 'Abrir WhatsApp', href: wa, preferred: canal.includes('whatsapp') });
  const ig = cleanHandle(fd.instagram || fd.instagram_url);
  if (ig && /^[a-zA-Z0-9._]{2,30}$/.test(ig)) out.push({ key: 'instagram', label: 'Abrir Instagram', href: `https://instagram.com/${encodeURIComponent(ig)}`, preferred: canal.includes('instagram') });
  const email = String(fd.email || '').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) out.push({ key: 'email', label: 'Abrir e-mail', href: `mailto:${email}?body=${encodeURIComponent(text)}`, preferred: canal.includes('mail') });
  const fb = withHttp(fd.facebook);
  if (fb) out.push({ key: 'facebook', label: 'Abrir Facebook', href: fb, preferred: canal.includes('facebook') });
  const dir = withHttp(fd.diretorio);
  if (dir) out.push({ key: 'diretorio', label: 'Abrir diretório', href: dir, preferred: canal.includes('diret') });
  // Sem canal escolhido: WhatsApp continua sendo o principal, como antes.
  if (!out.some(c => c.preferred) && out[0]?.key === 'whatsapp') out[0].preferred = true;
  return out.sort((a, b) => Number(b.preferred) - Number(a.preferred));
};

export const whatsappLink = (lead: AgencyLead, text: string): string | null => {
  const n = leadWhatsappNumber(lead);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
};

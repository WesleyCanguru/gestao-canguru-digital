import { AgencyCRM, AgencyLead, KanbanStage } from '../types';
import { computeFollowUp, FollowUpDue, FollowUpRecord } from './followups';
import { parseCurrencyInput } from './currencyUtils';
import {
  CRMCurrencyCode,
  CRM_CURRENCY_ORDER,
  getCRMCurrencyMeta,
  resolveCRMCurrency,
} from './crmCurrency';

export type CRMOverviewPeriod = 'all' | 'month' | '30d' | '7d';
export type CRMTypeFilter = 'all' | 'outbound' | 'inbound';

export interface CRMStageSnapshot {
  id: string;
  name: string;
  color: string;
  count: number;
}

export interface CRMFunnelMetrics {
  crm: AgencyCRM;
  currency: CRMCurrencyCode;
  isOutbound: boolean;
  hasSentStage: boolean;
  responseTarget: number | null;
  primaryChannel: string;
  channels: { channel: string; count: number }[];
  totalLeads: number;
  validLeads: number;
  invalidCount: number;
  toContactCount: number;
  contactedCount: number;
  waitingReplyCount: number;
  followUpsDoneCount: number;
  totalTouchesCount: number;
  repliedCount: number;
  replyRate: number;
  inConversationCount: number;
  meetingsReachedCount: number;
  meetingsCurrentCount: number;
  proposalCount: number;
  activeEngagedCount: number;
  retomarCount: number;
  closedCount: number;
  closedValue: number;
  negativeRepliesCount: number;
  noReplyLostCount: number;
  totalLostCount: number;
  closeRate: number;
  pipelineTotal: number;
  projectedRevenue: number;
  repliesByStep: [number, number, number];
  lossReasons: { reason: string; count: number; isNoReply: boolean }[];
  stageBreakdown: CRMStageSnapshot[];
  followUpsDueToday: number;
  followUpsOverdue: number;
}

export interface ChannelPerformance {
  channel: string;
  total: number;
  contacted: number;
  followUpsDone: number;
  replied: number;
  replyRate: number;
  inConversation: number;
  negative: number;
  noReply: number;
  closed: number;
}

export interface MonthlyTrendPoint {
  key: string;
  label: string;
  leads: number;
  contacted: number;
  replied: number;
  closed: number;
}

export interface ActiveConversationItem {
  lead: AgencyLead;
  crmId: string;
  crmName: string;
  currency: CRMCurrencyCode;
  daysInStage: number;
  value: number;
}

export interface UrgentFollowUpItem {
  lead: AgencyLead;
  crmId: string;
  crmName: string;
  due: FollowUpDue;
}

export interface CurrencyRevenueSummary {
  currency: CRMCurrencyCode;
  symbol: string;
  label: string;
  projectedRevenue: number;
  pipelineTotal: number;
  closedValue: number;
  closedCount: number;
  crmCount: number;
}

export interface GlobalCRMOverview {
  totalCRMs: number;
  totalLeads: number;
  validLeads: number;
  invalidCount: number;
  toContactCount: number;
  contactedCount: number;
  outboundFirstMsgs: number;
  followUpsDoneCount: number;
  totalTouchesCount: number;
  waitingReplyCount: number;
  repliedCount: number;
  replyRate: number;
  inConversationCount: number;
  meetingsReachedCount: number;
  proposalCount: number;
  activeEngagedCount: number;
  retomarCount: number;
  closedCount: number;
  closedValue: number;
  negativeRepliesCount: number;
  noReplyLostCount: number;
  totalLostCount: number;
  closeRate: number;
  pipelineTotal: number;
  projectedRevenue: number;
  revenueByCurrency: CurrencyRevenueSummary[];
  followUpsDueToday: number;
  followUpsOverdue: number;
  repliesByStep: [number, number, number];
  perCRM: CRMFunnelMetrics[];
  channelBreakdown: ChannelPerformance[];
  monthlyTrend: MonthlyTrendPoint[];
  lossBreakdown: { reason: string; count: number; isNoReply: boolean }[];
  activeConversations: ActiveConversationItem[];
  urgentFollowUps: UrgentFollowUpItem[];
}

export const getLeadDealValue = (lead: AgencyLead): number => {
  const est = Number(lead.estimated_value);
  if (Number.isFinite(est) && est > 0) return est;
  const deal = Number(lead.deal_value);
  if (Number.isFinite(deal) && deal > 0) return deal;
  const fdVal = parseCurrencyInput(lead.form_data?.deal_value);
  return Number.isFinite(fdVal) && fdVal > 0 ? fdVal : 0;
};

export const getLeadProbability = (lead: AgencyLead): number => {
  if (lead.close_probability !== undefined && lead.close_probability !== null && Number.isFinite(Number(lead.close_probability))) {
    return Math.max(0, Math.min(100, Number(lead.close_probability)));
  }
  return 50;
};

const norm = (v?: string | null): string =>
  String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const isInvalidReason = (reason?: string | null): boolean =>
  !!reason && /contato\s*invalido|numero\s*invalido|e-?mail\s*invalido|\binvalido\b|bounce/i.test(norm(reason));

const isNoReplyReason = (reason?: string | null): boolean => {
  const n = norm(reason);
  if (!n) return true;
  return /nao respondeu|sem resposta|vacuo|sem retorno/.test(n);
};

const isLostStageObj = (stage?: KanbanStage | null, stageName?: string): boolean => {
  const id = norm(stage?.id);
  const name = norm(stage?.name || stageName);
  return (
    id === 'perdido' ||
    id === 'sem_interesse' ||
    name.includes('perdido') ||
    name.includes('sem interesse') ||
    name.includes('lost') ||
    name.includes('descartado') ||
    name.includes('desqualificado')
  );
};

// Stage explicitly named only "Sem Interesse" (separate from generic "Perdido" or "Sem Interesse / Perdido")
const isPureNoInterestStage = (stage?: KanbanStage | null, stageName?: string): boolean => {
  const name = norm(stage?.name || stageName);
  return name.includes('sem interesse') && !name.includes('perdido');
};

const isClosedStageObj = (stage?: KanbanStage | null, stageName?: string): boolean => {
  const id = norm(stage?.id);
  const name = norm(stage?.name || stageName);
  if (isLostStageObj(stage, stageName)) return false;
  if (id === 'fechado' || id === 'ganho' || id === 'closed' || id === 'won' || id === 'vendido') return true;
  return /^fechado\b|\bcontrato fechado\b|\bganho\b|\bwon\b|\bvendido\b/.test(name);
};

const isRetomarStage = (stage?: KanbanStage | null, stageName?: string): boolean => {
  if (stage?.followup?.mode === 'date') return true;
  const id = norm(stage?.id);
  const name = norm(stage?.name || stageName);
  return id === 'retomar_depois' || id === 'retomar' || /\bretomar\b/.test(name);
};

const isProposalOrNegotiationStage = (stage?: KanbanStage | null, stageName?: string): boolean => {
  const id = norm(stage?.id);
  const name = norm(stage?.name || stageName);
  if (isLostStageObj(stage, stageName) || isClosedStageObj(stage, stageName)) return false;
  if (id === 'proposta_enviada' || id === 'em_negociacao' || id === 'diagnostico_vendido') return true;
  return name.includes('proposta') || name.includes('negocia') || name.includes('contrato enviado') || name.includes('diagnostico');
};

const isMeetingStage = (stage?: KanbanStage | null, stageName?: string): boolean => {
  const id = norm(stage?.id);
  const name = norm(stage?.name || stageName);
  if (isLostStageObj(stage, stageName) || isClosedStageObj(stage, stageName)) return false;
  return id.startsWith('reuniao') || /\breuniao\b/.test(name);
};

const isSentStage = (stage?: KanbanStage | null, stageName?: string): boolean => {
  const id = norm(stage?.id);
  const name = norm(stage?.name || stageName);
  if (!id && !name) return false;
  if (/proposta|contrato|apresentacao|orcamento/.test(name)) return false;
  return (
    id === 'mensagem_enviada' ||
    id === 'primeira_mensagem' ||
    id === 'primeiro_contato' ||
    id === 'primeiro_contato_enviado' ||
    id === 'aguardando_resposta' ||
    id === 'enviado' ||
    id === 'contatado' ||
    /mensagem\s*enviada|primeira\s*mensagem|primeiro\s*contato|aguardando\s*resposta|\benviada?\b|\bcontatad[oa]\b/.test(name)
  );
};

const isToContactStage = (stage?: KanbanStage | null, stageName?: string): boolean => {
  const id = norm(stage?.id);
  const name = norm(stage?.name || stageName);
  if (
    id === 'novos' ||
    id === 'novo' ||
    id === 'novo_site' ||
    id === 'novos_leads' ||
    id === 'novo_lead' ||
    id === 'a_contatar' ||
    id === 'para_contatar' ||
    id === 'na_fila' ||
    id === 'fila' ||
    id === 'triagem' ||
    id === 'em_preparacao'
  ) {
    return true;
  }
  return (
    /\ba\s*contatar\b/.test(name) ||
    /\bpara\s*contatar\b/.test(name) ||
    /\bsem\s*contato\b/.test(name) ||
    /\bna\s*fila\b/.test(name) ||
    /\baguardando\s*contato\b/.test(name) ||
    /\bem\s*preparacao\b/.test(name) ||
    /\bnovo\s*\(?\s*site\s*\)?/.test(name) ||
    /\bleads?\s*(do\s*)?site\b/.test(name) ||
    /^novos?(\s+(leads?|contatos?))?$/.test(name)
  );
};

const isRepliedExplicitStage = (stage?: KanbanStage | null, stageName?: string): boolean => {
  const id = norm(stage?.id);
  const name = norm(stage?.name || stageName);
  if (
    id === 'respondido' ||
    id === 'em_conversa' ||
    id === 'pediu_email' ||
    id === 'repassado_decisor' ||
    id === 'repassou_decisor' ||
    id === 'em_atendimento'
  ) {
    return true;
  }
  return (
    /\brespondid[oa]\b/.test(name) ||
    /\bem\s*conversa\b/.test(name) ||
    /\bpediu\s*e-?mail\b/.test(name) ||
    /\brepass.*decisor\b/.test(name) ||
    /\bem\s*atendimento\b/.test(name) ||
    isMeetingStage(stage, stageName) ||
    isProposalOrNegotiationStage(stage, stageName)
  );
};

export const detectCRMOutbound = (crm: AgencyCRM): { isOutbound: boolean; hasSentStage: boolean; sentStageIdx: number } => {
  const stages = crm.kanban_stages || [];
  const sentStageIdx = stages.findIndex(s => isSentStage(s));
  const hasSentStage = sentStageIdx !== -1;
  const hasTarget = stages.some(s => typeof s.response_target === 'number');
  const hasFollowup = stages.some(s => !!s.followup);
  const hasToContactQueue = stages.some(s => /\bcontatar\b/.test(norm(s.name)));
  const isOutbound =
    hasTarget ||
    hasSentStage ||
    hasToContactQueue ||
    hasFollowup ||
    /prospeccao/.test(norm(crm.name));
  return { isOutbound, hasSentStage, sentStageIdx };
};

type LeadStageClassification =
  | 'invalid'
  | 'no_reply_lost'
  | 'negative_reply'
  | 'closed'
  | 'to_contact'
  | 'waiting_reply'
  | 'retomar'
  | 'replied_active';

function classifyLeadStage(
  lead: AgencyLead,
  stages: KanbanStage[],
  hasSentStage: boolean,
  sentStageIdx: number
): { kind: LeadStageClassification; stageIdx: number; stageObj?: KanbanStage } {
  const stageObj = stages.find(s => s.name === lead.stage) || stages.find(s => norm(s.name) === norm(lead.stage));
  let stageIdx = stageObj ? stages.indexOf(stageObj) : -1;
  if (stageIdx === -1 && norm(lead.stage) === 'novos leads' && stages.length > 0) {
    stageIdx = 0;
  }

  // 1. Lost / Sem Interesse
  if (isLostStageObj(stageObj, lead.stage)) {
    if (isInvalidReason(lead.loss_reason)) {
      return { kind: 'invalid', stageIdx, stageObj };
    }
    if (isPureNoInterestStage(stageObj, lead.stage)) {
      // Explicit "Sem Interesse" stage counts as negative reply unless reason says "Não respondeu"
      if (lead.loss_reason && isNoReplyReason(lead.loss_reason)) {
        return { kind: 'no_reply_lost', stageIdx, stageObj };
      }
      return { kind: 'negative_reply', stageIdx, stageObj };
    }
    if (isNoReplyReason(lead.loss_reason)) {
      return { kind: 'no_reply_lost', stageIdx, stageObj };
    }
    return { kind: 'negative_reply', stageIdx, stageObj };
  }

  // 2. Closed / Won
  if (isClosedStageObj(stageObj, lead.stage)) {
    return { kind: 'closed', stageIdx, stageObj };
  }

  // 3. Explicit Queue / Not Yet Contacted ("A Contatar", "Novo (site)", "Novos Leads")
  // Checked BEFORE any index check so "A Contatar" after "Novo (site)" is ALWAYS queue, never replied!
  if (isToContactStage(stageObj, lead.stage)) {
    return { kind: 'to_contact', stageIdx, stageObj };
  }

  // 4. Sent / Waiting Reply ("Mensagem Enviada", "Primeira Mensagem", "1º Contato")
  if (isSentStage(stageObj, lead.stage)) {
    return { kind: 'waiting_reply', stageIdx, stageObj };
  }

  // 5. Scheduled return ("Retomar depois")
  if (isRetomarStage(stageObj, lead.stage)) {
    return { kind: 'retomar', stageIdx, stageObj };
  }

  // 6. Explicit Replied / Engaged stage ("Respondido", "Em Conversa", "Pediu e-mail", "Repassou ao decisor", Reunião, Proposta)
  if (isRepliedExplicitStage(stageObj, lead.stage)) {
    return { kind: 'replied_active', stageIdx, stageObj };
  }

  // 7. Fallbacks for custom stage names
  if (stageIdx === 0 && stages.length > 1) {
    return { kind: 'to_contact', stageIdx, stageObj };
  }
  if (stageIdx === -1) {
    // Unknown legacy stage name not matching any current stage -> do not inflate reply rate
    return { kind: 'to_contact', stageIdx, stageObj };
  }
  if (hasSentStage && sentStageIdx >= 0) {
    if (stageIdx < sentStageIdx) return { kind: 'to_contact', stageIdx, stageObj };
    if (stageIdx === sentStageIdx) return { kind: 'waiting_reply', stageIdx, stageObj };
  }

  return { kind: 'replied_active', stageIdx, stageObj };
}

export const detectLeadChannel = (lead: AgencyLead, crm: AgencyCRM): string => {
  const fd = lead.form_data || {};
  const canal = norm(fd.canal);
  if (canal.includes('whatsapp')) return 'WhatsApp';
  if (canal.includes('mail')) return 'E-mail';
  if (canal.includes('instagram')) return 'Instagram Direct';
  if (canal.includes('facebook')) return 'Facebook';
  if (canal.includes('diret') || canal.includes('linkedin')) return 'Diretório / LinkedIn';

  if (/\bsite\b/.test(norm(lead.stage))) return 'Site / Inbound';

  const origem = norm(fd.origem || fd.utm_source || fd.source);
  if (origem.includes('meta') || origem.includes('google') || origem.includes('site') || origem.includes('landing') || origem.includes('isca')) {
    return 'Site / Inbound';
  }
  if (/site|isca|inbound|landing|joeygrowth/i.test(crm.name)) return 'Site / Inbound';

  const hasWa = !!(fd.whatsapp || fd.telefone || fd.phone || fd.celular);
  const hasEmail = !!fd.email;
  const hasIg = !!fd.instagram;
  if (/portugal|reino unido|\buk\b|irlanda|e-mail|email/i.test(crm.name)) {
    return hasEmail ? 'E-mail' : hasWa ? 'WhatsApp' : 'E-mail';
  }
  if (hasWa) return 'WhatsApp';
  if (hasIg) return 'Instagram Direct';
  if (hasEmail) return 'E-mail';
  return 'Outros';
};

export const isInPeriod = (isoDate: string | null | undefined, period: CRMOverviewPeriod, now: Date = new Date()): boolean => {
  if (period === 'all') return true;
  if (!isoDate) return false;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return false;
  if (period === 'month') {
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }
  const days = period === '7d' ? 7 : 30;
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - days);
  cutoff.setHours(0, 0, 0, 0);
  return d >= cutoff;
};

export function computeGlobalCRMOverview(
  crms: AgencyCRM[],
  allLeads: AgencyLead[],
  allFollowUps: FollowUpRecord[],
  period: CRMOverviewPeriod = 'all',
  typeFilter: CRMTypeFilter = 'all',
  now: Date = new Date()
): GlobalCRMOverview {
  // Group leads & followups by crm_id
  const leadsByCrm = new Map<string, AgencyLead[]>();
  allLeads.forEach(l => {
    const arr = leadsByCrm.get(l.crm_id) || [];
    arr.push(l);
    leadsByCrm.set(l.crm_id, arr);
  });

  const followUpsByCrm = new Map<string, (FollowUpRecord & { crm_id?: string })[]>();
  (allFollowUps as (FollowUpRecord & { crm_id?: string })[]).forEach(h => {
    if (!h.crm_id) return;
    const arr = followUpsByCrm.get(h.crm_id) || [];
    arr.push(h);
    followUpsByCrm.set(h.crm_id, arr);
  });

  const filteredCRMs = crms.filter(crm => {
    if (typeFilter === 'all') return true;
    const { isOutbound } = detectCRMOutbound(crm);
    return typeFilter === 'outbound' ? isOutbound : !isOutbound;
  });

  const perCRM: CRMFunnelMetrics[] = [];
  const channelMap = new Map<string, ChannelPerformance>();
  const globalLossMap = new Map<string, { count: number; isNoReply: boolean }>();
  const globalRepliesByStep: [number, number, number] = [0, 0, 0];
  const activeConversations: ActiveConversationItem[] = [];
  const urgentFollowUps: UrgentFollowUpItem[] = [];

  // Monthly trend (last 6 months across filtered CRMs)
  const monthlyTrend: MonthlyTrendPoint[] = Array.from({ length: 6 }).map((_, idx) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - idx), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') + '/' + String(d.getFullYear()).slice(2);
    return { key, label, leads: 0, contacted: 0, replied: 0, closed: 0 };
  });
  const monthIdxMap = new Map(monthlyTrend.map((m, i) => [m.key, i]));

  for (const crm of filteredCRMs) {
    const currency = resolveCRMCurrency(crm);
    const stages = crm.kanban_stages || [];
    const { isOutbound, hasSentStage, sentStageIdx } = detectCRMOutbound(crm);
    const crmLeadsAll = leadsByCrm.get(crm.id) || [];
    const crmFollowUpsAll = followUpsByCrm.get(crm.id) || [];

    const crmLeads = crmLeadsAll.filter(l => isInPeriod(l.created_at, period, now));
    const leadIdSet = new Set(crmLeads.map(l => l.id));
    const crmFollowUpsDone = crmFollowUpsAll.filter(
      h => h.outcome === 'feito' && (period === 'all' || leadIdSet.has(h.lead_id) || isInPeriod(h.created_at, period, now))
    );

    const lostStage = stages.find(s => isLostStageObj(s));
    const lostCfg = stages.find(s => s.id === 'perdido') || lostStage;
    const responseTarget = typeof lostCfg?.response_target === 'number' ? lostCfg.response_target : null;

    const sentStageName = sentStageIdx >= 0 ? stages[sentStageIdx]?.name : undefined;
    const meetingStageIdx = stages.findIndex(s => isMeetingStage(s));

    const stageCountsMap = new Map<string, number>();
    stages.forEach(s => stageCountsMap.set(s.name, 0));

    const crmChannelCounts = new Map<string, number>();
    const crmLossMap = new Map<string, { count: number; isNoReply: boolean }>();
    const repliesByStep: [number, number, number] = [0, 0, 0];

    let invalidCount = 0;
    let toContactCount = 0;
    let contactedCount = 0;
    let waitingReplyCount = 0;
    let repliedCount = 0;
    let inConversationCount = 0;
    let meetingsReachedCount = 0;
    let meetingsCurrentCount = 0;
    let proposalCount = 0;
    let retomarCount = 0;
    let closedCount = 0;
    let closedValue = 0;
    let negativeRepliesCount = 0;
    let noReplyLostCount = 0;
    let pipelineTotal = 0;
    let projectedRevenue = 0;

    const countReplyStep = (leadId: string) => {
      if (!sentStageName) {
        repliesByStep[0]++;
        globalRepliesByStep[0]++;
        return;
      }
      const n = crmFollowUpsAll.filter(
        h => h.lead_id === leadId && h.stage === sentStageName && h.outcome === 'feito'
      ).length;
      const bucket = Math.min(n, 2) as 0 | 1 | 2;
      repliesByStep[bucket]++;
      globalRepliesByStep[bucket]++;
    };

    const ensureChannel = (ch: string): ChannelPerformance => {
      let existing = channelMap.get(ch);
      if (!existing) {
        existing = {
          channel: ch,
          total: 0,
          contacted: 0,
          followUpsDone: 0,
          replied: 0,
          replyRate: 0,
          inConversation: 0,
          negative: 0,
          noReply: 0,
          closed: 0,
        };
        channelMap.set(ch, existing);
      }
      return existing;
    };

    const leadChannelMap = new Map<string, string>();

    // Monthly trend (last 6 months) using exact same stage classifier
    crmLeadsAll.forEach(l => {
      const created = new Date(l.created_at);
      if (Number.isNaN(created.getTime())) return;
      const mKey = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}`;
      const mIdx = monthIdxMap.get(mKey);
      if (mIdx === undefined) return;
      const cls = classifyLeadStage(l, stages, hasSentStage, sentStageIdx);
      if (cls.kind === 'invalid') return;
      monthlyTrend[mIdx].leads++;

      if (cls.kind === 'to_contact') return;
      monthlyTrend[mIdx].contacted++;

      if (cls.kind === 'closed') {
        monthlyTrend[mIdx].replied++;
        monthlyTrend[mIdx].closed++;
      } else if (cls.kind === 'negative_reply' || cls.kind === 'retomar' || cls.kind === 'replied_active') {
        monthlyTrend[mIdx].replied++;
      }
    });

    crmLeads.forEach(lead => {
      const cls = classifyLeadStage(lead, stages, hasSentStage, sentStageIdx);
      const { kind, stageIdx, stageObj } = cls;

      const normalizedStageName = stageObj ? stageObj.name : (stageIdx === 0 && stages[0] ? stages[0].name : lead.stage);
      stageCountsMap.set(normalizedStageName, (stageCountsMap.get(normalizedStageName) || 0) + 1);

      const channel = detectLeadChannel(lead, crm);
      leadChannelMap.set(lead.id, channel);
      crmChannelCounts.set(channel, (crmChannelCounts.get(channel) || 0) + 1);
      const chStats = ensureChannel(channel);
      chStats.total++;

      const val = getLeadDealValue(lead);
      const prob = getLeadProbability(lead);

      if (kind === 'invalid') {
        invalidCount++;
        return;
      }

      if (kind === 'to_contact') {
        toContactCount++;
        return;
      }

      // From here on, lead was contacted (or engaged)
      contactedCount++;
      chStats.contacted++;

      if (kind === 'no_reply_lost' || kind === 'negative_reply') {
        const defaultReason = kind === 'negative_reply' && isPureNoInterestStage(stageObj, lead.stage)
          ? 'Sem interesse'
          : 'Não respondeu';
        const reason = lead.loss_reason?.trim() || defaultReason;
        const isNoReply = kind === 'no_reply_lost';

        if (isNoReply) {
          noReplyLostCount++;
          chStats.noReply++;
        } else {
          negativeRepliesCount++;
          repliedCount++;
          chStats.replied++;
          chStats.negative++;
          countReplyStep(lead.id);
        }

        const prevCrmLoss = crmLossMap.get(reason) || { count: 0, isNoReply };
        crmLossMap.set(reason, { count: prevCrmLoss.count + 1, isNoReply });

        const prevGlobalLoss = globalLossMap.get(reason) || { count: 0, isNoReply };
        globalLossMap.set(reason, { count: prevGlobalLoss.count + 1, isNoReply });
        return;
      }

      if (kind === 'closed') {
        closedCount++;
        closedValue += val;
        repliedCount++;
        if (meetingStageIdx >= 0) meetingsReachedCount++;
        chStats.replied++;
        chStats.closed++;
        countReplyStep(lead.id);
        return;
      }

      // Active pipeline lead
      pipelineTotal += val;
      projectedRevenue += val * (prob / 100);

      if (kind === 'waiting_reply') {
        waitingReplyCount++;
        return;
      }

      // Replied!
      repliedCount++;
      chStats.replied++;
      countReplyStep(lead.id);

      if (kind === 'retomar') {
        retomarCount++;
        return;
      }

      // Active engaged (Respondido, Em Conversa, Pediu e-mail, Repassou ao decisor, Reunião, Diagnóstico, Proposta)
      chStats.inConversation++;

      const isProp = isProposalOrNegotiationStage(stageObj, lead.stage);
      const isMeet = isMeetingStage(stageObj, lead.stage);
      if (meetingStageIdx >= 0 && stageIdx >= meetingStageIdx) {
        meetingsReachedCount++;
      }

      if (isProp) {
        proposalCount++;
      } else if (isMeet) {
        meetingsCurrentCount++;
      } else {
        inConversationCount++;
      }

      const enteredAt = new Date(lead.stage_entered_at || lead.created_at).getTime();
      const daysInStage = Math.max(0, Math.floor((now.getTime() - enteredAt) / 86400000));
      activeConversations.push({
        lead,
        crmId: crm.id,
        crmName: crm.name,
        currency,
        daysInStage,
        value: val,
      });
    });

    // Follow-up attribution by channel
    crmFollowUpsDone.forEach(h => {
      const ch = leadChannelMap.get(h.lead_id);
      if (ch) {
        ensureChannel(ch).followUpsDone++;
      }
    });

    // Pending follow-ups right now (always evaluated on active leads in CRM)
    let followUpsDueToday = 0;
    let followUpsOverdue = 0;
    crmLeadsAll.forEach(lead => {
      const due = computeFollowUp(lead, stages, crmFollowUpsAll, now);
      if (!due) return;
      if (due.status === 'atrasado') {
        followUpsOverdue++;
        urgentFollowUps.push({ lead, crmId: crm.id, crmName: crm.name, due });
      } else if (due.status === 'hoje') {
        followUpsDueToday++;
        urgentFollowUps.push({ lead, crmId: crm.id, crmName: crm.name, due });
      }
    });

    const validLeads = Math.max(0, crmLeads.length - invalidCount);
    const activeEngagedCount = inConversationCount + meetingsCurrentCount + proposalCount;
    const totalLostCount = negativeRepliesCount + noReplyLostCount;
    const followUpsDoneCount = crmFollowUpsDone.length;
    const totalTouchesCount = contactedCount + followUpsDoneCount;
    const replyRate = contactedCount > 0 ? (repliedCount / contactedCount) * 100 : 0;
    const closeRate = contactedCount > 0 ? (closedCount / contactedCount) * 100 : 0;

    const channels = Array.from(crmChannelCounts.entries())
      .map(([channel, count]) => ({ channel, count }))
      .sort((a, b) => b.count - a.count);

    const lossReasons = Array.from(crmLossMap.entries())
      .map(([reason, info]) => ({ reason, count: info.count, isNoReply: info.isNoReply }))
      .sort((a, b) => b.count - a.count);

    const stageBreakdown: CRMStageSnapshot[] = stages.map(s => ({
      id: s.id,
      name: s.name,
      color: s.color,
      count: stageCountsMap.get(s.name) || 0,
    }));

    perCRM.push({
      crm,
      currency,
      isOutbound,
      hasSentStage,
      responseTarget,
      primaryChannel: channels[0]?.channel || (isOutbound ? 'WhatsApp' : 'Site / Inbound'),
      channels,
      totalLeads: crmLeads.length,
      validLeads,
      invalidCount,
      toContactCount,
      contactedCount,
      waitingReplyCount,
      followUpsDoneCount,
      totalTouchesCount,
      repliedCount,
      replyRate,
      inConversationCount,
      meetingsReachedCount,
      meetingsCurrentCount,
      proposalCount,
      activeEngagedCount,
      retomarCount,
      closedCount,
      closedValue,
      negativeRepliesCount,
      noReplyLostCount,
      totalLostCount,
      closeRate,
      pipelineTotal,
      projectedRevenue,
      repliesByStep,
      lossReasons,
      stageBreakdown,
      followUpsDueToday,
      followUpsOverdue,
    });
  }

  // Finalize channel breakdown replyRates
  const channelBreakdown = Array.from(channelMap.values())
    .map(ch => ({
      ...ch,
      replyRate: ch.contacted > 0 ? (ch.replied / ch.contacted) * 100 : 0,
    }))
    .sort((a, b) => b.contacted - a.contacted || b.total - a.total);

  const lossBreakdown = Array.from(globalLossMap.entries())
    .map(([reason, info]) => ({ reason, count: info.count, isNoReply: info.isNoReply }))
    .sort((a, b) => b.count - a.count);

  // Sort active conversations: highest deal value first, then longest waiting in stage
  activeConversations.sort((a, b) => b.value - a.value || b.daysInStage - a.daysInStage);

  // Sort urgent followups: most overdue first
  urgentFollowUps.sort((a, b) => {
    const aScore = a.due.status === 'atrasado' ? a.due.daysLate + 1 : 0;
    const bScore = b.due.status === 'atrasado' ? b.due.daysLate + 1 : 0;
    return bScore - aScore || a.lead.name.localeCompare(b.lead.name);
  });

  const sum = <K extends keyof CRMFunnelMetrics>(key: K): number =>
    perCRM.reduce((acc, m) => acc + (Number(m[key]) || 0), 0);

  const totalLeads = sum('totalLeads');
  const validLeads = sum('validLeads');
  const invalidCount = sum('invalidCount');
  const toContactCount = sum('toContactCount');
  const contactedCount = sum('contactedCount');
  const outboundFirstMsgs = perCRM.reduce((acc, m) => acc + (m.isOutbound ? m.contactedCount : 0), 0);
  const followUpsDoneCount = sum('followUpsDoneCount');
  const totalTouchesCount = sum('totalTouchesCount');
  const waitingReplyCount = sum('waitingReplyCount');
  const repliedCount = sum('repliedCount');
  const inConversationCount = sum('inConversationCount');
  const meetingsReachedCount = sum('meetingsReachedCount');
  const proposalCount = sum('proposalCount');
  const activeEngagedCount = sum('activeEngagedCount');
  const retomarCount = sum('retomarCount');
  const closedCount = sum('closedCount');
  const closedValue = sum('closedValue');
  const negativeRepliesCount = sum('negativeRepliesCount');
  const noReplyLostCount = sum('noReplyLostCount');
  const totalLostCount = sum('totalLostCount');
  const pipelineTotal = sum('pipelineTotal');
  const projectedRevenue = sum('projectedRevenue');
  const followUpsDueToday = sum('followUpsDueToday');
  const followUpsOverdue = sum('followUpsOverdue');

  const currencyBuckets = new Map<CRMCurrencyCode, CurrencyRevenueSummary>();
  perCRM.forEach((m) => {
    const meta = getCRMCurrencyMeta(m.currency);
    const existing = currencyBuckets.get(m.currency) || {
      currency: m.currency,
      symbol: meta.symbol,
      label: meta.shortLabel,
      projectedRevenue: 0,
      pipelineTotal: 0,
      closedValue: 0,
      closedCount: 0,
      crmCount: 0,
    };
    existing.projectedRevenue += m.projectedRevenue;
    existing.pipelineTotal += m.pipelineTotal;
    existing.closedValue += m.closedValue;
    existing.closedCount += m.closedCount;
    existing.crmCount += 1;
    currencyBuckets.set(m.currency, existing);
  });
  const revenueByCurrency = CRM_CURRENCY_ORDER
    .map((code) => currencyBuckets.get(code))
    .filter((item): item is CurrencyRevenueSummary => !!item);

  return {
    totalCRMs: perCRM.length,
    totalLeads,
    validLeads,
    invalidCount,
    toContactCount,
    contactedCount,
    outboundFirstMsgs,
    followUpsDoneCount,
    totalTouchesCount,
    waitingReplyCount,
    repliedCount,
    replyRate: contactedCount > 0 ? (repliedCount / contactedCount) * 100 : 0,
    inConversationCount,
    meetingsReachedCount,
    proposalCount,
    activeEngagedCount,
    retomarCount,
    closedCount,
    closedValue,
    negativeRepliesCount,
    noReplyLostCount,
    totalLostCount,
    closeRate: contactedCount > 0 ? (closedCount / contactedCount) * 100 : 0,
    pipelineTotal,
    projectedRevenue,
    revenueByCurrency,
    followUpsDueToday,
    followUpsOverdue,
    repliesByStep: globalRepliesByStep,
    perCRM,
    channelBreakdown,
    monthlyTrend,
    lossBreakdown,
    activeConversations,
    urgentFollowUps,
  };
}

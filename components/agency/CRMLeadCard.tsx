import React from 'react';
import { Clock, AlertCircle, ArrowRight } from 'lucide-react';
import { AgencyCRM, AgencyLead } from '../../types';
import { phoneToWaDigits } from '../../lib/followups';
import { useAgencyCRM } from '../../hooks/useAgencyCRM';
import type { FollowUpDue } from '../../lib/followups';
import { formatCRMMoney, resolveCRMCurrency } from '../../lib/crmCurrency';

const formatInstagramUrl = (handle: string) => {
  const clean = handle.trim().replace(/^@/, '');
  return `https://instagram.com/${clean}`;
};

const formatWhatsAppUrl = (phone: string) => `https://wa.me/${phoneToWaDigits(phone)}`;

export const formatUrl = (url: string) => {
  if (!url) return '';
  const clean = url.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) {
    return clean;
  }
  return `https://${clean}`;
};

export const getDisplayDomain = (url: string) => {
  if (!url) return '';
  try {
    const formatted = formatUrl(url);
    const parsed = new URL(formatted);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url.trim();
  }
};

const getEmpresaValue = (lead: AgencyLead, crm: AgencyCRM): string | null => {
  if (!lead.form_data) return null;
  if (lead.form_data.empresa) return String(lead.form_data.empresa);
  if (lead.form_data.company) return String(lead.form_data.company);

  const empresaField = crm.form_fields?.find(f => {
    const k = (f.key || (f as any).id || '').toLowerCase();
    const l = (f.label || '').toLowerCase();
    return k === 'empresa' || k === 'company' || l.includes('empresa');
  });

  if (empresaField) {
    const key = empresaField.key || (empresaField as any).id;
    if (key && lead.form_data[key]) {
      return String(lead.form_data[key]);
    }
  }
  return null;
};

const getPhoneValue = (lead: AgencyLead, crm: AgencyCRM): string | null => {
  if (!lead.form_data) return null;
  if (lead.form_data.telefone) return String(lead.form_data.telefone);
  if (lead.form_data.phone) return String(lead.form_data.phone);
  if (lead.form_data.celular) return String(lead.form_data.celular);

  const phoneField = crm.form_fields?.find(f => {
    const k = (f.key || (f as any).id || '').toLowerCase();
    const l = (f.label || '').toLowerCase();
    return f.type === 'tel' || k.includes('tel') || k.includes('phone') || k.includes('celular') || l.includes('telefone');
  });

  if (phoneField) {
    const key = phoneField.key || (phoneField as any).id;
    if (key && lead.form_data[key]) {
      return String(lead.form_data[key]);
    }
  }
  return null;
};

const getSiteUrls = (lead: AgencyLead, crm: AgencyCRM) => {
  if (!lead.form_data) return [];
  const urls: { key: string; label: string; value: string }[] = [];
  const seen = new Set<string>();

  crm.form_fields?.forEach(f => {
    const key = f.key || (f as any).id;
    const isUrlType = f.type === 'url' || key === 'site' || key === 'website' || key === 'site_url';
    if (isUrlType && key && lead.form_data[key]) {
      const val = String(lead.form_data[key]).trim();
      if (val && !seen.has(val)) {
        urls.push({ key, label: f.label || 'Site', value: val });
        seen.add(val);
      }
    }
  });

  ['site', 'website', 'site_url'].forEach(k => {
    if (lead.form_data?.[k]) {
      const val = String(lead.form_data[k]).trim();
      if (val && !seen.has(val)) {
        urls.push({ key: k, label: 'Site', value: val });
        seen.add(val);
      }
    }
  });

  return urls;
};

interface CRMLeadCardProps {
  lead: AgencyLead;
  crm: AgencyCRM;
  onClick: () => void;
  onMoveStage?: (lead: AgencyLead, stageName: string) => void;
  followUp?: FollowUpDue;
}

export const CRMLeadCard: React.FC<CRMLeadCardProps> = ({ lead, crm, onClick, onMoveStage, followUp }) => {
  const { moveLeadToStage } = useAgencyCRM();
  const crmCurrency = resolveCRMCurrency(crm);

  // Find the first form field that has a value to display
  const primaryField = crm.form_fields.find(f => lead.form_data[f.key]);
  const primaryValue = primaryField ? lead.form_data[primaryField.key] : null;

  const isPropostaEnviadaStage = lead.stage === 'Proposta Enviada' || 
                                lead.stage === 'Em Negociação' ||
                                crm.kanban_stages.find(s => s.name === lead.stage)?.id === 'proposta_enviada' ||
                                crm.kanban_stages.find(s => s.name === lead.stage)?.id === 'em_negociacao' ||
                                lead.stage.toLowerCase().includes('proposta') ||
                                lead.stage.toLowerCase().includes('negocia');
  
  const stageEnteredDate = lead.stage_entered_at ? new Date(lead.stage_entered_at) : new Date(lead.created_at);
  const diffHours = (new Date().getTime() - stageEnteredDate.getTime()) / (1000 * 60 * 60);
  const isOver48h = isPropostaEnviadaStage && diffHours >= 48;
  const daysInStage = Math.floor(diffHours / 24);

  const getRelativeTimeString = (date: Date) => {
    const diffMs = new Date().getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return 'hoje';
    if (diffDays === 1) return 'há 1 dia';
    return `há ${diffDays} dias`;
  };

  const renderCountdownBadge = () => {
    if (lead.auto_advance_paused || !lead.next_stage_at) return null;

    const now = new Date();
    const nextDate = new Date(lead.next_stage_at);
    const diffTime = nextDate.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return (
        <div className="flex items-center gap-1 text-[10px] font-bold text-red-600 bg-red-50 px-2 py-1 rounded-md border border-red-100">
          <AlertCircle className="w-3 h-3" />
          Atrasado
        </div>
      );
    }

    return (
      <div className="flex items-center gap-1 text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded-md border border-blue-100">
        <Clock className="w-3 h-3" />
        {diffDays === 0 ? 'Avança hoje' : `Avança em ${diffDays}d`}
      </div>
    );
  };

  const handleMoveToNextStage = (e: React.MouseEvent) => {
    e.stopPropagation();
    const currentStageIndex = crm.kanban_stages.findIndex(s => s.name === lead.stage);
    if (currentStageIndex !== -1 && currentStageIndex < crm.kanban_stages.length - 1) {
      const nextStage = crm.kanban_stages[currentStageIndex + 1];
      if (onMoveStage) {
        onMoveStage(lead, nextStage.name);
      } else {
        moveLeadToStage(lead, nextStage.name, crm.kanban_stages, crm.auto_advance_time);
      }
    }
  };

  const isLastStage = crm.kanban_stages.findIndex(s => s.name === lead.stage) === crm.kanban_stages.length - 1;

  const empresaValue = getEmpresaValue(lead, crm);
  const phoneValue = getPhoneValue(lead, crm);
  const siteUrls = getSiteUrls(lead, crm);

  return (
    <div 
      onClick={onClick}
      className={`p-4 rounded-xl shadow-sm border transition-all cursor-pointer group flex flex-col justify-between h-full ${
        isOver48h 
          ? 'bg-amber-50/10 border-amber-400 hover:border-amber-500 hover:shadow-amber-50' 
          : 'bg-white border-gray-200 hover:border-brand-dark/30'
      } hover:shadow-md`}
    >
      <div>
        <div className="flex justify-between items-start mb-1">
          <h4 className="font-bold text-gray-900 text-sm line-clamp-2 pr-2 flex items-center gap-1.5">
            {isOver48h && (
              <span 
                className="text-amber-500 shrink-0 text-base animate-pulse" 
                title={`Proposta enviada há ${daysInStage} dias — hora de dar um follow-up!`}
              >
                ⏰
              </span>
            )}
            {lead.name}
          </h4>
          {!isLastStage && (
            <button 
              onClick={handleMoveToNextStage}
              className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-brand-dark hover:bg-brand-dark/10 rounded transition-all shrink-0"
              title="Mover para próxima etapa"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Empresa (Subtítulo do Card) */}
        {empresaValue && (
          <div className="text-xs font-semibold text-gray-500 mb-2 line-clamp-1 flex items-center gap-1">
            <span className="text-gray-400 text-[11px]">🏢</span>
            <span className="truncate">{empresaValue}</span>
          </div>
        )}

        {/* Display Estimated Value & Close Probability */}
        {(lead.estimated_value || lead.deal_value || lead.form_data?.deal_value) ? (
          <div className="flex flex-wrap items-center gap-1.5 mb-3">
            <div className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 rounded-lg tabular-nums">
              💵 {formatCRMMoney(lead.estimated_value || lead.deal_value || lead.form_data?.deal_value, crmCurrency)}
            </div>
            {lead.close_probability !== undefined && lead.close_probability !== null && (
              <div className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200/80 px-2 py-1 rounded-lg" title="Probabilidade de Fechamento">
                🎯 {lead.close_probability}%
              </div>
            )}
          </div>
        ) : (lead.close_probability !== undefined && lead.close_probability !== null ? (
          <div className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200/80 px-2 py-1 rounded-lg inline-block mb-3" title="Probabilidade de Fechamento">
            🎯 {lead.close_probability}%
          </div>
        ) : null)}

        {followUp && !followUp.isReturn && (
          <div className="mb-1.5 mr-1 inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full border text-gray-600 bg-gray-50 border-gray-200" title="Em que ponto da cadência de follow-up este lead está">
            {followUp.step === 0
              ? (crm.kanban_stages.find(s => s.name === lead.stage)?.id === 'mensagem_enviada' ? '1ª msg' : 'Sem follow-up')
              : `Follow-up ${Math.min(followUp.step, followUp.total)} enviado`}
          </div>
        )}
        {followUp && (followUp.status !== 'proximo' || followUp.isReturn) && (
          <div className={`mb-1.5 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${followUp.status === 'atrasado' ? 'text-red-700 bg-red-50 border-red-100' : followUp.status === 'hoje' ? 'text-amber-700 bg-amber-50 border-amber-100' : 'text-sky-700 bg-sky-50 border-sky-100'}`}>
            {followUp.isReturn
              ? `🔁 Retomar ${followUp.status === 'proximo' ? 'em ' + followUp.dueAt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : followUp.status === 'hoje' ? 'hoje' : `(atrasado ${followUp.daysLate}d)`}`
              : followUp.isEnd
                ? '📬 Encerrar: sem resposta'
                : `📬 ${followUp.label} ${followUp.status === 'hoje' ? 'hoje' : `atrasado ${followUp.daysLate}d`}`}
          </div>
        )}
        {primaryValue && (
          <div className="text-xs text-gray-500 mb-3 line-clamp-1">
            <span className="font-medium text-gray-600">{primaryField?.label}:</span> {String(primaryValue)}
          </div>
        )}

        {/* Badges para CRM Conhecidos */}
        {lead.form_data && (lead.form_data.tipo_contato || lead.form_data.nivel_relacionamento) && (
          <div className="flex flex-wrap gap-1 mb-3">
            {lead.form_data.tipo_contato && (() => {
              const val = lead.form_data.tipo_contato;
              let colorClass = 'bg-gray-50 text-gray-700 border-gray-100';
              if (val === 'Amigo Próximo') colorClass = 'bg-blue-50 text-blue-700 border-blue-100';
              else if (val === 'Familiar') colorClass = 'bg-green-50 text-green-700 border-green-100';
              else if (val === 'Conhecido') colorClass = 'bg-gray-50 text-gray-700 border-gray-100';
              else if (val === 'Indicação') colorClass = 'bg-amber-50 text-amber-700 border-amber-100';
              else if (val === 'Parceiro Estratégico') colorClass = 'bg-purple-50 text-purple-700 border-purple-100';
              return (
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${colorClass}`}>
                  {val}
                </span>
              );
            })()}
            {lead.form_data.nivel_relacionamento && (() => {
              const val = lead.form_data.nivel_relacionamento;
              let colorClass = 'bg-slate-50 text-slate-700 border-slate-100';
              if (val === 'Alto') colorClass = 'bg-emerald-50 text-emerald-700 border-emerald-100';
              else if (val === 'Médio') colorClass = 'bg-amber-50 text-amber-700 border-amber-100';
              else if (val === 'Baixo') colorClass = 'bg-slate-50 text-slate-700 border-slate-100';
              return (
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${colorClass}`} title="Nível de Relacionamento">
                  🤝 {val}
                </span>
              );
            })()}
          </div>
        )}

        {/* Links Rápidos (Instagram / WhatsApp / Site / Telefone) */}
        {lead.form_data && (
          <div className="flex flex-wrap items-center gap-1.5 mb-3">
            {lead.form_data.canal && (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-700 bg-violet-50 border border-violet-200/60 px-2 py-0.5 rounded-lg"
                title="Canal de contato"
              >
                <span className="text-xs">📨</span>
                <span>{String(lead.form_data.canal)}</span>
              </span>
            )}
            {lead.form_data.instagram && (
              <a
                href={formatInstagramUrl(lead.form_data.instagram)}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-pink-600 bg-pink-50 hover:bg-pink-100 border border-pink-200/50 px-2 py-0.5 rounded-lg transition-all"
                title={`Instagram de ${lead.name}`}
              >
                <span className="text-xs">📸</span>
                <span>@{lead.form_data.instagram.trim().replace(/^@/, '')}</span>
              </a>
            )}
            {lead.form_data.whatsapp && (
              <a
                href={formatWhatsAppUrl(lead.form_data.whatsapp)}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/50 px-2 py-0.5 rounded-lg transition-all"
                title={`Conversar no WhatsApp de ${lead.name}`}
              >
                <span className="text-xs">💬</span>
                <span>WhatsApp</span>
              </a>
            )}
            {siteUrls.map(item => (
              <a
                key={item.key}
                href={formatUrl(item.value)}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200/50 px-2 py-0.5 rounded-lg transition-all"
                title={`Abrir ${item.label}: ${item.value}`}
              >
                <span className="text-xs">🌐</span>
                <span className="truncate max-w-[120px]">{getDisplayDomain(item.value)}</span>
              </a>
            ))}
            {phoneValue && (
              <a
                href={`tel:${phoneValue.replace(/\s+/g, '')}`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2 py-0.5 rounded-lg transition-all"
                title={`Ligar para ${phoneValue}`}
              >
                <span className="text-xs">📞</span>
                <span>{phoneValue}</span>
              </a>
            )}
          </div>
        )}

        {isPropostaEnviadaStage && (
          <div className="text-[10px] text-amber-600 bg-amber-50 border border-amber-100 px-2 py-1 rounded-md inline-block mt-1 font-semibold">
            Proposta {getRelativeTimeString(stageEnteredDate)}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 mt-3 pt-3 border-t border-gray-100 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <span className="text-[10px] text-gray-400 font-medium">Etapa:</span>
            <select
              value={lead.stage}
              onChange={(e) => {
                const targetStage = e.target.value;
                if (onMoveStage) {
                  onMoveStage(lead, targetStage);
                } else {
                  moveLeadToStage(lead, targetStage, crm.kanban_stages, crm.auto_advance_time);
                }
              }}
              className="text-[10px] font-semibold text-gray-600 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-md px-1.5 py-0.5 outline-none max-w-[130px] transition-colors cursor-pointer"
            >
              {crm.kanban_stages.map(s => (
                <option key={s.id} value={s.name}>{s.name}</option>
              ))}
            </select>
          </div>
          <div
            className="text-[10px] text-gray-400 font-medium"
            title={`Entrou na etapa em ${stageEnteredDate.toLocaleString('pt-BR')} · criado em ${new Date(lead.created_at).toLocaleDateString('pt-BR')}`}
          >
            {stageEnteredDate.toLocaleDateString('pt-BR')}
          </div>
        </div>
        {renderCountdownBadge() && (
          <div className="flex justify-start">
            {renderCountdownBadge()}
          </div>
        )}
      </div>
    </div>
  );
};

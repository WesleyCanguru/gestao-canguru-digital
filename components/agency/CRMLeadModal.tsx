import { getLossReasonOptions, isPredefinedLossReason } from '../../lib/lossReasons';
import React, { useState, useEffect } from 'react';
import { X, Save, Trash2, Clock, Pause, Play, Edit, ExternalLink } from 'lucide-react';
import { AgencyCRM, AgencyLead, FormField } from '../../types';
import { useAgencyCRM } from '../../hooks/useAgencyCRM';
import { ConfirmModal } from '../ConfirmModal';
import { parseCurrencyInput } from '../../lib/currencyUtils';
import { getCRMCurrencySymbol, resolveCRMCurrency } from '../../lib/crmCurrency';
import { formatUrl, getDisplayDomain } from './CRMLeadCard';

const formatInstagramUrl = (handle: string) => {
  const clean = handle.trim().replace(/^@/, '');
  return `https://instagram.com/${clean}`;
};

const formatWhatsAppUrl = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) {
    return `https://wa.me/55${digits}`;
  }
  return `https://wa.me/${digits}`;
};

interface CRMLeadModalProps {
  crm: AgencyCRM;
  lead: AgencyLead | null;
  isOpen: boolean;
  onClose: () => void;
}

export const CRMLeadModal: React.FC<CRMLeadModalProps> = ({ crm, lead, isOpen, onClose }) => {
  const { addLead, updateLead, deleteLead, moveLeadToStage } = useAgencyCRM();
  const crmCurrency = resolveCRMCurrency(crm);
  const currencySymbol = getCRMCurrencySymbol(crmCurrency);
  
  const [name, setName] = useState('');
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [notes, setNotes] = useState('');
  const [stage, setStage] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [closeProbability, setCloseProbability] = useState('50');
  const [isSaving, setIsSaving] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  // Data de entrada na etapa (editável). Formato do input datetime-local, em horário local.
  const [stageEnteredAt, setStageEnteredAt] = useState('');
  const toLocalInput = (iso?: string | null) => {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  useEffect(() => {
    if (lead) {
      setName(lead.name);
      const estVal = lead.estimated_value !== undefined && lead.estimated_value !== null
        ? String(lead.estimated_value).replace('.', ',')
        : (lead.deal_value !== undefined && lead.deal_value !== null
            ? String(lead.deal_value).replace('.', ',')
            : (lead.form_data?.deal_value !== undefined && lead.form_data?.deal_value !== null
                ? String(lead.form_data.deal_value).replace('.', ',')
                : ''));
      setEstimatedValue(estVal);
      setCloseProbability(
        lead.close_probability !== undefined && lead.close_probability !== null
          ? String(lead.close_probability)
          : '50'
      );
      
      const isPredefined = isPredefinedLossReason(crm, lead.loss_reason);
      const temp_loss_reason = lead.loss_reason 
        ? (isPredefined ? lead.loss_reason : 'Outro')
        : '';
      const temp_custom_loss_reason = lead.loss_reason && !isPredefined ? lead.loss_reason : '';

      const initialFormData: Record<string, any> = { ...(lead.form_data || {}) };

      // Ensure every defined form_field in crm is loaded from form_data
      crm.form_fields?.forEach(field => {
        const key = field.key || (field as any).id;
        if (key) {
          if (initialFormData[key] !== undefined && initialFormData[key] !== null) {
            // value exists under key
          } else {
            const altKey = (field as any).id || field.key;
            if (altKey && initialFormData[altKey] !== undefined && initialFormData[altKey] !== null) {
              initialFormData[key] = initialFormData[altKey];
            } else {
              const normLabel = field.label ? field.label.toLowerCase().trim().replace(/[^a-z0-9]/g, '_') : '';
              if (normLabel && initialFormData[normLabel] !== undefined && initialFormData[normLabel] !== null) {
                initialFormData[key] = initialFormData[normLabel];
              }
            }
          }
        }
      });

      if (initialFormData.deal_value !== undefined && initialFormData.deal_value !== null) {
        initialFormData.deal_value = String(initialFormData.deal_value).replace('.', ',');
      }

      setFormData({
        ...initialFormData,
        temp_loss_reason,
        temp_custom_loss_reason
      });
      setNotes(lead.notes || '');
      setStage(lead.stage);
      setStageEnteredAt(toLocalInput(lead.stage_entered_at || lead.created_at));
      setIsEditing(false);
    } else {
      setName('');
      setEstimatedValue('');
      setCloseProbability('50');
      
      const defaultFormData: Record<string, any> = {};
      crm.form_fields?.forEach(field => {
        const key = field.key || (field as any).id;
        if (key) {
          defaultFormData[key] = '';
        }
      });

      setFormData(defaultFormData);
      setNotes('');
      setStage(crm.kanban_stages[0]?.name || '');
      setStageEnteredAt(toLocalInput());
      setIsEditing(true);
    }
  }, [lead, crm]);

  if (!isOpen) return null;

  // Helper to collect all fields (both from crm.form_fields and extra keys in lead.form_data)
  const fieldsToRender: FormField[] = (() => {
    const fields: FormField[] = [...(crm.form_fields || [])];
    const knownKeys = new Set(fields.map(f => f.key || (f as any).id));
    const ignoredKeys = new Set([
      'deal_value', 'temp_loss_reason', 'temp_custom_loss_reason', 'loss_reason',
      'specialty', 'origin', 'value_history'
    ]);

    Object.keys(formData).forEach(key => {
      if (!knownKeys.has(key) && !ignoredKeys.has(key)) {
        let type: FormField['type'] = 'text';
        if (key === 'site' || key === 'website' || key === 'site_url') type = 'url';
        else if (key === 'telefone' || key === 'phone' || key === 'celular') type = 'tel';

        const label = key
          .replace(/_/g, ' ')
          .replace(/\b\w/g, l => l.toUpperCase());

        fields.push({
          key,
          label,
          type,
          required: false
        });
        knownKeys.add(key);
      }
    });

    return fields;
  })();

  const handleSave = async () => {
    if (!name.trim()) {
      alert('O nome do lead é obrigatório.');
      return;
    }

    setIsSaving(true);
    try {
      const isPerdido = stage === 'Perdido' || crm.kanban_stages.find(s => s.name === stage)?.id === 'perdido';
      
      let resolvedLossReason = null;
      if (isPerdido) {
        resolvedLossReason = formData.temp_loss_reason === 'Outro' ? formData.temp_custom_loss_reason : formData.temp_loss_reason;
        if (!resolvedLossReason && formData.temp_loss_reason) {
          resolvedLossReason = 'Outro';
        }
      }

      // Clean up temporary fields
      const cleanFormData = { ...formData };
      delete cleanFormData.temp_loss_reason;
      delete cleanFormData.temp_custom_loss_reason;

      if (cleanFormData.deal_value !== undefined && cleanFormData.deal_value !== null && cleanFormData.deal_value !== '') {
        cleanFormData.deal_value = parseCurrencyInput(cleanFormData.deal_value);
      } else {
        cleanFormData.deal_value = null;
      }

      const parsedEstimatedValue = estimatedValue.trim() !== '' ? parseCurrencyInput(estimatedValue) : cleanFormData.deal_value;
      const enteredDate = stageEnteredAt ? new Date(stageEnteredAt) : null;
      const enteredIso = enteredDate && !isNaN(enteredDate.getTime()) ? enteredDate.toISOString() : null;
      const parsedCloseProbability = closeProbability.trim() !== '' ? Math.min(100, Math.max(0, parseInt(closeProbability, 10))) : 50;

      if (lead) {
        await updateLead(lead.id, {
          name,
          form_data: cleanFormData,
          notes,
          loss_reason: resolvedLossReason,
          estimated_value: parsedEstimatedValue,
          close_probability: parsedCloseProbability,
          stage: stage
        });
        const originalEntered = toLocalInput(lead.stage_entered_at || lead.created_at);
        const stageChanged = stage !== lead.stage;
        if (stageChanged) {
          try {
            await moveLeadToStage(lead, stage, crm.kanban_stages, crm.auto_advance_time);
          } catch (moveErr) {
            console.warn('Aviso não bloqueante ao mover etapa do lead:', moveErr);
          }
        }
        // Data de entrada informada à mão: vale por cima da data automática (inclusive depois de mudar de etapa).
        if (enteredIso && stageEnteredAt !== originalEntered) {
          const days = crm.kanban_stages.find(s => s.name === stage)?.auto_advance_days;
          const patch: Partial<AgencyLead> = { stage_entered_at: enteredIso };
          if (days != null && enteredDate) {
            const next = new Date(enteredDate);
            next.setDate(next.getDate() + days);
            const [h, m] = (crm.auto_advance_time || '09:00').split(':').map(Number);
            next.setHours(h || 9, m || 0, 0, 0);
            patch.next_stage_at = next.toISOString();
          }
          await updateLead(lead.id, patch);
        }
      } else {
        await addLead(crm.id, name, cleanFormData, stage, {
          notes,
          loss_reason: resolvedLossReason,
          estimated_value: parsedEstimatedValue,
          close_probability: parsedCloseProbability,
          stage_entered_at: enteredIso || undefined
        });
      }
      onClose();
    } catch (err: any) {
      console.error('Error saving lead:', err);
      alert(`Erro ao salvar lead: ${err?.message || 'Falha na comunicação com o banco de dados.'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    if (lead) {
      if (isEditing) {
        // Revert to original values and exit edit mode
        setName(lead.name);
        
        const isPredefined = isPredefinedLossReason(crm, lead.loss_reason);
        const temp_loss_reason = lead.loss_reason 
          ? (isPredefined ? lead.loss_reason : 'Outro')
          : '';
        const temp_custom_loss_reason = lead.loss_reason && !isPredefined ? lead.loss_reason : '';

        setFormData({
          ...(lead.form_data || {}),
          temp_loss_reason,
          temp_custom_loss_reason
        });
        setNotes(lead.notes || '');
        setStage(lead.stage);
        setStageEnteredAt(toLocalInput(lead.stage_entered_at || lead.created_at));
        setIsEditing(false);
      } else {
        onClose();
      }
    } else {
      onClose();
    }
  };

  const handleDelete = async () => {
    if (!lead) return;

    try {
      await deleteLead(lead.id);
      onClose();
    } catch (err) {
      console.error('Error deleting lead:', err);
      alert('Erro ao excluir lead.');
    } finally {
      setIsConfirmingDelete(false);
    }
  };

  const toggleAutoAdvance = async () => {
    if (!lead) return;
    try {
      await updateLead(lead.id, {
        auto_advance_paused: !lead.auto_advance_paused
      });
    } catch (err) {
      console.error('Error toggling auto advance:', err);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
          <h2 className="text-xl font-bold text-gray-900">
            {lead ? (isEditing ? 'Editar Lead' : 'Detalhes do Lead') : 'Novo Lead'}
          </h2>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Basic Info */}
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Nome do Lead *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!isEditing}
                className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-dark/20 focus:border-brand-dark transition-all disabled:opacity-100 disabled:bg-gray-50/30 disabled:text-gray-600 disabled:border-gray-100/80 disabled:cursor-default"
                placeholder="Ex: João Silva"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-emerald-50/50 border border-emerald-100 p-4 rounded-xl">
              <div>
                <label className="block text-xs font-bold text-emerald-900 mb-1">
                  💵 Ticket Mensal Estimado ({currencySymbol})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={estimatedValue}
                  onChange={(e) => setEstimatedValue(e.target.value)}
                  disabled={!isEditing}
                  className="w-full px-4 py-2 bg-white border border-emerald-200 rounded-xl text-gray-900 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all disabled:opacity-100 disabled:bg-emerald-50/20 disabled:text-gray-700"
                  placeholder="Ex: 2500,00"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-emerald-900 mb-1">
                  🎯 Probabilidade de Fechamento (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={closeProbability}
                  onChange={(e) => setCloseProbability(e.target.value)}
                  disabled={!isEditing}
                  className="w-full px-4 py-2 bg-white border border-emerald-200 rounded-xl text-gray-900 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all disabled:opacity-100 disabled:bg-emerald-50/20 disabled:text-gray-700"
                  placeholder="0 a 100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Etapa Atual</label>
                <select
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                  disabled={!isEditing}
                  className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-dark/20 focus:border-brand-dark transition-all disabled:opacity-100 disabled:bg-gray-50/30 disabled:text-gray-600 disabled:border-gray-100/80 disabled:cursor-default"
                >
                  {crm.kanban_stages.map(s => (
                    <option key={s.id} value={s.name}>{s.name}</option>
                  ))}
                </select>
              </div>
              
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Entrou na etapa em</label>
                <input
                  type="datetime-local"
                  value={stageEnteredAt}
                  onChange={(e) => setStageEnteredAt(e.target.value)}
                  disabled={!isEditing}
                  className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark/20 focus:border-brand-dark transition-all disabled:opacity-100 disabled:bg-gray-100 disabled:text-gray-600 disabled:cursor-default"
                />
              </div>
            </div>

            {/* Conditional inputs based on selected stage */}
            {(
              stage === 'Proposta Enviada' || 
              stage === 'Em Negociação' ||
              crm.kanban_stages.find(s => s.name === stage)?.id === 'proposta_enviada' ||
              crm.kanban_stages.find(s => s.name === stage)?.id === 'em_negociacao' ||
              stage.toLowerCase().includes('proposta') ||
              stage.toLowerCase().includes('negocia') ||
              formData.deal_value != null
            ) && (
              <div className="bg-purple-50/50 border border-purple-100 p-4 rounded-xl space-y-3">
                <label className="block text-sm font-bold text-purple-900">💜 Valor da Proposta / Negociação ({currencySymbol})</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={formData.deal_value ?? ''}
                  onChange={(e) => setFormData({ ...formData, deal_value: e.target.value })}
                  disabled={!isEditing}
                  className="w-full px-4 py-2 bg-white border border-purple-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all disabled:opacity-100 disabled:bg-purple-50/30 disabled:text-purple-900/80 disabled:border-purple-100/80 disabled:cursor-default"
                  placeholder="Ex: 1500,00"
                />
              </div>
            )}

            {(stage === 'Perdido' || crm.kanban_stages.find(s => s.name === stage)?.id === 'perdido') && (
              <div className="bg-red-50/50 border border-red-100 p-4 rounded-xl space-y-3">
                <label className="block text-sm font-bold text-red-900">❌ Motivo da Perda</label>
                <div className="space-y-2">
                  {getLossReasonOptions(crm).map(option => (
                    <label key={option} className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="radio"
                        name="modal_loss_reason"
                        value={option}
                        checked={formData.temp_loss_reason === option}
                        onChange={(e) => setFormData({ ...formData, temp_loss_reason: e.target.value })}
                        disabled={!isEditing}
                        className="w-4 h-4 text-red-600 focus:ring-red-500 border-gray-300 disabled:opacity-70 disabled:cursor-default"
                      />
                      <span className="text-sm font-medium text-gray-700">{option}</span>
                    </label>
                  ))}
                </div>

                {formData.temp_loss_reason === 'Outro' && (
                  <input
                    type="text"
                    value={formData.temp_custom_loss_reason || ''}
                    onChange={(e) => setFormData({ ...formData, temp_custom_loss_reason: e.target.value })}
                    placeholder="Especifique o motivo..."
                    disabled={!isEditing}
                    className="w-full bg-white border border-red-200 rounded-xl p-2.5 text-sm font-medium focus:ring-2 focus:ring-red-500/20 outline-none mt-2 disabled:opacity-100 disabled:bg-red-50/30 disabled:text-red-900/80 disabled:border-red-100/80 disabled:cursor-default"
                  />
                )}
              </div>
            )}

            {/* Auto Advance Info */}
            {lead && lead.next_stage_at && (
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${lead.auto_advance_paused ? 'bg-gray-200 text-gray-500' : 'bg-blue-100 text-blue-600'}`}>
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-gray-900">Avanço Automático</p>
                    <p className="text-xs text-gray-600">
                      {lead.auto_advance_paused ? 'Pausado' : `Programado para ${new Date(lead.next_stage_at).toLocaleString()}`}
                    </p>
                  </div>
                </div>
                <button
                  onClick={toggleAutoAdvance}
                  disabled={!isEditing}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors ${
                    lead.auto_advance_paused 
                      ? 'bg-brand-dark text-white hover:bg-brand-dark/90 disabled:bg-gray-300 disabled:text-gray-500' 
                      : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 disabled:border-gray-100 disabled:text-gray-400'
                  } disabled:cursor-default`}
                >
                  {lead.auto_advance_paused ? (
                    <><Play className="w-4 h-4" /> Retomar</>
                  ) : (
                    <><Pause className="w-4 h-4" /> Pausar</>
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="border-t border-gray-100"></div>

          {/* Dynamic Form Fields */}
          {fieldsToRender.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Dados do Lead</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {fieldsToRender.map(field => {
                  const fieldKey = field.key || (field as any).id || '';
                  const fieldValue = formData[fieldKey] !== undefined && formData[fieldKey] !== null ? String(formData[fieldKey]) : '';

                  const isUrlType = field.type === 'url' || fieldKey === 'site' || fieldKey === 'website' || fieldKey === 'site_url';
                  const isTelType = field.type === 'tel' || fieldKey === 'telefone' || fieldKey === 'phone' || fieldKey === 'celular';
                  const isInstagram = fieldKey === 'instagram';

                  return (
                    <div key={fieldKey} className={field.type === 'textarea' ? 'md:col-span-2' : ''}>
                      <label className="block text-sm font-bold text-gray-700 mb-1">
                        {field.label} {field.required && '*'}
                      </label>

                      {isEditing ? (
                        field.type === 'select' ? (
                          <select
                            value={fieldValue}
                            onChange={(e) => setFormData({ ...formData, [fieldKey]: e.target.value })}
                            required={field.required}
                            className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-dark/20 focus:border-brand-dark transition-all"
                          >
                            <option value="">Selecione...</option>
                            {field.options?.map(opt => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : field.type === 'textarea' ? (
                          <textarea
                            value={fieldValue}
                            onChange={(e) => setFormData({ ...formData, [fieldKey]: e.target.value })}
                            required={field.required}
                            placeholder={field.placeholder}
                            rows={3}
                            className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-dark/20 focus:border-brand-dark transition-all resize-none"
                          />
                        ) : isUrlType ? (
                          <input
                            type="url"
                            value={fieldValue}
                            onChange={(e) => setFormData({ ...formData, [fieldKey]: e.target.value })}
                            required={field.required}
                            placeholder={field.placeholder || 'https://exemplo.com.br'}
                            className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-dark/20 focus:border-brand-dark transition-all"
                          />
                        ) : isTelType ? (
                          <input
                            type="tel"
                            value={fieldValue}
                            onChange={(e) => setFormData({ ...formData, [fieldKey]: e.target.value })}
                            required={field.required}
                            placeholder={field.placeholder || '(00) 00000-0000'}
                            className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-dark/20 focus:border-brand-dark transition-all"
                          />
                        ) : (
                          <input
                            type="text"
                            value={fieldValue}
                            onChange={(e) => setFormData({ ...formData, [fieldKey]: e.target.value })}
                            required={field.required}
                            placeholder={field.placeholder}
                            className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-dark/20 focus:border-brand-dark transition-all"
                          />
                        )
                      ) : (
                        /* View mode rendering */
                        isUrlType ? (
                          fieldValue ? (
                            <a
                              href={formatUrl(fieldValue)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-800 hover:underline bg-blue-50/80 border border-blue-200/60 px-3.5 py-2 rounded-xl transition-all"
                            >
                              <span>🌐</span>
                              <span>{getDisplayDomain(fieldValue)}</span>
                              <ExternalLink className="w-3.5 h-3.5 ml-0.5 opacity-70" />
                            </a>
                          ) : (
                            <div className="px-4 py-2 bg-gray-50/50 border border-gray-100 rounded-xl text-gray-400 text-sm italic">
                              Não informado
                            </div>
                          )
                        ) : isInstagram ? (
                          fieldValue ? (
                            <a
                              href={formatInstagramUrl(fieldValue)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-2 text-sm font-semibold text-pink-600 hover:text-pink-800 hover:underline bg-pink-50/80 border border-pink-200/60 px-3.5 py-2 rounded-xl transition-all"
                            >
                              <span>📸</span>
                              <span>@{fieldValue.trim().replace(/^@/, '')}</span>
                              <ExternalLink className="w-3.5 h-3.5 ml-0.5 opacity-70" />
                            </a>
                          ) : (
                            <div className="px-4 py-2 bg-gray-50/50 border border-gray-100 rounded-xl text-gray-400 text-sm italic">
                              Não informado
                            </div>
                          )
                        ) : isTelType ? (
                          fieldValue ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <a
                                href={formatWhatsAppUrl(fieldValue)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600 hover:bg-emerald-100 bg-emerald-50 border border-emerald-200/80 px-3 py-2 rounded-xl transition-all"
                              >
                                <span>💬</span> WhatsApp
                              </a>
                              <a
                                href={`tel:${fieldValue.replace(/\s+/g, '')}`}
                                className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-200 bg-slate-100 border border-slate-200 px-3 py-2 rounded-xl transition-all"
                              >
                                <span>📞</span> {fieldValue}
                              </a>
                            </div>
                          ) : (
                            <div className="px-4 py-2 bg-gray-50/50 border border-gray-100 rounded-xl text-gray-400 text-sm italic">
                              Não informado
                            </div>
                          )
                        ) : (
                          <div className="w-full px-4 py-2 bg-gray-50/50 border border-gray-100 rounded-xl text-gray-900 font-medium text-sm">
                            {fieldValue || <span className="text-gray-400 italic font-normal">Não informado</span>}
                          </div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="border-t border-gray-100"></div>

          {/* Notes */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">Notas Internas</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              disabled={!isEditing}
              className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-dark/20 focus:border-brand-dark transition-all resize-none disabled:opacity-100 disabled:bg-gray-50/30 disabled:text-gray-600 disabled:border-gray-100/80 disabled:cursor-default"
              placeholder="Adicione observações, histórico de conversas, etc..."
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50/50 flex items-center justify-between shrink-0">
          {lead && isEditing ? (
            <button
              onClick={() => setIsConfirmingDelete(true)}
              className="flex items-center gap-2 px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors font-medium text-sm"
            >
              <Trash2 className="w-4 h-4" />
              Excluir Lead
            </button>
          ) : (
            <div></div>
          )}
          <div className="flex items-center gap-3">
            <button
              onClick={handleCancel}
              className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors font-medium text-sm"
            >
              {isEditing ? 'Cancelar' : 'Fechar'}
            </button>
            {isEditing ? (
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="flex items-center gap-2 bg-brand-dark text-white px-6 py-2 rounded-lg hover:bg-brand-dark/90 transition-colors font-medium text-sm shadow-sm disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {isSaving ? 'Salvando...' : 'Salvar'}
              </button>
            ) : (
              <button
                onClick={() => setIsEditing(true)}
                className="flex items-center gap-2 bg-brand-dark text-white px-6 py-2 rounded-lg hover:bg-brand-dark/90 transition-colors font-medium text-sm shadow-sm"
              >
                <Edit className="w-4 h-4" />
                Editar
              </button>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={isConfirmingDelete}
        title="Excluir Lead"
        message="Tem certeza que deseja excluir este lead?"
        onConfirm={handleDelete}
        onCancel={() => setIsConfirmingDelete(false)}
      />
    </div>
  );
};

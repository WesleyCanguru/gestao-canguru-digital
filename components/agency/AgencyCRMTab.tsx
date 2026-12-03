import React, { useState, useEffect, useRef } from 'react';
import {
  Plus,
  Settings,
  Kanban,
  LayoutDashboard,
  ArrowUpDown,
  ChevronDown,
  Check,
  ArrowLeft,
} from 'lucide-react';
import { useAgencyCRM } from '../../hooks/useAgencyCRM';
import { AgencyCRM } from '../../types';
import { CRMBoard } from './CRMBoard';
import { CRMSettings } from './CRMSettings';
import { CRMOverviewDashboard } from './CRMOverviewDashboard';
import { CRMReorderModal } from './CRMReorderModal';

export const AgencyCRMTab: React.FC = () => {
  const { crms, loading, fetchCRMs, createCRM, reorderCRMs } = useAgencyCRM();
  const [activeCRMId, setActiveCRMId] = useState<string | null>(() => new URLSearchParams(window.location.search).get('crm'));
  const [activeView, setActiveView] = useState<'overview' | 'crm'>(() =>
    new URLSearchParams(window.location.search).get('crm') ? 'crm' : 'overview'
  );
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isReorderOpen, setIsReorderOpen] = useState(false);
  const [editingCRM, setEditingCRM] = useState<AgencyCRM | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchCRMs();
  }, [fetchCRMs]);

  useEffect(() => {
    if (crms.length > 0 && (!activeCRMId || !crms.some(crm => crm.id === activeCRMId))) {
      setActiveCRMId(crms[0].id);
    }
  }, [crms, activeCRMId]);

  useEffect(() => {
    if (!isDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isDropdownOpen]);

  const handleCreateCRM = async () => {
    try {
      const newCRM = await createCRM({
        name: 'Novo CRM',
        kanban_stages: [
          { id: 'novos', name: 'Novos Leads', color: '#6B7280', auto_advance_days: null },
          { id: 'primeira_mensagem', name: 'Primeira Mensagem', color: '#3B82F6', auto_advance_days: 2 },
          { id: 'em_negociacao', name: 'Em Negociação', color: '#F59E0B', auto_advance_days: null },
          { id: 'fechado', name: 'Fechado', color: '#10B981', auto_advance_days: null },
          { id: 'perdido', name: 'Perdido', color: '#EF4444', auto_advance_days: null }
        ],
        form_fields: [
          { key: 'nicho', label: 'Nicho', type: 'select', required: false, options: ['Advocacia', 'Médico', 'Odonto', 'Outro'] },
          { key: 'instagram_url', label: 'Instagram URL', type: 'text', required: false, placeholder: 'https://instagram.com/...' },
          { key: 'bio_instagram', label: 'Bio', type: 'textarea', required: false }
        ],
        auto_advance_time: '09:00'
      });
      setActiveCRMId(newCRM.id);
      setActiveView('crm');
      setIsDropdownOpen(false);
      setEditingCRM(newCRM);
      setIsSettingsOpen(true);
    } catch (err) {
      console.error('Error creating CRM:', err);
      alert('Erro ao criar CRM.');
    }
  };

  const openSettings = (crm: AgencyCRM) => {
    setEditingCRM(crm);
    setIsSettingsOpen(true);
  };

  const handleSelectCRM = (crmId: string) => {
    setActiveCRMId(crmId);
    setActiveView('crm');
    setIsDropdownOpen(false);
  };

  const handleSelectOverview = () => {
    setActiveView('overview');
    setIsDropdownOpen(false);
  };

  if (loading && crms.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-4 border-brand-dark border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const activeCRM = crms.find(c => c.id === activeCRMId) || crms[0];

  return (
    <div className="flex flex-col space-y-6">
      {/* Header & Selector */}
      <div className="shrink-0 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Seletor estilo Bolsa / Canguru com setinha */}
          {crms.length > 0 ? (
            <div ref={dropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setIsDropdownOpen(v => !v)}
                aria-expanded={isDropdownOpen}
                aria-haspopup="listbox"
                className="flex items-center gap-3 px-4 py-2.5 bg-white rounded-2xl border border-gray-200 hover:border-brand-dark/30 shadow-xs transition-all text-left group min-w-[270px] sm:min-w-[320px]"
              >
                <div className="w-9 h-9 rounded-xl bg-brand-dark/5 text-brand-dark flex items-center justify-center shrink-0">
                  {activeView === 'overview' ? <LayoutDashboard className="w-4 h-4" /> : <Kanban className="w-4 h-4" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest leading-none mb-1">
                    {activeView === 'overview' ? 'CRM & Prospecção' : 'CRM Selecionado'}
                  </p>
                  <p className="text-sm font-bold text-brand-dark truncate">
                    {activeView === 'overview' ? 'Visão Geral · Todos os CRMs' : activeCRM?.name}
                  </p>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-gray-400 group-hover:text-brand-dark transition-transform shrink-0 ${
                    isDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isDropdownOpen && (
                <div
                  role="listbox"
                  className="absolute left-0 top-full mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-gray-100 z-50 overflow-hidden"
                >
                  {/* Visão Geral option */}
                  <div className="p-2 border-b border-gray-100">
                    <button
                      type="button"
                      onClick={handleSelectOverview}
                      className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors ${
                        activeView === 'overview'
                          ? 'bg-brand-dark text-white'
                          : 'hover:bg-gray-50 text-gray-800'
                      }`}
                    >
                      <LayoutDashboard className="w-4 h-4 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold">Visão Geral</div>
                        <div className={`text-[11px] ${activeView === 'overview' ? 'text-white/75' : 'text-gray-500'}`}>
                          Todos os {crms.length} CRMs consolidados
                        </div>
                      </div>
                      {activeView === 'overview' && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  </div>

                  {/* CRMs list */}
                  <div className="px-4 pt-2.5 pb-1 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                      Escolher CRM
                    </span>
                    <span className="text-[10px] font-semibold text-gray-400 tabular-nums">
                      {crms.length} funis
                    </span>
                  </div>

                  <div className="max-h-[340px] overflow-y-auto px-2 pb-2 space-y-0.5">
                    {crms.map((crm, index) => {
                      const isSelected = activeView === 'crm' && activeCRM?.id === crm.id;
                      return (
                        <div
                          key={crm.id}
                          className={`flex items-center rounded-xl transition-colors ${
                            isSelected ? 'bg-gray-100/90' : 'hover:bg-gray-50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectCRM(crm.id)}
                            className="flex-1 min-w-0 px-3 py-2.5 flex items-center gap-2.5 text-left"
                          >
                            <span className="w-5 text-[11px] font-bold text-gray-400 tabular-nums shrink-0">
                              {index + 1}.
                            </span>
                            <span className={`text-xs font-bold truncate flex-1 ${isSelected ? 'text-brand-dark' : 'text-gray-700'}`}>
                              {crm.name}
                            </span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-brand-dark shrink-0" />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsDropdownOpen(false);
                              openSettings(crm);
                            }}
                            className="mr-1.5 p-1.5 rounded-lg text-gray-400 hover:text-brand-dark hover:bg-white transition-colors shrink-0"
                            title={`Configurações de ${crm.name}`}
                          >
                            <Settings className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {crms.length > 1 && (
                    <div className="border-t border-gray-100 p-2 bg-gray-50/70">
                      <button
                        type="button"
                        onClick={() => {
                          setIsDropdownOpen(false);
                          setIsReorderOpen(true);
                        }}
                        className="w-full px-3 py-2 rounded-xl flex items-center justify-center gap-2 text-xs font-bold text-gray-600 hover:text-brand-dark hover:bg-white transition-colors"
                      >
                        <ArrowUpDown className="w-3.5 h-3.5" />
                        <span>Alterar ordem dos CRMs</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div>
              <h2 className="text-2xl font-bold text-brand-dark">CRM da Agência</h2>
              <p className="text-sm text-gray-500 mt-1">Gerencie seus funis de prospecção e vendas.</p>
            </div>
          )}

          {/* Atalhos contextuais quando está dentro de um CRM específico */}
          {crms.length > 0 && activeView === 'crm' && activeCRM && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectOverview}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-gray-200 rounded-2xl text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Visão Geral</span>
              </button>
              <button
                type="button"
                onClick={() => openSettings(activeCRM)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-gray-200 rounded-2xl text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors whitespace-nowrap"
                title={`Configurações de ${activeCRM.name}`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Configurar</span>
              </button>
            </div>
          )}
        </div>

        {/* Ações globais */}
        <div className="flex items-center gap-2.5 w-full lg:w-auto">
          {crms.length > 1 && (
            <button
              type="button"
              onClick={() => setIsReorderOpen(true)}
              className="flex items-center justify-center gap-2 px-4 py-3 bg-white text-gray-700 border border-gray-200 rounded-2xl font-bold text-xs uppercase tracking-widest hover:bg-gray-50 transition-all whitespace-nowrap"
              title="Alterar ordem dos CRMs"
            >
              <ArrowUpDown size={15} />
              <span>Ordenar</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCreateCRM}
            className="flex-1 lg:flex-initial flex items-center justify-center gap-2 px-6 py-3 bg-brand-dark text-white rounded-2xl font-bold text-xs uppercase tracking-widest hover:shadow-xl transition-all whitespace-nowrap"
          >
            <Plus size={18} />
            <span>Novo CRM</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {crms.length === 0 ? (
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 flex flex-col">
          <div className="h-full flex flex-col items-center justify-center text-center p-6 py-20">
            <div className="w-16 h-16 bg-gray-50 rounded-2xl flex items-center justify-center mb-4 border border-gray-100">
              <Kanban className="w-8 h-8 text-gray-300" />
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum CRM encontrado</h3>
            <p className="text-gray-500 mb-6 max-w-md">
              Crie seu primeiro CRM para começar a gerenciar seus leads e processos de vendas.
            </p>
            <button
              type="button"
              onClick={handleCreateCRM}
              className="bg-brand-dark text-white px-6 py-3 rounded-2xl font-bold hover:bg-brand-dark/90 transition-all shadow-lg shadow-brand-dark/20 text-xs uppercase tracking-widest"
            >
              Criar Primeiro CRM
            </button>
          </div>
        </div>
      ) : activeView === 'overview' ? (
        <CRMOverviewDashboard
          crms={crms}
          onSelectCRM={handleSelectCRM}
          onOpenReorder={() => setIsReorderOpen(true)}
        />
      ) : activeCRM ? (
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 flex flex-col">
          <CRMBoard key={activeCRM.id} crm={activeCRM} />
        </div>
      ) : null}

      {/* Reorder Modal */}
      {isReorderOpen && (
        <CRMReorderModal
          crms={crms}
          onSave={reorderCRMs}
          onClose={() => setIsReorderOpen(false)}
        />
      )}

      {/* Settings Modal */}
      {isSettingsOpen && editingCRM && (
        <CRMSettings
          crm={editingCRM}
          onClose={() => {
            setIsSettingsOpen(false);
            setEditingCRM(null);
            fetchCRMs();
          }}
        />
      )}
    </div>
  );
};

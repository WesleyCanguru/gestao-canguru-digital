import { BRAND } from './lib/brand';
import { useT } from './lib/i18n';
import React, { useState, useEffect } from 'react';
import dayjs from 'dayjs';
import 'dayjs/locale/pt-br';
import { Logo } from './components/Logo';
import { AnnualOverview } from './components/AnnualOverview';
import { MonthDetail } from './components/MonthDetail';
import { LoginScreen } from './components/LoginScreen';
import { PublicApprovalScreen } from './components/PublicApprovalScreen';
import { ThemeApprovalPublic } from './components/ThemeApprovalPublic';
import { ClientSelectorScreen } from './components/ClientSelectorScreen';
import { ClientManager } from './components/ClientManager';
import { ClientChecklistView } from './components/agency/ClientChecklistView';
import { BriefingOnboarding } from './components/BriefingOnboarding';
import { ClientStartCard, isStarterClient, clientLang } from './components/strategy/ClientStartCard';
import { StrategyPublicPage } from './components/strategy/StrategyPublicPage';
import { XrayPublicPage } from './components/strategy/XrayPublicPage';
import { tr } from './lib/accessGuides';
import { ClientHome } from './components/ClientHome';
import { BriefingsView } from './components/BriefingsView';
import { PaidTrafficView } from './components/PaidTrafficView';
import { ContractFormScreen } from './components/ContractFormScreen';
// import AdminView from './components/AdminView'; // Removed redundant view
import { useEditorialData, MONTH_NAMES } from './hooks/useEditorialData';
import { Map, ChevronRight, LogOut, Home, Building2, ClipboardList, LayoutDashboard, FileText, FolderOpen, TrendingUp, Globe, Shield, Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './lib/supabase';
import { motion, AnimatePresence } from 'motion/react';

import { PasswordVault } from './components/PasswordVault';
import { TutorialCenter } from './components/TutorialCenter';
import { AiPhotosView } from './components/AiPhotosView';
import { PhotosApprovalPublic } from './components/PhotosApprovalPublic';
import { RoteirosSection } from './components/anotacoes/RoteirosSection';
import { ScriptApprovalPublic } from './components/anotacoes/ScriptApprovalPublic';
import { ClientPainelConteudo } from './components/client/ClientPainelConteudo';
import { OrganicMetricsDashboard } from './components/client/OrganicMetricsDashboard';
import { PublicMonthPage } from './components/PublicMonthPage';
import { ReportPage } from './components/reports/ReportPage';
import { GlobalSearch } from './components/GlobalSearch';
import { setErrorContext } from './lib/errorLog';
import { BrandView } from './components/BrandView';
import { ClientReportsView } from './components/reports/ClientReportsView';
import { NpsPublicScreen } from './components/nps/NpsPublicScreen';
import { ClientNpsSection } from './components/nps/ClientNpsSection';
import { PublicClientOnboarding } from './components/PublicClientOnboarding';
import { ResetPasswordPage } from './components/ResetPasswordPage';
import { ViewAsClientBanner } from './components/ViewAsClientBanner';
import { PublicLinkGate } from './components/PublicLinkGate';
import { CreativesView } from './components/creatives/CreativesView';
import { CreativeReviewer } from './components/creatives/CreativeReviewer';
import { ProposalPublicPage } from './components/proposals/ProposalPublicPage';
import { GuidePage } from './components/guides/GuidePage';

import { AgencyHome } from './components/agency/AgencyHome';
import { AgencyDashboard } from './components/agency/AgencyDashboard';
import { FocusProvider } from './lib/FocusContext';
import { FocusMiniPlayer } from './components/agency/FocusMiniPlayer';
import { FocusMode } from './components/agency/FocusMode';

dayjs.locale('pt-br');

import { Navigation } from './components/Navigation';

type ViewState = 'home' | 'month-detail' | 'onboarding' | 'dashboard' | 'briefings' | 'strategic-briefings' | 'paid-traffic' | 'password-vault' | 'tutorials' | 'ai-photos' | 'agencyDashboard' | 'crm' | 'roteiros' | 'organico' | 'nps' | 'criativos' | 'relatorios' | 'marca';

interface MainAppProps {
  initialView?: ViewState;
  onExitAgencyDashboard?: () => void;
  onGoToAgencyHome?: () => void;
  onGoToClientSelector?: () => void;
}

const MainApp: React.FC<MainAppProps> = ({ initialView, onExitAgencyDashboard, onGoToAgencyHome, onGoToClientSelector }) => {
  const [view, setView] = useState<ViewState>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const aba = params.get('aba');
      const mes = params.get('mes');
      const viewParam = params.get('view') || params.get('destino') || params.get('active_view');
      if (aba === 'mapa' || aba === 'publicacoes' || aba === 'conteudo' || mes || viewParam === 'mapa' || viewParam === 'month-detail') {
        return 'month-detail';
      }
      if (viewParam === 'briefing' || viewParam === 'strategic-briefings') return 'strategic-briefings';
      if (viewParam === 'crm') return 'crm';
      if (viewParam === 'tutorial') return 'tutorials';
      if (viewParam === 'password-vault') return 'password-vault';
      if (viewParam === 'nps' || aba === 'nps') return 'nps';
    }
    return initialView || 'dashboard';
  });
  const [agencyTab, setAgencyTab] = useState<string>(() => {
    // ?tab=propostas (ou outra aba da agência) abre direto nela; usado pelo botão Fechar da visualização da proposta/estratégia
    if (typeof window === 'undefined') return 'home';
    const tab = new URLSearchParams(window.location.search).get('tab');
    return tab && ['propostas', 'paginas', 'comando', 'onboarding', 'contratos', 'prospeccao', 'financeiro', 'tasks', 'clientes', 'guias', 'documentos', 'relatorios'].includes(tab) ? tab : 'home';
  });
  const [painelTab, setPainelTab] = useState<'dashboard' | 'publicacoes' | 'mapa'>('dashboard');
  const [painelFilterStatus, setPainelFilterStatus] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const mesParam = params.get('mes');
      if (mesParam) {
        const parsed = parseInt(mesParam, 10);
        if (parsed >= 1 && parsed <= 12) {
          return MONTH_NAMES[parsed - 1];
        }
      }
    }
    return null;
  });
  const [isNavCollapsed, setIsNavCollapsed] = useState(false);
  const { userRole, logout, activeClient, setActiveClient, refreshActiveClient, isViewingAsClient } = useAuth();
  const { agencyId: ctxAgencyId, userType: ctxUserType } = useAuth() as any;
  useEffect(() => { setErrorContext(ctxAgencyId, ctxUserType === 'client'); }, [ctxAgencyId, ctxUserType]);
  const { t } = useT();
  const { monthlyPlans } = useEditorialData();

  // Deep linking: Handle direct links to briefings or other views
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view') || params.get('destino') || params.get('active_view');
    const tutorialId = params.get('id');
    const aba = params.get('aba');
    const mes = params.get('mes');
    
    if (aba === 'mapa' || aba === 'publicacoes' || aba === 'conteudo' || mes || viewParam === 'mapa' || viewParam === 'month-detail') {
      setView('month-detail');
      if (mes) {
        const parsed = parseInt(mes, 10);
        if (parsed >= 1 && parsed <= 12) {
          setSelectedMonth(MONTH_NAMES[parsed - 1]);
        }
      }
    } else if (viewParam === 'briefing' || viewParam === 'strategic-briefings') {
      setView('strategic-briefings');
    } else if (viewParam === 'crm') {
      setView('crm');
    } else if (viewParam === 'organico' || viewParam === 'social_metrics' || viewParam === 'metricas-organicas' || aba === 'organico') {
      setView('organico');
    } else if (viewParam === 'paid-traffic' || viewParam === 'trafego' || viewParam === 'trafego-pago' || viewParam === 'paid_traffic' || aba === 'trafego' || aba === 'trafego-pago' || aba === 'paid-traffic') {
      setView('paid-traffic');
    } else if (viewParam === 'painel-conteudo' || viewParam === 'mapa-master' || viewParam === 'posts') {
      setView('agencyDashboard');
      setAgencyTab('masterMap');
    } else if (viewParam === 'nosso-conteudo' || viewParam === 'nosso_conteudo') {
      setView('agencyDashboard');
      setAgencyTab('nosso-conteudo');
    } else if (viewParam === 'tutorial') {
      setView('tutorials');
      if (tutorialId) {
        localStorage.setItem('deep_link_tutorial_id', tutorialId);
      }
    } else if (viewParam === 'password-vault') {
      setView('password-vault');
    } else if (viewParam === 'nps' || aba === 'nps') {
      setView('nps');
    }
  }, []);

  // Redirecionar cliente para briefings estratégicos se onboarding não estiver completo
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasAba = params.get('aba');
    const hasMes = params.get('mes');
    const hasGate = params.get('gate');
    // Se for link direto para o mapa editorial/aba, NÃO redirecionar para briefings!
    if (hasAba || hasMes || hasGate) return;

    if (userRole === 'approver' && activeClient) {
      // Cliente novo do cadastro público usa o portal de começo, sem travar em briefings
      if (isStarterClient(activeClient)) return;
      if (!activeClient.onboarding_completed && !activeClient.briefings_waived && view !== 'strategic-briefings') {
        setView('strategic-briefings');
      }
    }
  }, [userRole, activeClient, view]);

  useEffect(() => {
    if (view === 'month-detail' && !selectedMonth) {
      const currentMonthName = MONTH_NAMES[dayjs().month()];
      setSelectedMonth(currentMonthName);
    }
  }, [view, selectedMonth]);

  const handleSelectMonth = (month: string) => {
    setSelectedMonth(month);
    setView('month-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToHome = () => {
    setView('dashboard');
    setSelectedMonth(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToMapa = (tab?: 'dashboard' | 'publicacoes' | 'mapa', filterStatus?: string) => {
    const currentMonthName = MONTH_NAMES[dayjs().month()];
    setSelectedMonth(currentMonthName);
    setPainelTab(tab || 'mapa');
    if (filterStatus) setPainelFilterStatus(filterStatus);
    setView('month-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToPublicacoes = (filterStatus?: string) => {
    const currentMonthName = MONTH_NAMES[dayjs().month()];
    setSelectedMonth(currentMonthName);
    setPainelTab('publicacoes');
    setPainelFilterStatus(filterStatus || 'all');
    setView('month-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getRoleLabel = () => {
    switch(userRole) {
      case 'admin': return 'Wesley (Diretor)';
      case 'approver': return activeClient?.responsible || 'Wesley (Diretor)';
      case 'team': return 'Equipe Canguru';
      default: return '';
    }
  };

  const isAgencyView = view === 'agencyDashboard';
  
  // Condição para mostrar a navegação persistente:
  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const isGateActive = searchParams?.get('gate') === 'nome' && typeof window !== 'undefined' && !sessionStorage.getItem('visitor_name');
  
  const starterClient = userRole === 'approver' && isStarterClient(activeClient);
  const clientDoingOnboarding = userRole === 'approver' && activeClient && (starterClient || (!activeClient.onboarding_completed && !activeClient.briefings_waived));
  const showClientNav = userRole === 'approver' && view !== 'dashboard' && !clientDoingOnboarding && !isGateActive;
  const showNav = !isGateActive && (userRole === 'admin' || userRole === 'team' || showClientNav);

  return (
    <div className={`min-h-screen flex font-sans text-brand-dark bg-[#FDFDFD] relative overflow-x-hidden ${showNav ? (isNavCollapsed ? 'lg:pl-20' : 'lg:pl-72') : ''} transition-all duration-500 ease-[0.16,1,0.3,1]`}>
      {/* Background Decorations */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-50/30 rounded-full blur-[120px] animate-pulse"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-purple-50/30 rounded-full blur-[120px] animate-pulse" style={{ animationDelay: '2s' }}></div>
        <div className="absolute top-[20%] right-[5%] w-[20%] h-[20%] bg-orange-50/20 rounded-full blur-[100px]"></div>
      </div>

      <GlobalSearch
        onOpenClient={(client, v) => { setActiveClient(client); setView((v || 'dashboard') as ViewState); }}
        onOpenAgencyTab={(tab) => { setActiveClient(null); setView('agencyDashboard'); setAgencyTab(tab); }}
      />
      {showNav && (
        <Navigation 
          view={isAgencyView ? 'agency' : 'client'}
          activeClient={activeClient}
          activeTab={isAgencyView ? agencyTab : view}
          isCollapsed={isNavCollapsed}
          onCollapse={setIsNavCollapsed}
          onTabChange={(tab) => {
            if (isAgencyView) {
              setAgencyTab(tab);
            } else if (tab === 'agencyDashboard') {
              setActiveClient(null);
              setView('agencyDashboard');
              setAgencyTab('home');
            } else {
              setView(tab as ViewState);
            }
          }}
          onBackToSelector={() => {
            if (onGoToAgencyHome) {
              onGoToAgencyHome();
            }
          }}
          onSwitchClient={(client) => {
            setActiveClient(client);
            if (isAgencyView) {
              setView('dashboard');
            } else {
              const services = client.services || [];
              const hasSocial = Array.isArray(services) && services.some(
                (s: any) => typeof s === 'string' && s.trim().toLowerCase() === 'social media'
              );
              if (!hasSocial && (view === 'month-detail' || view === 'organico' || view === 'roteiros' || view === 'ai-photos')) {
                setView('dashboard');
              }
            }
          }}
        />
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Header Fixo - Apenas para visões sem sidebar persistente */}
        {(!showNav && view !== 'agencyDashboard' && view !== 'strategic-briefings') && (
          <header className={`bg-white/70 backdrop-blur-xl border-b border-black/[0.02] sticky ${showNav ? 'top-16 lg:top-0 z-40' : 'top-0 z-50'} shadow-[0_1px_10px_rgba(0,0,0,0.02)]`}>
            {/* Linha Superior: Logo e Botões de Navegação */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className={`flex justify-between items-center ${starterClient ? 'h-16' : 'h-20 sm:h-24'}`}>
                {/* Área de Logos */}
                <div className="flex items-center gap-4 sm:gap-10 overflow-hidden">
                  <motion.div
                    whileHover={{ scale: 1.02 }}
                    className="cursor-pointer flex items-center gap-2 sm:gap-4 shrink-0"
                    onClick={() => setView('dashboard')}
                  >
                    {activeClient ? (
                      activeClient.logo_url ? (
                        <img src={activeClient.logo_url} alt={activeClient.name} className="h-10 sm:h-20 w-auto max-w-[100px] sm:max-w-[200px] object-contain mix-blend-multiply" />
                      ) : (
                        <span className={starterClient ? "text-base sm:text-lg font-semibold text-brand-dark truncate max-w-[160px] sm:max-w-xs" : "text-lg sm:text-3xl font-bold text-brand-dark tracking-tighter serif italic truncate max-w-[120px] sm:max-w-none"}>{activeClient.name}</span>
                      )
                    ) : (
                      <Logo size="large" />
                    )}
                    {activeClient && (
                      <>
                        <div className="h-6 w-px bg-gray-100 hidden sm:block"></div>
                        <div className="flex items-center gap-1 sm:gap-2 opacity-40 hover:opacity-100 transition-opacity duration-500">
                          <span className="text-[5px] sm:text-[7px] uppercase tracking-[0.3em] text-gray-400 font-bold">{t('Strategy by')}</span>
                          <div className="scale-75 sm:scale-100 origin-left">
                            <Logo size="small" />
                          </div>
                        </div>
                      </>
                    )}
                  </motion.div>
                </div>

                <div className="flex items-center gap-2 sm:gap-4 shrink-0">
                  <div className="hidden md:flex flex-col items-end mr-4">
                    <span className="text-[8px] uppercase tracking-[0.3em] text-gray-400 font-bold mb-0.5">{t('Membro Premium')}</span>
                    <span className="text-[11px] font-bold text-brand-dark uppercase tracking-widest">{getRoleLabel()}</span>
                  </div>
                  {(userRole as any) === 'admin' && (
                    <button
                      onClick={onGoToAgencyHome}
                      className="flex items-center gap-2 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.15em] transition-all bg-gray-50/50 text-gray-500 hover:bg-gray-100 hover:text-brand-dark border border-black/[0.02]"
                      title="Menu Inicial"
                    >
                      <Home size={14} />
                      <span className="hidden sm:inline">Menu Inicial</span>
                    </button>
                  )}
                  {(userRole as any) === 'admin' && (
                    <button
                      onClick={() => setView('agencyDashboard')}
                      className={`flex items-center gap-2 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.15em] transition-all ${
                        (view as string) === 'agencyDashboard'
                          ? 'bg-brand-dark text-white shadow-xl shadow-brand-dark/20'
                          : 'bg-gray-50/50 text-gray-500 hover:text-brand-dark hover:bg-gray-100 border border-black/[0.02]'
                      }`}
                      title="Painel Canguru"
                    >
                      <Shield size={14} />
                      <span className="hidden sm:inline">Painel Canguru</span>
                    </button>
                  )}
                  {(userRole as any) === 'admin' && (
                    <button
                      onClick={() => {
                        setActiveClient(null);
                        if (onGoToClientSelector) onGoToClientSelector();
                      }}
                      className="flex items-center gap-2 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.15em] transition-all bg-gray-50/50 text-gray-500 hover:bg-gray-100 hover:text-brand-dark border border-black/[0.02]"
                      title="Trocar Cliente"
                    >
                      <Building2 size={14} />
                      <span className="hidden sm:inline">Trocar Cliente</span>
                    </button>
                  )}
                  <button
                    onClick={logout}
                    className="p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-red-50/50 text-red-400 hover:bg-red-50 hover:text-red-600 transition-all active:scale-95 border border-red-100/20"
                    title={t('Sair')}
                  >
                    <LogOut size={16} className="sm:w-[18px] sm:h-[18px]" />
                  </button>
                </div>
              </div>
            </div>
          </header>
        )}

        {/* Main Content */}
        <main className={`flex-grow ${showNav ? 'pt-24 lg:pt-10 pb-10' : 'py-6 sm:py-10'}`}>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={view + (isAgencyView ? agencyTab : '')}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              >
                {view === 'agencyDashboard' && userRole === 'admin' ? (
                  <AgencyDashboard 
                    activeTab={agencyTab as any}
                    onTabChange={(tab) => setAgencyTab(tab)}
                    onBack={() => {
                      if (onGoToAgencyHome) {
                        onGoToAgencyHome();
                      } else if (onExitAgencyDashboard) {
                        onExitAgencyDashboard();
                      } else {
                        setView('dashboard');
                      }
                    }}
                    onSelectClient={(client) => {
                      setActiveClient(client);
                      setView('dashboard');
                      if (onExitAgencyDashboard) {
                        onExitAgencyDashboard();
                      }
                    }} 
                  />
                ) : view === 'agencyDashboard' && userRole !== 'admin' ? (
                  <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
                    <Shield size={48} className="text-red-400 mb-4" />
                    <h2 className="text-2xl font-bold text-brand-dark mb-2">{t('Acesso Restrito')}</h2>
                    <p className="text-gray-500 mb-6">{t('Você não tem permissão para acessar esta área.')}</p>
                    <button 
                      onClick={() => setView('dashboard')}
                      className="px-8 py-3 bg-brand-dark text-white rounded-2xl font-bold text-sm uppercase tracking-widest"
                    >
                      {t('Voltar ao Dashboard')}
                    </button>
                  </div>
                ) : view === 'paid-traffic' ? (
                  <PaidTrafficView onBack={() => setView('dashboard')} />
                ) : view === 'crm' ? (
                  <ClientHome
                    initialActiveView="leads"
                    onNavigateToOnboarding={() => setView('onboarding')}
                    onNavigateToMapa={handleNavigateToMapa}
                    onNavigateToPublicacoes={handleNavigateToPublicacoes}
                    onNavigateToBriefings={() => setView('briefings')}
                    onNavigateToStrategicBriefings={() => setView('strategic-briefings')}
                    onNavigateToDocuments={() => {}} // Redirection handled in ClientHome
                    onNavigateToPaidTraffic={() => setView('paid-traffic')}
                    onNavigateToPasswordVault={() => setView('password-vault')}
                    onNavigateToTutorials={() => setView('tutorials')}
                    onNavigateToAiPhotos={() => setView('ai-photos')}
                    onNavigateToCreatives={() => setView('criativos')}
                    onNavigateToRoteiros={() => setView('roteiros')}
                    onNavigateToOrganico={() => setView('organico')}
                    onRefreshClient={refreshActiveClient}
                  />
                ) : view === 'briefings' ? (
                  <BriefingsView onBack={() => setView('dashboard')} />
                ) : view === 'tutorials' ? (
                  <div className="bg-white rounded-[2.5rem] border border-black/[0.03] shadow-sm min-h-[80vh] p-6 sm:p-10">
                    {!showNav && (
                      <div className="mb-8 border-b border-gray-100 pb-6 flex items-center gap-4">
                        <button 
                          onClick={() => setView('dashboard')}
                          className="p-2 hover:bg-gray-50 rounded-xl transition-colors text-gray-400 hover:text-brand-dark"
                        >
                          <ChevronRight className="w-5 h-5 rotate-180" />
                        </button>
                        <h2 className="text-xl font-bold text-brand-dark">{t('Voltar ao Dashboard')}</h2>
                      </div>
                    )}
                    <TutorialCenter clientId={activeClient?.id || ''} userRole={userRole} />
                  </div>
                ) : view === 'password-vault' ? (
                  <div className="bg-white rounded-[2.5rem] border border-black/[0.03] shadow-sm min-h-[80vh] p-6 sm:p-10">
                    {!showNav && (
                      <div className="mb-8 border-b border-gray-100 pb-6 flex items-center gap-4">
                        <button 
                          onClick={() => setView('dashboard')}
                          className="p-2 hover:bg-gray-50 rounded-xl transition-colors text-gray-400 hover:text-brand-dark"
                        >
                          <ChevronRight className="w-5 h-5 rotate-180" />
                        </button>
                        <h2 className="text-xl font-bold text-brand-dark">{t('Voltar ao Dashboard')}</h2>
                      </div>
                    )}
                    <PasswordVault clientId={activeClient?.id || ''} userRole={userRole} />
                  </div>
                ) : view === 'strategic-briefings' ? (
                  <div className="bg-white rounded-3xl border border-black/[0.03] shadow-sm min-h-[80vh]">
                    {(starterClient || !(userRole === 'approver' && !activeClient?.onboarding_completed)) && (
                      <div className="px-4 sm:px-6 py-3 border-b border-gray-100">
                        <button
                          onClick={() => setView('dashboard')}
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-500 hover:text-brand-dark transition-colors"
                        >
                          <ChevronRight className="w-4 h-4 rotate-180" />
                          {tr(clientLang(activeClient))('Voltar ao início', 'Back to home', 'Volver al inicio')}
                        </button>
                      </div>
                    )}
                    <BriefingOnboarding />
                  </div>
                ) : view === 'ai-photos' ? (
                  <div className="bg-white rounded-[2.5rem] border border-black/[0.03] shadow-sm min-h-[80vh] p-6 sm:p-10">
                    {!showNav && (
                      <div className="mb-8 border-b border-gray-100 pb-6 flex items-center gap-4">
                        <button 
                          onClick={() => setView('dashboard')}
                          className="p-2 hover:bg-gray-50 rounded-xl transition-colors text-gray-400 hover:text-brand-dark"
                        >
                          <ChevronRight className="w-5 h-5 rotate-180" />
                        </button>
                        <h2 className="text-xl font-bold text-brand-dark">{t('Voltar ao Dashboard')}</h2>
                      </div>
                    )}
                    <AiPhotosView />
                  </div>
                ) : view === 'marca' ? (
                  <div className="bg-white/60 rounded-[2.5rem] border border-black/[0.03] shadow-sm min-h-[60vh] p-4 sm:p-8">
                    <BrandView />
                  </div>
                ) : view === 'relatorios' ? (
                  <div className="bg-white rounded-[2.5rem] border border-black/[0.03] shadow-sm min-h-[60vh] p-6 sm:p-10">
                    <ClientReportsView />
                  </div>
                ) : view === 'criativos' ? (
                  <div className="bg-white rounded-[2.5rem] border border-black/[0.03] shadow-sm min-h-[80vh] p-6 sm:p-10">
                    {!showNav && (
                      <div className="mb-8 border-b border-gray-100 pb-6 flex items-center gap-4">
                        <button 
                          onClick={() => setView('dashboard')}
                          className="p-2 hover:bg-gray-50 rounded-xl transition-colors text-gray-400 hover:text-brand-dark"
                        >
                          <ChevronRight className="w-5 h-5 rotate-180" />
                        </button>
                        <h2 className="text-xl font-bold text-brand-dark">{t('Voltar ao Dashboard')}</h2>
                      </div>
                    )}
                    <CreativesView />
                  </div>
                ) : view === 'roteiros' ? (
                  <div className="bg-white rounded-[2.5rem] border border-black/[0.03] shadow-sm min-h-[80vh] p-6 sm:p-10">
                    {!showNav && (
                      <div className="mb-8 border-b border-gray-100 pb-6 flex items-center gap-4">
                        <button 
                          onClick={() => setView('dashboard')}
                          className="p-2 hover:bg-gray-50 rounded-xl transition-colors text-gray-400 hover:text-brand-dark"
                        >
                          <ChevronRight className="w-5 h-5 rotate-180" />
                        </button>
                        <h2 className="text-xl font-bold text-brand-dark">{t('Voltar ao Dashboard')}</h2>
                      </div>
                    )}
                    {activeClient && <RoteirosSection clientId={activeClient.id} clientName={activeClient.name} />}
                  </div>
                ) : view === 'organico' ? (
                  <div className="space-y-6">
                    {!showNav && (
                      <div className="bg-white rounded-2xl p-4 border border-stone-200/70 shadow-xs flex items-center justify-between mb-4">
                        <button 
                          onClick={() => setView('dashboard')}
                          className="flex items-center gap-2 text-sm font-bold text-[#13284D] hover:opacity-80 transition-opacity cursor-pointer"
                        >
                          <ChevronRight className="w-5 h-5 rotate-180" />
                          <span>{t('Voltar ao Início')}</span>
                        </button>
                      </div>
                    )}
                    {activeClient && (
                      <OrganicMetricsDashboard 
                        clientId={activeClient.id} 
                        agencyId={activeClient.agency_id} 
                        clientName={activeClient.name} 
                      />
                    )}
                  </div>
                ) : starterClient && (view === 'dashboard' || view === 'home') ? (
                  <ClientStartCard
                    client={activeClient}
                    full
                    readOnly={isViewingAsClient}
                    onOpenBriefings={(type) => {
                      if (type) {
                        const newUrl = `${window.location.pathname}?view=strategic-briefings&type=${type}`;
                        window.history.replaceState({}, document.title, newUrl);
                      }
                      setView('strategic-briefings');
                    }}
                  />
                ) : view === 'dashboard' ? (
                  <ClientHome
                    initialActiveView="dashboard"
                    onNavigateToOnboarding={() => setView('onboarding')}
                    onNavigateToMapa={handleNavigateToMapa}
                    onNavigateToPublicacoes={handleNavigateToPublicacoes}
                    onNavigateToBriefings={() => setView('briefings')}
                    onNavigateToStrategicBriefings={() => setView('strategic-briefings')}
                    onNavigateToDocuments={() => {}} // Redirection handled in ClientHome
                    onNavigateToPaidTraffic={() => setView('paid-traffic')}
                    onNavigateToPasswordVault={() => setView('password-vault')}
                    onNavigateToTutorials={() => setView('tutorials')}
                    onNavigateToAiPhotos={() => setView('ai-photos')}
                    onNavigateToCreatives={() => setView('criativos')}
                    onNavigateToRoteiros={() => setView('roteiros')}
                    onNavigateToOrganico={() => setView('organico')}
                    onRefreshClient={refreshActiveClient}
                  />
                ) : view === 'onboarding' ? (
                  <div className="bg-white rounded-[2.5rem] border border-black/[0.03] shadow-sm min-h-[80vh] p-6 sm:p-10">
                    {!showNav && (
                      <div className="mb-8 border-b border-gray-100 pb-6 flex items-center gap-4">
                        <button 
                          onClick={() => setView('dashboard')}
                          className="p-2 hover:bg-gray-50 rounded-xl transition-colors text-gray-400 hover:text-brand-dark"
                        >
                          <ChevronRight className="w-5 h-5 rotate-180" />
                        </button>
                        <h2 className="text-xl font-bold text-brand-dark">{t('Voltar ao Dashboard')}</h2>
                      </div>
                    )}
                    {activeClient && <ClientChecklistView client={activeClient} onClose={() => setView('dashboard')} />}
                  </div>
                ) : view === 'nps' ? (
                  <div className="space-y-6">
                    {!showNav && (
                      <div className="bg-white rounded-2xl p-4 border border-stone-200/70 shadow-xs flex items-center justify-between mb-4">
                        <button 
                          onClick={() => setView('dashboard')}
                          className="flex items-center gap-2 text-sm font-bold text-[#13284D] hover:opacity-80 transition-opacity cursor-pointer"
                        >
                          <ChevronRight className="w-5 h-5 rotate-180" />
                          <span>{t('Voltar ao Início')}</span>
                        </button>
                      </div>
                    )}
                    {activeClient && (
                      <div className="bg-white rounded-[2.5rem] border border-black/[0.03] shadow-sm min-h-[80vh] p-6 sm:p-10">
                        <div className="mb-8 border-b border-gray-100 pb-6 flex items-center justify-between">
                          <div>
                            <h2 className="text-2xl font-bold text-brand-dark">Net Promoter Score (NPS)</h2>
                            <p className="text-sm text-gray-500 mt-1">{t('Acompanhamento da satisfação e feedback de {name}', { name: activeClient.name })}</p>
                          </div>
                        </div>
                        <ClientNpsSection client={activeClient} />
                      </div>
                    )}
                  </div>
                ) : view === 'home' ? (
                  <AnnualOverview onSelectMonth={handleSelectMonth} />
                ) : (
                  <ClientPainelConteudo 
                    onBackToHome={handleBackToHome} 
                    initialTab={painelTab}
                    initialFilterStatus={painelFilterStatus}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>

        {/* Footer */}
        <footer className="bg-white border-t border-gray-100 mt-auto py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-10">
            <div className="flex flex-col sm:flex-row items-center gap-8 opacity-40 hover:opacity-100 transition-opacity duration-500">
              <Logo size="small" />
            </div>
            <div className="flex flex-col items-center md:items-end gap-2">
              <p className="text-[10px] text-gray-400 uppercase tracking-[0.4em] font-bold text-center md:text-right">
                {t('Painel do Cliente')} • {BRAND.by} {new Date().getFullYear()}
              </p>
              <p className="text-[9px] text-gray-300 uppercase tracking-widest font-medium text-center md:text-right">
                {t('Planejamento Estratégico & Editorial • Confidencial')}
              </p>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};

const AppContent: React.FC = () => {
  const { isAuthenticated, authLoading, userRole, activeClient, logout, setActiveClient, isViewingAsClient } = useAuth();
  const [showClientManager, setShowClientManager] = useState(false);
  const [showAgencyDashboard, setShowAgencyDashboard] = useState(false);
  // Default to agencyHome but we'll bypass it in the render if admin
  const [adminView, setAdminView] = useState<'agencyHome' | 'clientSelector'>('agencyHome');

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FDFDFD]">
        <Loader2 className="w-8 h-8 animate-spin text-[#13284D]" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  if (isViewingAsClient) {
    return (
      <>
        <ViewAsClientBanner />
        <div className="pt-11">
          <MainApp />
        </div>
      </>
    );
  }

  // Se for admin e não tiver cliente selecionado, mostrar dashboard da agência por padrão
  if (userRole === 'admin' && !activeClient) {
    // Redireciona direto para o AgencyDashboard se não estiver em outras telas específicas
    if (showClientManager) {
      return (
        <ClientManager
          onBack={() => setShowClientManager(false)}
        />
      );
    }

    // Se adminView foi setado para clientSelector, mostramos o seletor
    if (adminView === 'clientSelector') {
      return (
        <ClientSelectorScreen
          onSelectClient={() => {}}
          onManageClients={() => setShowClientManager(true)}
          onLogout={() => {
            logout();
          }}
        />
      );
    }

    // Caso contrário, vai direto para o dashboard da agência
    return <MainApp 
      initialView="agencyDashboard"
      onExitAgencyDashboard={() => setShowAgencyDashboard(false)}
      onGoToAgencyHome={() => {
        setActiveClient(null);
        setAdminView('agencyHome');
        setShowAgencyDashboard(false);
      }}
      onGoToClientSelector={() => {
        setAdminView('clientSelector');
        setShowAgencyDashboard(false);
      }}
    />;
  }

  return <MainApp 
    initialView={showAgencyDashboard ? 'agencyDashboard' : undefined} 
    onExitAgencyDashboard={() => setShowAgencyDashboard(false)}
    onGoToAgencyHome={() => {
      setActiveClient(null);
      setAdminView('agencyHome');
      setShowAgencyDashboard(false);
    }}
    onGoToClientSelector={() => {
      setAdminView('clientSelector');
      setShowAgencyDashboard(false);
    }}
  />;
};

const App: React.FC = () => {
  const [isPublicMode, setIsPublicMode] = useState(false);
  const [contractToken, setContractToken] = useState<string | null>(null);
  const [themeToken, setThemeToken] = useState<string | null>(null);
  const [roteiroToken, setRoteiroToken] = useState<string | null>(null);
  const [fotosClientId, setFotosClientId] = useState<string | null>(null);
  const [npsToken, setNpsToken] = useState<string | null>(null);
  const [isCadastroRoute, setIsCadastroRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname;
    const s = new URLSearchParams(window.location.search);
    return p === '/cadastro' || p.startsWith('/cadastro/') || s.has('cadastro') || s.get('route') === 'cadastro';
  });
  const [cadastroAgencySlug, setCadastroAgencySlug] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const s = new URLSearchParams(window.location.search);
    return s.get('agency') || s.get('agencia');
  });
  const [isResetKeyRoute, setIsResetKeyRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname;
    const s = new URLSearchParams(window.location.search);
    return p === '/reset-key' || p.startsWith('/reset-key/') || s.has('reset-key') || s.get('route') === 'reset-key';
  });
  const [resetKeyParams, setResetKeyParams] = useState<{ token: string | null; clientId: string | null }>(() => {
    if (typeof window === 'undefined') return { token: null, clientId: null };
    const s = new URLSearchParams(window.location.search);
    return {
      token: s.get('token') || s.get('reset_token'),
      clientId: s.get('client') || s.get('client_id')
    };
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'public' && params.get('id')) {
      setIsPublicMode(true);
    }
    
    // Suportar ?roteiro=ID
    const roteiroParam = params.get('roteiro') || params.get('script_id') || params.get('script');
    if (roteiroParam) {
      setRoteiroToken(roteiroParam);
    }

    // Suportar ?fotos=ID ou ?photos=ID
    const fotosParam = params.get('fotos') || params.get('photos') || params.get('photos_client_id');
    if (fotosParam) {
      setFotosClientId(fotosParam);
    }

    // Suportar ?nps=TOKEN ou ?nps_token=TOKEN
    const npsParam = params.get('nps') || params.get('nps_token');
    if (npsParam) {
      setNpsToken(npsParam);
    }

    const pathname = window.location.pathname;
    if (pathname === '/cadastro' || pathname.startsWith('/cadastro/') || params.has('cadastro') || params.get('route') === 'cadastro') {
      setIsCadastroRoute(true);
      const slug = params.get('agency') || params.get('agencia');
      setCadastroAgencySlug(slug);
    }

    if (pathname === '/reset-key' || pathname.startsWith('/reset-key/') || params.has('reset-key') || params.get('route') === 'reset-key') {
      setIsResetKeyRoute(true);
      setResetKeyParams({
        token: params.get('token') || params.get('reset_token'),
        clientId: params.get('client') || params.get('client_id')
      });
    }

    const contractMatch = pathname.match(/^\/contrato\/([^/]+)\/?$/);
    if (contractMatch) {
      setContractToken(contractMatch[1]);
    }
    const themeMatch = pathname.match(/^\/temas\/([^/]+)\/?$/);
    if (themeMatch) {
      setThemeToken(themeMatch[1]);
    }
    // Suportar /roteiro/ID
    const roteiroMatch = pathname.match(/^\/roteiro\/([^/]+)\/?$/);
    if (roteiroMatch) {
      setRoteiroToken(roteiroMatch[1]);
    }
    // Suportar /fotos/ID ou /photos/ID ou /fotos-ia/ID
    const fotosMatch = pathname.match(/^\/fotos\/([^/]+)\/?$/) || pathname.match(/^\/photos\/([^/]+)\/?$/) || pathname.match(/^\/fotos-ia\/([^/]+)\/?$/);
    if (fotosMatch) {
      setFotosClientId(fotosMatch[1]);
    }
    // Suportar /nps/TOKEN
    const npsMatch = pathname.match(/^\/nps\/([^/]+)\/?$/);
    if (npsMatch) {
      setNpsToken(npsMatch[1]);
    }
  }, []);

  const searchParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const clientIdParam = searchParams.get('client') || searchParams.get('client_id') || searchParams.get('cliente');
  const abaParam = searchParams.get('aba');
  const gateParam = searchParams.get('gate');
  const mesParam = searchParams.get('mes');
  const anoParam = searchParams.get('ano');
  const publicPostId = searchParams.get('id');

  const isPublicMonthLink = !!clientIdParam && (abaParam === 'mapa' || gateParam === 'nome');
  const isNewPasswordRoute = typeof window !== 'undefined' && window.location.pathname.startsWith('/nova-senha');

  if (isNewPasswordRoute) {
    return <ResetPasswordPage />;
  }

  if (isResetKeyRoute) {
    // Link antigo de "redefinir chave": agora o acesso é por e-mail e senha.
    return <ResetPasswordPage legacyLink />;
  }

  if (isCadastroRoute) {
    return <PublicClientOnboarding agencySlug={cadastroAgencySlug} />;
  }

  // Estratégia como página pública: /e/<token>
  const strategyMatch = typeof window !== 'undefined' ? window.location.pathname.match(/^\/e\/([a-f0-9]{32})\/?$/) : null;
  if (strategyMatch) {
    return <StrategyPublicPage token={strategyMatch[1]} />;
  }

  // Raio-X como página pública: /x/<token> (material da reunião de fechamento)
  const xrayMatch = typeof window !== 'undefined' ? window.location.pathname.match(/^\/x\/([a-f0-9]{32})\/?$/) : null;
  if (xrayMatch) {
    return <XrayPublicPage token={xrayMatch[1]} />;
  }

  // Proposta gerada na Bolsa: /p/<slug> (as estáticas, como a do Álvaro, continuam em public/propostas)
  const proposalMatch = typeof window !== 'undefined' ? window.location.pathname.match(/^\/p\/([a-z0-9-]{3,80})\/?$/) : null;
  if (proposalMatch) {
    return <ProposalPublicPage slug={proposalMatch[1]} />;
  }

  // Guia da Bolsa: /g/<slug> (link público, criado em Operação › Guias)
  const guideMatch = typeof window !== 'undefined' ? window.location.pathname.match(/^\/g\/([a-z0-9-]{3,80})\/?$/) : null;
  if (guideMatch) {
    return <GuidePage slug={guideMatch[1]} />;
  }

  // Relatório em página: /r/<token> (cliente: semanal/mensal/trimestral; equipe: diário/semanal/mensal)
  const reportMatch = typeof window !== 'undefined' ? window.location.pathname.match(/^\/r\/([a-f0-9]{32})\/?$/) : null;
  if (reportMatch) {
    return <ReportPage token={reportMatch[1]} />;
  }

  // Aprovação de criativos: /criativos/<token>
  const creativesMatch = typeof window !== 'undefined' ? window.location.pathname.match(/^\/criativos\/([a-f0-9]{32})\/?$/) : null;
  if (creativesMatch) {
    return (
      <PublicLinkGate scope="criativos" token={creativesMatch[1]}>
        <CreativeReviewer token={creativesMatch[1]} mode="public" />
      </PublicLinkGate>
    );
  }

  if (npsToken) {
    return (
      <PublicLinkGate scope="nps" token={npsToken}>
        <NpsPublicScreen token={npsToken} />
      </PublicLinkGate>
    );
  }

  if (isPublicMonthLink && clientIdParam) {
    const mesNum = parseInt(mesParam ?? String(new Date().getMonth() + 1), 10);
    const anoNum = parseInt(anoParam ?? String(new Date().getFullYear()), 10);
    return (
      <PublicLinkGate scope="mapa" token={clientIdParam}>
        <PublicMonthPage
          clientId={clientIdParam}
          mes={isNaN(mesNum) || mesNum < 1 || mesNum > 12 ? (new Date().getMonth() + 1) : mesNum}
          ano={isNaN(anoNum) ? new Date().getFullYear() : anoNum}
        />
      </PublicLinkGate>
    );
  }

  if (contractToken) {
    return (
      <PublicLinkGate scope="contrato" token={contractToken}>
        <ContractFormScreen formToken={contractToken} />
      </PublicLinkGate>
    );
  }

  if (themeToken) {
    return (
      <PublicLinkGate scope="temas" token={themeToken}>
        <ThemeApprovalPublic sessionToken={themeToken} />
      </PublicLinkGate>
    );
  }

  if (roteiroToken) {
    return (
      <PublicLinkGate scope="roteiro" token={roteiroToken}>
        <ScriptApprovalPublic scriptId={roteiroToken} />
      </PublicLinkGate>
    );
  }

  if (fotosClientId) {
    return (
      <AuthProvider>
        <PhotosApprovalPublic clientId={fotosClientId} />
      </AuthProvider>
    );
  }

  if (isPublicMode && publicPostId) {
    return (
      <PublicLinkGate scope="post" token={publicPostId}>
        <PublicApprovalScreen />
      </PublicLinkGate>
    );
  }

  return (
    <AuthProvider>
      <FocusProvider>
        <AppContent />
        <FocusMiniPlayer />
        <FocusMode />
      </FocusProvider>
    </AuthProvider>
  );
};

export default App;

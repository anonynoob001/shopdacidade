// Shop Carajás - Service Provider Dashboard
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  KeyRound,
  Lock,
  MessageSquare,
  Phone,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  User,
  Wrench,
  X
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { TwoFactorGate } from '../components/TwoFactorGate';
import { TwoFactorQrCode } from '../components/TwoFactorQrCode';
import { SubscriptionPlansPanel } from '../components/SubscriptionPlansPanel';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatBRL, formatDateBR } from '../services/api';
import { QuoteRequest, ServiceProvider, ServiceSchedule } from '../worker/types';

interface ProviderDashboardProps {
  onNavigate: (view: string, param?: string) => void;
}

export const ProviderDashboard: React.FC<ProviderDashboardProps> = ({ onNavigate }) => {
  const { user, logout, refreshUser, openAuthModal } = useAuth();
  const [provider, setProvider] = useState<ServiceProvider | null>(null);
  const [quotes, setQuotes] = useState<QuoteRequest[]>([]);
  const [schedules, setSchedules] = useState<ServiceSchedule[]>([]);
  const [activeTab, setActiveTab] = useState<'quotes' | 'schedules' | 'profile' | 'plans' | 'security'>('quotes');
  const [isLoading, setIsLoading] = useState(true);

  // Proposal modal
  const [activeQuote, setActiveQuote] = useState<QuoteRequest | null>(null);
  const [proposalText, setProposalText] = useState('');
  const [estimatedPrice, setEstimatedPrice] = useState('');
  const [materialsIncluded, setMaterialsIncluded] = useState(false);
  const [estimatedDays, setEstimatedDays] = useState('1');
  const [isSubmittingProposal, setIsSubmittingProposal] = useState(false);

  // Provider profile & Asaas Wallet form
  const [profileForm, setProfileForm] = useState({
    business_name: '',
    specialty: '',
    description: '',
    phone: '',
    whatsapp: '',
    starting_price: '',
    asaas_wallet_id: ''
  });
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSaveMsg, setProfileSaveMsg] = useState('');
  const [providerFeedback, setProviderFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [proposalError, setProposalError] = useState<string | null>(null);

  // 2FA device rotation state
  const [rotSetup, setRotSetup] = useState<{ secret: string; otpauth_uri?: string; qr_code_data_url: string; backup_codes: string[] } | null>(null);
  const [rotPassword, setRotPassword] = useState('');
  const [rotCurrentTotp, setRotCurrentTotp] = useState('');
  const [rotNewCode, setRotNewCode] = useState('');
  const [rotLoading, setRotLoading] = useState(false);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [authRes, quotesRes, schedRes] = await Promise.all([
        apiRequest<{ provider: ServiceProvider }>('/api/auth/me'),
        apiRequest<{ quotes: QuoteRequest[] }>('/api/services/quotes/provider-inbox'),
        apiRequest<{ schedules: ServiceSchedule[] }>('/api/services/schedules/my-schedules')
      ]);

      setProvider(authRes.provider || null);
      if (authRes.provider) {
        setProfileForm({
          business_name: authRes.provider.business_name || '',
          specialty: authRes.provider.specialty || '',
          description: authRes.provider.description || '',
          phone: authRes.provider.phone || '',
          whatsapp: authRes.provider.whatsapp || '',
          starting_price: authRes.provider.starting_price?.toString() || '0',
          asaas_wallet_id: authRes.provider.asaas_wallet_id || ''
        });
      }
      setQuotes(quotesRes.quotes || []);
      setSchedules(schedRes.schedules || []);
    } catch (err) {
      console.error('Failed to load provider data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveProviderProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setProfileSaveMsg('');
    try {
      const res = await apiRequest<{ success: boolean; provider: ServiceProvider }>('/api/services/my-provider', {
        method: 'PUT',
        body: JSON.stringify({
          ...profileForm,
          starting_price: parseFloat(profileForm.starting_price) || 0
        })
      });
      if (res.provider) setProvider(res.provider);
      setProfileSaveMsg('Dados e Wallet ID Asaas salvos com sucesso!');
      setTimeout(() => setProfileSaveMsg(''), 3500);
    } catch (err: any) {
      setProviderFeedback({ type: 'error', message: err?.message || 'Falha ao salvar perfil do prestador.' });
    } finally {
      setIsSavingProfile(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setIsLoading(false);
      return;
    }
    if (!user.two_factor_enabled) {
      setIsLoading(false);
      return;
    }
    loadData();
  }, [user?.id, user?.two_factor_enabled]);

  const handleOpenProposal = (quote: QuoteRequest) => {
    setActiveQuote(quote);
    setProposalText('');
    setEstimatedPrice('');
    setMaterialsIncluded(false);
    setEstimatedDays('1');
    setProposalError(null);
  };

  const handleSendProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuote) return;
    setIsSubmittingProposal(true);
    setProposalError(null);
    try {
      await apiRequest(`/api/services/quotes/${activeQuote.id}/proposals`, {
        method: 'POST',
        body: JSON.stringify({
          proposal_text: proposalText,
          estimated_price: parseFloat(estimatedPrice),
          materials_included: materialsIncluded,
          estimated_days: parseInt(estimatedDays) || 1
        })
      });
      setActiveQuote(null);
      setProviderFeedback({ type: 'success', message: 'Proposta de orçamento enviada ao cliente com sucesso!' });
      setTimeout(() => setProviderFeedback(null), 4000);
      await loadData();
    } catch (err: any) {
      setProposalError(err?.message || 'Falha ao enviar proposta.');
    } finally {
      setIsSubmittingProposal(false);
    }
  };

  const handleUpdateScheduleStatus = async (scheduleId: string, status: string) => {
    setProviderFeedback(null);
    try {
      await apiRequest(`/api/services/schedules/${scheduleId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      await loadData();
    } catch (err: any) {
      setProviderFeedback({ type: 'error', message: err?.message || 'Falha ao atualizar agendamento.' });
    }
  };

  const handleStart2FARotation = async () => {
    setRotLoading(true);
    setProviderFeedback(null);
    try {
      const res = await apiRequest<{ secret: string; otpauth_uri?: string; qr_code_data_url: string; backup_codes: string[] }>('/api/auth/2fa/setup');
      setRotSetup(res);
    } catch (err: any) {
      setProviderFeedback({ type: 'error', message: err?.message || 'Erro ao iniciar troca de autenticador.' });
    } finally {
      setRotLoading(false);
    }
  };

  const handleConfirm2FARotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rotSetup) return;
    setRotLoading(true);
    setProviderFeedback(null);
    try {
      await apiRequest('/api/auth/2fa/rotate', {
        method: 'POST',
        body: JSON.stringify({
          password: rotPassword,
          current_totp: rotCurrentTotp,
          new_secret: rotSetup.secret,
          new_code: rotNewCode,
          new_backup_codes: rotSetup.backup_codes
        })
      });
      setRotSetup(null);
      setRotPassword('');
      setRotCurrentTotp('');
      setRotNewCode('');
      setProviderFeedback({ type: 'success', message: 'Dispositivo autenticador 2FA atualizado com segurança!' });
      await refreshUser();
    } catch (err: any) {
      setProviderFeedback({ type: 'error', message: err?.message || 'Não foi possível atualizar o 2FA.' });
    } finally {
      setRotLoading(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto py-20 px-4 text-center space-y-4">
        <Lock className="w-12 h-12 text-slate-300 mx-auto" />
        <h2 className="text-xl font-bold text-slate-900">Acesso Restrito ao Prestador</h2>
        <p className="text-xs text-slate-500">Entre com sua conta de prestador de serviços para gerenciar orçamentos e agendamentos.</p>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-6 py-2.5 rounded-xl bg-teal-600 text-white font-bold text-xs cursor-pointer"
        >
          Entrar na Conta
        </button>
      </div>
    );
  }

  if (!user.two_factor_enabled) {
    return (
      <TwoFactorGate
        roleLabel="Prestador de Serviços"
        userEmail={user.email}
        onActivated={async () => {
          await refreshUser();
          await loadData();
        }}
        onLogout={logout}
      />
    );
  }

  if (!provider && !isLoading) {
    return (
      <div className="max-w-xl mx-auto py-20 px-4 text-center space-y-4">
        <Wrench className="w-12 h-12 text-slate-300 mx-auto" />
        <h2 className="text-xl font-bold text-slate-900">Perfil de prestador não configurado</h2>
        <p className="text-xs text-slate-500">Cadastre seus serviços para receber pedidos de orçamento em Canaã.</p>
        <button
          type="button"
          onClick={() => onNavigate('partner-register')}
          className="px-6 py-2.5 rounded-xl bg-teal-600 text-white font-bold text-xs cursor-pointer"
        >
          Cadastrar Meus Serviços
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <button
            onClick={() => onNavigate('home')}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Voltar ao Início
          </button>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Painel do Profissional: <span className="text-teal-700">{provider?.business_name}</span>
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[10px] font-bold">
              Ativo
            </span>
          </div>
          <p className="text-xs text-slate-500">{provider?.specialty}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-4 text-xs font-bold text-slate-600">
        <button
          onClick={() => setActiveTab('quotes')}
          className={`pb-3 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'quotes' ? 'border-teal-600 text-teal-700' : 'border-transparent hover:text-slate-900'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          Orçamentos Recebidos ({quotes.length})
        </button>
        <button
          onClick={() => setActiveTab('schedules')}
          className={`pb-3 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'schedules' ? 'border-teal-600 text-teal-700' : 'border-transparent hover:text-slate-900'
          }`}
        >
          <Calendar className="w-4 h-4" />
          Agendamentos & Visitas ({schedules.length})
        </button>
        <button
          onClick={() => setActiveTab('profile')}
          className={`pb-3 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'profile' ? 'border-teal-600 text-teal-700' : 'border-transparent hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          Dados & Recebimento Asaas
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('plans')}
          className={`pb-3 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'plans' ? 'border-teal-600 text-teal-700' : 'border-transparent hover:text-slate-900'
          }`}
        >
          <Crown className="w-4 h-4" />
          Plano & Destaque
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('security')}
          className={`pb-3 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'security' ? 'border-teal-600 text-teal-700' : 'border-transparent hover:text-slate-900'
          }`}
        >
          <KeyRound className="w-4 h-4" />
          Segurança (2FA)
        </button>
      </div>

      {providerFeedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
            providerFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {providerFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span>{providerFeedback.message}</span>
          </div>
          <button type="button" onClick={() => setProviderFeedback(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB: QUOTES */}
      {activeTab === 'quotes' && (
        <div className="space-y-4">
          {quotes.length === 0 ? (
            <div className="py-16 text-center rounded-2xl bg-white border border-slate-200 p-8 space-y-2">
              <MessageSquare className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-slate-800">Nenhuma solicitação de orçamento pendente</h3>
              <p className="text-xs text-slate-500">Quando clientes de Canaã pedirem orçamentos para sua especialidade, eles aparecerão aqui.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {quotes.map(quote => (
                <div key={quote.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-slate-900">{quote.service_title}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          quote.status === 'accepted' ? 'bg-emerald-100 text-emerald-800' :
                          quote.status === 'answered' ? 'bg-teal-100 text-teal-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {quote.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-0.5">
                        <span>Cliente: {quote.user_name || 'Morador'}</span>
                        <span>•</span>
                        <span>Bairro: {quote.neighborhood}</span>
                        <span>•</span>
                        <span>Urgência: {quote.urgency}</span>
                      </div>
                    </div>

                    <button
                      onClick={() => handleOpenProposal(quote)}
                      className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs flex items-center gap-1.5 transition self-start sm:self-auto cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Responder com Proposta
                    </button>
                  </div>

                  <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
                    "{quote.description}"
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: SCHEDULES */}
      {activeTab === 'schedules' && (
        <div className="space-y-4">
          {schedules.length === 0 ? (
            <div className="py-16 text-center rounded-2xl bg-white border border-slate-200 p-8 space-y-2">
              <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-slate-800">Nenhum agendamento marcado no momento</h3>
            </div>
          ) : (
            <div className="space-y-3">
              {schedules.map(item => (
                <div key={item.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{item.service_name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        item.status === 'confirmed' ? 'bg-emerald-100 text-emerald-800' :
                        item.status === 'completed' ? 'bg-slate-200 text-slate-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {item.status}
                      </span>
                    </div>
                    <div className="text-slate-600 font-semibold mt-0.5">Cliente: {item.client_name} ({item.client_phone})</div>
                    {item.notes && <p className="text-slate-500 mt-1 italic">"{item.notes}"</p>}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right font-bold text-slate-800 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                      <div>{item.scheduled_date}</div>
                      <div className="text-teal-700">{item.scheduled_time_slot}</div>
                    </div>

                    {item.status === 'requested' && (
                      <button
                        onClick={() => handleUpdateScheduleStatus(item.id, 'confirmed')}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer"
                      >
                        Confirmar
                      </button>
                    )}
                    {item.status === 'confirmed' && (
                      <button
                        onClick={() => handleUpdateScheduleStatus(item.id, 'completed')}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 text-white font-bold cursor-pointer"
                      >
                        Concluído
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: PROVIDER PROFILE & ASAAS WALLET */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSaveProviderProfile} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 text-xs shadow-xs max-w-3xl">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-bold text-sm text-slate-900">Dados do Prestador e Recebimento via Split (Asaas)</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Mantenha seus dados atualizados e informe sua Wallet ID pública do Asaas para receber repasses automáticos sem precisar compartilhar nenhuma chave secreta.
            </p>
          </div>

          {profileSaveMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{profileSaveMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Nome Profissional / Empresa *</label>
              <input
                type="text"
                required
                value={profileForm.business_name}
                onChange={e => setProfileForm(p => ({ ...p, business_name: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Especialidade *</label>
              <input
                type="text"
                required
                value={profileForm.specialty}
                onChange={e => setProfileForm(p => ({ ...p, specialty: e.target.value }))}
                placeholder="Ex: Eletricista, Climatização, Reforma"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Telefone</label>
              <input
                type="text"
                value={profileForm.phone}
                onChange={e => setProfileForm(p => ({ ...p, phone: e.target.value }))}
                placeholder="(94) 99999-9999"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">WhatsApp</label>
              <input
                type="text"
                value={profileForm.whatsapp}
                onChange={e => setProfileForm(p => ({ ...p, whatsapp: e.target.value }))}
                placeholder="(94) 99999-9999"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Valor Inicial de Visita / Serviço (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={profileForm.starting_price}
                onChange={e => setProfileForm(p => ({ ...p, starting_price: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Wallet ID Asaas (Repasse Automático)</label>
              <input
                type="text"
                value={profileForm.asaas_wallet_id}
                onChange={e => setProfileForm(p => ({ ...p, asaas_wallet_id: e.target.value }))}
                placeholder="Ex: 7b9f2c10-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 text-teal-900 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <div className="space-y-1 text-[11px] leading-relaxed">
              <strong className="block">Segurança: informe apenas a Wallet ID (nunca sua API Key).</strong>
              <span>A Wallet ID é o identificador público da sua conta/subconta no Asaas e serve apenas para creditar os seus repasses.</span>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Descrição dos Serviços</label>
            <textarea
              rows={3}
              value={profileForm.description}
              onChange={e => setProfileForm(p => ({ ...p, description: e.target.value }))}
              placeholder="Descreva sua experiência, regiões atendidas e garantias..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSavingProfile}
              className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isSavingProfile ? 'Salvando...' : 'Salvar Perfil e Wallet ID'}
            </button>
          </div>
        </form>
      )}

      {/* TAB: SUBSCRIPTION PLANS */}
      {activeTab === 'plans' && (
        <div className="max-w-4xl">
          <SubscriptionPlansPanel onPlanActivated={loadData} />
        </div>
      )}

      {/* TAB: MANDATORY 2FA SECURITY & DEVICE ROTATION */}
      {activeTab === 'security' && (
        <div className="max-w-2xl bg-white rounded-2xl border border-slate-200 p-6 space-y-5 text-xs shadow-xs">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900">Autenticação em Duas Etapas (2FA Obrigatório)</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Sua conta de prestador está protegida por 2FA. Se trocar de celular, faça a rotação abaixo.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
              ATIVO
            </span>
          </div>

          {!rotSetup ? (
            <button
              type="button"
              onClick={handleStart2FARotation}
              disabled={rotLoading}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${rotLoading ? 'animate-spin' : ''}`} />
              Trocar / Rotacionar Aparelho Autenticador
            </button>
          ) : (
            <form onSubmit={handleConfirm2FARotation} className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-4 items-center p-4 rounded-xl bg-slate-50 border border-slate-200">
                <TwoFactorQrCode
                  otpauthUri={rotSetup.otpauth_uri}
                  serverQrDataUrl={rotSetup.qr_code_data_url}
                  alt="Novo QR Code 2FA"
                  className="w-36 h-36 rounded-xl bg-white p-1.5 border border-slate-200 shrink-0"
                />
                <div className="space-y-2 flex-1 min-w-0">
                  <p className="font-bold text-slate-800">Escaneie o novo QR Code e confirme abaixo:</p>
                  <code className="block p-2 rounded-lg bg-white border border-slate-200 font-mono text-[11px] break-all">
                    {rotSetup.secret}
                  </code>
                  {rotSetup.backup_codes?.length > 0 && (
                    <div className="grid grid-cols-3 gap-1 pt-1">
                      {rotSetup.backup_codes.map(code => (
                        <code key={code} className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-center">
                          {code}
                        </code>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="password"
                  required
                  value={rotPassword}
                  onChange={e => setRotPassword(e.target.value)}
                  placeholder="Senha atual"
                  className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                />
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={12}
                  value={rotCurrentTotp}
                  onChange={e => setRotCurrentTotp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Código 2FA atual"
                  className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono"
                />
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={12}
                  value={rotNewCode}
                  onChange={e => setRotNewCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Novo código 2FA"
                  className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={rotLoading}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  Confirmar Novo Autenticador
                </button>
                <button
                  type="button"
                  onClick={() => setRotSetup(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* PROPOSAL MODAL */}
      {activeQuote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-6 shadow-2xl relative text-slate-900">
            <button
              onClick={() => setActiveQuote(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="font-bold text-base text-slate-900 mb-2">
              Elaborar Proposta Formal de Orçamento
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Serviço: <strong>{activeQuote.service_title}</strong> (Bairro {activeQuote.neighborhood})
            </p>

            {proposalError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{proposalError}</span>
              </div>
            )}

            <form onSubmit={handleSendProposal} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Valor Estimado Total (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={estimatedPrice}
                  onChange={e => setEstimatedPrice(e.target.value)}
                  placeholder="Ex: 250.00"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Prazo Estimado de Execução (dias)</label>
                <input
                  type="number"
                  min="1"
                  value={estimatedDays}
                  onChange={e => setEstimatedDays(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Descrição Detalhada da Proposta *</label>
                <textarea
                  required
                  rows={3}
                  value={proposalText}
                  onChange={e => setProposalText(e.target.value)}
                  placeholder="Especifique o que está incluído no serviço, forma de execução, garantia e termos..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={materialsIncluded}
                    onChange={e => setMaterialsIncluded(e.target.checked)}
                    className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500"
                  />
                  <span>Materiais e peças inclusos no valor informado</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isSubmittingProposal}
                className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs transition cursor-pointer disabled:opacity-50"
              >
                {isSubmittingProposal ? 'Enviando...' : 'Enviar Proposta ao Morador'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

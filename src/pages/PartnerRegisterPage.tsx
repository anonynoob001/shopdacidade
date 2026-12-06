// Shop da Cidade - Partner Registration (HttpOnly Cookie Session, CAPTCHA, CPF/CNPJ, Strong Password & LGPD)
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Store,
  UserCheck,
  Wrench
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, CANAA_NEIGHBORHOODS, STORE_CATEGORIES } from '../services/api';
import {
  isValidCpfOrCnpjClient,
  isValidPhoneBRClient,
  maskCpfCnpjInput,
  maskPhoneBRInput,
  validatePasswordStrengthClient
} from '../utils/validators';

interface PartnerRegisterPageProps {
  onNavigate: (view: string, param?: string) => void;
}

interface ServiceCategoryOption {
  id: string;
  name: string;
}

const DEFAULT_SERVICE_CATEGORIES: ServiceCategoryOption[] = [
  { id: 'scat_saude', name: 'Óticas, Clínicas & Saúde' },
  { id: 'scat_climatizacao', name: 'Climatização & Ar-Condicionado' },
  { id: 'scat_eletrica', name: 'Eletricista Residencial & Padrão' },
  { id: 'scat_beleza', name: 'Barbearias & Salões de Beleza' },
  { id: 'scat_hidraulica', name: 'Encanador & Hidráulica' },
  { id: 'scat_obras', name: 'Pedreiros, Pintores & Reformas' },
  { id: 'scat_limpeza', name: 'Diaristas, Faxina & Pós-Obra' }
];

export const PartnerRegisterPage: React.FC<PartnerRegisterPageProps> = ({ onNavigate }) => {
  const { user, refreshUser } = useAuth();
  const [partnerType, setPartnerType] = useState<'store' | 'provider'>('store');
  const [serviceCategories, setServiceCategories] = useState<ServiceCategoryOption[]>(DEFAULT_SERVICE_CATEGORIES);

  // Account fields (if not logged in)
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState(user?.phone || '');
  const [cpfCnpj, setCpfCnpj] = useState(user?.cpf_cnpj || '');

  // CAPTCHA
  const [captchaId, setCaptchaId] = useState('');
  const [captchaQuestion, setCaptchaQuestion] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [loadingCaptcha, setLoadingCaptcha] = useState(false);

  // Store fields
  const [storeName, setStoreName] = useState('');
  const [storeCategory, setStoreCategory] = useState('Construção & Reforma');
  const [storeNeighborhood, setStoreNeighborhood] = useState('Centro');
  const [storeWhatsapp, setStoreWhatsapp] = useState('');
  const [storeDesc, setStoreDesc] = useState('');
  const [storeDeliveryFee, setStoreDeliveryFee] = useState('7.00');

  // Provider fields
  const [providerBusinessName, setProviderBusinessName] = useState('');
  const [providerCategoryId, setProviderCategoryId] = useState('scat_climatizacao');
  const [providerSpecialty, setProviderSpecialty] = useState('');
  const [providerHourlyRate, setProviderHourlyRate] = useState('80.00');
  const [providerWhatsapp, setProviderWhatsapp] = useState('');
  const [providerDesc, setProviderDesc] = useState('');
  const [providerNeighborhood, setProviderNeighborhood] = useState('Centro');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [registeredRole, setRegisteredRole] = useState<'lojista' | 'prestador'>('lojista');
  const [error, setError] = useState<string | null>(null);

  const loadCaptcha = useCallback(async () => {
    setLoadingCaptcha(true);
    try {
      const res = await apiRequest<{ captcha_id: string; question: string }>('/api/auth/captcha');
      setCaptchaId(res.captcha_id);
      setCaptchaQuestion(res.question);
      setCaptchaAnswer('');
    } catch {
      setCaptchaQuestion('Desafio indisponível no momento');
    } finally {
      setLoadingCaptcha(false);
    }
  }, []);

  useEffect(() => {
    apiRequest<{ serviceCategories?: ServiceCategoryOption[] }>('/api/public/initial-data')
      .then(res => {
        if (res?.serviceCategories && res.serviceCategories.length > 0) {
          setServiceCategories(res.serviceCategories);
          if (!res.serviceCategories.some(c => c.id === providerCategoryId)) {
            setProviderCategoryId(res.serviceCategories[0].id);
          }
        }
      })
      .catch(() => {});
    if (!user) {
      loadCaptcha();
    }
  }, [user, loadCaptcha]);

  const pwdValidation = validatePasswordStrengthClient(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!acceptedTerms) {
      setError('Você precisa marcar o aceite dos Termos de Uso, Política de Privacidade (LGPD) e Regras de Comissões.');
      return;
    }

    const activeWhatsapp = partnerType === 'store' ? storeWhatsapp : providerWhatsapp;
    if (!isValidPhoneBRClient(activeWhatsapp || phone)) {
      setError('Informe um telefone/WhatsApp brasileiro válido com DDD.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (!user) {
        if (!name.trim() || name.trim().length < 3) {
          throw new Error('Informe seu nome completo (mínimo 3 caracteres).');
        }
        if (!isValidPhoneBRClient(phone)) {
          throw new Error('Informe um celular/WhatsApp pessoal válido com DDD.');
        }
        if (!isValidCpfOrCnpjClient(cpfCnpj)) {
          throw new Error('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para cadastrar seu negócio.');
        }
        if (!pwdValidation.valid) {
          throw new Error(pwdValidation.error || 'Senha não atende aos requisitos mínimos.');
        }
        if (password !== confirmPassword) {
          throw new Error('A senha e a confirmação de senha devem ser idênticas.');
        }
        if (!captchaId || !captchaAnswer.trim()) {
          throw new Error('Responda ao desafio de verificação humana.');
        }

        const role: 'lojista' | 'prestador' = partnerType === 'store' ? 'lojista' : 'prestador';
        const payload: any = {
          name: name.trim(),
          email: email.trim(),
          password,
          confirm_password: confirmPassword,
          phone,
          cpf_cnpj: cpfCnpj,
          role,
          terms_accepted: true,
          captcha_id: captchaId,
          captcha_answer: captchaAnswer.trim()
        };

        if (partnerType === 'store') {
          payload.store_name = storeName.trim();
          payload.category = storeCategory;
          payload.neighborhood = storeNeighborhood;
          payload.whatsapp = storeWhatsapp || phone;
          payload.description = storeDesc;
          payload.delivery_fee_base = parseFloat(storeDeliveryFee) || 7.0;
        } else {
          payload.business_name = providerBusinessName.trim();
          payload.category_id = providerCategoryId;
          payload.specialty = providerSpecialty.trim() || providerBusinessName.trim();
          payload.starting_price = parseFloat(providerHourlyRate) || 80.0;
          payload.description = providerDesc;
          payload.neighborhood = providerNeighborhood;
          payload.whatsapp = providerWhatsapp || phone;
        }

        await apiRequest<{ success: boolean; user: any }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload)
        });

        await refreshUser();
        setRegisteredRole(role);
        setSuccess(true);
      } else {
        if (partnerType === 'store') {
          await apiRequest('/api/merchant/store', {
            method: 'POST',
            body: JSON.stringify({
              name: storeName.trim() || user.name,
              category: storeCategory,
              neighborhood: storeNeighborhood,
              phone: phone || user.phone,
              whatsapp: storeWhatsapp || user.phone,
              description: storeDesc,
              delivery_fee_base: parseFloat(storeDeliveryFee) || 7.0
            })
          });
          setRegisteredRole('lojista');
        } else {
          await apiRequest('/api/services/providers/register', {
            method: 'POST',
            body: JSON.stringify({
              business_name: providerBusinessName.trim() || user.name,
              category_id: providerCategoryId,
              specialty: providerSpecialty.trim() || providerBusinessName.trim() || user.name,
              starting_price: parseFloat(providerHourlyRate) || 80.0,
              description: providerDesc,
              neighborhood: providerNeighborhood,
              phone: phone || user.phone,
              whatsapp: providerWhatsapp || phone || user.phone
            })
          });
          setRegisteredRole('prestador');
        }

        await refreshUser();
        setSuccess(true);
      }
    } catch (err: any) {
      setError(err?.message || 'Falha ao processar cadastro. Tente novamente.');
      if (!user) loadCaptcha();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer transition"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Voltar ao Início
      </button>

      {success ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-sm animate-in fade-in duration-300">
          <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto shadow-xs">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Cadastro Concluído com Sucesso!</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            {registeredRole === 'lojista' && 'Sua loja já foi criada no Shop da Cidade! Ao acessar o painel, configure sua autenticação em duas etapas (2FA) obrigatória para liberar produtos, personalização e pedidos.'}
            {registeredRole === 'prestador' && 'Seu perfil profissional foi criado! Ao acessar seu painel, ative a autenticação em duas etapas (2FA) obrigatória para receber orçamentos e agendamentos em Canaã.'}
          </p>
          <div className="pt-2 flex flex-col sm:flex-row justify-center gap-3">
            {registeredRole === 'lojista' && (
              <button
                type="button"
                onClick={() => onNavigate('merchant')}
                className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-md transition cursor-pointer"
              >
                Acessar Painel do Lojista
              </button>
            )}
            {registeredRole === 'prestador' && (
              <button
                type="button"
                onClick={() => onNavigate('provider')}
                className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-md transition cursor-pointer"
              >
                Acessar Painel de Prestador
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="px-6 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
            >
              Ir para a Página Inicial
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-xs space-y-6">
          <div>
            <span className="text-[10px] font-bold text-amber-600 uppercase tracking-widest">Parceiros Oficiais</span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
              Cadastre seu Negócio no Shop da Cidade
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Conecte seu comércio ou serviço a moradores de Canaã dos Carajás - PA com segurança e 2FA obrigatório.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1.5 bg-slate-100 rounded-2xl">
            <button
              type="button"
              onClick={() => setPartnerType('store')}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
                partnerType === 'store'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Store className="w-4 h-4 text-amber-500" />
              <span>Lojista / Loja</span>
            </button>
            <button
              type="button"
              onClick={() => setPartnerType('provider')}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
                partnerType === 'provider'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Wrench className="w-4 h-4 text-amber-500" />
              <span>Prestador de Serviços</span>
            </button>
          </div>

          {error && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-700 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5 text-xs">
            {!user && (
              <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200/80 space-y-3">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                  <UserCheck className="w-4 h-4 text-amber-600" />
                  <span>Dados de Acesso e Responsável Legal</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Nome Completo *</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="Nome do responsável"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">CPF ou CNPJ do Responsável *</label>
                    <input
                      type="text"
                      required
                      value={cpfCnpj}
                      onChange={e => setCpfCnpj(maskCpfCnpjInput(e.target.value))}
                      placeholder="000.000.000-00 ou 00.000.000/0001-00"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Seu E-mail *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="seunome@email.com"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Telefone Celular / WhatsApp *</label>
                    <input
                      type="text"
                      required
                      value={phone}
                      onChange={e => setPhone(maskPhoneBRInput(e.target.value))}
                      placeholder="(94) 99999-9999"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Senha Forte (mín. 10 caracteres) *</label>
                    <input
                      type="password"
                      required
                      minLength={10}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Maiúscula, minúscula e número"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Confirmar Senha *</label>
                    <input
                      type="password"
                      required
                      minLength={10}
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      placeholder="Repita a senha"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[10px]">
                  {[
                    { ok: pwdValidation.checks.length, label: '10+ caracteres' },
                    { ok: pwdValidation.checks.upper, label: '1 maiúscula' },
                    { ok: pwdValidation.checks.lower, label: '1 minúscula' },
                    { ok: pwdValidation.checks.number, label: '1 número' }
                  ].map(item => (
                    <div key={item.label} className={`flex items-center gap-1 font-semibold ${item.ok ? 'text-emerald-700' : 'text-slate-400'}`}>
                      <Check className="w-3 h-3 shrink-0" />
                      <span>{item.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {partnerType === 'store' && (
              <>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nome Fantasia da Loja *</label>
                  <input
                    type="text"
                    required
                    value={storeName}
                    onChange={e => setStoreName(e.target.value)}
                    placeholder="Ex: Comercial Carajás ou Panificadora Pão de Ouro"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Segmento / Categoria *</label>
                    <select
                      value={storeCategory}
                      onChange={e => setStoreCategory(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    >
                      {STORE_CATEGORIES.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Bairro em Canaã dos Carajás *</label>
                    <select
                      value={storeNeighborhood}
                      onChange={e => setStoreNeighborhood(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    >
                      {CANAA_NEIGHBORHOODS.map(b => (
                        <option key={b} value={b}>Bairro {b}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">WhatsApp Comercial da Loja *</label>
                    <input
                      type="text"
                      required
                      value={storeWhatsapp}
                      onChange={e => setStoreWhatsapp(maskPhoneBRInput(e.target.value))}
                      placeholder="(94) 99999-9999"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Taxa de Entrega Base (R$)</label>
                    <input
                      type="number"
                      step="0.50"
                      value={storeDeliveryFee}
                      onChange={e => setStoreDeliveryFee(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Apresentação da Loja</label>
                  <textarea
                    rows={3}
                    value={storeDesc}
                    onChange={e => setStoreDesc(e.target.value)}
                    placeholder="Conte brevemente sobre o seu estabelecimento e produtos oferecidos..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </>
            )}

            {partnerType === 'provider' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Nome Profissional / Empresa *</label>
                    <input
                      type="text"
                      required
                      value={providerBusinessName}
                      onChange={e => setProviderBusinessName(e.target.value)}
                      placeholder="Ex: Climatização Silva & Filhos"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Especialidade / Serviço Principal *</label>
                    <input
                      type="text"
                      required
                      value={providerSpecialty}
                      onChange={e => setProviderSpecialty(e.target.value)}
                      placeholder="Ex: Instalação e limpeza de Split"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Categoria de Serviço *</label>
                    <select
                      value={providerCategoryId}
                      onChange={e => setProviderCategoryId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    >
                      {serviceCategories.map(cat => (
                        <option key={cat.id} value={cat.id}>{cat.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Valor Inicial / Visita (R$)</label>
                    <input
                      type="number"
                      step="5"
                      value={providerHourlyRate}
                      onChange={e => setProviderHourlyRate(e.target.value)}
                      placeholder="80.00"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">WhatsApp Profissional *</label>
                    <input
                      type="text"
                      required
                      value={providerWhatsapp}
                      onChange={e => setProviderWhatsapp(maskPhoneBRInput(e.target.value))}
                      placeholder="(94) 99999-9999"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Bairro Base de Atendimento</label>
                    <select
                      value={providerNeighborhood}
                      onChange={e => setProviderNeighborhood(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                    >
                      {CANAA_NEIGHBORHOODS.map(b => (
                        <option key={b} value={b}>Bairro {b}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Descrição dos Serviços</label>
                  <textarea
                    rows={3}
                    value={providerDesc}
                    onChange={e => setProviderDesc(e.target.value)}
                    placeholder="Descreva seus diferenciais e garantia de serviço..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </>
            )}

            {!user && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-blue-600" />
                    Verificação Anti-Robô: <span className="text-blue-700">{captchaQuestion || 'Carregando...'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={loadCaptcha}
                    disabled={loadingCaptcha}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingCaptcha ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  value={captchaAnswer}
                  onChange={e => setCaptchaAnswer(e.target.value.replace(/[^\d-]/g, ''))}
                  placeholder="Digite o resultado da soma"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-slate-900 focus:outline-none focus:border-amber-500"
                />
              </div>
            )}

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={e => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 accent-amber-500 cursor-pointer"
              />
              <span className="text-[11px] leading-relaxed">
                Li e concordo com os{' '}
                <button type="button" onClick={() => onNavigate('terms')} className="underline font-bold text-slate-900 cursor-pointer">
                  Termos de Uso
                </button>,{' '}
                <button type="button" onClick={() => onNavigate('privacy')} className="underline font-bold text-slate-900 cursor-pointer">
                  Política de Privacidade (LGPD)
                </button>{' '}e{' '}
                <button type="button" onClick={() => onNavigate('fees')} className="underline font-bold text-slate-900 cursor-pointer">
                  Regras de Comissões & Split
                </button>.
              </span>
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm shadow-md transition active:scale-95 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting
                ? 'Processando Cadastro...'
                : partnerType === 'store'
                ? 'Concluir Cadastro da Minha Loja'
                : 'Concluir Cadastro de Prestador'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

// Shop da Cidade - Login & Registration Modal (CAPTCHA, Strong Password, CPF/CNPJ, Terms Consent & 2FA)
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  Store,
  User as UserIcon,
  Wrench,
  X
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSiteTheme } from '../context/ThemeContext';
import { apiRequest, CANAA_NEIGHBORHOODS, STORE_CATEGORIES } from '../services/api';
import {
  isValidCpfOrCnpjClient,
  isValidPhoneBRClient,
  maskCpfCnpjInput,
  maskPhoneBRInput,
  validatePasswordStrengthClient
} from '../utils/validators';
import { UserRole } from '../worker/types';

export const AuthModal: React.FC = () => {
  const { isAuthModalOpen, authModalMode, closeAuthModal, login, login2FA, register } = useAuth();
  const { settings } = useSiteTheme();
  const [mode, setMode] = useState<'login' | 'register'>(authModalMode);
  const [viewMode, setViewMode] = useState<'auth' | 'forgot' | 'reset'>('auth');

  // Auth form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [role, setRole] = useState<UserRole>('cliente');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Partner inline fields on registration
  const [storeName, setStoreName] = useState('');
  const [storeCategory, setStoreCategory] = useState(STORE_CATEGORIES[0]);
  const [storeNeighborhood, setStoreNeighborhood] = useState(CANAA_NEIGHBORHOODS[0]);
  const [businessName, setBusinessName] = useState('');
  const [specialty, setSpecialty] = useState('');

  // Server CAPTCHA state
  const [captchaId, setCaptchaId] = useState('');
  const [captchaQuestion, setCaptchaQuestion] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [loadingCaptcha, setLoadingCaptcha] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Forgot/Reset Password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resetHint, setResetHint] = useState<string | null>(null);

  // 2FA state
  const [isTwoFactorStep, setIsTwoFactorStep] = useState(false);
  const [temp2FAToken, setTemp2FAToken] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');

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
    if (!isAuthModalOpen) return;
    setMode(authModalMode);
    setViewMode('auth');
    setError(null);
    setSuccessNotice(null);
    setResetHint(null);
    setIsTwoFactorStep(false);
    setTemp2FAToken(null);
    setTwoFactorCode('');
    setAcceptedTerms(false);
    setConfirmPassword('');
    loadCaptcha();
  }, [authModalMode, isAuthModalOpen, loadCaptcha]);

  if (!isAuthModalOpen) return null;

  const pwdValidation = validatePasswordStrengthClient(password);
  const resetPwdValidation = validatePasswordStrengthClient(newPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);

    if (!captchaId || !captchaAnswer.trim()) {
      setError('Responda ao desafio de verificação humana antes de continuar.');
      return;
    }

    if (mode === 'register') {
      if (!name.trim() || name.trim().length < 3) {
        setError('Informe seu nome completo (mínimo 3 caracteres).');
        return;
      }
      if (!isValidPhoneBRClient(phone)) {
        setError('Informe um telefone/WhatsApp brasileiro válido com DDD (ex.: (94) 99999-9999).');
        return;
      }
      if (!pwdValidation.valid) {
        setError(pwdValidation.error || 'A senha não atende aos requisitos mínimos de segurança.');
        return;
      }
      if (password !== confirmPassword) {
        setError('A senha e a confirmação de senha não conferem.');
        return;
      }
      if (role === 'lojista' || role === 'prestador') {
        if (!isValidCpfOrCnpjClient(cpfCnpj)) {
          setError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para parceiros.');
          return;
        }
      } else if (cpfCnpj.trim() && !isValidCpfOrCnpjClient(cpfCnpj)) {
        setError('CPF ou CNPJ informado é inválido.');
        return;
      }
      if (role === 'lojista' && (!storeName.trim() || storeName.trim().length < 3)) {
        setError('Informe o nome comercial da sua loja (mínimo 3 caracteres).');
        return;
      }
      if (role === 'prestador' && (!businessName.trim() || !specialty.trim())) {
        setError('Informe o nome profissional e a especialidade do serviço.');
        return;
      }
      if (!acceptedTerms) {
        setError('Você deve marcar o aceite dos Termos de Uso e da Política de Privacidade.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      if (mode === 'login') {
        const result = await login(email, password, {
          captcha_id: captchaId,
          captcha_answer: captchaAnswer.trim()
        });
        if (result?.twoFactorRequired && result.tempToken) {
          setIsTwoFactorStep(true);
          setTemp2FAToken(result.tempToken);
        }
      } else {
        await register({
          name: name.trim(),
          email: email.trim(),
          password,
          confirm_password: confirmPassword,
          phone,
          cpf_cnpj: cpfCnpj.trim() || undefined,
          role,
          terms_accepted: true,
          captcha_id: captchaId,
          captcha_answer: captchaAnswer.trim(),
          store_name: role === 'lojista' ? storeName.trim() : undefined,
          category: role === 'lojista' ? storeCategory : undefined,
          neighborhood: role === 'lojista' ? storeNeighborhood : undefined,
          business_name: role === 'prestador' ? businessName.trim() : undefined,
          specialty: role === 'prestador' ? specialty.trim() : undefined
        });
      }
    } catch (err: any) {
      setError(err?.message || 'Falha ao autenticar.');
      loadCaptcha();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handle2FASubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = twoFactorCode.replace(/\s+/g, '').trim();
    if (!temp2FAToken || !cleaned) return;
    setError(null);
    setIsSubmitting(true);

    try {
      await login2FA(temp2FAToken, cleaned);
    } catch (err: any) {
      if (err?.data?.temp_token) {
        setTemp2FAToken(err.data.temp_token);
      }
      setError(err?.message || 'Código de 2FA incorreto ou expirado.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim()) return;
    setError(null);
    setSuccessNotice(null);
    setIsSubmitting(true);

    try {
      const res = await apiRequest<{ success: boolean; message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail.trim() })
      });
      setResetHint(res.message || 'Solicitação registrada! Digite o código de 6 dígitos e a nova senha.');
      setViewMode('reset');
    } catch (err: any) {
      setError(err?.message || 'Não foi possível solicitar o código.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim() || !resetCode.trim() || !newPassword) return;
    if (!resetPwdValidation.valid) {
      setError(resetPwdValidation.error || 'A nova senha não atende aos requisitos mínimos.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('A confirmação da nova senha não confere.');
      return;
    }
    setError(null);
    setIsSubmitting(true);

    try {
      const res = await apiRequest<{ success: boolean; message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: resetEmail.trim(),
          code: resetCode.trim(),
          new_password: newPassword,
          confirm_password: confirmNewPassword
        })
      });
      setEmail(resetEmail.trim());
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setResetHint(null);
      setViewMode('auth');
      setMode('login');
      setSuccessNotice(res.message || 'Senha redefinida com sucesso! Entre com sua nova senha.');
      loadCaptcha();
    } catch (err: any) {
      setError(err?.message || 'Código inválido ou expirado.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const roleOptions: Array<{ id: UserRole; title: string; subtitle: string; icon: any }> = [
    { id: 'cliente', title: 'Cliente', subtitle: 'Compre e contrate', icon: UserIcon },
    { id: 'lojista', title: 'Lojista', subtitle: 'Sua loja em Canaã', icon: Store },
    { id: 'prestador', title: 'Prestador', subtitle: 'Orçamentos locais', icon: Wrench }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="w-full max-w-md my-auto rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-6 text-white relative max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={closeAuthModal}
          className="absolute top-4 right-4 text-slate-400 hover:text-white transition cursor-pointer"
          aria-label="Fechar janela de acesso"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Brand header */}
        <div className="flex items-center gap-3 mb-5">
          <img
            src={settings.site_logo_url || '/shop-da-cidade-logo-transparente.png'}
            alt={settings.platform_name || 'Shop da Cidade'}
            className="h-10 w-auto max-w-[160px] object-contain"
          />
          <div>
            <h3 className="text-base font-bold text-white tracking-tight">
              {isTwoFactorStep
                ? 'Verificação em Duas Etapas'
                : viewMode === 'forgot'
                ? 'Recuperar Acesso'
                : viewMode === 'reset'
                ? 'Definir Nova Senha'
                : mode === 'login'
                ? 'Acessar Shop da Cidade'
                : 'Criar Nova Conta'}
            </h3>
            <p className="text-xs text-slate-400">Canaã dos Carajás — PA</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-medium flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successNotice && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successNotice}</span>
          </div>
        )}

        {/* 2FA Verification View */}
        {isTwoFactorStep ? (
          <form onSubmit={handle2FASubmit} className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-800/60 border border-emerald-500/30 flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-white text-sm">Conta Protegida por 2FA</h4>
                <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                  Digite o código de <strong>6 dígitos</strong> gerado no seu aplicativo autenticador ou um <strong>código reserva</strong>.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-medium mb-1.5">Código de Autenticação / Código Reserva</label>
              <div className="relative">
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={12}
                  value={twoFactorCode}
                  onChange={e => setTwoFactorCode(e.target.value.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase().slice(0, 10))}
                  placeholder="000000"
                  className="w-full pl-10 pr-4 py-3 bg-slate-800 border border-slate-700 rounded-xl text-white text-center text-lg font-mono font-bold tracking-widest placeholder-slate-500 focus:outline-none focus:border-[#0047F7] uppercase"
                />
                <KeyRound className="w-5 h-5 text-slate-400 absolute left-3 top-3.5" />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !twoFactorCode.trim()}
              style={{
                backgroundColor: 'var(--theme-accent)',
                color: 'var(--theme-accent-text)'
              }}
              className="w-full mt-2 py-3 rounded-xl hover:brightness-110 font-black text-sm shadow-lg transition disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Validando...' : 'Verificar e Entrar'}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsTwoFactorStep(false);
                setTemp2FAToken(null);
                setTwoFactorCode('');
                setError(null);
                loadCaptcha();
              }}
              className="w-full py-2 text-center text-slate-400 hover:text-white text-xs cursor-pointer"
            >
              &larr; Voltar e trocar de conta
            </button>
          </form>
        ) : viewMode === 'forgot' ? (
          <form onSubmit={handleRequestResetCode} className="space-y-4 text-xs">
            <p className="text-slate-300 leading-relaxed">
              Informe o e-mail da sua conta para gerar um código de uso único de <strong>6 dígitos</strong> válido por 15 minutos.
            </p>
            <div>
              <label className="block text-slate-300 font-medium mb-1">E-mail cadastrado</label>
              <div className="relative">
                <input
                  type="email"
                  required
                  autoFocus
                  value={resetEmail}
                  onChange={e => setResetEmail(e.target.value)}
                  placeholder="seunome@email.com"
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                />
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !resetEmail.trim()}
              style={{
                backgroundColor: 'var(--theme-accent)',
                color: 'var(--theme-accent-text)'
              }}
              className="w-full py-3 rounded-xl hover:brightness-110 font-black text-sm shadow-lg transition disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Gerando código...' : 'Solicitar Código de Recuperação'}
            </button>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => { setViewMode('auth'); setError(null); }}
                className="text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Voltar ao login
              </button>
              <button
                type="button"
                onClick={() => { setViewMode('reset'); setError(null); }}
                className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
              >
                Já tenho um código
              </button>
            </div>
          </form>
        ) : viewMode === 'reset' ? (
          <form onSubmit={handleResetPasswordSubmit} className="space-y-3.5 text-xs">
            {resetHint && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] leading-relaxed">
                {resetHint}
              </div>
            )}

            <div>
              <label className="block text-slate-300 font-medium mb-1">E-mail da conta</label>
              <div className="relative">
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={e => setResetEmail(e.target.value)}
                  placeholder="seunome@email.com"
                  className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                />
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-medium mb-1">Código de 6 dígitos</label>
              <div className="relative">
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={resetCode}
                  onChange={e => setResetCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="w-full pl-10 pr-3 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white text-center text-base font-mono font-bold tracking-widest placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                />
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-medium mb-1">Nova Senha (mín. 10 caracteres)</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Maiúscula, minúscula e número"
                  className="w-full pl-9 pr-10 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-medium mb-1">Confirmar Nova Senha</label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={10}
                value={confirmNewPassword}
                onChange={e => setConfirmNewPassword(e.target.value)}
                placeholder="Repita a nova senha"
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting || resetCode.length < 6 || !resetPwdValidation.valid || newPassword !== confirmNewPassword}
              style={{
                backgroundColor: 'var(--theme-accent)',
                color: 'var(--theme-accent-text)'
              }}
              className="w-full py-3 rounded-xl hover:brightness-110 font-black text-sm shadow-lg transition disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Salvando...' : 'Redefinir Senha'}
            </button>

            <button
              type="button"
              onClick={() => { setViewMode('forgot'); setError(null); }}
              className="w-full py-1.5 text-center text-slate-400 hover:text-white text-xs cursor-pointer"
            >
              &larr; Solicitar novo código
            </button>
          </form>
        ) : (
          <>
            {/* Tab switcher */}
            <div className="grid grid-cols-2 p-1 bg-slate-800/80 rounded-xl mb-4 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setSuccessNotice(null);
                  loadCaptcha();
                }}
                style={mode === 'login' ? { backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' } : undefined}
                className={`py-2 rounded-lg transition cursor-pointer font-bold ${
                  mode === 'login' ? 'shadow-md' : 'text-slate-400 hover:text-white'
                }`}
              >
                Já tenho conta
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setSuccessNotice(null);
                  loadCaptcha();
                }}
                style={mode === 'register' ? { backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' } : undefined}
                className={`py-2 rounded-lg transition cursor-pointer font-bold ${
                  mode === 'register' ? 'shadow-md' : 'text-slate-400 hover:text-white'
                }`}
              >
                Quero me cadastrar
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">Qual o seu objetivo?</label>
                    <div className="grid grid-cols-3 gap-2">
                      {roleOptions.map(opt => {
                        const Icon = opt.icon;
                        const isSelected = role === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setRole(opt.id)}
                            className={`p-2.5 rounded-xl border text-left flex flex-col gap-1 transition cursor-pointer ${
                              isSelected
                                ? 'border-[#0047F7] bg-[#0047F7]/15 text-white ring-1 ring-[#0047F7]'
                                : 'border-slate-800 bg-slate-800/50 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-[#FA4802]' : 'text-slate-400'}`} />
                              <span className="font-bold text-[11px] truncate">{opt.title}</span>
                            </div>
                            <span className="text-[10px] text-slate-400 leading-tight">{opt.subtitle}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-medium mb-1">Nome Completo / Responsável *</label>
                    <div className="relative">
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={e => setName(e.target.value)}
                        placeholder="Seu nome completo"
                        className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                      />
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-slate-300 font-medium mb-1">WhatsApp / Telefone *</label>
                      <div className="relative">
                        <input
                          type="text"
                          required
                          value={phone}
                          onChange={e => setPhone(maskPhoneBRInput(e.target.value))}
                          placeholder="(94) 99999-9999"
                          className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                        />
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-slate-300 font-medium mb-1">
                        CPF / CNPJ {role === 'cliente' ? '(opcional)' : '*'}
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          required={role === 'lojista' || role === 'prestador'}
                          value={cpfCnpj}
                          onChange={e => setCpfCnpj(maskCpfCnpjInput(e.target.value))}
                          placeholder="000.000.000-00"
                          className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                        />
                        <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      </div>
                    </div>
                  </div>

                  {role === 'lojista' && (
                    <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2.5">
                      <span className="text-[11px] font-bold text-amber-400 block">
                        Dados iniciais da sua loja (2FA será exigido no painel)
                      </span>
                      <input
                        type="text"
                        required
                        value={storeName}
                        onChange={e => setStoreName(e.target.value)}
                        placeholder="Nome comercial da loja *"
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={storeCategory}
                          onChange={e => setStoreCategory(e.target.value)}
                          className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                        >
                          {STORE_CATEGORIES.map(c => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                        <select
                          value={storeNeighborhood}
                          onChange={e => setStoreNeighborhood(e.target.value)}
                          className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                        >
                          {CANAA_NEIGHBORHOODS.map(b => (
                            <option key={b} value={b}>{b}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {role === 'prestador' && (
                    <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2.5">
                      <span className="text-[11px] font-bold text-amber-400 block">
                        Dados iniciais do prestador (2FA será exigido no painel)
                      </span>
                      <input
                        type="text"
                        required
                        value={businessName}
                        onChange={e => setBusinessName(e.target.value)}
                        placeholder="Nome profissional ou empresa *"
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                      />
                      <input
                        type="text"
                        required
                        value={specialty}
                        onChange={e => setSpecialty(e.target.value)}
                        placeholder="Especialidade principal (ex: Elétrica, Climatização) *"
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                      />
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">E-mail *</label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="seunome@email.com"
                    className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                  />
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-slate-300 font-medium">Senha *</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(email);
                        setError(null);
                        setSuccessNotice(null);
                        setViewMode('forgot');
                      }}
                      className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
                    >
                      Esqueci minha senha?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'register' ? 10 : undefined}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'Digite sua senha' : 'Mín. 10 caracteres (A-Z, a-z, 0-9)'}
                    className="w-full pl-9 pr-10 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {mode === 'register' && (
                  <div className="grid grid-cols-2 gap-1.5 mt-2 text-[10px]">
                    {[
                      { ok: pwdValidation.checks.length, label: 'Mín. 10 caracteres' },
                      { ok: pwdValidation.checks.upper, label: '1 letra maiúscula' },
                      { ok: pwdValidation.checks.lower, label: '1 letra minúscula' },
                      { ok: pwdValidation.checks.number, label: '1 número' }
                    ].map(c => (
                      <div key={c.label} className={`flex items-center gap-1 ${c.ok ? 'text-emerald-400' : 'text-slate-500'}`}>
                        <Check className="w-3 h-3 shrink-0" />
                        <span>{c.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Confirmar Senha *</label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={10}
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    placeholder="Repita sua senha"
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                  />
                </div>
              )}

              {/* Server CAPTCHA verification */}
              <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-300">
                    Verificação de segurança: <strong className="text-amber-300">{captchaQuestion || 'Carregando...'}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={loadCaptcha}
                    disabled={loadingCaptcha}
                    className="p-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 cursor-pointer"
                    title="Gerar novo desafio"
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
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono text-xs placeholder-slate-500 focus:outline-none focus:border-[#0047F7]"
                />
              </div>

              {mode === 'register' && (
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-800/50 border border-slate-700/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={e => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 accent-amber-500 cursor-pointer"
                  />
                  <span className="text-[11px] text-slate-300 leading-relaxed">
                    Li e concordo com os{' '}
                    <a href="/termos" target="_blank" rel="noopener noreferrer" className="underline text-amber-400 font-semibold">
                      Termos de Uso
                    </a>{' '}
                    e a{' '}
                    <a href="/privacidade" target="_blank" rel="noopener noreferrer" className="underline text-amber-400 font-semibold">
                      Política de Privacidade (LGPD)
                    </a>.
                  </span>
                </label>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                style={{
                  backgroundColor: 'var(--theme-accent)',
                  color: 'var(--theme-accent-text)'
                }}
                className="w-full mt-2 py-3 rounded-xl hover:brightness-110 font-black text-sm shadow-lg transition disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Processando...' : mode === 'login' ? 'Entrar no Shop da Cidade' : 'Concluir Cadastro'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

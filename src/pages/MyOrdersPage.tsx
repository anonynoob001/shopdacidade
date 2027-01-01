// Shop Carajás - Customer Orders, Tracking History & Optional 2FA Security Page
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Eye,
  KeyRound,
  Package,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { OrderTrackingTimeline } from '../components/OrderTrackingTimeline';
import { ReviewsSection } from '../components/ReviewsSection';
import { TwoFactorQrCode } from '../components/TwoFactorQrCode';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatBRL, formatDateBR } from '../services/api';
import { Order } from '../worker/types';

interface MyOrdersPageProps {
  onNavigate: (view: string, param?: string) => void;
}

export const MyOrdersPage: React.FC<MyOrdersPageProps> = ({ onNavigate }) => {
  const { user, openAuthModal, refreshUser } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Optional 2FA controls for customers
  const [setup2FA, setSetup2FA] = useState<{
    secret: string;
    otpauth_uri?: string;
    qr_code_data_url: string;
    backup_codes: string[];
    server_utc?: string;
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [disablePwd, setDisablePwd] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [twoFALoading, setTwoFALoading] = useState(false);
  const [twoFAFeedback, setTwoFAFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [pendingReviews, setPendingReviews] = useState<any[]>([]);
  const [reviewingTarget, setReviewingTarget] = useState<{ target_id: string; order_or_service_id: string; title: string } | null>(null);

  const loadPendingReviews = useCallback(async () => {
    if (!user) {
      setPendingReviews([]);
      return;
    }
    try {
      const res = await apiRequest<{ pending: any[] }>('/api/reviews/my-pending');
      setPendingReviews(res.pending || []);
    } catch {
      // ignore
    }
  }, [user]);

  const [lookupCode, setLookupCode] = useState('');
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    try {
      const endpoint = user ? '/api/orders/my-orders' : '/api/orders/guest-orders';
      const res = await apiRequest<{ orders: Order[] }>(endpoint);
      setOrders(res.orders || []);
    } catch (err) {
      console.error('Failed to load orders:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadOrders();
    loadPendingReviews();
  }, [loadOrders, loadPendingReviews]);

  const handleLookupOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupLoading(true);
    try {
      const res = await apiRequest<{ success: boolean; orderCode: string }>('/api/orders/lookup', {
        method: 'POST',
        body: JSON.stringify({
          orderCode: lookupCode.trim().toUpperCase(),
          email: lookupEmail.trim().toLowerCase()
        })
      });
      if (res?.orderCode) {
        onNavigate('order-confirmation', res.orderCode);
      }
    } catch (err: any) {
      setLookupError(err?.message || 'Não foi possível localizar o pedido. Confira o código e o e-mail.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleStart2FA = async () => {
    setTwoFALoading(true);
    setTwoFAFeedback(null);
    try {
      const res = await apiRequest<{
        secret: string;
        otpauth_uri?: string;
        qr_code_data_url: string;
        backup_codes: string[];
        server_utc?: string;
      }>('/api/auth/2fa/setup');
      setSetup2FA(res);
      setVerifyCode('');
    } catch (err: any) {
      setTwoFAFeedback({ type: 'error', message: err?.message || 'Não foi possível gerar a chave 2FA.' });
    } finally {
      setTwoFALoading(false);
    }
  };

  const handleActivate2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setup2FA) return;
    const clean = verifyCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setTwoFAFeedback({ type: 'error', message: 'Digite os 6 dígitos do aplicativo autenticador.' });
      return;
    }
    setTwoFALoading(true);
    setTwoFAFeedback(null);
    try {
      const res = await apiRequest<{ success: boolean; message: string }>('/api/auth/2fa/verify-activate', {
        method: 'POST',
        body: JSON.stringify({
          secret: setup2FA.secret,
          code: clean,
          backup_codes: setup2FA.backup_codes
        })
      });
      setSetup2FA(null);
      setVerifyCode('');
      setTwoFAFeedback({ type: 'success', message: res.message || '2FA ativado na sua conta!' });
      await refreshUser();
    } catch (err: any) {
      setTwoFAFeedback({
        type: 'error',
        message: err?.message || 'Código inválido. Verifique se o relógio do celular está em modo automático.'
      });
    } finally {
      setTwoFALoading(false);
    }
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = disableCode.replace(/\D/g, '').slice(0, 6);
    if (!disablePwd || clean.length !== 6) return;
    setTwoFALoading(true);
    setTwoFAFeedback(null);
    try {
      const res = await apiRequest<{ success: boolean; message: string }>('/api/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: disablePwd, code: clean })
      });
      setShowDisableForm(false);
      setDisablePwd('');
      setDisableCode('');
      setTwoFAFeedback({ type: 'success', message: res.message || '2FA desativado.' });
      await refreshUser();
    } catch (err: any) {
      setTwoFALoading(false);
      setTwoFAFeedback({ type: 'error', message: err?.message || 'Não foi possível desativar o 2FA.' });
      return;
    }
    setTwoFALoading(false);
  };

  if (!user) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <button
              onClick={() => onNavigate('home')}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o início
            </button>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Meus Pedidos
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Pedidos feitos neste navegador aparecem aqui automaticamente, mesmo sem login.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold text-xs cursor-pointer transition"
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer transition"
            >
              Criar Conta
            </button>
          </div>
        </div>

        {/* Lookup by code + email (works on any device even if cookies were cleared) */}
        <form onSubmit={handleLookupOrder} className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Comprou em outro celular ou limpou o navegador?
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Consulte seu pedido a qualquer momento usando o código do pedido e o e-mail informado na compra.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={lookupCode}
              onChange={e => setLookupCode(e.target.value.toUpperCase())}
              placeholder="Código (ex: SDC-A1B2C3D4)"
              className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none"
            />
            <input
              type="email"
              required
              value={lookupEmail}
              onChange={e => setLookupEmail(e.target.value)}
              placeholder="E-mail usado na compra"
              className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={lookupLoading}
              className="px-4 py-2.5 rounded-xl bg-[#0047F7] hover:bg-[#0038c7] text-white font-bold text-xs cursor-pointer transition disabled:opacity-50"
            >
              {lookupLoading ? 'Buscando...' : 'Buscar Pedido'}
            </button>
          </div>
          {lookupError && (
            <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {lookupError}
            </p>
          )}
        </form>

        {isLoading ? (
          <div className="py-16 flex justify-center text-slate-400">
            <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : orders.length === 0 ? (
          <div className="py-14 text-center rounded-3xl bg-white border border-slate-200 p-8 space-y-3">
            <Package className="w-12 h-12 text-slate-300 mx-auto" />
            <h3 className="text-base font-bold text-slate-800">Nenhum pedido encontrado neste navegador</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Use a busca acima com o código e e-mail da compra, ou entre na sua conta para ver pedidos antigos de outros aparelhos.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
              >
                Entrar na Conta
              </button>
              <button
                type="button"
                onClick={() => onNavigate('stores')}
                className="px-5 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Ver Lojas
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>
                Mostrando <strong>{orders.length}</strong> {orders.length === 1 ? 'pedido salvo' : 'pedidos salvos'} neste navegador. Crie uma conta quando quiser acessar de outros aparelhos e avaliar as lojas.
              </span>
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="font-bold text-emerald-700 hover:underline cursor-pointer shrink-0"
              >
                Criar conta grátis
              </button>
            </div>

            {orders.map(order => (
              <div key={order.id} className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-base text-slate-900">{order.order_code}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        order.payment_status === 'confirmed' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {order.payment_status === 'confirmed' ? 'Pago' : 'Aguardando Pagamento'}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400 block mt-0.5">{formatDateBR(order.created_at)}</span>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="text-xs text-slate-500 block">Total do Pedido:</span>
                    <span className="font-black text-lg text-[#0047F7]">{formatBRL(order.total_amount)}</span>
                  </div>
                </div>

                <OrderTrackingTimeline
                  status={order.payment_status === 'confirmed' ? (order.sub_orders?.[0]?.status || 'preparing') : 'pending'}
                  deliveryType={order.delivery_type as any}
                  estimatedTime="25-45 min"
                  subOrderCode={order.order_code}
                />

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('order-confirmation', order.order_code)}
                    className="px-4 py-2 rounded-xl bg-[#0047F7] hover:bg-[#0038c7] text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-md shadow-blue-500/20"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {order.payment_status === 'confirmed' ? 'Ver Detalhes do Pedido' : 'Ver Pagamento / Pix'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div>
        <button
          onClick={() => onNavigate('home')}
          className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 mb-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o início
        </button>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Meus Pedidos de Compra
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          Acompanhe o andamento de cada loja e entrega em Canaã dos Carajás.
        </p>
      </div>

      {/* Account 2FA Security Card */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-2xl ${user.two_factor_enabled ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-[#0047F7]'}`}>
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Segurança da Conta — Autenticação em Duas Etapas (2FA)
              </h2>
              <p className="text-xs text-slate-500">
                {user.two_factor_enabled
                  ? 'Sua conta está protegida com aplicativo autenticador TOTP.'
                  : 'Opcional para clientes: proteja sua conta com Google Authenticator ou Authy.'}
              </p>
            </div>
          </div>

          {!user.two_factor_enabled && !setup2FA && (
            <button
              type="button"
              disabled={twoFALoading}
              onClick={handleStart2FA}
              className="px-4 py-2 rounded-xl bg-[#0047F7] hover:bg-[#0038c7] text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {twoFALoading ? 'Gerando QR Code...' : 'Ativar 2FA (Opcional)'}
            </button>
          )}

          {user.two_factor_enabled && user.role === 'cliente' && !showDisableForm && (
            <button
              type="button"
              onClick={() => setShowDisableForm(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
            >
              Desativar 2FA
            </button>
          )}
        </div>

        {twoFAFeedback && (
          <div className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            twoFAFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}>
            {twoFAFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{twoFAFeedback.message}</span>
          </div>
        )}

        {setup2FA && !user.two_factor_enabled && (
          <form onSubmit={handleActivate2FA} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="flex flex-col items-center text-center space-y-2">
              <TwoFactorQrCode
                otpauthUri={setup2FA.otpauth_uri}
                serverQrDataUrl={setup2FA.qr_code_data_url}
                className="w-40 h-40 rounded-2xl border border-slate-200 bg-white p-2"
              />
              <div className="flex items-center gap-1.5 w-full">
                <code className="flex-1 px-2 py-1 rounded bg-white border border-slate-200 font-mono text-[11px] break-all">
                  {setup2FA.secret}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(setup2FA.secret).catch(() => {});
                    setCopiedSecret(true);
                    setTimeout(() => setCopiedSecret(false), 2000);
                  }}
                  className="px-2 py-1 rounded bg-slate-200 hover:bg-slate-300 font-bold cursor-pointer shrink-0 flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  {copiedSecret ? 'Copiado' : 'Copiar'}
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <p className="font-bold text-slate-800">Códigos reserva (uso único):</p>
              <div className="grid grid-cols-2 gap-1.5">
                {setup2FA.backup_codes.map(c => (
                  <code key={c} className="px-2 py-1 rounded bg-white border border-slate-200 font-mono text-[11px] text-center font-bold">
                    {c}
                  </code>
                ))}
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Código de 6 dígitos do aplicativo:</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  required
                  value={verifyCode}
                  onChange={e => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-center font-mono text-lg tracking-widest"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={twoFALoading || verifyCode.length !== 6}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {twoFALoading ? 'Confirmando...' : 'Ativar 2FA'}
                </button>
                <button
                  type="button"
                  onClick={() => setSetup2FA(null)}
                  className="px-4 py-2 rounded-xl bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </form>
        )}

        {showDisableForm && user.two_factor_enabled && user.role === 'cliente' && (
          <form onSubmit={handleDisable2FA} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs items-end">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Senha atual</label>
              <input
                type="password"
                required
                value={disablePwd}
                onChange={e => setDisablePwd(e.target.value)}
                placeholder="Sua senha"
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Código 2FA atual</label>
              <input
                type="text"
                inputMode="numeric"
                required
                maxLength={12}
                value={disableCode}
                onChange={e => setDisableCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 font-mono"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={twoFALoading}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setShowDisableForm(false)}
                className="px-3 py-2 rounded-xl bg-slate-200 text-slate-700 font-semibold cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Pending Reviews Prompt */}
      {pendingReviews.length > 0 && (
        <div className="bg-amber-50/70 rounded-3xl border border-amber-200 p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-900">
            <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
            <h2 className="text-sm font-bold">Avalie suas compras entregues ({pendingReviews.length})</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {pendingReviews.map(item => (
              <button
                key={`${item.target_id}:${item.order_or_service_id}`}
                type="button"
                onClick={() =>
                  setReviewingTarget({
                    target_id: item.target_id,
                    order_or_service_id: item.order_or_service_id,
                    title: item.title
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-white border border-amber-200 text-xs font-bold text-slate-900 hover:bg-amber-100/60 transition cursor-pointer"
              >
                Avaliar {item.title} · {item.subtitle}
              </button>
            ))}
          </div>
          {reviewingTarget && (
            <div className="pt-2 space-y-2">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setReviewingTarget(null);
                    loadPendingReviews();
                  }}
                  className="text-xs font-semibold text-slate-600 hover:underline cursor-pointer"
                >
                  Fechar avaliação
                </button>
              </div>
              <ReviewsSection
                targetType="store"
                targetId={reviewingTarget.target_id}
                targetName={reviewingTarget.title}
                orderOrServiceId={reviewingTarget.order_or_service_id}
                title={`Avaliar ${reviewingTarget.title}`}
              />
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="py-20 flex justify-center text-slate-400">
          <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : orders.length === 0 ? (
        <div className="py-16 text-center rounded-2xl bg-white border border-slate-200 p-8 space-y-3">
          <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">Você ainda não realizou nenhum pedido</h3>
          <p className="text-xs text-slate-500">Compre nas lojas parceiras de Canaã e receba com rapidez.</p>
          <button
            onClick={() => onNavigate('stores')}
            className="mt-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs"
          >
            Ver Lojas
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map(order => (
            <div key={order.id} className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-base text-slate-900">{order.order_code}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      order.payment_status === 'confirmed' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {order.payment_status === 'confirmed' ? 'Pago' : 'Aguardando Pagamento'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 block mt-0.5">{formatDateBR(order.created_at)}</span>
                </div>

                <div className="text-right tabular-nums">
                  <span className="text-xs text-slate-500 block">Total do Pedido:</span>
                  <span className="font-black text-lg text-[#0047F7]">{formatBRL(order.total_amount)}</span>
                  {Number(order.total_discount || 0) > 0 && (
                    <span className="text-[11px] font-semibold text-emerald-700 block">
                      Desconto{order.coupon_code ? ` (${order.coupon_code})` : ''}: -{formatBRL(order.total_discount)}
                    </span>
                  )}
                </div>
              </div>

              {/* Real-Time Live Order Tracking Timeline */}
              <OrderTrackingTimeline
                status={order.payment_status === 'confirmed' ? (order.sub_orders?.[0]?.status || 'preparing') : 'pending'}
                deliveryType={order.delivery_type as any}
                estimatedTime="25-45 min"
                subOrderCode={order.order_code}
              />

              {/* Sub-orders */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Lojas e Entregas deste pedido:
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {order.sub_orders?.map(sub => (
                    <div key={sub.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900">
                          <Store className="w-3.5 h-3.5 text-[#0047F7]" />
                          <span>{sub.store_name}</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-blue-100 text-[#0047F7] text-[10px] font-semibold uppercase">
                          {sub.status}
                        </span>
                      </div>

                      <div className="space-y-1 text-slate-600">
                        {sub.items?.map(it => (
                          <div key={it.id} className="flex justify-between text-[11px]">
                            <span>{it.quantity}x {it.product_name}</span>
                            <span className="font-semibold text-slate-800">{formatBRL(it.subtotal)}</span>
                          </div>
                        ))}
                      </div>

                      <div className="pt-2 border-t border-slate-200 flex justify-between text-[11px] text-slate-500">
                        <span>Taxa de entrega: {sub.delivery_fee > 0 ? formatBRL(sub.delivery_fee) : 'Grátis'}</span>
                        <span className="font-bold text-slate-900">Subtotal: {formatBRL(sub.store_subtotal + sub.delivery_fee)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  onClick={() => onNavigate('order-confirmation', order.order_code)}
                  className="px-4 py-2 rounded-xl bg-[#0047F7] hover:bg-[#0038c7] text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-md shadow-blue-500/20"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Ver Detalhes do Pedido
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

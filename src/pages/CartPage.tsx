// Shop da Cidade - Multi-Store Cart & Hosted Checkout (No Raw Card Data, Server Pricing & Legal Transparency)
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  CreditCard,
  Minus,
  Plus,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  Truck,
  X
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { FreeShippingProgressBar } from '../components/FreeShippingProgressBar';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { apiRequest, CANAA_NEIGHBORHOODS, formatBRL } from '../services/api';
import { isValidCpfOrCnpjClient, isValidPhoneBRClient, maskCpfCnpjInput, maskPhoneBRInput } from '../utils/validators';

interface CartPageProps {
  onNavigate: (view: string, param?: string) => void;
}

export const CartPage: React.FC<CartPageProps> = ({ onNavigate }) => {
  const { user, openAuthModal } = useAuth();
  const { items, groups, totalItemCount, totalProductsAmount, totalDeliveryAmount, updateQuantity, removeItem, clearCart } = useCart();

  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>('delivery');
  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'delivery_cash' | 'delivery_card' | 'credit_card'>('pix');

  // Customer info
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [customerCpfCnpj, setCustomerCpfCnpj] = useState(user?.cpf_cnpj || '');

  // Shipping address
  const [street, setStreet] = useState('');
  const [number, setNumber] = useState('');
  const [neighborhood, setNeighborhood] = useState('Centro');
  const [zipCode, setZipCode] = useState('68537-000');
  const [complement, setComplement] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

  // Installments for Asaas Hosted Checkout
  const [installments, setInstallments] = useState(1);

  // Legal/delivery notice from server
  const [deliveryDeadlineText, setDeliveryDeadlineText] = useState('');
  const [cancellationPolicyText, setCancellationPolicyText] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Coupon state (authoritatively re-evaluated on server)
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    description?: string;
    discountAmount: number;
    freeShipping: boolean;
  } | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponFeedback, setCouponFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (user) {
      if (!customerName) setCustomerName(user.name);
      if (!customerEmail) setCustomerEmail(user.email);
      if (!customerPhone && user.phone) setCustomerPhone(maskPhoneBRInput(user.phone));
      if (!customerCpfCnpj && user.cpf_cnpj) setCustomerCpfCnpj(maskCpfCnpjInput(user.cpf_cnpj));
    }
  }, [user]);

  useEffect(() => {
    apiRequest<{ legal?: { deliveryDeadlineText?: string; cancellationPolicyText?: string } }>('/api/public/legal')
      .then(res => {
        if (res?.legal?.deliveryDeadlineText) setDeliveryDeadlineText(res.legal.deliveryDeadlineText);
        if (res?.legal?.cancellationPolicyText) setCancellationPolicyText(res.legal.cancellationPolicyText);
      })
      .catch(() => {});
  }, []);

  if (items.length === 0) {
    return (
      <div className="max-w-2xl mx-auto py-20 px-4 text-center space-y-4">
        <div
          style={{
            backgroundColor: 'color-mix(in srgb, var(--theme-primary) 12%, transparent)',
            color: 'var(--theme-primary)'
          }}
          className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto shadow-xs"
        >
          <ShoppingBag className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold text-[var(--theme-text-primary)] tracking-tight">Seu carrinho está vazio</h2>
        <p className="text-xs sm:text-sm text-[var(--theme-text-secondary)] max-w-sm mx-auto">
          Explore os comércios locais de Canaã dos Carajás e adicione produtos ao seu carrinho.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => onNavigate('stores')}
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)'
            }}
            className="px-6 py-3 rounded-xl hover:brightness-110 font-bold text-xs sm:text-sm transition cursor-pointer"
          >
            Explorar Lojas em Canaã
          </button>
        </div>
      </div>
    );
  }

  const effectiveDeliveryTotal = deliveryType === 'pickup' ? 0 : totalDeliveryAmount;
  const effectiveDiscount = appliedCoupon ? Math.min(appliedCoupon.discountAmount, totalProductsAmount + effectiveDeliveryTotal) : 0;
  const finalTotal = Math.max(0, Number((totalProductsAmount + effectiveDeliveryTotal - effectiveDiscount).toFixed(2)));

  const handleApplyCoupon = async () => {
    const clean = couponInput.trim().toUpperCase();
    if (!clean) return;
    setCouponLoading(true);
    setCouponFeedback(null);
    try {
      const res = await apiRequest<{
        valid: boolean;
        discountAmount: number;
        freeShipping: boolean;
        coupon?: { code: string; description?: string };
        error?: string;
      }>('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({
          code: clean,
          delivery_type: deliveryType,
          neighborhood,
          customer_email: customerEmail.trim() || undefined,
          items: items.map(it => ({ product_id: it.product_id, quantity: it.quantity }))
        })
      });
      if (!res.valid || !res.coupon) {
        setAppliedCoupon(null);
        setCouponFeedback({ type: 'error', text: res.error || 'Cupom inválido para este carrinho.' });
      } else {
        setAppliedCoupon({
          code: res.coupon.code,
          description: res.coupon.description,
          discountAmount: Number(res.discountAmount || 0),
          freeShipping: Boolean(res.freeShipping)
        });
        setCouponFeedback({
          type: 'success',
          text: res.freeShipping
            ? `Cupom ${res.coupon.code} aplicado: frete grátis!`
            : `Cupom ${res.coupon.code} aplicado: -${formatBRL(Number(res.discountAmount || 0))}`
        });
      }
    } catch (err: any) {
      setAppliedCoupon(null);
      setCouponFeedback({ type: 'error', text: err?.message || 'Não foi possível validar o cupom.' });
    } finally {
      setCouponLoading(false);
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!user) {
      setError('Entre na sua conta ou crie um cadastro gratuito para finalizar seu pedido e acompanhar tudo em Meus Pedidos.');
      openAuthModal('register');
      return;
    }

    if (!customerName.trim() || !customerEmail.trim() || !isValidPhoneBRClient(customerPhone)) {
      setError('Informe nome completo, e-mail válido e telefone/WhatsApp brasileiro com DDD.');
      return;
    }

    if (deliveryType === 'delivery' && (!street.trim() || !neighborhood)) {
      setError('Preencha o endereço completo com rua e bairro em Canaã dos Carajás.');
      return;
    }

    const cpfDigits = customerCpfCnpj.replace(/\D/g, '');
    const requiresOnlineCpf = paymentMethod === 'credit_card' || paymentMethod === 'pix';
    if (requiresOnlineCpf || cpfDigits.length > 0) {
      if (!isValidCpfOrCnpjClient(cpfDigits)) {
        setError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para pagamentos online.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const payload = {
        customer_name: customerName.trim(),
        customer_email: customerEmail.trim().toLowerCase(),
        customer_phone: customerPhone,
        customer_cpf_cnpj: cpfDigits || undefined,
        delivery_type: deliveryType,
        shipping_address: deliveryType === 'delivery' ? {
          street: street.trim(),
          number: number.trim() || 'S/N',
          neighborhood,
          zip_code: zipCode.replace(/\D/g, '') || '68537000',
          complement: complement.trim(),
          reference_point: reference.trim(),
          city: 'Canaã dos Carajás',
          state: 'PA'
        } : null,
        payment_method: paymentMethod,
        installments: paymentMethod === 'credit_card' ? installments : 1,
        coupon_code: appliedCoupon?.code || undefined,
        items: items.map(it => ({
          product_id: it.product_id,
          quantity: it.quantity,
          selected_variation: it.selected_variation
        })),
        notes: notes.trim() || undefined
      };

      const res = await apiRequest<{ success: boolean; orderCode: string; orderId: string }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      clearCart();
      onNavigate('order-confirmation', res.orderCode);
    } catch (err: any) {
      setError(err?.message || 'Falha ao processar o pedido.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      <div>
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] flex items-center gap-1 mb-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Continuar Comprando
        </button>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--theme-text-primary)] tracking-tight">
          Meu Carrinho ({totalItemCount} {totalItemCount === 1 ? 'item' : 'itens'})
        </h1>
        {groups.length > 1 && (
          <p className="text-xs text-amber-700 bg-amber-50 p-2.5 rounded-xl border border-amber-200 mt-2 max-w-2xl">
            <strong>Aviso de Multi-Lojas:</strong> Seu carrinho contém itens de {groups.length} lojas diferentes. Cada loja receberá seu subpedido separadamente.
          </p>
        )}
      </div>

      {!user && (
        <div className="p-4 sm:p-5 rounded-2xl bg-blue-50 border border-blue-200 text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-extrabold text-slate-900">
              Entre ou crie sua conta para finalizar o pedido
            </p>
            <p className="text-xs text-slate-600">
              Assim seu Pix, recibo e entrega ficam sempre salvos em <strong>Meus Pedidos</strong> em qualquer celular. Seu carrinho continua aqui intacto.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold text-xs cursor-pointer transition"
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="px-4 py-2 rounded-xl bg-[#0047F7] hover:bg-[#0038c7] text-white font-bold text-xs cursor-pointer transition"
            >
              Criar Conta Grátis
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleCheckout} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-4">
            {groups.map(group => (
              <div
                key={group.store_id}
                style={{
                  backgroundColor: 'var(--theme-card-bg)',
                  borderColor: 'var(--theme-card-border)'
                }}
                className="rounded-2xl border p-5 space-y-4 shadow-xs"
              >
                <div style={{ borderColor: 'var(--theme-card-border)' }} className="flex items-center justify-between pb-3 border-b">
                  <div className="flex items-center gap-2">
                    <div
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--theme-primary) 12%, transparent)',
                        color: 'var(--theme-primary)'
                      }}
                      className="w-7 h-7 rounded-lg flex items-center justify-center font-bold"
                    >
                      <Store className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-[var(--theme-text-primary)]">{group.store_name}</h3>
                      <span className="text-[10px] text-[var(--theme-text-secondary)]">Subpedido exclusivo desta loja</span>
                    </div>
                  </div>

                  <div className="text-right text-xs">
                    <span className="text-[var(--theme-text-secondary)]">Taxa entrega: </span>
                    <span
                      style={group.delivery_fee === 0 ? { color: 'var(--theme-badge-open)' } : undefined}
                      className="font-bold text-[var(--theme-text-primary)]"
                    >
                      {deliveryType === 'pickup' ? 'Retirada (R$ 0)' : group.delivery_fee > 0 ? formatBRL(group.delivery_fee) : 'Grátis'}
                    </span>
                  </div>
                </div>

                {deliveryType === 'delivery' && (
                  <FreeShippingProgressBar
                    subtotal={group.subtotal}
                    freeDeliveryMinimum={group.free_delivery_minimum || 150.0}
                    storeName={group.store_name}
                  />
                )}

                <div className="divide-y divide-slate-100">
                  {group.items.map(item => (
                    <div key={item.product_id} className="py-3 flex items-center gap-3">
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="w-14 h-14 rounded-xl object-cover border border-slate-100 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-xs text-slate-900 truncate">{item.name}</h4>
                        <div className="text-xs font-semibold text-emerald-700 mt-0.5">
                          {formatBRL(item.price)}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 border border-slate-200 rounded-lg p-1 bg-slate-50">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.product_id, item.quantity - 1, item.selected_variation)}
                          className="w-5 h-5 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-bold text-slate-800 w-4 text-center">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.product_id, item.quantity + 1, item.selected_variation)}
                          className="w-5 h-5 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="text-right w-20">
                        <span className="font-black text-xs text-slate-900">
                          {formatBRL(item.price * item.quantity)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeItem(item.product_id, item.selected_variation)}
                        className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-xs">
                  <span className="text-slate-500">Subtotal da Loja:</span>
                  <span className="font-extrabold text-slate-900">{formatBRL(group.subtotal)}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Delivery & Shipping Form */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 shadow-xs">
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <Truck className="w-5 h-5 text-emerald-600" />
              Tipo de Recebimento
            </h3>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <button
                type="button"
                onClick={() => setDeliveryType('delivery')}
                className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition cursor-pointer ${
                  deliveryType === 'delivery'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-950 font-bold'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <span>Entrega no Endereço</span>
                <span className="text-[11px] font-normal text-slate-500">Entrega local em Canaã dos Carajás</span>
              </button>

              <button
                type="button"
                onClick={() => setDeliveryType('pickup')}
                className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition cursor-pointer ${
                  deliveryType === 'pickup'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-950 font-bold'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <span>Retirada no Estabelecimento</span>
                <span className="text-[11px] font-normal text-slate-500">Buscar direto no balcão da loja</span>
              </button>
            </div>

            {deliveryType === 'delivery' && (
              <div className="space-y-3 pt-2 text-xs">
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">Rua / Logradouro *</label>
                    <input
                      type="text"
                      required={deliveryType === 'delivery'}
                      value={street}
                      onChange={e => setStreet(e.target.value)}
                      placeholder="Ex: Av. Weyne Cavalcante"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Número</label>
                    <input
                      type="text"
                      value={number}
                      onChange={e => setNumber(e.target.value)}
                      placeholder="123 ou S/N"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Bairro em Canaã dos Carajás *</label>
                    <select
                      value={neighborhood}
                      onChange={e => setNeighborhood(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
                    >
                      {CANAA_NEIGHBORHOODS.map(b => (
                        <option key={b} value={b}>Bairro {b}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Complemento</label>
                    <input
                      type="text"
                      value={complement}
                      onChange={e => setComplement(e.target.value)}
                      placeholder="Apto, Sala, Bloco"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">CEP (Canaã dos Carajás)</label>
                    <input
                      type="text"
                      value={zipCode}
                      onChange={e => setZipCode(e.target.value)}
                      placeholder="68537-000"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Ponto de Referência</label>
                    <input
                      type="text"
                      value={reference}
                      onChange={e => setReference(e.target.value)}
                      placeholder="Próximo à padaria, igreja, praça..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1 text-xs">Observações do Pedido (opcional)</label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Ex: troco para R$ 50, interfone não funciona..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Customer Info, Payment method & Order summary */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 shadow-xs text-xs">
            <h3 className="font-bold text-sm text-slate-900">Dados do Comprador</h3>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nome Completo *</label>
              <input
                type="text"
                required
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                placeholder="Seu nome completo"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">WhatsApp / Telefone *</label>
                <input
                  type="text"
                  required
                  value={customerPhone}
                  onChange={e => setCustomerPhone(maskPhoneBRInput(e.target.value))}
                  placeholder="(94) 99999-9999"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  CPF ou CNPJ {paymentMethod === 'credit_card' || paymentMethod === 'pix' ? '*' : '(opcional)'}
                </label>
                <input
                  type="text"
                  required={paymentMethod === 'credit_card' || paymentMethod === 'pix'}
                  value={customerCpfCnpj}
                  onChange={e => setCustomerCpfCnpj(maskCpfCnpjInput(e.target.value))}
                  placeholder="000.000.000-00"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">E-mail *</label>
              <input
                type="email"
                required
                value={customerEmail}
                onChange={e => setCustomerEmail(e.target.value)}
                placeholder="seunome@email.com"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Payment Method Selector */}
          <div
            style={{
              backgroundColor: 'var(--theme-card-bg)',
              borderColor: 'var(--theme-card-border)'
            }}
            className="rounded-2xl border p-5 space-y-4 shadow-xs text-xs"
          >
            <h3 className="font-bold text-sm text-[var(--theme-text-primary)]">Forma de Pagamento</h3>
            <div className="space-y-2">
              <label
                onClick={() => setPaymentMethod('pix')}
                style={
                  paymentMethod === 'pix'
                    ? {
                        borderColor: 'var(--theme-primary)',
                        backgroundColor: 'color-mix(in srgb, var(--theme-primary) 10%, transparent)'
                      }
                    : { borderColor: 'var(--theme-card-border)' }
                }
                className="p-3 rounded-xl border flex items-center justify-between cursor-pointer transition"
              >
                <div className="flex items-center gap-2.5">
                  <QrCode style={{ color: 'var(--theme-primary)' }} className="w-4 h-4" />
                  <div>
                    <span className="font-bold text-[var(--theme-text-primary)] block">PIX (Recomendado)</span>
                    <span className="text-[10px] text-[var(--theme-text-secondary)]">Aprovação imediata e preparo mais rápido</span>
                  </div>
                </div>
                <input type="radio" checked={paymentMethod === 'pix'} readOnly className="accent-[var(--theme-primary)]" />
              </label>

              <label
                onClick={() => setPaymentMethod('credit_card')}
                style={
                  paymentMethod === 'credit_card'
                    ? {
                        borderColor: 'var(--theme-primary)',
                        backgroundColor: 'color-mix(in srgb, var(--theme-primary) 10%, transparent)'
                      }
                    : { borderColor: 'var(--theme-card-border)' }
                }
                className="p-3 rounded-xl border flex items-center justify-between cursor-pointer transition"
              >
                <div className="flex items-center gap-2.5">
                  <CreditCard style={{ color: 'var(--theme-primary)' }} className="w-4 h-4" />
                  <div>
                    <span className="font-bold text-[var(--theme-text-primary)] block">Cartão de Crédito Online (Checkout Asaas)</span>
                    <span className="text-[10px] text-[var(--theme-text-secondary)]">Ambiente criptografado externo do gateway Asaas (até 12x)</span>
                  </div>
                </div>
                <input type="radio" checked={paymentMethod === 'credit_card'} readOnly className="accent-[var(--theme-primary)]" />
              </label>

              {paymentMethod === 'credit_card' && (
                <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 space-y-2.5 text-slate-900">
                  <div className="flex items-start gap-2 text-[11px] text-blue-950 leading-relaxed">
                    <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>
                      Por segurança, <strong>os dados do seu cartão não são digitados aqui</strong>. Ao confirmar o pedido, você receberá o link do ambiente oficial Asaas para concluir o pagamento.
                    </span>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Parcelamento desejado</label>
                    <select
                      value={installments}
                      onChange={e => setInstallments(parseInt(e.target.value, 10) || 1)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
                    >
                      {[1, 2, 3, 4, 5, 6, 10, 12].map(n => (
                        <option key={n} value={n}>
                          {n}x de {formatBRL(finalTotal / n)} {n === 1 ? '(à vista)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <label
                onClick={() => setPaymentMethod('delivery_card')}
                style={
                  paymentMethod === 'delivery_card'
                    ? {
                        borderColor: 'var(--theme-primary)',
                        backgroundColor: 'color-mix(in srgb, var(--theme-primary) 10%, transparent)'
                      }
                    : { borderColor: 'var(--theme-card-border)' }
                }
                className="p-3 rounded-xl border flex items-center justify-between cursor-pointer transition"
              >
                <div className="flex items-center gap-2.5">
                  <CreditCard className="w-4 h-4 text-[var(--theme-text-primary)]" />
                  <div>
                    <span className="font-bold text-[var(--theme-text-primary)] block">Cartão na Entrega / Retirada</span>
                    <span className="text-[10px] text-[var(--theme-text-secondary)]">Pague na maquininha ao receber</span>
                  </div>
                </div>
                <input type="radio" checked={paymentMethod === 'delivery_card'} readOnly className="accent-[var(--theme-primary)]" />
              </label>

              <label
                onClick={() => setPaymentMethod('delivery_cash')}
                style={
                  paymentMethod === 'delivery_cash'
                    ? {
                        borderColor: 'var(--theme-primary)',
                        backgroundColor: 'color-mix(in srgb, var(--theme-primary) 10%, transparent)'
                      }
                    : { borderColor: 'var(--theme-card-border)' }
                }
                className="p-3 rounded-xl border flex items-center justify-between cursor-pointer transition"
              >
                <div className="flex items-center gap-2.5">
                  <span style={{ color: 'var(--theme-primary)' }} className="font-black text-sm">R$</span>
                  <div>
                    <span className="font-bold text-[var(--theme-text-primary)] block">Dinheiro na Entrega</span>
                    <span className="text-[10px] text-[var(--theme-text-secondary)]">Pague em espécie ao receber o pedido</span>
                  </div>
                </div>
                <input type="radio" checked={paymentMethod === 'delivery_cash'} readOnly className="accent-[var(--theme-primary)]" />
              </label>
            </div>
          </div>

          {/* Order Summary & Submit */}
          <div
            style={{ backgroundColor: 'var(--theme-dark-section-bg)' }}
            className="rounded-2xl border border-white/10 p-5 space-y-4 text-white shadow-xl transition-colors"
          >
            <h3 className="font-bold text-base tracking-tight">Resumo do Pedido</h3>

            {/* Coupon Input */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-amber-400" /> Cupom de desconto
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={32}
                  value={couponInput}
                  onChange={e => setCouponInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                  placeholder="EX: BEMVINDO10"
                  className="flex-1 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold tracking-wide text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
                />
                {appliedCoupon ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponInput('');
                      setCouponFeedback(null);
                    }}
                    className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold text-white cursor-pointer inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" /> Remover
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={couponLoading || !couponInput.trim()}
                    onClick={handleApplyCoupon}
                    className="px-3.5 py-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {couponLoading ? '...' : 'Aplicar'}
                  </button>
                )}
              </div>
              {couponFeedback && (
                <p className={`text-[11px] font-semibold ${couponFeedback.type === 'success' ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {couponFeedback.text}
                </p>
              )}
            </div>

            <div className="space-y-2 text-xs text-slate-300">
              <div className="flex justify-between">
                <span>Subtotal dos produtos</span>
                <span className="font-bold text-white tabular-nums">{formatBRL(totalProductsAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxas de entrega somadas</span>
                <span className="font-bold text-white tabular-nums">
                  {deliveryType === 'pickup' ? 'R$ 0,00 (Retirada)' : formatBRL(effectiveDeliveryTotal)}
                </span>
              </div>
              {effectiveDiscount > 0 && (
                <div className="flex justify-between text-emerald-300">
                  <span>Desconto ({appliedCoupon?.code})</span>
                  <span className="font-bold tabular-nums">-{formatBRL(effectiveDiscount)}</span>
                </div>
              )}
              <div className="pt-3 border-t border-white/10 flex justify-between items-baseline">
                <span className="text-sm font-bold text-white">Total calculado no servidor:</span>
                <span style={{ color: 'var(--theme-accent)' }} className="text-xl font-black tabular-nums">{formatBRL(finalTotal)}</span>
              </div>
            </div>

            {deliveryDeadlineText && (
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-[11px] text-slate-300 flex items-start gap-2">
                <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span><strong>Prazo estimado:</strong> {deliveryDeadlineText}</span>
              </div>
            )}

            {user ? (
              <button
                type="submit"
                disabled={isSubmitting}
                style={{
                  backgroundColor: 'var(--theme-accent)',
                  color: 'var(--theme-accent-text)'
                }}
                className="w-full py-3.5 rounded-xl hover:brightness-110 font-black text-sm tracking-wide shadow-lg transition active:scale-95 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Gerando Pedido...' : 'Confirmar e Fechar Pedido'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                style={{
                  backgroundColor: 'var(--theme-accent)',
                  color: 'var(--theme-accent-text)'
                }}
                className="w-full py-3.5 rounded-xl hover:brightness-110 font-black text-sm tracking-wide shadow-lg transition active:scale-95 cursor-pointer"
              >
                Entrar ou Criar Conta para Finalizar
              </button>
            )}

            <div className="space-y-1 text-[10px] text-slate-400 text-center">
              <div className="flex items-center justify-center gap-1.5">
                <ShieldCheck style={{ color: 'var(--theme-primary)' }} className="w-3.5 h-3.5" />
                <span>Valores validados pelo servidor — proteção contra adulteração</span>
              </div>
              {cancellationPolicyText && <p>{cancellationPolicyText}</p>}
              <p className="text-slate-300 pt-1">
                Seu pedido fica sempre salvo na sua conta em <strong>Meus Pedidos</strong> para acompanhar de qualquer celular.
              </p>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

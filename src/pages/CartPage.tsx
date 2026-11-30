// Shop Carajás - Multi-Store Shopping Cart & Checkout Page
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle,
  CreditCard,
  MapPin,
  Minus,
  Plus,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Truck
} from 'lucide-react';
import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { apiRequest, CANAA_NEIGHBORHOODS, formatBRL } from '../services/api';
import { FreeShippingProgressBar } from '../components/FreeShippingProgressBar';

interface CartPageProps {
  onNavigate: (view: string, param?: string) => void;
}

export const CartPage: React.FC<CartPageProps> = ({ onNavigate }) => {
  const { user, openAuthModal } = useAuth();
  const { items, groups, totalItemCount, totalProductsAmount, totalDeliveryAmount, grandTotal, updateQuantity, removeItem, clearCart } = useCart();

  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>('delivery');
  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'delivery_cash' | 'delivery_card' | 'credit_card'>('pix');

  // Customer info
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [customerCpfCnpj, setCustomerCpfCnpj] = useState('');

  // Shipping address
  const [street, setStreet] = useState('');
  const [number, setNumber] = useState('');
  const [neighborhood, setNeighborhood] = useState('Centro');
  const [zipCode, setZipCode] = useState('68537-000');
  const [complement, setComplement] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

  // Online Credit Card fields (when paymentMethod === 'credit_card')
  const [cardHolderName, setCardHolderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiryMonth, setCardExpiryMonth] = useState('');
  const [cardExpiryYear, setCardExpiryYear] = useState('');
  const [cardCcv, setCardCcv] = useState('');
  const [installments, setInstallments] = useState(1);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync user info if user logs in
  React.useEffect(() => {
    if (user) {
      if (!customerName) setCustomerName(user.name);
      if (!customerEmail) setCustomerEmail(user.email);
      if (!customerPhone && user.phone) setCustomerPhone(user.phone);
    }
  }, [user]);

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
  const finalTotal = totalProductsAmount + effectiveDeliveryTotal;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!customerName || !customerEmail || !customerPhone) {
      setError('Por favor preencha nome, e-mail e telefone para contato.');
      return;
    }

    if (deliveryType === 'delivery' && (!street || !neighborhood)) {
      setError('Por favor preencha o endereço completo com rua e bairro em Canaã dos Carajás.');
      return;
    }

    const cpfDigits = customerCpfCnpj.replace(/\D/g, '');
    if (paymentMethod === 'credit_card') {
      if (cpfDigits.length !== 11 && cpfDigits.length !== 14) {
        setError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para pagamento com cartão online.');
        return;
      }
      if (!cardHolderName.trim() || cardNumber.replace(/\D/g, '').length < 13 || !cardExpiryMonth || !cardExpiryYear || cardCcv.length < 3) {
        setError('Preencha corretamente todos os dados do cartão de crédito.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const payload = {
        customer_name: customerName,
        customer_email: customerEmail,
        customer_phone: customerPhone,
        customer_cpf_cnpj: cpfDigits || undefined,
        delivery_type: deliveryType,
        shipping_address: deliveryType === 'delivery' ? {
          street,
          number: number || 'S/N',
          neighborhood,
          zip_code: zipCode.replace(/\D/g, '') || '68537000',
          complement,
          reference_point: reference,
          city: 'Canaã dos Carajás',
          state: 'PA'
        } : null,
        payment_method: paymentMethod,
        credit_card: paymentMethod === 'credit_card' ? {
          holderName: cardHolderName.trim(),
          number: cardNumber.replace(/\D/g, ''),
          expiryMonth: cardExpiryMonth.padStart(2, '0'),
          expiryYear: cardExpiryYear.length === 2 ? `20${cardExpiryYear}` : cardExpiryYear,
          ccv: cardCcv.trim()
        } : undefined,
        installments: paymentMethod === 'credit_card' ? installments : 1,
        items: items.map(it => ({
          product_id: it.product_id,
          quantity: it.quantity,
          selected_variation: it.selected_variation
        })),
        notes
      };

      const res = await apiRequest<{ success: boolean; orderCode: string; orderId: string; accessToken?: string }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      if (res.accessToken) {
        try {
          sessionStorage.setItem(`order_token_${res.orderCode}`, res.accessToken);
        } catch {}
      }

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
            <strong>Aviso de Multi-Lojas:</strong> Seu carrinho contém itens de {groups.length} lojas diferentes. Cada loja receberá seu subpedido separadamente para preparação e entrega.
          </p>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleCheckout} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Cart items grouped by store + Delivery details */}
        <div className="lg:col-span-7 space-y-6">
          {/* Store Groups */}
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
                {/* Store header */}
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

                {/* Free Shipping Motivator Progress Bar */}
                {deliveryType === 'delivery' && (
                  <FreeShippingProgressBar
                    subtotal={group.subtotal}
                    freeDeliveryMinimum={group.free_delivery_minimum || 150.00}
                    storeName={group.store_name}
                  />
                )}

                {/* Items in this store */}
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

                      {/* Quantity selector */}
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
                <span className="text-[11px] font-normal text-slate-500">Motoboy ou entrega própria em Canaã</span>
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

            {/* Address fields if delivery */}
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
                      placeholder="Próximo à padaria, igreja, praça, etc."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Customer Info, Payment method & Order summary */}
        <div className="lg:col-span-5 space-y-6">
          {/* Customer identification */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 shadow-xs text-xs">
            <h3 className="font-bold text-sm text-slate-900">Dados do Comprador</h3>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nome Completo *</label>
              <input
                type="text"
                required
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                placeholder="Seu nome"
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
                  onChange={e => setCustomerPhone(e.target.value)}
                  placeholder="(94) 99123-4567"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  CPF ou CNPJ {paymentMethod === 'credit_card' ? '*' : '(opcional)'}
                </label>
                <input
                  type="text"
                  required={paymentMethod === 'credit_card'}
                  value={customerCpfCnpj}
                  onChange={e => setCustomerCpfCnpj(e.target.value)}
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
                placeholder="email@exemplo.com"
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
                    <span className="font-bold text-[var(--theme-text-primary)] block">Cartão de Crédito Online (até 12x)</span>
                    <span className="text-[10px] text-[var(--theme-text-secondary)]">Aprovação online segura via Asaas com split automático</span>
                  </div>
                </div>
                <input type="radio" checked={paymentMethod === 'credit_card'} readOnly className="accent-[var(--theme-primary)]" />
              </label>

              {paymentMethod === 'credit_card' && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-slate-900">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Nome impresso no cartão *</label>
                    <input
                      type="text"
                      required
                      value={cardHolderName}
                      onChange={e => setCardHolderName(e.target.value)}
                      placeholder="NOME COMO NO CARTÃO"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Número do Cartão *</label>
                    <input
                      type="text"
                      required
                      maxLength={19}
                      value={cardNumber}
                      onChange={e => setCardNumber(e.target.value)}
                      placeholder="0000 0000 0000 0000"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Mês *</label>
                      <input
                        type="text"
                        required
                        maxLength={2}
                        value={cardExpiryMonth}
                        onChange={e => setCardExpiryMonth(e.target.value.replace(/\D/g, ''))}
                        placeholder="MM"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Ano *</label>
                      <input
                        type="text"
                        required
                        maxLength={4}
                        value={cardExpiryYear}
                        onChange={e => setCardExpiryYear(e.target.value.replace(/\D/g, ''))}
                        placeholder="AAAA"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">CVV *</label>
                      <input
                        type="password"
                        required
                        maxLength={4}
                        value={cardCcv}
                        onChange={e => setCardCcv(e.target.value.replace(/\D/g, ''))}
                        placeholder="123"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Parcelamento</label>
                    <select
                      value={installments}
                      onChange={e => setInstallments(parseInt(e.target.value) || 1)}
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
                    <span className="text-[10px] text-[var(--theme-text-secondary)]">Pague na maquininha do entregador ou balcão</span>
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
            <div className="space-y-2 text-xs text-slate-300">
              <div className="flex justify-between">
                <span>Subtotal dos produtos</span>
                <span className="font-bold text-white">{formatBRL(totalProductsAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxas de entrega somadas</span>
                <span className="font-bold text-white">
                  {deliveryType === 'pickup' ? 'R$ 0,00 (Retirada)' : formatBRL(effectiveDeliveryTotal)}
                </span>
              </div>
              <div className="pt-3 border-t border-white/10 flex justify-between items-baseline">
                <span className="text-sm font-bold text-white">Total a pagar:</span>
                <span style={{ color: 'var(--theme-accent)' }} className="text-xl font-black">{formatBRL(finalTotal)}</span>
              </div>
            </div>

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

            <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-400">
              <ShieldCheck style={{ color: 'var(--theme-primary)' }} className="w-3.5 h-3.5" />
              <span>Compra 100% segura pelo Shop da Cidade — Canaã dos Carajás</span>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

// Shop da Cidade - Partner Subscription Plans & PIX Upgrade Component
import { Check, CheckCircle2, Copy, Crown, QrCode, ShieldCheck, Sparkles, X } from 'lucide-react';
import QRCode from 'qrcode';
import React, { useEffect, useState } from 'react';
import { apiRequest, formatBRL, formatDateBR } from '../services/api';

interface PlanItem {
  id: string;
  name: string;
  target_audience: 'lojista' | 'prestador';
  price: number;
  billing_period: string;
  product_limit: number;
  highlight_included: number;
  commission_discount_percent: number;
  description?: string;
  features_json?: string;
}

interface SubscriptionPlansPanelProps {
  onPlanActivated?: () => void;
}

export const SubscriptionPlansPanel: React.FC<SubscriptionPlansPanelProps> = ({ onPlanActivated }) => {
  const [data, setData] = useState<{
    audience: 'lojista' | 'prestador';
    currentPlan: PlanItem | null;
    activeSubscription: any | null;
    activeProductCount: number;
    baseCommission: number;
    effectiveCommission: number;
    plans: PlanItem[];
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [subscribingPlanId, setSubscribingPlanId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Pending PIX Checkout Modal State
  const [pendingPix, setPendingPix] = useState<{
    subscriptionId: string;
    plan: PlanItem;
    amount: number;
    pixCode: string;
    pixQrBase64?: string;
    gateway: string;
  } | null>(null);
  const [qrImageSrc, setQrImageSrc] = useState('');
  const [copiedPix, setCopiedPix] = useState(false);
  const [activatedSuccess, setActivatedSuccess] = useState<string | null>(null);

  const loadSubscriptionInfo = async () => {
    setIsLoading(true);
    try {
      const res = await apiRequest<any>('/api/subscriptions/my');
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível carregar os planos.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadSubscriptionInfo();
  }, []);

  // Render QR code when pendingPix opens
  useEffect(() => {
    if (!pendingPix) {
      setQrImageSrc('');
      return;
    }
    if (pendingPix.pixQrBase64) {
      const val = pendingPix.pixQrBase64.trim();
      setQrImageSrc(val.startsWith('data:') || val.startsWith('http') ? val : `data:image/png;base64,${val}`);
      return;
    }
    if (pendingPix.pixCode) {
      QRCode.toDataURL(pendingPix.pixCode, { width: 220, margin: 1 })
        .then(url => setQrImageSrc(url))
        .catch(() => setQrImageSrc(''));
    }
  }, [pendingPix]);

  // Auto-poll pending subscription payment
  useEffect(() => {
    if (!pendingPix) return;
    const interval = setInterval(async () => {
      try {
        const res = await apiRequest<{ status: string }>(`/api/subscriptions/${pendingPix.subscriptionId}/status`);
        if (res.status === 'active') {
          setPendingPix(null);
          setActivatedSuccess(`Plano "${pendingPix.plan.name}" ativado com sucesso!`);
          await loadSubscriptionInfo();
          onPlanActivated?.();
        }
      } catch {}
    }, 4000);
    return () => clearInterval(interval);
  }, [pendingPix]);

  const handleSelectPlan = async (plan: PlanItem) => {
    setError(null);
    setActivatedSuccess(null);
    setSubscribingPlanId(plan.id);
    try {
      const res = await apiRequest<any>('/api/subscriptions/subscribe', {
        method: 'POST',
        body: JSON.stringify({ planId: plan.id })
      });

      if (res.activatedImmediately) {
        setActivatedSuccess(`Plano "${plan.name}" ativado!`);
        await loadSubscriptionInfo();
        onPlanActivated?.();
      } else {
        setPendingPix({
          subscriptionId: res.subscriptionId,
          plan: res.plan || plan,
          amount: res.amount,
          pixCode: res.pixCode,
          pixQrBase64: res.pixQrBase64,
          gateway: res.gateway
        });
      }
    } catch (err: any) {
      setError(err?.message || 'Erro ao iniciar assinatura do plano.');
    } finally {
      setSubscribingPlanId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="py-12 flex justify-center">
        <div className="w-7 h-7 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-6 bg-white rounded-2xl border border-slate-200 text-xs text-rose-600 font-semibold">
        {error || 'Nenhum plano disponível.'}
      </div>
    );
  }

  const currentPlan = data.currentPlan;
  const maxProducts = Number(currentPlan?.product_limit || 25);
  const usagePercent = Math.min(100, Math.round((data.activeProductCount / Math.max(1, maxProducts)) * 100));

  return (
    <div className="space-y-6">
      {activatedSuccess && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{activatedSuccess}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
          {error}
        </div>
      )}

      {/* Current Plan Summary Card */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase tracking-wider">
            <Crown className="w-3.5 h-3.5" />
            Plano Atual
          </div>
          <h3 className="text-xl font-black text-slate-900">{currentPlan?.name || 'Plano Inicial'}</h3>
          <p className="text-xs text-slate-500">
            {data.audience === 'lojista'
              ? `Comissão efetiva da plataforma nas suas vendas: ${data.effectiveCommission}% (base ${data.baseCommission}%${currentPlan?.commission_discount_percent ? ` - ${currentPlan.commission_discount_percent}% de desconto do plano` : ''}).`
              : currentPlan?.highlight_included
              ? 'Seu perfil possui selo VIP e prioridade nos resultados de busca.'
              : 'Plano gratuito ativo. Faça upgrade para aparecer em destaque no topo das categorias.'}
          </p>
          {data.activeSubscription?.expires_at && Number(currentPlan?.price || 0) > 0 && (
            <p className="text-[11px] font-semibold text-emerald-700">
              Assinatura válida até {formatDateBR(data.activeSubscription.expires_at)}
            </p>
          )}
        </div>

        {data.audience === 'lojista' && (
          <div className="w-full md:w-72 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <div className="flex justify-between font-bold text-slate-800">
              <span>Uso do Catálogo</span>
              <span>{data.activeProductCount} / {maxProducts} produtos</span>
            </div>
            <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  usagePercent >= 90 ? 'bg-rose-500' : usagePercent >= 70 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${usagePercent}%` }}
              />
            </div>
            <span className="text-[10px] text-slate-500 block">
              {usagePercent >= 100
                ? 'Limite atingido — faça upgrade abaixo para adicionar novos produtos.'
                : `Você ainda pode cadastrar ${Math.max(0, maxProducts - data.activeProductCount)} produto(s) ativos.`}
            </span>
          </div>
        )}
      </div>

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {data.plans.map(plan => {
          const isCurrent = currentPlan?.id === plan.id;
          let features: string[] = [];
          try {
            features = plan.features_json ? JSON.parse(plan.features_json) : [];
          } catch {}

          return (
            <div
              key={plan.id}
              className={`rounded-3xl border p-6 flex flex-col justify-between gap-5 transition ${
                plan.highlight_included
                  ? 'bg-slate-900 text-white border-slate-800 shadow-xl'
                  : 'bg-white text-slate-900 border-slate-200 shadow-xs'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm font-black ${plan.highlight_included ? 'text-white' : 'text-slate-900'}`}>
                    {plan.name}
                  </span>
                  {plan.highlight_included ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> Recomendado
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold uppercase">
                      Básico
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-1">
                  <span className={`text-3xl font-black ${plan.highlight_included ? 'text-amber-400' : 'text-slate-900'}`}>
                    {Number(plan.price) === 0 ? 'Grátis' : formatBRL(Number(plan.price))}
                  </span>
                  {Number(plan.price) > 0 && (
                    <span className={`text-xs ${plan.highlight_included ? 'text-slate-400' : 'text-slate-500'}`}>/mês</span>
                  )}
                </div>

                {plan.description && (
                  <p className={`text-xs ${plan.highlight_included ? 'text-slate-300' : 'text-slate-500'}`}>
                    {plan.description}
                  </p>
                )}

                <ul className="space-y-2 pt-2 text-xs">
                  {features.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${plan.highlight_included ? 'text-emerald-400' : 'text-emerald-600'}`} />
                      <span className={plan.highlight_included ? 'text-slate-200' : 'text-slate-700'}>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || subscribingPlanId === plan.id}
                onClick={() => handleSelectPlan(plan)}
                className={`w-full py-3 rounded-xl font-black text-xs transition cursor-pointer disabled:opacity-60 disabled:cursor-default ${
                  isCurrent
                    ? plan.highlight_included
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                    : plan.highlight_included
                    ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-lg'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {isCurrent
                  ? 'Plano Ativo Atualmente'
                  : subscribingPlanId === plan.id
                  ? 'Gerando Cobrança PIX...'
                  : Number(plan.price) > 0
                  ? 'Assinar via PIX (Ativação Imediata)'
                  : 'Mudar para Plano Gratuito'}
              </button>
            </div>
          );
        })}
      </div>

      {/* PIX Payment Modal for Paid Plan Upgrade */}
      {pendingPix && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-6 text-white space-y-4 relative shadow-2xl">
            <button
              onClick={() => setPendingPix(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5">
              <QrCode className="w-5 h-5 text-emerald-400" />
              <div>
                <h4 className="font-black text-sm">Pagar Assinatura via PIX</h4>
                <p className="text-[11px] text-slate-400">{pendingPix.plan.name} • {formatBRL(pendingPix.amount)}</p>
              </div>
            </div>

            {qrImageSrc && (
              <div className="flex justify-center">
                <div className="p-3 bg-white rounded-2xl">
                  <img src={qrImageSrc} alt="QR Code Assinatura PIX" className="w-44 h-44 object-contain" />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-[11px] font-bold text-slate-300 block">PIX Copia e Cola:</label>
              <textarea
                readOnly
                rows={3}
                value={pendingPix.pixCode}
                className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl font-mono text-[10px] text-emerald-300 select-all"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(pendingPix.pixCode);
                  setCopiedPix(true);
                  setTimeout(() => setCopiedPix(false), 2500);
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                {copiedPix ? 'Código Copiado!' : 'Copiar Código PIX'}
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-slate-300 bg-slate-950/70 p-3 rounded-xl border border-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Aguardando confirmação automática do pagamento. Esta janela atualizará sozinha assim que o PIX for compensado.</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

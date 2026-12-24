// Shop da Cidade - Reusable Coupons Manager (Merchant & Admin)
import { Plus, Power, Tag, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatBRL, formatDateBR } from '../services/api';

interface StoreOption {
  id: string;
  name: string;
}

interface CouponsManagerProps {
  mode: 'merchant' | 'admin';
  stores?: StoreOption[];
}

export const CouponsManager: React.FC<CouponsManagerProps> = ({ mode, stores = [] }) => {
  const basePath = mode === 'admin' ? '/api/admin/coupons' : '/api/merchant/coupons';

  const [coupons, setCoupons] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed' | 'free_shipping'>('percent');
  const [discountValue, setDiscountValue] = useState('10');
  const [minOrderAmount, setMinOrderAmount] = useState('');
  const [maxDiscountAmount, setMaxDiscountAmount] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [firstPurchaseOnly, setFirstPurchaseOnly] = useState(false);
  const [expiresAt, setExpiresAt] = useState('');
  const [storeId, setStoreId] = useState('');
  const [creating, setCreating] = useState(false);

  const loadCoupons = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ coupons: any[] }>(basePath);
      setCoupons(res.coupons || []);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao carregar cupons.' });
    } finally {
      setLoading(false);
    }
  }, [basePath]);

  useEffect(() => {
    loadCoupons();
  }, [loadCoupons]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    try {
      await apiRequest(basePath, {
        method: 'POST',
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          description: description.trim(),
          discount_type: discountType,
          discount_value: discountType === 'free_shipping' ? 0 : Number(discountValue),
          min_order_amount: minOrderAmount ? Number(minOrderAmount) : 0,
          max_discount_amount: maxDiscountAmount ? Number(maxDiscountAmount) : null,
          usage_limit: usageLimit ? parseInt(usageLimit, 10) : null,
          first_purchase_only: firstPurchaseOnly,
          expires_at: expiresAt ? `${expiresAt}T23:59:59Z` : null,
          store_id: mode === 'admin' ? storeId || null : undefined
        })
      });
      setCode('');
      setDescription('');
      setDiscountValue('10');
      setMinOrderAmount('');
      setMaxDiscountAmount('');
      setUsageLimit('');
      setFirstPurchaseOnly(false);
      setExpiresAt('');
      setStoreId('');
      setFeedback({ type: 'success', text: 'Cupom criado e pronto para uso!' });
      await loadCoupons();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Não foi possível criar o cupom.' });
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (coupon: any) => {
    setFeedback(null);
    try {
      await apiRequest(`${basePath}/${coupon.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !coupon.is_active })
      });
      setCoupons(prev => prev.map(c => (c.id === coupon.id ? { ...c, is_active: coupon.is_active ? 0 : 1 } : c)));
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao atualizar cupom.' });
    }
  };

  const handleDelete = async (id: string) => {
    setFeedback(null);
    try {
      await apiRequest(`${basePath}/${id}`, { method: 'DELETE' });
      setCoupons(prev => prev.filter(c => c.id !== id));
      setConfirmDeleteId(null);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao excluir cupom.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Tag className="w-5 h-5 text-emerald-700" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {mode === 'admin' ? 'Criar Cupom ou Campanha da Cidade' : 'Criar Cupom da Loja'}
            </h2>
            <p className="text-xs text-slate-500">
              O desconto é sempre validado e recalculado automaticamente no servidor durante o checkout.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Código *</label>
            <input
              required
              type="text"
              maxLength={32}
              value={code}
              onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
              placeholder="EX: BEMVINDO10"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-bold tracking-wide focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Tipo de benefício</label>
            <select
              value={discountType}
              onChange={e => setDiscountType(e.target.value as any)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white focus:outline-none focus:border-emerald-600"
            >
              <option value="percent">Percentual (%)</option>
              <option value="fixed">Valor fixo (R$)</option>
              <option value="free_shipping">Frete grátis</option>
            </select>
          </div>

          {discountType !== 'free_shipping' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                {discountType === 'percent' ? 'Desconto (%) *' : 'Desconto (R$) *'}
              </label>
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                max={discountType === 'percent' ? '90' : undefined}
                value={discountValue}
                onChange={e => setDiscountValue(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs tabular-nums focus:outline-none focus:border-emerald-600"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Pedido mínimo (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={minOrderAmount}
              onChange={e => setMinOrderAmount(e.target.value)}
              placeholder="0,00"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs tabular-nums focus:outline-none focus:border-emerald-600"
            />
          </div>

          {discountType === 'percent' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Teto do desconto (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={maxDiscountAmount}
                onChange={e => setMaxDiscountAmount(e.target.value)}
                placeholder="Sem limite"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs tabular-nums focus:outline-none focus:border-emerald-600"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Limite de usos</label>
            <input
              type="number"
              min="1"
              value={usageLimit}
              onChange={e => setUsageLimit(e.target.value)}
              placeholder="Ilimitado"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs tabular-nums focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Validade</label>
            <input
              type="date"
              value={expiresAt}
              onChange={e => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-600"
            />
          </div>

          {mode === 'admin' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Escopo da loja</label>
              <select
                value={storeId}
                onChange={e => setStoreId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white focus:outline-none focus:border-emerald-600"
              >
                <option value="">Todas as lojas (campanha global)</option>
                {stores.map(st => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Descrição curta</label>
            <input
              type="text"
              maxLength={180}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Ex: 10% off na semana de aniversário de Canaã"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="flex items-end">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer pb-2">
              <input
                type="checkbox"
                checked={firstPurchaseOnly}
                onChange={e => setFirstPurchaseOnly(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              Somente 1ª compra
            </label>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={creating}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {creating ? 'Criando...' : 'Criar Cupom'}
            </button>
          </div>
        </form>

        {feedback && (
          <p className={`text-xs font-semibold ${feedback.type === 'success' ? 'text-emerald-700' : 'text-rose-600'}`}>
            {feedback.text}
          </p>
        )}
      </div>

      {/* Coupons List */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Cupons cadastrados ({coupons.length})</h3>
        </div>

        {loading ? (
          <p className="p-8 text-center text-xs text-slate-500">Carregando cupons...</p>
        ) : coupons.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">
            Nenhum cupom criado ainda. Crie o primeiro acima para atrair mais clientes!
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-3 font-bold">Código</th>
                  <th className="px-4 py-3 font-bold">Benefício</th>
                  {mode === 'admin' && <th className="px-4 py-3 font-bold">Loja</th>}
                  <th className="px-4 py-3 font-bold">Usos</th>
                  <th className="px-4 py-3 font-bold">Validade</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                  <th className="px-4 py-3 font-bold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {coupons.map(c => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-extrabold text-slate-900 tracking-wide">{c.code}</p>
                      {c.description && <p className="text-[11px] text-slate-500 truncate max-w-[200px]">{c.description}</p>}
                      {Boolean(c.first_purchase_only) && (
                        <span className="text-[10px] font-semibold text-amber-700">1ª compra</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800 tabular-nums">
                      {c.discount_type === 'free_shipping'
                        ? 'Frete grátis'
                        : c.discount_type === 'fixed'
                        ? `${formatBRL(Number(c.discount_value))} off`
                        : `${Number(c.discount_value)}% off`}
                      {Number(c.min_order_amount || 0) > 0 && (
                        <span className="block text-[10px] font-normal text-slate-500">
                          Mín. {formatBRL(Number(c.min_order_amount))}
                        </span>
                      )}
                    </td>
                    {mode === 'admin' && (
                      <td className="px-4 py-3 text-slate-600">{c.store_name || 'Global (todas)'}</td>
                    )}
                    <td className="px-4 py-3 tabular-nums text-slate-700">
                      {Number(c.used_count || 0)}
                      {c.usage_limit ? ` / ${c.usage_limit}` : ' / ∞'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {c.expires_at ? formatDateBR(c.expires_at) : 'Sem prazo'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-[11px] font-bold ${
                          c.is_active ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {c.is_active ? 'Ativo' : 'Pausado'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggle(c)}
                          title={c.is_active ? 'Pausar cupom' : 'Reativar cupom'}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === c.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDelete(c.id)}
                              className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Excluir
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-lg border border-slate-200 text-[10px] font-semibold cursor-pointer"
                            >
                              Não
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(c.id)}
                            title="Excluir cupom"
                            className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

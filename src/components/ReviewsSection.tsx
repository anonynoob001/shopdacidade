// Shop da Cidade - Reusable Reviews Section (List, Distribution, & Post Form)
import { CheckCircle2, Star } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatDateBR } from '../services/api';

interface ReviewItem {
  id: string;
  user_name?: string;
  rating: number;
  comment?: string | null;
  is_verified?: number;
  created_at: string;
}

interface ReviewsSectionProps {
  targetType: 'store' | 'product' | 'provider';
  targetId: string;
  targetName: string;
  orderOrServiceId?: string;
  title?: string;
}

export const ReviewsSection: React.FC<ReviewsSectionProps> = ({
  targetType,
  targetId,
  targetName,
  orderOrServiceId,
  title = 'Avaliações de clientes'
}) => {
  const { user, openAuthModal } = useAuth();
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [average, setAverage] = useState(0);
  const [total, setTotal] = useState(0);
  const [distribution, setDistribution] = useState<Record<number, number>>({ 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 });
  const [isLoading, setIsLoading] = useState(true);

  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadReviews = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiRequest<{
        reviews: ReviewItem[];
        average: number;
        total: number;
        distribution: Record<number, number>;
      }>(`/api/reviews?target_type=${targetType}&target_id=${encodeURIComponent(targetId)}`);
      setReviews(res.reviews || []);
      setAverage(Number(res.average || 0));
      setTotal(Number(res.total || 0));
      setDistribution(res.distribution || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 });
    } catch {
      // silent
    } finally {
      setIsLoading(false);
    }
  }, [targetType, targetId]);

  useEffect(() => {
    if (targetId) loadReviews();
  }, [targetId, loadReviews]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      openAuthModal('login');
      return;
    }
    setIsSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          target_type: targetType,
          target_id: targetId,
          order_or_service_id: orderOrServiceId || undefined,
          rating,
          comment: comment.trim()
        })
      });
      setComment('');
      setRating(5);
      setFeedback({ type: 'success', text: 'Avaliação publicada! Obrigado por ajudar outros clientes.' });
      await loadReviews();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Não foi possível enviar a avaliação.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      style={{
        backgroundColor: 'var(--theme-card-bg)',
        borderColor: 'var(--theme-card-border)'
      }}
      className="rounded-2xl border p-5 sm:p-6 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[var(--theme-text-primary)]">{title}</h2>
          <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
            Opiniões reais sobre {targetName}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-3xl font-extrabold text-[var(--theme-text-primary)] tabular-nums">
            {total > 0 ? average.toFixed(1) : '—'}
          </span>
          <div className="space-y-0.5">
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map(s => (
                <Star
                  key={s}
                  className={`w-4 h-4 ${
                    total > 0 && s <= Math.round(average)
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-slate-300'
                  }`}
                />
              ))}
            </div>
            <span className="text-xs text-[var(--theme-text-secondary)] tabular-nums">
              {total} {total === 1 ? 'avaliação' : 'avaliações'}
            </span>
          </div>
        </div>
      </div>

      {/* Rating Breakdown */}
      {total > 0 && (
        <div className="space-y-1.5 max-w-sm">
          {[5, 4, 3, 2, 1].map(star => {
            const count = distribution[star] || 0;
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <div key={star} className="flex items-center gap-2.5 text-xs text-[var(--theme-text-secondary)]">
                <span className="w-7 font-semibold tabular-nums">{star} ★</span>
                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                </div>
                <span className="w-8 text-right tabular-nums">{count}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Submit Review Form */}
      <form
        onSubmit={handleSubmit}
        style={{ borderColor: 'var(--theme-card-border)' }}
        className="pt-5 border-t space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-sm font-bold text-[var(--theme-text-primary)]">
            Deixe sua avaliação
          </span>
          <div className="flex items-center gap-1" role="radiogroup" aria-label="Nota de 1 a 5 estrelas">
            {[1, 2, 3, 4, 5].map(star => (
              <button
                key={star}
                type="button"
                onMouseEnter={() => setHoverRating(star)}
                onMouseLeave={() => setHoverRating(0)}
                onClick={() => setRating(star)}
                aria-label={`${star} estrelas`}
                className="p-0.5 cursor-pointer"
              >
                <Star
                  className={`w-6 h-6 transition ${
                    star <= (hoverRating || rating) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                  }`}
                />
              </button>
            ))}
          </div>
        </div>

        <textarea
          rows={3}
          maxLength={600}
          value={comment}
          onChange={e => setComment(e.target.value)}
          placeholder="Conte como foi o atendimento, a entrega ou a qualidade do produto..."
          style={{
            backgroundColor: 'var(--theme-page-bg)',
            borderColor: 'var(--theme-card-border)',
            color: 'var(--theme-text-primary)'
          }}
          className="w-full px-3.5 py-2.5 border rounded-xl text-xs focus:outline-none focus:border-[var(--theme-primary)]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--theme-text-secondary)]">
            {user ? 'Avaliações de pedidos concluídos recebem selo de compra verificada.' : 'Entre na sua conta para enviar uma avaliação.'}
          </span>
          <button
            type="submit"
            disabled={isSubmitting}
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)'
            }}
            className="px-4 py-2 rounded-xl text-xs font-bold hover:brightness-110 transition cursor-pointer disabled:opacity-50"
          >
            {user ? (isSubmitting ? 'Enviando...' : 'Publicar avaliação') : 'Entrar para avaliar'}
          </button>
        </div>

        {feedback && (
          <p className={`text-xs font-semibold ${feedback.type === 'success' ? 'text-emerald-700' : 'text-rose-600'}`}>
            {feedback.text}
          </p>
        )}
      </form>

      {/* Reviews List */}
      <div style={{ borderColor: 'var(--theme-card-border)' }} className="pt-4 border-t space-y-4">
        {isLoading ? (
          <p className="text-xs text-[var(--theme-text-secondary)]">Carregando avaliações...</p>
        ) : reviews.length === 0 ? (
          <p className="text-xs text-[var(--theme-text-secondary)]">
            Ainda não há avaliações publicadas. Seja o primeiro a avaliar!
          </p>
        ) : (
          reviews.map(rev => (
            <div key={rev.id} className="space-y-1 pb-4 border-b border-[var(--theme-card-border)] last:border-b-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-[var(--theme-text-primary)]">{rev.user_name || 'Cliente'}</span>
                  {Boolean(rev.is_verified) && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Compra verificada
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-[var(--theme-text-secondary)]">
                  {formatDateBR(rev.created_at)}
                </span>
              </div>
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map(s => (
                  <Star
                    key={s}
                    className={`w-3.5 h-3.5 ${s <= rev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`}
                  />
                ))}
              </div>
              {rev.comment && (
                <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed pt-0.5">{rev.comment}</p>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
};

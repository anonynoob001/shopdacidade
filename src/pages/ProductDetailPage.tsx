// Shop da Cidade - Dedicated Product Detail Page (/produto/:slug)
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Share2,
  ShoppingBag,
  Star,
  Store,
  Truck
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { FavoriteButton } from '../components/FavoriteButton';
import { ReviewsSection } from '../components/ReviewsSection';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { apiRequest, formatBRL } from '../services/api';
import { getStoreStatus } from '../utils/storeSchedule';

interface ProductDetailPageProps {
  productSlug: string;
  onNavigate: (view: string, param?: string) => void;
}

const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&q=80';

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({ productSlug, onNavigate }) => {
  const { user, openAuthModal } = useAuth();
  const { addItem } = useCart();

  const [product, setProduct] = useState<any | null>(null);
  const [related, setRelated] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeImage, setActiveImage] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [selectedVariation, setSelectedVariation] = useState<string>('');
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);
    setQuantity(1);
    setSelectedVariation('');

    apiRequest<{ product: any; related: any[] }>(`/api/products/${encodeURIComponent(productSlug)}`)
      .then(res => {
        if (!active) return;
        setProduct(res.product || null);
        setRelated(res.related || []);
        setActiveImage(res.product?.image_url || FALLBACK_IMAGE);
        if (res.product?.variations_json) {
          try {
            const parsed = JSON.parse(res.product.variations_json);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const first = typeof parsed[0] === 'string' ? parsed[0] : parsed[0]?.label || parsed[0]?.name || '';
              if (first) setSelectedVariation(String(first));
            }
          } catch {
            // ignore invalid variations JSON
          }
        }
      })
      .catch(err => {
        if (!active) return;
        setError(err?.message || 'Produto não encontrado.');
        setProduct(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [productSlug]);

  const galleryImages = useMemo(() => {
    if (!product) return [];
    const list: string[] = [];
    if (product.image_url) list.push(product.image_url);
    if (product.additional_images_json) {
      try {
        const extra = JSON.parse(product.additional_images_json);
        if (Array.isArray(extra)) {
          for (const url of extra) {
            if (typeof url === 'string' && url.trim() && !list.includes(url.trim())) {
              list.push(url.trim());
            }
          }
        }
      } catch {
        // ignore
      }
    }
    return list.length > 0 ? list : [FALLBACK_IMAGE];
  }, [product]);

  const variations = useMemo(() => {
    if (!product?.variations_json) return [];
    try {
      const parsed = JSON.parse(product.variations_json);
      if (Array.isArray(parsed)) {
        return parsed
          .map(item => (typeof item === 'string' ? item : item?.label || item?.name || ''))
          .filter(Boolean);
      }
    } catch {
      // ignore
    }
    return [];
  }, [product]);

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
          <div className="lg:col-span-6 aspect-square rounded-2xl bg-slate-200/70" />
          <div className="lg:col-span-6 space-y-4">
            <div className="h-4 w-32 bg-slate-200/70 rounded" />
            <div className="h-8 w-3/4 bg-slate-200/70 rounded" />
            <div className="h-10 w-40 bg-slate-200/70 rounded" />
            <div className="h-24 w-full bg-slate-200/70 rounded-xl" />
            <div className="h-12 w-full bg-slate-200/70 rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <ShoppingBag className="w-12 h-12 mx-auto opacity-30" />
        <h1 className="text-xl font-bold text-[var(--theme-text-primary)]">Produto não encontrado</h1>
        <p className="text-sm text-[var(--theme-text-secondary)]">
          {error || 'Este item pode ter sido pausado ou removido pela loja.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigate('products')}
          style={{
            backgroundColor: 'var(--theme-primary)',
            color: 'var(--theme-primary-text)'
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer hover:brightness-110 transition"
        >
          <ArrowLeft className="w-4 h-4" /> Voltar para Produtos
        </button>
      </div>
    );
  }

  const hasPromo = Boolean(product.promotional_price && Number(product.promotional_price) > 0 && Number(product.promotional_price) < Number(product.price));
  const unitPrice = hasPromo ? Number(product.promotional_price) : Number(product.price);
  const discountPct = hasPromo
    ? Math.round(((Number(product.price) - Number(product.promotional_price)) / Number(product.price)) * 100)
    : 0;
  const maxStock = Math.max(1, Number(product.stock_quantity || 1));
  const outOfStock = Number(product.stock_quantity ?? 1) <= 0;

  const storeStatus = getStoreStatus({
    is_open: product.store_is_open,
    opening_hours_json: product.store_opening_hours_json
  } as any);

  const handleAddToCart = (goToCart = false) => {
    if (outOfStock) return;
    addItem(
      {
        id: product.id,
        name: product.name,
        image_url: product.image_url || FALLBACK_IMAGE,
        price: Number(product.price),
        promotional_price: hasPromo ? Number(product.promotional_price) : undefined,
        store_id: product.store_id,
        store_name: product.store_name,
        delivery_fee_base: Number(product.delivery_fee_base || 7),
        free_delivery_minimum: product.free_delivery_minimum ? Number(product.free_delivery_minimum) : undefined
      },
      quantity,
      selectedVariation || undefined
    );
    if (goToCart) {
      onNavigate('cart');
      return;
    }
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 1800);
  };

  const productShareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/produto/${product.slug || product.id}` : '';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(productShareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Olha esse produto em Canaã dos Carajás: ${product.name} por ${formatBRL(unitPrice)} — ${productShareUrl}`
  )}`;

  const storeWhatsappDigits = product.store_whatsapp ? String(product.store_whatsapp).replace(/\D/g, '') : '';
  const storeWhatsappUrl = storeWhatsappDigits
    ? `https://wa.me/${storeWhatsappDigits.startsWith('55') ? storeWhatsappDigits : `55${storeWhatsappDigits}`}?text=${encodeURIComponent(
        `Olá ${product.store_name}! Vi o produto "${product.name}" no Shop da Cidade e gostaria de tirar uma dúvida.`
      )}`
    : '';

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 sm:py-8 space-y-10">
      {/* Breadcrumb */}
      <nav aria-label="Navegação estrutural" className="flex flex-wrap items-center gap-2 text-xs text-[var(--theme-text-secondary)]">
        <button type="button" onClick={() => onNavigate('home')} className="hover:underline cursor-pointer">
          Início
        </button>
        <span>/</span>
        <button type="button" onClick={() => onNavigate('products')} className="hover:underline cursor-pointer">
          Produtos
        </button>
        {product.category_name && (
          <>
            <span>/</span>
            <button
              type="button"
              onClick={() => onNavigate('products', product.category_name)}
              className="hover:underline cursor-pointer"
            >
              {product.category_name}
            </button>
          </>
        )}
        <span>/</span>
        <span className="font-semibold text-[var(--theme-text-primary)] truncate max-w-[220px]">{product.name}</span>
      </nav>

      {/* Main PDP Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Sticky Gallery */}
        <div className="lg:col-span-6 lg:sticky lg:top-24 space-y-3">
          <div
            style={{
              backgroundColor: 'var(--theme-card-bg)',
              borderColor: 'var(--theme-card-border)'
            }}
            className="relative aspect-square rounded-2xl border overflow-hidden flex items-center justify-center"
          >
            <img
              src={activeImage || FALLBACK_IMAGE}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={e => {
                (e.currentTarget as HTMLImageElement).src = FALLBACK_IMAGE;
              }}
              className="w-full h-full object-cover"
            />
            {discountPct > 0 && (
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold tabular-nums">
                -{discountPct}%
              </span>
            )}
            <div className="absolute top-3 right-3">
              <FavoriteButton targetType="product" targetId={product.id} size="md" />
            </div>
          </div>

          {galleryImages.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {galleryImages.map((imgUrl, idx) => (
                <button
                  key={imgUrl + idx}
                  type="button"
                  onClick={() => setActiveImage(imgUrl)}
                  style={{
                    borderColor: activeImage === imgUrl ? 'var(--theme-primary)' : 'var(--theme-card-border)'
                  }}
                  className={`w-16 h-16 rounded-xl border-2 overflow-hidden shrink-0 cursor-pointer transition ${
                    activeImage === imgUrl ? 'opacity-100' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={imgUrl}
                    alt={`${product.name} foto ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    onError={e => {
                      (e.currentTarget as HTMLImageElement).src = FALLBACK_IMAGE;
                    }}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Purchase & Store Module */}
        <div
          style={{
            backgroundColor: 'var(--theme-card-bg)',
            borderColor: 'var(--theme-card-border)'
          }}
          className="lg:col-span-6 rounded-2xl border p-5 sm:p-7 space-y-5"
        >
          {/* Store Link & Rating */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('store-detail', product.store_slug)}
              style={{ color: 'var(--theme-primary)' }}
              className="inline-flex items-center gap-1.5 font-bold hover:underline cursor-pointer"
            >
              <Store className="w-3.5 h-3.5" />
              {product.store_name}
            </button>
            <span className={`font-semibold ${storeStatus.isOpen ? 'text-emerald-700' : 'text-amber-700'}`}>
              {storeStatus.isOpen ? 'Aberto agora' : storeStatus.statusText}
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--theme-text-primary)] leading-tight">
              {product.name}
            </h1>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--theme-text-secondary)]">
              {Number(product.total_reviews || 0) > 0 && (
                <>
                  <span className="inline-flex items-center gap-1 font-bold text-[var(--theme-text-primary)] tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {Number(product.rating_average || 0).toFixed(1)}
                  </span>
                  <span>({product.total_reviews} {Number(product.total_reviews) === 1 ? 'avaliação' : 'avaliações'})</span>
                  <span>·</span>
                </>
              )}
              {product.store_neighborhood && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {product.store_neighborhood}
                </span>
              )}
              {product.sku && (
                <>
                  <span>·</span>
                  <span className="tabular-nums">Cód: {product.sku}</span>
                </>
              )}
            </div>
          </div>

          {/* Pricing Block */}
          <div style={{ borderColor: 'var(--theme-card-border)' }} className="py-4 border-y space-y-1">
            {hasPromo && (
              <p className="text-sm text-[var(--theme-text-secondary)] line-through tabular-nums">
                {formatBRL(Number(product.price))}
              </p>
            )}
            <div className="flex items-baseline gap-2.5">
              <span className="text-3xl font-extrabold text-[var(--theme-text-primary)] tabular-nums">
                {formatBRL(unitPrice)}
              </span>
              {discountPct > 0 && (
                <span className="text-xs font-bold text-emerald-700 tabular-nums">
                  Economize {discountPct}%
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--theme-text-secondary)]">
              {outOfStock
                ? 'Produto temporariamente sem estoque'
                : `${product.stock_quantity} ${Number(product.stock_quantity) === 1 ? 'unidade disponível' : 'unidades disponíveis'}`}
            </p>
          </div>

          {/* Variations */}
          {variations.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold text-[var(--theme-text-primary)]">Opção</span>
              <div className="flex flex-wrap gap-2">
                {variations.map(v => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setSelectedVariation(v)}
                    style={
                      selectedVariation === v
                        ? {
                            borderColor: 'var(--theme-primary)',
                            backgroundColor: 'color-mix(in srgb, var(--theme-primary) 10%, transparent)',
                            color: 'var(--theme-primary)'
                          }
                        : { borderColor: 'var(--theme-card-border)' }
                    }
                    className="px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition"
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quantity & Actions */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div
                style={{ borderColor: 'var(--theme-card-border)' }}
                className="inline-flex items-center rounded-xl border overflow-hidden"
              >
                <button
                  type="button"
                  disabled={quantity <= 1 || outOfStock}
                  onClick={() => setQuantity(q => Math.max(1, q - 1))}
                  aria-label="Diminuir quantidade"
                  className="p-2.5 hover:bg-black/5 cursor-pointer disabled:opacity-40"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 text-sm font-bold tabular-nums">{quantity}</span>
                <button
                  type="button"
                  disabled={quantity >= maxStock || outOfStock}
                  onClick={() => setQuantity(q => Math.min(maxStock, q + 1))}
                  aria-label="Aumentar quantidade"
                  className="p-2.5 hover:bg-black/5 cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={outOfStock}
                onClick={() => handleAddToCart(false)}
                style={{
                  backgroundColor: addedFeedback ? '#047857' : 'var(--theme-primary)',
                  color: addedFeedback ? '#ffffff' : 'var(--theme-primary-text)'
                }}
                className="flex-1 py-3 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer disabled:opacity-50"
              >
                {addedFeedback ? <Check className="w-4 h-4" /> : <ShoppingBag className="w-4 h-4" />}
                {outOfStock ? 'Indisponível' : addedFeedback ? 'Adicionado!' : 'Adicionar ao carrinho'}
              </button>
            </div>

            {!outOfStock && (
              <button
                type="button"
                onClick={() => handleAddToCart(true)}
                style={{
                  backgroundColor: 'var(--theme-accent)',
                  color: 'var(--theme-accent-text)'
                }}
                className="w-full py-3 rounded-xl text-sm font-bold hover:brightness-110 transition cursor-pointer"
              >
                Comprar agora · {formatBRL(unitPrice * quantity)}
              </button>
            )}
          </div>

          {/* Delivery & Pickup summary */}
          <div
            style={{
              backgroundColor: 'var(--theme-page-bg)',
              borderColor: 'var(--theme-card-border)'
            }}
            className="rounded-xl border p-4 space-y-2 text-xs text-[var(--theme-text-secondary)]"
          >
            {Boolean(product.accepts_delivery ?? 1) && (
              <div className="flex items-center gap-2.5">
                <Truck className="w-4 h-4 text-[var(--theme-primary)] shrink-0" />
                <span>
                  Entrega local a partir de{' '}
                  <strong className="text-[var(--theme-text-primary)] tabular-nums">
                    {formatBRL(Number(product.delivery_fee_base || 7))}
                  </strong>
                  {product.free_delivery_minimum
                    ? ` · Grátis acima de ${formatBRL(Number(product.free_delivery_minimum))}`
                    : ''}
                </span>
              </div>
            )}
            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-[var(--theme-primary)] shrink-0" />
              <span>
                Tempo médio de entrega: {product.delivery_time_min || 45} min
                {Boolean(product.accepts_pickup ?? 1) ? ' · Retirada disponível na loja' : ''}
              </span>
            </div>
          </div>

          {/* Share & Store Contact */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <FavoriteButton targetType="product" targetId={product.id} label="Salvar" />
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ borderColor: 'var(--theme-card-border)' }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-emerald-700 hover:border-emerald-200 transition"
            >
              <Share2 className="w-4 h-4" /> Compartilhar
            </a>
            <button
              type="button"
              onClick={handleCopyLink}
              style={{ borderColor: 'var(--theme-card-border)' }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition cursor-pointer"
            >
              {copiedLink ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
              {copiedLink ? 'Link copiado' : 'Copiar link'}
            </button>
            {product.has_contact && (
              user && storeWhatsappUrl ? (
                <a
                  href={storeWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition"
                >
                  <MessageCircle className="w-4 h-4" /> WhatsApp da loja
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  style={{ borderColor: 'var(--theme-card-border)' }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" /> Entrar para ver WhatsApp
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Product Description */}
      {product.description && (
        <section
          style={{
            backgroundColor: 'var(--theme-card-bg)',
            borderColor: 'var(--theme-card-border)'
          }}
          className="rounded-2xl border p-5 sm:p-6 space-y-2"
        >
          <h2 className="text-lg font-bold text-[var(--theme-text-primary)]">Descrição do produto</h2>
          <p className="text-sm text-[var(--theme-text-secondary)] whitespace-pre-line leading-relaxed">
            {product.description}
          </p>
        </section>
      )}

      {/* Reviews Section */}
      <ReviewsSection
        targetType="product"
        targetId={product.id}
        targetName={product.name}
        title="Avaliações deste produto"
      />

      {/* Related Products */}
      {related.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[var(--theme-text-primary)]">Mais de {product.store_name}</h2>
            <button
              type="button"
              onClick={() => onNavigate('store-detail', product.store_slug)}
              style={{ color: 'var(--theme-primary)' }}
              className="text-xs font-bold hover:underline cursor-pointer"
            >
              Ver loja completa
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {related.map(item => {
              const relPromo = item.promotional_price && Number(item.promotional_price) > 0 && Number(item.promotional_price) < Number(item.price);
              const relPrice = relPromo ? Number(item.promotional_price) : Number(item.price);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate('product-detail', item.slug || item.id)}
                  style={{
                    backgroundColor: 'var(--theme-card-bg)',
                    borderColor: 'var(--theme-card-border)'
                  }}
                  className="text-left rounded-2xl border overflow-hidden hover:shadow-md transition cursor-pointer group"
                >
                  <div className="aspect-square bg-slate-100 overflow-hidden relative">
                    <img
                      src={item.image_url || FALLBACK_IMAGE}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      onError={e => {
                        (e.currentTarget as HTMLImageElement).src = FALLBACK_IMAGE;
                      }}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-3 space-y-1">
                    <p className="text-xs font-bold text-[var(--theme-text-primary)] line-clamp-2 min-h-[2rem]">
                      {item.name}
                    </p>
                    <p className="text-sm font-extrabold text-[var(--theme-primary)] tabular-nums">
                      {formatBRL(relPrice)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

// Shop Carajás - Home Page Component
import {
  ArrowRight,
  Check,
  Clock,
  MapPin,
  MessageSquare,
  Plus,
  ShoppingBag,
  Star,
  Store as StoreIcon,
  Truck,
  Wrench,
  X,
  Zap
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CategoryBubbleItem, CategoryBubbles } from '../components/CategoryBubbles';
import { useCart } from '../context/CartContext';
import { apiRequest, formatBRL, STORE_CATEGORIES } from '../services/api';
import { getStoreStatus } from '../utils/storeSchedule';
import { Product, PromotionalBanner, ServiceCategory, ServiceProvider, Store } from '../worker/types';

interface HomePageProps {
  onNavigate: (view: string, param?: string) => void;
  selectedNeighborhood: string;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate, selectedNeighborhood }) => {
  const { addItem } = useCart();

  const [data, setData] = useState<{
    banners: PromotionalBanner[];
    productCategories: any[];
    serviceCategories: ServiceCategory[];
    featuredStores: Store[];
    featuredProducts: Product[];
    featuredProviders: ServiceProvider[];
    localAds: any[];
    settings: Record<string, string>;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [activeBannerIndex, setActiveBannerIndex] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [quickFilter, setQuickFilter] = useState<'all' | 'open' | 'free_shipping' | 'fast_delivery' | 'featured'>('all');
  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const storesSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function loadInitial() {
      try {
        const res = await apiRequest('/api/public/initial-data');
        setData(res);
      } catch (e) {
        console.error('Failed to load initial data:', e);
      } finally {
        setIsLoading(false);
      }
    }
    loadInitial();
  }, []);

  useEffect(() => {
    if (!data?.banners || data.banners.length <= 1) return;
    const interval = setInterval(() => {
      setActiveBannerIndex(prev => (prev + 1) % data.banners.length);
    }, 6000);
    return () => clearInterval(interval);
  }, [data?.banners]);

  const markImageBroken = (key: string) => {
    setBrokenImages(prev => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  const handleQuickAddProduct = (product: Product) => {
    addItem(product, 1);
    setAddedProductId(product.id);
    setTimeout(() => {
      setAddedProductId(prev => (prev === product.id ? null : prev));
    }, 1500);
  };

  const allStores = data?.featuredStores || [];
  const featuredProducts = data?.featuredProducts || [];

  const categoryBubbles: CategoryBubbleItem[] = useMemo(() => {
    if (!data) return [];
    const list: CategoryBubbleItem[] = [];
    const seenNames = new Set<string>();

    (data.productCategories || []).forEach((cat: any) => {
      const lower = cat.name.toLowerCase();
      if (!seenNames.has(lower)) {
        seenNames.add(lower);
        const count =
          typeof cat.store_count === 'number'
            ? cat.store_count
            : allStores.filter(
                s => s.category?.toLowerCase() === lower || s.category?.toLowerCase() === cat.slug?.toLowerCase()
              ).length;
        list.push({
          id: cat.id,
          name: cat.name,
          slug: cat.slug,
          icon: cat.icon,
          storeCount: count
        });
      }
    });

    STORE_CATEGORIES.forEach(catName => {
      const lower = catName.toLowerCase();
      if (!seenNames.has(lower)) {
        seenNames.add(lower);
        const count = allStores.filter(s => s.category?.toLowerCase() === lower).length;
        list.push({
          id: `cat_${catName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          name: catName,
          slug: catName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          storeCount: count
        });
      }
    });

    allStores.forEach(s => {
      if (s.category && !seenNames.has(s.category.toLowerCase())) {
        seenNames.add(s.category.toLowerCase());
        const count = allStores.filter(st => st.category?.toLowerCase() === s.category.toLowerCase()).length;
        list.push({
          id: `cat_${s.category.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          name: s.category,
          slug: s.category.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          storeCount: count
        });
      }
    });

    return list;
  }, [data?.productCategories, allStores]);

  const displayedStores = useMemo(() => {
    if (!data) return [];
    return allStores.filter(store => {
      if (selectedNeighborhood && store.neighborhood?.toLowerCase() !== selectedNeighborhood.toLowerCase()) {
        return false;
      }
      if (selectedCategory) {
        const matchCat = categoryBubbles.find(
          c => c.name.toLowerCase() === selectedCategory.toLowerCase() || c.slug.toLowerCase() === selectedCategory.toLowerCase()
        );
        const isDirectMatch = store.category?.toLowerCase() === selectedCategory.toLowerCase();
        const isSlugMatch = matchCat && store.category?.toLowerCase() === matchCat.name.toLowerCase();
        if (!isDirectMatch && !isSlugMatch) return false;
      }
      if (quickFilter === 'open') {
        if (!getStoreStatus(store).isOpen) return false;
      } else if (quickFilter === 'free_shipping') {
        const hasFree =
          store.delivery_fee_base === 0 ||
          (store.free_delivery_minimum !== null && store.free_delivery_minimum !== undefined && store.free_delivery_minimum > 0);
        if (!hasFree) return false;
      } else if (quickFilter === 'fast_delivery') {
        const time = store.delivery_time_min || '';
        const isFast = time.includes('15') || time.includes('20') || time.includes('25') || time.includes('30');
        if (!isFast) return false;
      } else if (quickFilter === 'featured') {
        if (store.is_featured !== 1) return false;
      }
      return true;
    });
  }, [allStores, selectedNeighborhood, selectedCategory, categoryBubbles, quickFilter, data]);

  const handleSelectCategoryBubble = (cat: CategoryBubbleItem | null) => {
    const newCategory = cat ? cat.name : '';
    setSelectedCategory(newCategory);
    if (storesSectionRef.current) {
      storesSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  if (isLoading || !data) {
    return (
      <div className="space-y-10 pb-16">
        <div
          style={{ backgroundColor: 'var(--theme-hero-bg)' }}
          className="border-b border-white/10"
        >
          <div className="max-w-7xl mx-auto px-4 py-10 grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <div className="space-y-4">
              <div className="h-4 w-56 rounded bg-white/15 animate-pulse" />
              <div className="h-10 w-full max-w-md rounded-lg bg-white/15 animate-pulse" />
              <div className="h-4 w-80 rounded bg-white/10 animate-pulse" />
              <div className="flex gap-3 pt-2">
                <div className="h-11 w-40 rounded-xl bg-white/20 animate-pulse" />
                <div className="h-11 w-40 rounded-xl bg-white/10 animate-pulse" />
              </div>
            </div>
            <div className="aspect-16/10 rounded-2xl bg-white/10 animate-pulse" />
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 space-y-8">
          <div className="h-24 rounded-2xl bg-slate-200/70 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map(i => (
              <div
                key={i}
                style={{ backgroundColor: 'var(--theme-card-bg)', borderColor: 'var(--theme-card-border)' }}
                className="rounded-2xl border overflow-hidden"
              >
                <div className="h-36 bg-slate-200/70 animate-pulse" />
                <div className="p-5 space-y-3">
                  <div className="h-4 w-24 rounded bg-slate-200/70 animate-pulse" />
                  <div className="h-5 w-48 rounded bg-slate-200/70 animate-pulse" />
                  <div className="h-3 w-full rounded bg-slate-200/60 animate-pulse" />
                  <div className="h-9 w-full rounded-xl bg-slate-200/70 animate-pulse mt-2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const currentBanner = data.banners[activeBannerIndex] || data.banners[0];

  return (
    <div className="space-y-10 pb-16">
      {/* 1. Compact & Crisp Hero Showcase */}
      {currentBanner && (
        <section
          style={{
            background: 'linear-gradient(135deg, var(--theme-hero-bg), var(--theme-hero-bg-end))',
            color: 'var(--theme-hero-text)'
          }}
          className="relative overflow-hidden border-b border-white/10 transition-colors"
        >
          <div className="max-w-7xl mx-auto px-4 py-8 md:py-11 grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-center">
            <div className="md:col-span-7 space-y-4 z-10">
              <p
                style={{ color: 'var(--theme-accent)' }}
                className="text-xs font-bold tracking-wide"
              >
                Canaã dos Carajás, PA · Comércio e Serviços Locais
              </p>
              <h1
                style={{ color: 'var(--theme-hero-text)' }}
                className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight max-w-2xl"
              >
                {currentBanner.title}
              </h1>
              <p
                style={{ color: 'var(--theme-hero-text)' }}
                className="text-sm sm:text-base opacity-85 leading-relaxed max-w-xl font-normal"
              >
                {currentBanner.subtitle ||
                  'Compre em lojas da cidade, peça entrega rápida no seu bairro ou contrate profissionais de confiança sem complicação.'}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('stores')}
                  style={{
                    backgroundColor: 'var(--theme-accent)',
                    color: 'var(--theme-accent-text)'
                  }}
                  className="px-5 py-3 rounded-xl font-bold text-sm shadow-lg flex items-center gap-2 transition hover:brightness-110 active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  <StoreIcon className="w-4 h-4 shrink-0" />
                  Explorar Lojas
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('services')}
                  style={{ color: 'var(--theme-hero-text)' }}
                  className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 font-semibold text-sm flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                >
                  <Wrench style={{ color: 'var(--theme-accent)' }} className="w-4 h-4 shrink-0" />
                  Contratar Serviços
                </button>
              </div>
            </div>

            <div className="md:col-span-5 relative">
              <div className="relative rounded-2xl overflow-hidden aspect-16/10 shadow-xl border border-white/15 bg-slate-900">
                {!brokenImages[`banner_${currentBanner.id}`] && currentBanner.image_url ? (
                  <img
                    src={currentBanner.image_url}
                    alt={currentBanner.title}
                    referrerPolicy="no-referrer"
                    onError={() => markImageBroken(`banner_${currentBanner.id}`)}
                    className="w-full h-full object-cover transition duration-500"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-800 to-slate-900">
                    <StoreIcon className="w-10 h-10 text-white/60 mb-2" />
                    <span className="text-sm font-bold text-white">{currentBanner.title}</span>
                  </div>
                )}
                <div
                  style={{
                    background: 'linear-gradient(to top, color-mix(in srgb, var(--theme-hero-bg) 90%, transparent), transparent 65%)'
                  }}
                  className="absolute inset-0 flex items-end p-5"
                >
                  <div className="text-white text-xs">
                    <span style={{ color: 'var(--theme-accent)' }} className="font-bold block text-sm">
                      Entrega integrada nos bairros
                    </span>
                    <p className="text-slate-200 mt-0.5">Centro, Novo Horizonte, Alto Bonito e região.</p>
                  </div>
                </div>
              </div>

              {data.banners.length > 1 && (
                <div className="flex justify-center gap-1.5 mt-3">
                  {data.banners.map((_, idx) => (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => setActiveBannerIndex(idx)}
                      style={idx === activeBannerIndex ? { backgroundColor: 'var(--theme-accent)' } : undefined}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        idx === activeBannerIndex ? 'w-6' : 'w-1.5 bg-white/35 hover:bg-white/55'
                      }`}
                      aria-label={`Banner ${idx + 1}`}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Neighborhood Notice if Filtered */}
      {selectedNeighborhood && (
        <div className="max-w-7xl mx-auto px-4">
          <div
            style={{
              backgroundColor: 'color-mix(in srgb, var(--theme-badge-open) 10%, transparent)',
              borderColor: 'color-mix(in srgb, var(--theme-badge-open) 30%, transparent)',
              color: 'var(--theme-text-primary)'
            }}
            className="p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2">
              <MapPin style={{ color: 'var(--theme-badge-open)' }} className="w-4 h-4 shrink-0" />
              <span>
                Exibindo resultados para o bairro <strong>{selectedNeighborhood}</strong> em Canaã dos Carajás.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stores')}
              className="font-bold underline hover:opacity-80 cursor-pointer"
            >
              Ver todos os bairros
            </button>
          </div>
        </div>
      )}

      {/* 2. Categorias */}
      <section className="max-w-7xl mx-auto px-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-4">
          <div>
            <h2 style={{ color: 'var(--theme-text-primary)' }} className="text-lg sm:text-xl font-bold tracking-tight">
              Navegue por categoria
            </h2>
            <p style={{ color: 'var(--theme-text-secondary)' }} className="text-xs sm:text-sm mt-0.5">
              Escolha um segmento para filtrar as lojas participantes
            </p>
          </div>
          <div className="flex items-center gap-3">
            {selectedCategory && (
              <button
                type="button"
                onClick={() => handleSelectCategoryBubble(null)}
                className="text-xs font-semibold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Limpar ({selectedCategory})
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('stores', selectedCategory || undefined)}
              style={{ color: 'var(--theme-primary)' }}
              className="text-xs sm:text-sm font-semibold hover:opacity-80 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              Ver catálogo de lojas <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <CategoryBubbles
          categories={categoryBubbles}
          selectedCategory={selectedCategory}
          onSelectCategory={handleSelectCategoryBubble}
          showAllOption={true}
        />
      </section>

      {/* 3. Vitrine de Ofertas e Produtos em Destaque */}
      {featuredProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
            <div>
              <h2 style={{ color: 'var(--theme-text-primary)' }} className="text-xl sm:text-2xl font-bold tracking-tight">
                Produtos em destaque
              </h2>
              <p style={{ color: 'var(--theme-text-secondary)' }} className="text-xs sm:text-sm mt-0.5">
                Ofertas e itens mais procurados nas lojas locais de Canaã dos Carajás
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              style={{ color: 'var(--theme-primary)' }}
              className="text-xs sm:text-sm font-semibold hover:opacity-80 flex items-center gap-1 cursor-pointer self-start sm:self-auto whitespace-nowrap"
            >
              Ver todos os produtos <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
            {featuredProducts.slice(0, 8).map(product => {
              const hasPromo =
                Boolean(product.promotional_price) &&
                Number(product.promotional_price) > 0 &&
                Number(product.promotional_price) < Number(product.price);
              const discountPct = hasPromo
                ? Math.round(((product.price - Number(product.promotional_price)) / product.price) * 100)
                : 0;
              const isJustAdded = addedProductId === product.id;

              return (
                <div
                  key={product.id}
                  style={{
                    backgroundColor: 'var(--theme-card-bg)',
                    borderColor: 'var(--theme-card-border)'
                  }}
                  className="rounded-2xl border overflow-hidden shadow-xs hover:shadow-md hover:-translate-y-0.5 transition duration-200 flex flex-col justify-between group"
                >
                  <div
                    onClick={() => onNavigate('store-detail', product.store_slug)}
                    className="relative aspect-square bg-slate-100 overflow-hidden cursor-pointer"
                  >
                    {!brokenImages[`prod_${product.id}`] && product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        onError={() => markImageBroken(`prod_${product.id}`)}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-slate-100 text-slate-400">
                        <ShoppingBag className="w-8 h-8 mb-1 opacity-60" />
                        <span className="text-[11px] font-medium line-clamp-2">{product.name}</span>
                      </div>
                    )}

                    {hasPromo && discountPct > 0 && (
                      <span
                        style={{
                          backgroundColor: 'var(--theme-accent)',
                          color: 'var(--theme-accent-text)'
                        }}
                        className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide shadow-xs tabular-nums"
                      >
                        -{discountPct}%
                      </span>
                    )}
                  </div>

                  <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <button
                        type="button"
                        onClick={() => onNavigate('store-detail', product.store_slug)}
                        style={{ color: 'var(--theme-text-secondary)' }}
                        className="text-[11px] font-medium hover:underline truncate block w-full text-left cursor-pointer"
                      >
                        {product.store_name || 'Loja local'}
                      </button>
                      <h3
                        onClick={() => onNavigate('store-detail', product.store_slug)}
                        style={{ color: 'var(--theme-text-primary)' }}
                        className="font-semibold text-xs sm:text-sm line-clamp-2 mt-0.5 leading-snug cursor-pointer hover:text-[var(--theme-primary)] transition"
                      >
                        {product.name}
                      </h3>
                    </div>

                    <div className="space-y-2.5">
                      <div>
                        {hasPromo ? (
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span
                              style={{ color: 'var(--theme-accent)' }}
                              className="text-sm sm:text-base font-extrabold tabular-nums"
                            >
                              {formatBRL(Number(product.promotional_price))}
                            </span>
                            <span
                              style={{ color: 'var(--theme-text-secondary)' }}
                              className="text-[11px] line-through opacity-75 tabular-nums"
                            >
                              {formatBRL(product.price)}
                            </span>
                          </div>
                        ) : (
                          <span
                            style={{ color: 'var(--theme-text-primary)' }}
                            className="text-sm sm:text-base font-extrabold tabular-nums"
                          >
                            {formatBRL(product.price)}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleQuickAddProduct(product)}
                        disabled={product.stock_quantity <= 0}
                        style={
                          isJustAdded
                            ? {
                                backgroundColor: 'var(--theme-badge-open)',
                                color: '#FFFFFF'
                              }
                            : {
                                backgroundColor: 'var(--theme-primary)',
                                color: 'var(--theme-primary-text)'
                              }
                        }
                        className="w-full py-2 px-3 rounded-xl hover:brightness-110 disabled:opacity-45 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
                      >
                        {isJustAdded ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Adicionado
                          </>
                        ) : product.stock_quantity <= 0 ? (
                          'Indisponível'
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            Adicionar
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Lojas Parceiras em Canaã */}
      <section ref={storesSectionRef} className="max-w-7xl mx-auto px-4 scroll-mt-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
          <div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 style={{ color: 'var(--theme-text-primary)' }} className="text-xl sm:text-2xl font-bold tracking-tight">
                {selectedCategory ? `Lojas em ${selectedCategory}` : 'Lojas parceiras em Canaã'}
              </h2>
              <span
                style={{ color: 'var(--theme-text-secondary)' }}
                className="text-xs font-medium tabular-nums"
              >
                · {displayedStores.length} {displayedStores.length === 1 ? 'estabelecimento' : 'estabelecimentos'}
              </span>
            </div>
            <p style={{ color: 'var(--theme-text-secondary)' }} className="text-xs sm:text-sm mt-1">
              Compre direto do comércio local com entrega no endereço ou retirada na loja.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {selectedCategory && (
              <button
                type="button"
                onClick={() => handleSelectCategoryBubble(null)}
                style={{
                  backgroundColor: 'var(--theme-card-bg)',
                  borderColor: 'var(--theme-card-border)',
                  color: 'var(--theme-text-primary)'
                }}
                className="px-3.5 py-2 rounded-xl border hover:brightness-95 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Mostrar todas
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('stores', selectedCategory || undefined)}
              style={{ color: 'var(--theme-primary)' }}
              className="text-xs sm:text-sm font-semibold hover:opacity-80 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              Ver todas <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Interactive Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6 no-scrollbar">
          {[
            { id: 'all', label: `Todas (${allStores.length})`, icon: null },
            { id: 'open', label: 'Aberto agora', icon: 'open' },
            { id: 'free_shipping', label: 'Frete grátis', icon: 'truck' },
            { id: 'fast_delivery', label: 'Entrega rápida', icon: 'zap' },
            { id: 'featured', label: 'Destaques', icon: 'star' }
          ].map(pill => {
            const active = quickFilter === pill.id;
            return (
              <button
                type="button"
                key={pill.id}
                onClick={() => setQuickFilter(pill.id as any)}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--theme-primary)',
                        color: 'var(--theme-primary-text)',
                        borderColor: 'var(--theme-primary)'
                      }
                    : {
                        backgroundColor: 'var(--theme-card-bg)',
                        color: 'var(--theme-text-primary)',
                        borderColor: 'var(--theme-card-border)'
                      }
                }
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition shrink-0 flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
                  active ? 'shadow-sm' : 'hover:border-[var(--theme-primary)]'
                }`}
              >
                {pill.icon === 'open' && (
                  <Clock style={{ color: active ? 'var(--theme-primary-text)' : 'var(--theme-badge-open)' }} className="w-3.5 h-3.5" />
                )}
                {pill.icon === 'truck' && (
                  <Truck style={{ color: active ? 'var(--theme-primary-text)' : 'var(--theme-accent)' }} className="w-3.5 h-3.5" />
                )}
                {pill.icon === 'zap' && <Zap className="w-3.5 h-3.5 text-amber-500" />}
                {pill.icon === 'star' && (
                  <Star style={{ color: active ? 'var(--theme-primary-text)' : 'var(--theme-accent)' }} className="w-3.5 h-3.5" />
                )}
                <span>{pill.label}</span>
              </button>
            );
          })}
        </div>

        {displayedStores.length === 0 ? (
          <div
            style={{
              backgroundColor: 'var(--theme-card-bg)',
              borderColor: 'var(--theme-card-border)'
            }}
            className="py-12 text-center rounded-2xl border p-8 shadow-xs"
          >
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
              <StoreIcon className="w-7 h-7" />
            </div>
            <h3 style={{ color: 'var(--theme-text-primary)' }} className="text-base font-bold">
              Nenhuma loja encontrada {selectedCategory ? `em "${selectedCategory}"` : ''}
            </h3>
            <p style={{ color: 'var(--theme-text-secondary)' }} className="text-xs mt-1.5 max-w-md mx-auto">
              {selectedNeighborhood
                ? `Não encontramos lojas atendendo o bairro "${selectedNeighborhood}" com esse filtro no momento.`
                : 'Experimente limpar os filtros acima para visualizar todos os estabelecimentos disponíveis.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('');
                  setQuickFilter('all');
                }}
                style={{
                  backgroundColor: 'var(--theme-primary)',
                  color: 'var(--theme-primary-text)'
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition hover:brightness-110"
              >
                Ver todas as lojas
              </button>
              <button
                type="button"
                onClick={() => onNavigate('partner-register')}
                style={{
                  backgroundColor: 'var(--theme-page-bg)',
                  color: 'var(--theme-text-primary)',
                  borderColor: 'var(--theme-card-border)'
                }}
                className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer transition hover:brightness-95"
              >
                Cadastrar minha loja
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayedStores.map(store => {
              const status = getStoreStatus(store);
              return (
                <div
                  key={store.id}
                  style={{
                    backgroundColor: 'var(--theme-card-bg)',
                    borderColor: 'var(--theme-card-border)'
                  }}
                  className="rounded-2xl border overflow-hidden shadow-xs hover:shadow-md hover:-translate-y-0.5 transition duration-200 flex flex-col justify-between group"
                >
                  <div
                    onClick={() => onNavigate('store-detail', store.slug)}
                    className="relative h-36 bg-slate-100 overflow-hidden cursor-pointer"
                  >
                    {!brokenImages[`store_banner_${store.id}`] && store.banner_url ? (
                      <img
                        src={store.banner_url}
                        alt={store.name}
                        referrerPolicy="no-referrer"
                        onError={() => markImageBroken(`store_banner_${store.id}`)}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-200 to-slate-100 text-slate-400">
                        <StoreIcon className="w-9 h-9 opacity-60" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />

                    {/* Real Open/Closed Status */}
                    <div
                      style={status.isOpen ? { backgroundColor: 'var(--theme-badge-open)' } : undefined}
                      className={`absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-xs ${
                        status.isOpen ? 'text-white' : 'bg-slate-900/85 text-slate-200'
                      }`}
                    >
                      {status.isOpen ? 'Aberto agora' : status.statusText}
                    </div>

                    <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-semibold flex items-center gap-1 shadow-xs tabular-nums">
                      <Clock className="w-3 h-3 opacity-80" />
                      <span>{store.delivery_time_min || '30-50 min'}</span>
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div>
                      <div className="flex items-start gap-3">
                        {!brokenImages[`store_logo_${store.id}`] && store.logo_url ? (
                          <img
                            src={store.logo_url}
                            alt={store.name}
                            referrerPolicy="no-referrer"
                            onError={() => markImageBroken(`store_logo_${store.id}`)}
                            className="w-12 h-12 rounded-xl object-cover border-2 border-white shadow-sm -mt-8 shrink-0 bg-white relative z-10"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl border-2 border-white shadow-sm -mt-8 shrink-0 bg-slate-100 text-slate-500 flex items-center justify-center relative z-10">
                            <StoreIcon className="w-5 h-5" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <span
                            style={{ color: 'var(--theme-primary)' }}
                            className="text-[11px] font-semibold uppercase tracking-wider block truncate"
                          >
                            {store.category}
                          </span>
                          <h3
                            onClick={() => onNavigate('store-detail', store.slug)}
                            style={{ color: 'var(--theme-text-primary)' }}
                            className="font-bold text-base group-hover:text-[var(--theme-primary)] transition leading-snug mt-0.5 truncate cursor-pointer"
                          >
                            {store.name}
                          </h3>
                        </div>
                      </div>

                      <p style={{ color: 'var(--theme-text-secondary)' }} className="mt-2.5 text-xs line-clamp-2 leading-relaxed">
                        {store.description}
                      </p>
                    </div>

                    <div
                      style={{ borderColor: 'var(--theme-card-border)', color: 'var(--theme-text-secondary)' }}
                      className="pt-3 border-t flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-1 min-w-0">
                        <MapPin className="w-3.5 h-3.5 opacity-70 shrink-0" />
                        <span className="truncate">{store.neighborhood}</span>
                      </div>
                      <div style={{ color: 'var(--theme-text-primary)' }} className="font-semibold tabular-nums shrink-0">
                        Entrega: {store.delivery_fee_base > 0 ? formatBRL(store.delivery_fee_base) : 'Grátis'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('store-detail', store.slug)}
                      style={{
                        backgroundColor: 'var(--theme-primary)',
                        color: 'var(--theme-primary-text)'
                      }}
                      className="w-full py-2.5 rounded-xl hover:brightness-110 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                    >
                      Ver Loja e Produtos
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Serviços Profissionais de Canaã dos Carajás */}
      <section
        style={{
          backgroundColor: 'var(--theme-dark-section-bg)',
          borderColor: 'color-mix(in srgb, var(--theme-primary) 25%, transparent)'
        }}
        className="py-12 text-white border-y transition-colors"
      >
        <div className="max-w-7xl mx-auto px-4 space-y-7">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p style={{ color: 'var(--theme-accent)' }} className="text-xs font-bold tracking-wide mb-1.5">
                Mão de obra e assistência técnica
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Prestadores de serviços em Canaã
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 max-w-xl mt-1">
                Ar-condicionado, eletricistas, encanadores, diaristas e reformas. Solicite orçamento direto com o profissional.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('services')}
              style={{
                backgroundColor: 'var(--theme-primary)',
                color: 'var(--theme-primary-text)'
              }}
              className="px-4 py-2.5 rounded-xl hover:brightness-110 text-xs font-bold flex items-center gap-1.5 transition self-start md:self-auto cursor-pointer whitespace-nowrap"
            >
              Ver todos os prestadores <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {data.featuredProviders.map(prov => (
              <div
                key={prov.id}
                style={{ backgroundColor: 'var(--theme-dark-card-bg)' }}
                className="rounded-2xl border border-white/10 p-5 flex flex-col justify-between hover:border-[var(--theme-primary)] transition space-y-4"
              >
                <div>
                  <div className="flex items-start gap-3">
                    {!brokenImages[`prov_${prov.id}`] && prov.photo_url ? (
                      <img
                        src={prov.photo_url}
                        alt={prov.business_name}
                        referrerPolicy="no-referrer"
                        onError={() => markImageBroken(`prov_${prov.id}`)}
                        style={{ borderColor: 'color-mix(in srgb, var(--theme-primary) 45%, transparent)' }}
                        className="w-14 h-14 rounded-2xl object-cover border-2 shrink-0 bg-slate-800"
                      />
                    ) : (
                      <div
                        style={{ borderColor: 'color-mix(in srgb, var(--theme-primary) 45%, transparent)' }}
                        className="w-14 h-14 rounded-2xl border-2 shrink-0 bg-slate-800 text-slate-400 flex items-center justify-center"
                      >
                        <Wrench className="w-6 h-6" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="text-amber-400 font-bold flex items-center gap-0.5 tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-amber-400" />
                          {prov.rating_average.toFixed(1)}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          · {prov.total_reviews} avaliações
                        </span>
                      </div>
                      <h3 className="font-bold text-base text-white mt-0.5 leading-snug truncate">
                        {prov.business_name}
                      </h3>
                      <p style={{ color: 'var(--theme-accent)' }} className="text-xs font-semibold truncate">
                        {prov.category_name}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-xs text-slate-300 line-clamp-3 leading-relaxed">
                    {prov.specialty}
                  </p>
                </div>

                <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider block">A partir de</span>
                    <span className="text-sm font-bold text-white tabular-nums">
                      {prov.starting_price > 0 ? formatBRL(prov.starting_price) : 'Sob consulta'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('provider-detail', prov.slug)}
                    style={{
                      backgroundColor: 'var(--theme-accent)',
                      color: 'var(--theme-accent-text)'
                    }}
                    className="px-3.5 py-2 rounded-xl hover:brightness-110 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Pedir Orçamento
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Empresas Patrocinadoras & Apoio Local */}
      {data.localAds && data.localAds.length > 0 && (
        <section className="max-w-7xl mx-auto px-4">
          <div
            style={{
              backgroundColor: 'var(--theme-dark-section-bg)',
              borderColor: 'color-mix(in srgb, var(--theme-primary) 30%, transparent)'
            }}
            className="p-6 rounded-2xl text-white border transition-colors"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <span style={{ color: 'var(--theme-accent)' }} className="text-[11px] font-bold uppercase tracking-wider">
                  Apoio ao comércio local
                </span>
                <h3 className="text-base font-bold text-white">Empresas patrocinadoras</h3>
              </div>
              <span className="text-[11px] text-slate-400">Publicidade regional</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.localAds.map(ad => (
                <div
                  key={ad.id}
                  style={{ backgroundColor: 'var(--theme-dark-card-bg)' }}
                  className="p-4 rounded-xl border border-white/10 flex items-center gap-4"
                >
                  {!brokenImages[`ad_${ad.id}`] && ad.image_url ? (
                    <img
                      src={ad.image_url}
                      alt={ad.title}
                      referrerPolicy="no-referrer"
                      onError={() => markImageBroken(`ad_${ad.id}`)}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-slate-800"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl shrink-0 bg-slate-800 text-slate-400 flex items-center justify-center">
                      <StoreIcon className="w-6 h-6" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-white truncate">{ad.advertiser_name}</h4>
                    <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">{ad.title}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 7. Call To Action para Parceiros Locais */}
      <section className="max-w-7xl mx-auto px-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div
            style={{
              backgroundColor: 'var(--theme-card-bg)',
              borderColor: 'var(--theme-card-border)'
            }}
            className="p-7 rounded-2xl border flex flex-col justify-between space-y-5 shadow-xs transition-colors"
          >
            <div className="space-y-3">
              <div
                style={{
                  backgroundColor: 'var(--theme-primary)',
                  color: 'var(--theme-primary-text)'
                }}
                className="w-11 h-11 rounded-xl flex items-center justify-center shadow-sm"
              >
                <StoreIcon className="w-5 h-5" />
              </div>
              <h3 style={{ color: 'var(--theme-text-primary)' }} className="text-lg sm:text-xl font-bold">
                Tem um comércio em Canaã dos Carajás?
              </h3>
              <p style={{ color: 'var(--theme-text-secondary)' }} className="text-xs sm:text-sm leading-relaxed">
                Cadastre sua loja no Shop da Cidade, publique seu catálogo online e receba pedidos com entrega integrada ou retirada no balcão.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('partner-register')}
              style={{
                backgroundColor: 'var(--theme-primary)',
                color: 'var(--theme-primary-text)'
              }}
              className="py-2.5 px-5 rounded-xl hover:brightness-110 font-bold text-xs sm:text-sm self-start transition cursor-pointer"
            >
              Cadastrar Minha Loja
            </button>
          </div>

          <div
            style={{
              backgroundColor: 'var(--theme-card-bg)',
              borderColor: 'var(--theme-card-border)'
            }}
            className="p-7 rounded-2xl border flex flex-col justify-between space-y-5 shadow-xs transition-colors"
          >
            <div className="space-y-3">
              <div
                style={{
                  backgroundColor: 'var(--theme-accent)',
                  color: 'var(--theme-accent-text)'
                }}
                className="w-11 h-11 rounded-xl flex items-center justify-center shadow-sm"
              >
                <Wrench className="w-5 h-5" />
              </div>
              <h3 style={{ color: 'var(--theme-text-primary)' }} className="text-lg sm:text-xl font-bold">
                Oferece serviços profissionais?
              </h3>
              <p style={{ color: 'var(--theme-text-secondary)' }} className="text-xs sm:text-sm leading-relaxed">
                Eletricistas, pedreiros, mecânicos, diaristas e técnicos. Crie seu perfil e receba pedidos de orçamento de moradores de toda a cidade.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('partner-register')}
              style={{
                backgroundColor: 'var(--theme-accent)',
                color: 'var(--theme-accent-text)'
              }}
              className="py-2.5 px-5 rounded-xl hover:brightness-110 font-bold text-xs sm:text-sm self-start transition cursor-pointer"
            >
              Anunciar Meus Serviços
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

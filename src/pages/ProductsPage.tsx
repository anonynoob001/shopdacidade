// Shop Carajás - Products Catalog Page
import { ArrowLeft, Check, Plus, Search, ShoppingBag, Star } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { FavoriteButton } from '../components/FavoriteButton';
import { useCart } from '../context/CartContext';
import { apiRequest, formatBRL } from '../services/api';
import { Product } from '../worker/types';

interface ProductsPageProps {
  initialCategory?: string;
  onNavigate: (view: string, param?: string) => void;
}

export const ProductsPage: React.FC<ProductsPageProps> = ({ initialCategory, onNavigate }) => {
  const { addItem } = useCart();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory || '');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('recent');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const handleAdd = (product: Product) => {
    addItem(product, 1);
    setAddedProductId(product.id);
    setTimeout(() => {
      setAddedProductId(prev => (prev === product.id ? null : prev));
    }, 1500);
  };

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const queryParams = new URLSearchParams();
        if (selectedCategory) queryParams.set('category', selectedCategory);
        if (search) queryParams.set('search', search);
        if (sort) queryParams.set('sort', sort);
        if (minPrice) queryParams.set('minPrice', minPrice);
        if (maxPrice) queryParams.set('maxPrice', maxPrice);

        const [prodRes, initRes] = await Promise.all([
          apiRequest<{ products: Product[] }>(`/api/products?${queryParams.toString()}`),
          apiRequest('/api/public/initial-data')
        ]);
        setProducts(prodRes.products || []);
        setCategories(initRes.productCategories || []);
      } catch (err) {
        console.error('Failed to load products:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, [selectedCategory, search, sort, minPrice, maxPrice]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Header */}
      <div>
        <button
          onClick={() => onNavigate('home')}
          className="text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] flex items-center gap-1 mb-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o início
        </button>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--theme-text-primary)] tracking-tight">
          Catálogo Geral de Produtos
        </h1>
        <p className="text-xs sm:text-sm text-[var(--theme-text-secondary)] mt-1">
          Pesquise itens disponíveis nas lojas de Canaã dos Carajás com entrega rápida no seu endereço.
        </p>
      </div>

      {/* Filters */}
      <div
        style={{
          backgroundColor: 'var(--theme-card-bg)',
          borderColor: 'var(--theme-card-border)'
        }}
        className="p-4 rounded-2xl border shadow-xs space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Search */}
          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por nome ou código..."
              style={{
                backgroundColor: 'var(--theme-page-bg)',
                borderColor: 'var(--theme-card-border)',
                color: 'var(--theme-text-primary)'
              }}
              className="w-full pl-9 pr-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[var(--theme-primary)]"
            />
            <Search className="w-4 h-4 text-[var(--theme-text-secondary)] absolute left-3 top-2.5" />
          </div>

          {/* Category */}
          <div className="relative">
            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
              style={{
                backgroundColor: 'var(--theme-page-bg)',
                borderColor: 'var(--theme-card-border)',
                color: 'var(--theme-text-primary)'
              }}
              className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[var(--theme-primary)] cursor-pointer"
            >
              <option value="">Todas as categorias</option>
              {categories.map(c => (
                <option key={c.id} value={c.slug}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Sorting */}
          <div className="relative">
            <select
              value={sort}
              onChange={e => setSort(e.target.value)}
              style={{
                backgroundColor: 'var(--theme-page-bg)',
                borderColor: 'var(--theme-card-border)',
                color: 'var(--theme-text-primary)'
              }}
              className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[var(--theme-primary)] cursor-pointer"
            >
              <option value="recent">Mais recentes e destaques</option>
              <option value="price_asc">Menor preço primeiro</option>
              <option value="price_desc">Maior preço primeiro</option>
              <option value="name">Ordem alfabética (A-Z)</option>
            </select>
          </div>

          {/* Price Range */}
          <div className="flex items-center gap-2">
            <input
              type="number"
              placeholder="Min R$"
              value={minPrice}
              onChange={e => setMinPrice(e.target.value)}
              style={{
                backgroundColor: 'var(--theme-page-bg)',
                borderColor: 'var(--theme-card-border)',
                color: 'var(--theme-text-primary)'
              }}
              className="w-1/2 px-2.5 py-2 border rounded-xl text-xs focus:outline-none focus:border-[var(--theme-primary)]"
            />
            <input
              type="number"
              placeholder="Max R$"
              value={maxPrice}
              onChange={e => setMaxPrice(e.target.value)}
              style={{
                backgroundColor: 'var(--theme-page-bg)',
                borderColor: 'var(--theme-card-border)',
                color: 'var(--theme-text-primary)'
              }}
              className="w-1/2 px-2.5 py-2 border rounded-xl text-xs focus:outline-none focus:border-[var(--theme-primary)]"
            />
          </div>
        </div>
      </div>

      {/* Product List */}
      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
            <div
              key={i}
              style={{
                backgroundColor: 'var(--theme-card-bg)',
                borderColor: 'var(--theme-card-border)'
              }}
              className="rounded-2xl border overflow-hidden"
            >
              <div className="aspect-square bg-slate-200/70 animate-pulse" />
              <div className="p-4 space-y-2.5">
                <div className="h-3 w-20 rounded bg-slate-200/70 animate-pulse" />
                <div className="h-4 w-full rounded bg-slate-200/70 animate-pulse" />
                <div className="h-5 w-24 rounded bg-slate-200/70 animate-pulse" />
                <div className="h-8 w-full rounded-xl bg-slate-200/70 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : products.length === 0 ? (
        <div
          style={{
            backgroundColor: 'var(--theme-card-bg)',
            borderColor: 'var(--theme-card-border)'
          }}
          className="py-16 text-center rounded-2xl border p-8"
        >
          <ShoppingBag className="w-10 h-10 text-[var(--theme-text-secondary)] opacity-40 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-[var(--theme-text-primary)]">Nenhum produto encontrado com os filtros aplicados</h3>
          <p className="text-xs text-[var(--theme-text-secondary)] mt-1">Experimente alterar os termos de busca ou a faixa de preço.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {products.map(product => {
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
                  onClick={() => onNavigate('product-detail', product.slug || product.id)}
                  className="relative aspect-square bg-slate-100 overflow-hidden cursor-pointer"
                >
                  <div className="absolute top-2.5 right-2.5 z-10">
                    <FavoriteButton targetType="product" targetId={product.id} />
                  </div>
                  {!brokenImages[product.id] && product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      onError={() => setBrokenImages(prev => ({ ...prev, [product.id]: true }))}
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
                  {product.stock_quantity <= 0 && (
                    <div
                      style={{ backgroundColor: 'color-mix(in srgb, var(--theme-hero-bg) 70%, transparent)' }}
                      className="absolute inset-0 backdrop-blur-xs flex items-center justify-center text-white text-xs font-bold"
                    >
                      Esgotado
                    </div>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <button
                      type="button"
                      onClick={() => onNavigate('store-detail', product.store_slug)}
                      style={{ color: 'var(--theme-text-secondary)' }}
                      className="text-[11px] font-medium hover:underline truncate block w-full text-left cursor-pointer"
                    >
                      {product.store_name}
                    </button>
                    <h3
                      onClick={() => onNavigate('product-detail', product.slug || product.id)}
                      className="font-semibold text-xs sm:text-sm text-[var(--theme-text-primary)] line-clamp-2 mt-0.5 leading-snug cursor-pointer hover:text-[var(--theme-primary)] transition"
                    >
                      {product.name}
                    </h3>
                    {Number((product as any).total_reviews || 0) > 0 && (
                      <div className="flex items-center gap-1 mt-1 text-[11px] text-[var(--theme-text-secondary)] tabular-nums">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        <span className="font-bold text-[var(--theme-text-primary)]">
                          {Number((product as any).rating_average || 0).toFixed(1)}
                        </span>
                        <span>({(product as any).total_reviews})</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      {hasPromo ? (
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span style={{ color: 'var(--theme-accent)' }} className="text-base sm:text-lg font-extrabold tabular-nums">
                            {formatBRL(product.promotional_price)}
                          </span>
                          <span className="text-xs text-[var(--theme-text-secondary)] opacity-70 line-through tabular-nums">
                            {formatBRL(product.price)}
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--theme-text-primary)' }} className="text-base sm:text-lg font-extrabold tabular-nums">
                          {formatBRL(product.price)}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAdd(product)}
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
                      className="w-full py-2 rounded-xl hover:brightness-110 disabled:opacity-45 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer shadow-xs"
                    >
                      {isJustAdded ? (
                        <>
                          <Check className="w-4 h-4" />
                          Adicionado
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" />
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
      )}
    </div>
  );
};

import { ArrowLeft, CheckCircle2, Clock, MapPin, Search, Star, Store as StoreIcon, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { CategoryBubbleItem, CategoryBubbles } from '../components/CategoryBubbles';
import { FavoriteButton } from '../components/FavoriteButton';
import { apiRequest, CANAA_NEIGHBORHOODS, formatBRL, STORE_CATEGORIES } from '../services/api';
import { getStoreStatus } from '../utils/storeSchedule';
import { Store } from '../worker/types';

interface StoresPageProps {
  onNavigate: (view: string, param?: string) => void;
  selectedNeighborhood: string;
  initialCategory?: string;
}

export const StoresPage: React.FC<StoresPageProps> = ({
  onNavigate,
  selectedNeighborhood: initialNeighborhood,
  initialCategory = ''
}) => {
  const [stores, setStores] = useState<Store[]>([]);
  const [categories, setCategories] = useState<CategoryBubbleItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory || '');
  const [neighborhood, setNeighborhood] = useState<string>(initialNeighborhood || '');
  const [search, setSearch] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // If initialCategory changes from parent, sync it
  useEffect(() => {
    if (initialCategory !== undefined) {
      setSelectedCategory(initialCategory);
    }
  }, [initialCategory]);

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const queryParams = new URLSearchParams();
        if (selectedCategory) queryParams.set('category', selectedCategory);
        if (neighborhood) queryParams.set('neighborhood', neighborhood);
        if (search) queryParams.set('search', search);

        const [storesRes, initRes] = await Promise.all([
          apiRequest<{ stores: Store[] }>(`/api/stores?${queryParams.toString()}`),
          apiRequest('/api/public/initial-data')
        ]);
        setStores(storesRes.stores || []);

        const rawCats = initRes.productCategories || [];
        const allStores = initRes.featuredStores || [];
        const seen = new Set<string>();
        const enrichedCats: CategoryBubbleItem[] = [];

        rawCats.forEach((c: any) => {
          const lower = c.name.toLowerCase();
          if (!seen.has(lower)) {
            seen.add(lower);
            const count =
              typeof c.store_count === 'number'
                ? c.store_count
                : allStores.filter(
                    (s: Store) => s.category?.toLowerCase() === lower || s.category?.toLowerCase() === c.slug?.toLowerCase()
                  ).length;
            enrichedCats.push({
              id: c.id,
              name: c.name,
              slug: c.slug,
              icon: c.icon,
              storeCount: count
            });
          }
        });

        STORE_CATEGORIES.forEach(catName => {
          const lower = catName.toLowerCase();
          if (!seen.has(lower)) {
            seen.add(lower);
            const count = allStores.filter((s: Store) => s.category?.toLowerCase() === lower).length;
            enrichedCats.push({
              id: `cat_${catName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
              name: catName,
              slug: catName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
              storeCount: count
            });
          }
        });

        setCategories(enrichedCats);
      } catch (err) {
        console.error('Failed to load stores:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, [selectedCategory, neighborhood, search]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            onClick={() => onNavigate('home')}
            className="text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] flex items-center gap-1 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o início
          </button>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--theme-text-primary)] tracking-tight">
            Lojas e Comércios de Canaã dos Carajás
          </h1>
          <p className="text-xs sm:text-sm text-[var(--theme-text-secondary)] mt-1">
            Selecione uma categoria abaixo para ver instantaneamente as lojas ativas em cada segmento.
          </p>
        </div>
      </div>

      {/* Category Selection Bar */}
      <div
        style={{
          backgroundColor: 'var(--theme-card-bg)',
          borderColor: 'var(--theme-card-border)'
        }}
        className="p-4 sm:p-5 rounded-2xl border shadow-xs space-y-3"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[var(--theme-text-primary)] uppercase tracking-wider">
            Categorias · Toque para filtrar lojas
          </span>
          {selectedCategory && (
            <button
              onClick={() => setSelectedCategory('')}
              style={{ color: 'var(--theme-primary)' }}
              className="text-xs hover:opacity-80 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Limpar filtro de categoria
            </button>
          )}
        </div>

        <CategoryBubbles
          categories={categories}
          selectedCategory={selectedCategory}
          onSelectCategory={(cat) => setSelectedCategory(cat ? cat.name : '')}
          showAllOption={true}
        />
      </div>

      {/* Active Category Status Banner */}
      {selectedCategory && (
        <div
          style={{
            backgroundColor: 'color-mix(in srgb, var(--theme-badge-open) 12%, transparent)',
            borderColor: 'color-mix(in srgb, var(--theme-badge-open) 35%, transparent)',
            color: 'var(--theme-text-primary)'
          }}
          className="p-3.5 rounded-xl border flex items-center justify-between text-xs"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 style={{ color: 'var(--theme-badge-open)' }} className="w-4 h-4" />
            <span>
              Exibindo <strong>{stores.length}</strong> {stores.length === 1 ? 'loja ativa' : 'lojas ativas'} na categoria <strong>{selectedCategory}</strong>
            </span>
          </div>
          <button
            onClick={() => setSelectedCategory('')}
            style={{ color: 'var(--theme-primary)' }}
            className="font-bold underline hover:opacity-80 cursor-pointer"
          >
            Ver todas as categorias
          </button>
        </div>
      )}

      {/* Search & Secondary Filters */}
      <div
        style={{
          backgroundColor: 'var(--theme-card-bg)',
          borderColor: 'var(--theme-card-border)'
        }}
        className="p-4 rounded-2xl border shadow-xs space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          {/* Search */}
          <div className="relative sm:col-span-5">
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por nome da loja ou produto..."
              style={{
                backgroundColor: 'var(--theme-page-bg)',
                borderColor: 'var(--theme-card-border)',
                color: 'var(--theme-text-primary)'
              }}
              className="w-full pl-9 pr-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[var(--theme-primary)]"
            />
            <Search className="w-4 h-4 text-[var(--theme-text-secondary)] absolute left-3 top-2.5" />
          </div>

          {/* Neighborhood filter */}
          <div className="relative sm:col-span-4">
            <select
              value={neighborhood}
              onChange={e => setNeighborhood(e.target.value)}
              style={{
                backgroundColor: 'var(--theme-page-bg)',
                borderColor: 'var(--theme-card-border)',
                color: 'var(--theme-text-primary)'
              }}
              className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[var(--theme-primary)] cursor-pointer"
            >
              <option value="">Todos os bairros de Canaã</option>
              {CANAA_NEIGHBORHOODS.map(b => (
                <option key={b} value={b}>Bairro {b}</option>
              ))}
            </select>
          </div>

          {/* Open Now Toggle (America/Belem accurate) */}
          <button
            type="button"
            onClick={() => setOnlyOpen(v => !v)}
            style={
              onlyOpen
                ? { backgroundColor: 'var(--theme-badge-open)', borderColor: 'var(--theme-badge-open)', color: '#fff' }
                : { backgroundColor: 'var(--theme-page-bg)', borderColor: 'var(--theme-card-border)', color: 'var(--theme-text-primary)' }
            }
            className="sm:col-span-3 px-3 py-2 border rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Aberto agora</span>
          </button>
        </div>
      </div>

      {/* Stores Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div
              key={i}
              style={{
                backgroundColor: 'var(--theme-card-bg)',
                borderColor: 'var(--theme-card-border)'
              }}
              className="rounded-2xl border overflow-hidden"
            >
              <div className="h-40 bg-slate-200/70 animate-pulse" />
              <div className="p-5 space-y-3">
                <div className="h-3.5 w-24 rounded bg-slate-200/70 animate-pulse" />
                <div className="h-5 w-44 rounded bg-slate-200/70 animate-pulse" />
                <div className="h-3 w-full rounded bg-slate-200/60 animate-pulse" />
                <div className="h-9 w-full rounded-xl bg-slate-200/70 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : stores.length === 0 ? (
        <div
          style={{
            backgroundColor: 'var(--theme-card-bg)',
            borderColor: 'var(--theme-card-border)'
          }}
          className="py-16 text-center rounded-2xl border p-8"
        >
          <StoreIcon className="w-12 h-12 text-[var(--theme-text-secondary)] opacity-40 mx-auto mb-3" />
          <h3 className="text-base font-bold text-[var(--theme-text-primary)]">Nenhuma loja encontrada com esses filtros</h3>
          <p className="text-xs text-[var(--theme-text-secondary)] mt-1">Tente selecionar outro bairro ou limpar a busca.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {(onlyOpen ? stores.filter(s => getStoreStatus(s).isOpen) : stores).map(store => {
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
                  className="relative h-40 bg-slate-100 overflow-hidden cursor-pointer"
                >
                  {!brokenImages[`banner_${store.id}`] && store.banner_url ? (
                    <img
                      src={store.banner_url}
                      alt={store.name}
                      referrerPolicy="no-referrer"
                      onError={() => setBrokenImages(prev => ({ ...prev, [`banner_${store.id}`]: true }))}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-200 to-slate-100 text-slate-400">
                      <StoreIcon className="w-9 h-9 opacity-60" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                  <div
                    style={status.isOpen ? { backgroundColor: 'var(--theme-badge-open)' } : undefined}
                    className={`absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-xs ${
                      status.isOpen ? 'text-white' : 'bg-slate-900/85 text-slate-200'
                    }`}
                  >
                    {status.isOpen ? 'Aberto agora' : status.statusText}
                  </div>
                  <div className="absolute top-3 right-3 flex items-center gap-1.5">
                    <div className="px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-semibold flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3 opacity-80" />
                      <span>{store.delivery_time_min || '30-50 min'}</span>
                    </div>
                    <FavoriteButton targetType="store" targetId={store.id} />
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-start gap-3">
                      {!brokenImages[`logo_${store.id}`] && store.logo_url ? (
                        <img
                          src={store.logo_url}
                          alt={store.name}
                          referrerPolicy="no-referrer"
                          onError={() => setBrokenImages(prev => ({ ...prev, [`logo_${store.id}`]: true }))}
                          className="w-12 h-12 rounded-xl object-cover border-2 border-white shadow-sm -mt-8 shrink-0 bg-white relative z-10"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl border-2 border-white shadow-sm -mt-8 shrink-0 bg-slate-100 text-slate-500 flex items-center justify-center relative z-10">
                          <StoreIcon className="w-5 h-5" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span style={{ color: 'var(--theme-primary)' }} className="text-[11px] font-semibold uppercase tracking-wider block truncate">
                            {store.category}
                          </span>
                          {Number((store as any).rating || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-700 tabular-nums shrink-0">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              {Number((store as any).rating).toFixed(1)}
                            </span>
                          )}
                        </div>
                        <h3
                          onClick={() => onNavigate('store-detail', store.slug)}
                          className="font-bold text-base text-[var(--theme-text-primary)] group-hover:text-[var(--theme-primary)] transition leading-snug truncate cursor-pointer"
                        >
                          {store.name}
                        </h3>
                      </div>
                    </div>

                    <p className="mt-2.5 text-xs text-[var(--theme-text-secondary)] line-clamp-2 leading-relaxed">
                      {store.description}
                    </p>
                  </div>

                  <div style={{ borderColor: 'var(--theme-card-border)' }} className="pt-3 border-t flex items-center justify-between text-xs text-[var(--theme-text-secondary)]">
                    <div className="flex items-center gap-1 min-w-0">
                      <MapPin className="w-3.5 h-3.5 opacity-70 shrink-0" />
                      <span className="truncate">{store.neighborhood}</span>
                    </div>
                    <div className="font-semibold text-[var(--theme-text-primary)] tabular-nums shrink-0">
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
                    className="w-full py-2.5 rounded-xl hover:brightness-110 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    Ver Loja e Catálogo
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

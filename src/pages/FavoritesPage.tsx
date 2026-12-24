// Shop da Cidade - User Favorites Page (/favoritos)
import { Heart, MapPin, ShoppingBag, Star, Store, Wrench } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { FavoriteButton } from '../components/FavoriteButton';
import { useAuth } from '../context/AuthContext';
import { useFavorites } from '../context/FavoritesContext';
import { apiRequest, formatBRL } from '../services/api';
import { getStoreStatus } from '../utils/storeSchedule';

interface FavoritesPageProps {
  onNavigate: (view: string, param?: string) => void;
}

const FALLBACK_IMG = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&q=80';

export const FavoritesPage: React.FC<FavoritesPageProps> = ({ onNavigate }) => {
  const { user, openAuthModal } = useAuth();
  const { ids } = useFavorites();

  const [tab, setTab] = useState<'products' | 'stores' | 'providers'>('products');
  const [stores, setStores] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const loadFavorites = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiRequest<{ stores: any[]; products: any[]; providers: any[] }>('/api/favorites');
      setStores(res.stores || []);
      setProducts(res.products || []);
      setProviders(res.providers || []);
    } catch {
      // keep existing
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadFavorites();
  }, [loadFavorites, ids.product.size, ids.store.size, ids.provider.size]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <Heart className="w-12 h-12 mx-auto text-rose-400" />
        <h1 className="text-xl font-bold text-[var(--theme-text-primary)]">Seus Favoritos</h1>
        <p className="text-sm text-[var(--theme-text-secondary)]">
          Entre na sua conta para salvar lojas, produtos e prestadores de Canaã dos Carajás e voltar quando quiser.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          style={{
            backgroundColor: 'var(--theme-primary)',
            color: 'var(--theme-primary-text)'
          }}
          className="px-6 py-2.5 rounded-xl text-sm font-bold cursor-pointer hover:brightness-110 transition"
        >
          Entrar na minha conta
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[var(--theme-text-primary)]">Meus Favoritos</h1>
          <p className="text-sm text-[var(--theme-text-secondary)] mt-0.5">
            Itens salvos para você acompanhar preços e voltar rapidinho
          </p>
        </div>

        <div
          style={{
            backgroundColor: 'var(--theme-card-bg)',
            borderColor: 'var(--theme-card-border)'
          }}
          className="inline-flex rounded-xl border p-1 gap-1 self-start"
        >
          {[
            { key: 'products', label: 'Produtos', count: products.length },
            { key: 'stores', label: 'Lojas', count: stores.length },
            { key: 'providers', label: 'Serviços', count: providers.length }
          ].map(t => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as any)}
              style={
                tab === t.key
                  ? { backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }
                  : undefined
              }
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer tabular-nums ${
                tab === t.key ? '' : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              {t.label} ({t.count})
            </button>
          ))}
        </div>
      </div>

      {loading && products.length === 0 && stores.length === 0 && providers.length === 0 ? (
        <p className="text-sm text-[var(--theme-text-secondary)] py-12 text-center">Carregando seus favoritos...</p>
      ) : tab === 'products' ? (
        products.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="w-10 h-10 opacity-30" />}
            title="Nenhum produto salvo ainda"
            actionLabel="Explorar produtos"
            onAction={() => onNavigate('products')}
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {products.map(p => {
              const promo = p.promotional_price && Number(p.promotional_price) > 0 && Number(p.promotional_price) < Number(p.price);
              const price = promo ? Number(p.promotional_price) : Number(p.price);
              return (
                <div
                  key={p.id}
                  onClick={() => onNavigate('product-detail', p.slug || p.id)}
                  style={{
                    backgroundColor: 'var(--theme-card-bg)',
                    borderColor: 'var(--theme-card-border)'
                  }}
                  className="rounded-2xl border overflow-hidden hover:shadow-md transition cursor-pointer flex flex-col"
                >
                  <div className="relative aspect-square bg-slate-100 overflow-hidden">
                    <img
                      src={p.image_url || FALLBACK_IMG}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      onError={e => {
                        (e.currentTarget as HTMLImageElement).src = FALLBACK_IMG;
                      }}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2 right-2">
                      <FavoriteButton targetType="product" targetId={p.id} />
                    </div>
                  </div>
                  <div className="p-3 space-y-1 flex-1 flex flex-col">
                    <span className="text-[11px] text-[var(--theme-text-secondary)] truncate">{p.store_name}</span>
                    <h3 className="text-xs font-bold text-[var(--theme-text-primary)] line-clamp-2 flex-1">{p.name}</h3>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-sm font-extrabold text-[var(--theme-primary)] tabular-nums">
                        {formatBRL(price)}
                      </span>
                      {Number(p.rating || 0) > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          {Number(p.rating).toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'stores' ? (
        stores.length === 0 ? (
          <EmptyState
            icon={<Store className="w-10 h-10 opacity-30" />}
            title="Nenhuma loja salva ainda"
            actionLabel="Explorar lojas"
            onAction={() => onNavigate('stores')}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {stores.map(s => {
              const st = getStoreStatus(s);
              return (
                <div
                  key={s.id}
                  onClick={() => onNavigate('store-detail', s.slug)}
                  style={{
                    backgroundColor: 'var(--theme-card-bg)',
                    borderColor: 'var(--theme-card-border)'
                  }}
                  className="rounded-2xl border p-4 flex items-start gap-3.5 hover:shadow-md transition cursor-pointer"
                >
                  <img
                    src={s.logo_url || FALLBACK_IMG}
                    alt={s.name}
                    referrerPolicy="no-referrer"
                    onError={e => {
                      (e.currentTarget as HTMLImageElement).src = FALLBACK_IMG;
                    }}
                    className="w-14 h-14 rounded-xl object-cover border border-[var(--theme-card-border)] shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-[var(--theme-text-primary)] truncate">{s.name}</h3>
                      <FavoriteButton targetType="store" targetId={s.id} />
                    </div>
                    <p className="text-xs text-[var(--theme-text-secondary)] truncate">
                      {s.category} · {s.neighborhood || 'Canaã dos Carajás'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] pt-0.5">
                      <span className={`font-semibold ${st.isOpen ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {st.isOpen ? 'Aberto agora' : st.statusText}
                      </span>
                      {Number(s.rating || 0) > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5 font-semibold tabular-nums">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            {Number(s.rating).toFixed(1)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : providers.length === 0 ? (
        <EmptyState
          icon={<Wrench className="w-10 h-10 opacity-30" />}
          title="Nenhum prestador salvo ainda"
          actionLabel="Explorar serviços"
          onAction={() => onNavigate('services')}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {providers.map(sp => (
            <div
              key={sp.id}
              onClick={() => onNavigate('provider-detail', sp.slug)}
              style={{
                backgroundColor: 'var(--theme-card-bg)',
                borderColor: 'var(--theme-card-border)'
              }}
              className="rounded-2xl border p-4 flex items-start gap-3.5 hover:shadow-md transition cursor-pointer"
            >
              <img
                src={sp.photo_url || FALLBACK_IMG}
                alt={sp.business_name}
                referrerPolicy="no-referrer"
                onError={e => {
                  (e.currentTarget as HTMLImageElement).src = FALLBACK_IMG;
                }}
                className="w-14 h-14 rounded-xl object-cover border border-[var(--theme-card-border)] shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-[var(--theme-text-primary)] truncate">{sp.business_name}</h3>
                  <FavoriteButton targetType="provider" targetId={sp.id} />
                </div>
                <p className="text-xs text-[var(--theme-text-secondary)] truncate">
                  {sp.category_name || sp.specialty || 'Serviço local'}
                </p>
                <div className="flex items-center gap-2 text-[11px] text-[var(--theme-text-secondary)]">
                  {Number(sp.total_reviews || 0) > 0 && (
                    <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--theme-text-primary)] tabular-nums">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {Number(sp.rating_average || 5).toFixed(1)} ({sp.total_reviews})
                    </span>
                  )}
                  {sp.starting_price && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5 font-semibold tabular-nums">
                        <MapPin className="w-3 h-3 opacity-0 w-0" />
                        A partir de {formatBRL(Number(sp.starting_price))}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  actionLabel: string;
  onAction: () => void;
}> = ({ icon, title, actionLabel, onAction }) => (
  <div
    style={{
      backgroundColor: 'var(--theme-card-bg)',
      borderColor: 'var(--theme-card-border)'
    }}
    className="rounded-2xl border py-16 px-4 text-center space-y-3"
  >
    <div className="flex justify-center">{icon}</div>
    <p className="text-sm font-bold text-[var(--theme-text-primary)]">{title}</p>
    <button
      type="button"
      onClick={onAction}
      style={{
        backgroundColor: 'var(--theme-primary)',
        color: 'var(--theme-primary-text)'
      }}
      className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer hover:brightness-110 transition"
    >
      {actionLabel}
    </button>
  </div>
);

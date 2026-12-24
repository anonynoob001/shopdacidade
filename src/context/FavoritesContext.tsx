// Shop da Cidade - Favorites Context (Synced with server /api/favorites)
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { useAuth } from './AuthContext';

export type FavoriteTargetType = 'store' | 'product' | 'provider';

interface FavoritesContextType {
  ids: Record<FavoriteTargetType, Set<string>>;
  totalCount: number;
  isFavorite: (type: FavoriteTargetType, id: string) => boolean;
  toggleFavorite: (type: FavoriteTargetType, id: string) => Promise<boolean>;
  refreshFavorites: () => Promise<void>;
}

const emptySets = (): Record<FavoriteTargetType, Set<string>> => ({
  store: new Set(),
  product: new Set(),
  provider: new Set()
});

const FavoritesContext = createContext<FavoritesContextType | undefined>(undefined);

export const FavoritesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, openAuthModal } = useAuth();
  const [ids, setIds] = useState<Record<FavoriteTargetType, Set<string>>>(emptySets);

  const refreshFavorites = useCallback(async () => {
    if (!user) {
      setIds(emptySets());
      return;
    }
    try {
      const res = await apiRequest<{ ids: Record<FavoriteTargetType, string[]> }>('/api/favorites');
      setIds({
        store: new Set(res?.ids?.store || []),
        product: new Set(res?.ids?.product || []),
        provider: new Set(res?.ids?.provider || [])
      });
    } catch {
      // Keep current state silently if unreachable
    }
  }, [user]);

  useEffect(() => {
    refreshFavorites();
  }, [refreshFavorites]);

  const isFavorite = useCallback(
    (type: FavoriteTargetType, id: string) => Boolean(ids[type]?.has(id)),
    [ids]
  );

  const toggleFavorite = useCallback(
    async (type: FavoriteTargetType, id: string): Promise<boolean> => {
      if (!user) {
        openAuthModal('login');
        return false;
      }
      const prev = ids[type].has(id);
      setIds(curr => {
        const next = new Set(curr[type]);
        if (prev) next.delete(id);
        else next.add(id);
        return { ...curr, [type]: next };
      });
      try {
        const res = await apiRequest<{ isFavorite: boolean }>('/api/favorites/toggle', {
          method: 'POST',
          body: JSON.stringify({ target_type: type, target_id: id })
        });
        const actual = Boolean(res.isFavorite);
        setIds(curr => {
          const next = new Set(curr[type]);
          if (actual) next.add(id);
          else next.delete(id);
          return { ...curr, [type]: next };
        });
        return actual;
      } catch {
        // Revert optimistic update on failure
        setIds(curr => {
          const next = new Set(curr[type]);
          if (prev) next.add(id);
          else next.delete(id);
          return { ...curr, [type]: next };
        });
        return prev;
      }
    },
    [user, ids, openAuthModal]
  );

  const totalCount = ids.store.size + ids.product.size + ids.provider.size;

  return (
    <FavoritesContext.Provider value={{ ids, totalCount, isFavorite, toggleFavorite, refreshFavorites }}>
      {children}
    </FavoritesContext.Provider>
  );
};

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error('useFavorites must be used inside FavoritesProvider');
  return ctx;
}

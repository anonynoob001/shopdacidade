// Shop da Cidade - Reusable Favorite Heart Button
import { Heart } from 'lucide-react';
import React from 'react';
import { FavoriteTargetType, useFavorites } from '../context/FavoritesContext';

interface FavoriteButtonProps {
  targetType: FavoriteTargetType;
  targetId: string;
  className?: string;
  size?: 'sm' | 'md';
  label?: string;
}

export const FavoriteButton: React.FC<FavoriteButtonProps> = ({
  targetType,
  targetId,
  className = '',
  size = 'sm',
  label
}) => {
  const { isFavorite, toggleFavorite } = useFavorites();
  const active = isFavorite(targetType, targetId);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleFavorite(targetType, targetId);
  };

  if (label) {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label={active ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
        aria-pressed={active}
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
          active
            ? 'bg-rose-50 border-rose-200 text-rose-700'
            : 'bg-white border-[var(--theme-card-border)] text-[var(--theme-text-secondary)] hover:text-rose-600'
        } ${className}`}
      >
        <Heart className={`w-4 h-4 ${active ? 'fill-rose-600 text-rose-600' : ''}`} />
        <span>{active ? 'Favoritado' : label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={active ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
      aria-pressed={active}
      title={active ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
      className={`${
        size === 'md' ? 'w-10 h-10' : 'w-8 h-8'
      } rounded-full flex items-center justify-center border shadow-xs transition cursor-pointer active:scale-95 ${
        active
          ? 'bg-rose-50 border-rose-200 text-rose-600'
          : 'bg-white/95 border-slate-200 text-slate-600 hover:text-rose-600'
      } ${className}`}
    >
      <Heart className={`${size === 'md' ? 'w-4.5 h-4.5' : 'w-4 h-4'} ${active ? 'fill-rose-600 text-rose-600' : ''}`} />
    </button>
  );
};

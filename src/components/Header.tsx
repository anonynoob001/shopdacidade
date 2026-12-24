// Shop da Cidade - Header Component
import {
  Briefcase,
  ChevronDown,
  Heart,
  LogOut,
  MapPin,
  Menu,
  Package,
  Search,
  Shield,
  ShoppingBag,
  Store,
  Wrench,
  X
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useFavorites } from '../context/FavoritesContext';
import { useSiteTheme } from '../context/ThemeContext';
import { CANAA_NEIGHBORHOODS } from '../services/api';
import { NotificationsBell } from './NotificationsBell';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  currentView: string;
  onNavigate: (view: string, param?: string) => void;
  selectedNeighborhood: string;
  onSelectNeighborhood: (bairro: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onSearchSubmit: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  onNavigate,
  selectedNeighborhood,
  onSelectNeighborhood,
  searchQuery,
  onSearchChange,
  onSearchSubmit
}) => {
  const { user, openAuthModal, logout } = useAuth();
  const { totalItemCount } = useCart();
  const { totalCount: favoritesCount } = useFavorites();
  const { settings } = useSiteTheme();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    if (isUserMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isUserMenuOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      onSearchSubmit();
    }
  };

  return (
    <header
      style={{
        backgroundColor: 'var(--theme-header-bg)',
        color: 'var(--theme-header-text)',
        borderColor: 'color-mix(in srgb, var(--theme-header-text) 12%, transparent)'
      }}
      className="sticky top-0 z-40 border-b shadow-sm transition-colors"
    >
      {/* Slim Dismissible Top Notice Bar */}
      {settings.banner_notice && !noticeDismissed && (
        <div
          style={{
            backgroundColor: 'var(--theme-notice-bg)',
            color: 'var(--theme-notice-text)'
          }}
          className="px-4 py-1 text-center text-[11px] font-semibold flex items-center justify-center gap-2 relative transition-colors"
        >
          <span className="truncate max-w-4xl">{settings.banner_notice}</span>
          <button
            type="button"
            onClick={() => setNoticeDismissed(true)}
            aria-label="Fechar aviso"
            className="opacity-75 hover:opacity-100 p-0.5 rounded transition cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Navigation Bar */}
      <div className="max-w-7xl mx-auto px-4 py-2.5 sm:py-3">
        <div className="flex items-center justify-between gap-3 sm:gap-5">
          {/* Logo Oficial Shop da Cidade */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center text-left group cursor-pointer shrink-0 py-0.5"
            title="Ir para a página inicial"
          >
            <img
              src={settings.site_logo_url || '/shop-da-cidade-logo-transparente.png'}
              alt={settings.platform_name || 'Shop da Cidade'}
              className="h-9 sm:h-11 w-auto max-w-[155px] sm:max-w-[195px] object-contain transition-transform duration-200 group-hover:scale-[1.02]"
            />
          </button>

          {/* Desktop Integrated Location + Search Bar */}
          <div className="hidden md:flex flex-1 max-w-xl items-center">
            <div
              style={{
                backgroundColor: 'var(--theme-header-input-bg)',
                color: 'var(--theme-header-text)',
                borderColor: 'color-mix(in srgb, var(--theme-header-text) 16%, transparent)'
              }}
              className="w-full flex items-center rounded-xl border focus-within:border-[var(--theme-primary)] transition overflow-hidden"
            >
              {/* Integrated Neighborhood Selector */}
              <div
                style={{ borderColor: 'color-mix(in srgb, var(--theme-header-text) 14%, transparent)' }}
                className="relative flex items-center pl-2.5 pr-1 border-r shrink-0"
              >
                <MapPin style={{ color: 'var(--theme-accent)' }} className="w-3.5 h-3.5 shrink-0" />
                <select
                  aria-label="Selecionar bairro"
                  value={selectedNeighborhood}
                  onChange={e => onSelectNeighborhood(e.target.value)}
                  style={{ color: 'var(--theme-header-text)' }}
                  className="bg-transparent border-none text-xs font-semibold pl-1.5 pr-5 py-2 focus:outline-none focus:ring-0 cursor-pointer appearance-none max-w-[140px] truncate"
                >
                  <option value="" style={{ backgroundColor: 'var(--theme-card-bg)', color: 'var(--theme-text-primary)' }}>
                    {settings.city_name || 'Canaã'} (Todos)
                  </option>
                  {CANAA_NEIGHBORHOODS.map(b => (
                    <option
                      key={b}
                      value={b}
                      style={{ backgroundColor: 'var(--theme-card-bg)', color: 'var(--theme-text-primary)' }}
                    >
                      {b}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3 h-3 opacity-60 pointer-events-none -ml-4 mr-1.5" />
              </div>

              {/* Search Input */}
              <div className="relative flex-1 flex items-center">
                <Search className="w-4 h-4 opacity-50 ml-3 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => onSearchChange(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Buscar lojas, produtos ou serviços..."
                  style={{ color: 'var(--theme-header-text)' }}
                  className="w-full px-2.5 py-2 bg-transparent text-xs sm:text-sm placeholder:opacity-55 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={onSearchSubmit}
                  style={{
                    backgroundColor: 'var(--theme-accent)',
                    color: 'var(--theme-accent-text)'
                  }}
                  className="mr-1 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer hover:brightness-110 active:scale-95 whitespace-nowrap shrink-0"
                >
                  Buscar
                </button>
              </div>
            </div>
          </div>

          {/* Actions: Navigation links, PWA Install, Cart & Account */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <nav className="hidden lg:flex items-center gap-5 text-sm font-medium mr-2">
              {[
                { key: 'stores', label: 'Lojas' },
                { key: 'services', label: 'Serviços' },
                { key: 'products', label: 'Produtos' }
              ].map(link => {
                const isActive = currentView === link.key;
                return (
                  <button
                    key={link.key}
                    type="button"
                    onClick={() => onNavigate(link.key)}
                    style={isActive ? { color: 'var(--theme-accent)' } : undefined}
                    className={`relative py-1.5 text-sm transition cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive ? 'font-bold' : 'opacity-85 hover:opacity-100'
                    }`}
                  >
                    {link.label}
                    {isActive && (
                      <span
                        style={{ backgroundColor: 'var(--theme-accent)' }}
                        className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="hidden xl:block">
              <PWAInstallButton />
            </div>

            {/* Notifications Bell (Logged-in users) */}
            <NotificationsBell onNavigate={onNavigate} />

            {/* Cart Button with Count Badge */}
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              style={{
                backgroundColor: 'var(--theme-header-input-bg)',
                color: 'var(--theme-header-text)',
                borderColor: 'color-mix(in srgb, var(--theme-header-text) 16%, transparent)'
              }}
              className="relative p-2 rounded-xl border hover:brightness-110 transition cursor-pointer shrink-0"
              title="Ver meu carrinho"
              aria-label="Ver meu carrinho"
            >
              <ShoppingBag className="w-5 h-5" />
              {totalItemCount > 0 && (
                <span
                  style={{
                    backgroundColor: 'var(--theme-accent)',
                    color: 'var(--theme-accent-text)'
                  }}
                  className="absolute -top-1.5 -right-1.5 text-[10px] font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center shadow tabular-nums"
                >
                  {totalItemCount > 9 ? '9+' : totalItemCount}
                </span>
              )}
            </button>

            {/* User Account Button or Menu */}
            {user ? (
              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  style={{
                    backgroundColor: 'var(--theme-header-input-bg)',
                    color: 'var(--theme-header-text)',
                    borderColor: 'color-mix(in srgb, var(--theme-header-text) 16%, transparent)'
                  }}
                  className="flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-xl border text-xs sm:text-sm font-semibold transition cursor-pointer hover:brightness-110"
                >
                  <div
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--theme-primary) 22%, transparent)',
                      color: 'var(--theme-accent)'
                    }}
                    className="w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0"
                  >
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="hidden sm:inline max-w-[96px] truncate">{user.name.split(' ')[0]}</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-65 shrink-0" />
                </button>

                {isUserMenuOpen && (
                  <div
                    style={{
                      backgroundColor: 'var(--theme-card-bg)',
                      borderColor: 'var(--theme-card-border)',
                      color: 'var(--theme-text-primary)'
                    }}
                    className="absolute right-0 mt-2 w-60 rounded-2xl border shadow-xl py-2 z-50"
                  >
                    <div
                      style={{ borderColor: 'var(--theme-card-border)' }}
                      className="px-4 py-2.5 border-b mb-1"
                    >
                      <p className="text-xs font-bold truncate">{user.name}</p>
                      <p style={{ color: 'var(--theme-text-secondary)' }} className="text-[11px] truncate">
                        {user.email}
                      </p>
                      <span
                        style={{ color: 'var(--theme-primary)' }}
                        className="inline-block mt-1 text-[10px] font-bold uppercase tracking-wider"
                      >
                        Perfil: {user.role}
                      </span>
                    </div>

                    {['superadmin', 'admin'].includes(user.role) && (
                      <button
                        type="button"
                        onClick={() => { onNavigate('admin'); setIsUserMenuOpen(false); }}
                        className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 text-amber-600 hover:bg-black/5 font-semibold cursor-pointer"
                      >
                        <Shield className="w-4 h-4 shrink-0" />
                        Painel Central Admin
                      </button>
                    )}

                    {['lojista', 'superadmin', 'admin'].includes(user.role) && (
                      <button
                        type="button"
                        onClick={() => { onNavigate('merchant'); setIsUserMenuOpen(false); }}
                        className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 hover:bg-black/5 font-medium cursor-pointer"
                      >
                        <Store style={{ color: 'var(--theme-primary)' }} className="w-4 h-4 shrink-0" />
                        Painel do Lojista
                      </button>
                    )}

                    {['prestador', 'superadmin', 'admin'].includes(user.role) && (
                      <button
                        type="button"
                        onClick={() => { onNavigate('provider'); setIsUserMenuOpen(false); }}
                        className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 hover:bg-black/5 font-medium cursor-pointer"
                      >
                        <Wrench style={{ color: 'var(--theme-accent)' }} className="w-4 h-4 shrink-0" />
                        Painel do Prestador
                      </button>
                    )}

                    <div style={{ borderColor: 'var(--theme-card-border)' }} className="border-t my-1" />

                    <button
                      type="button"
                      onClick={() => { onNavigate('my-orders'); setIsUserMenuOpen(false); }}
                      className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 hover:bg-black/5 cursor-pointer"
                    >
                      <Package style={{ color: 'var(--theme-text-secondary)' }} className="w-4 h-4 shrink-0" />
                      Meus Pedidos
                    </button>
                    <button
                      type="button"
                      onClick={() => { onNavigate('my-quotes'); setIsUserMenuOpen(false); }}
                      className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 hover:bg-black/5 cursor-pointer"
                    >
                      <Briefcase style={{ color: 'var(--theme-text-secondary)' }} className="w-4 h-4 shrink-0" />
                      Meus Orçamentos
                    </button>
                    <button
                      type="button"
                      onClick={() => { onNavigate('favorites'); setIsUserMenuOpen(false); }}
                      className="w-full text-left px-4 py-2 text-xs flex items-center justify-between hover:bg-black/5 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Heart className="w-4 h-4 shrink-0 text-rose-500" />
                        Meus Favoritos
                      </span>
                      {favoritesCount > 0 && (
                        <span className="text-[10px] font-bold text-rose-600 tabular-nums">{favoritesCount}</span>
                      )}
                    </button>

                    <div style={{ borderColor: 'var(--theme-card-border)' }} className="border-t my-1" />

                    <button
                      type="button"
                      onClick={() => { logout(); setIsUserMenuOpen(false); }}
                      className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 text-rose-600 hover:bg-rose-50 font-medium cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      Sair da Conta
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                style={{
                  backgroundColor: 'var(--theme-accent)',
                  color: 'var(--theme-accent-text)'
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition active:scale-95 cursor-pointer hover:brightness-110 whitespace-nowrap shrink-0"
              >
                Entrar
              </button>
            )}

            {/* Mobile Hamburger toggle */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              style={{
                backgroundColor: 'var(--theme-header-input-bg)',
                color: 'var(--theme-header-text)',
                borderColor: 'color-mix(in srgb, var(--theme-header-text) 16%, transparent)'
              }}
              className="lg:hidden p-2 rounded-xl border cursor-pointer shrink-0"
              aria-label="Abrir menu"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Compact Search + Neighborhood Bar */}
        <div className="md:hidden mt-2.5 flex items-center gap-2">
          <div
            style={{
              backgroundColor: 'var(--theme-header-input-bg)',
              color: 'var(--theme-header-text)',
              borderColor: 'color-mix(in srgb, var(--theme-header-text) 16%, transparent)'
            }}
            className="flex-1 flex items-center rounded-xl border overflow-hidden"
          >
            <Search className="w-4 h-4 opacity-55 ml-3 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => onSearchChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Buscar em Canaã..."
              style={{ color: 'var(--theme-header-text)' }}
              className="w-full px-2.5 py-2 bg-transparent text-xs placeholder:opacity-55 focus:outline-none"
            />
            <button
              type="button"
              onClick={onSearchSubmit}
              style={{
                backgroundColor: 'var(--theme-accent)',
                color: 'var(--theme-accent-text)'
              }}
              className="mr-1 px-3 py-1 rounded-lg text-xs font-bold cursor-pointer shrink-0"
            >
              Ir
            </button>
          </div>

          <div
            style={{
              backgroundColor: 'var(--theme-header-input-bg)',
              color: 'var(--theme-header-text)',
              borderColor: 'color-mix(in srgb, var(--theme-header-text) 16%, transparent)'
            }}
            className="relative flex items-center rounded-xl border px-2 py-2 max-w-[125px] shrink-0"
          >
            <MapPin style={{ color: 'var(--theme-accent)' }} className="w-3.5 h-3.5 shrink-0" />
            <select
              aria-label="Selecionar bairro"
              value={selectedNeighborhood}
              onChange={e => onSelectNeighborhood(e.target.value)}
              style={{ color: 'var(--theme-header-text)' }}
              className="bg-transparent border-none text-[11px] font-semibold pl-1 pr-3 focus:outline-none cursor-pointer appearance-none w-full truncate"
            >
              <option value="" style={{ backgroundColor: 'var(--theme-card-bg)', color: 'var(--theme-text-primary)' }}>
                Bairros
              </option>
              {CANAA_NEIGHBORHOODS.map(b => (
                <option
                  key={b}
                  value={b}
                  style={{ backgroundColor: 'var(--theme-card-bg)', color: 'var(--theme-text-primary)' }}
                >
                  {b}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 opacity-60 pointer-events-none -ml-3 shrink-0" />
          </div>
        </div>
      </div>

      {/* Theme-Synced Mobile Drawer Menu */}
      {isMobileMenuOpen && (
        <div
          style={{
            backgroundColor: 'var(--theme-card-bg)',
            borderColor: 'var(--theme-card-border)',
            color: 'var(--theme-text-primary)'
          }}
          className="lg:hidden border-b px-4 py-4 space-y-3 shadow-lg"
        >
          <div
            style={{ borderColor: 'var(--theme-card-border)' }}
            className="grid grid-cols-3 gap-2 pb-3 border-b text-center text-xs"
          >
            <button
              type="button"
              onClick={() => { onNavigate('stores'); setIsMobileMenuOpen(false); }}
              style={{
                backgroundColor: 'var(--theme-page-bg)',
                color: 'var(--theme-text-primary)',
                borderColor: 'var(--theme-card-border)'
              }}
              className="p-2.5 rounded-xl border font-semibold cursor-pointer"
            >
              Lojas
            </button>
            <button
              type="button"
              onClick={() => { onNavigate('services'); setIsMobileMenuOpen(false); }}
              style={{
                backgroundColor: 'var(--theme-page-bg)',
                color: 'var(--theme-text-primary)',
                borderColor: 'var(--theme-card-border)'
              }}
              className="p-2.5 rounded-xl border font-semibold cursor-pointer"
            >
              Serviços
            </button>
            <button
              type="button"
              onClick={() => { onNavigate('products'); setIsMobileMenuOpen(false); }}
              style={{
                backgroundColor: 'var(--theme-page-bg)',
                color: 'var(--theme-text-primary)',
                borderColor: 'var(--theme-card-border)'
              }}
              className="p-2.5 rounded-xl border font-semibold cursor-pointer"
            >
              Produtos
            </button>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => { onNavigate('partner-register'); setIsMobileMenuOpen(false); }}
              style={{ color: 'var(--theme-primary)' }}
              className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-black/5 font-bold cursor-pointer"
            >
              + Cadastrar Loja ou Serviço em Canaã
            </button>
            <button
              type="button"
              onClick={() => { onNavigate('my-orders'); setIsMobileMenuOpen(false); }}
              className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-black/5 font-medium cursor-pointer"
            >
              Meus Pedidos e Rastreio
            </button>
            <button
              type="button"
              onClick={() => { onNavigate('my-quotes'); setIsMobileMenuOpen(false); }}
              className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-black/5 font-medium cursor-pointer"
            >
              Meus Orçamentos de Serviços
            </button>
            <button
              type="button"
              onClick={() => { onNavigate('favorites'); setIsMobileMenuOpen(false); }}
              className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-black/5 font-medium cursor-pointer flex items-center justify-between"
            >
              <span>Meus Favoritos</span>
              {favoritesCount > 0 && (
                <span className="text-[10px] font-bold text-rose-600 tabular-nums">{favoritesCount}</span>
              )}
            </button>
          </div>

          <div className="pt-1">
            <PWAInstallButton />
          </div>
        </div>
      )}
    </header>
  );
};

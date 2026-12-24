// Shop da Cidade - Header Notification Bell & Dropdown
import { Bell, CheckCheck } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatDateBR } from '../services/api';
import { AppNotification } from '../worker/types';

interface NotificationsBellProps {
  onNavigate: (view: string, param?: string) => void;
}

export const NotificationsBell: React.FC<NotificationsBellProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiRequest<{ notifications: AppNotification[]; unreadCount: number }>('/api/notifications');
      setNotifications(res.notifications || []);
      setUnreadCount(Number(res.unreadCount || 0));
    } catch {
      // ignore transient error
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 45000);
    return () => window.clearInterval(timer);
  }, [user, loadNotifications]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  if (!user) return null;

  const handleToggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      await loadNotifications();
      setLoading(false);
    }
  };

  const handleReadAll = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      setNotifications(prev => prev.map(n => ({ ...n, is_read: 1 })));
      setUnreadCount(0);
    } catch {}
  };

  const navigateFromLink = (url?: string | null) => {
    if (!url) return;
    const storeMatch = url.match(/^\/loja\/([^/?#]+)/);
    const prodMatch = url.match(/^\/produto\/([^/?#]+)/);
    const provMatch = url.match(/^\/prestador\/([^/?#]+)/);
    const orderMatch = url.match(/^\/pedido\/([^/?#]+)/);
    if (storeMatch) onNavigate('store-detail', storeMatch[1]);
    else if (prodMatch) onNavigate('product-detail', prodMatch[1]);
    else if (provMatch) onNavigate('provider-detail', provMatch[1]);
    else if (orderMatch) onNavigate('order-confirmation', orderMatch[1]);
    else if (url.startsWith('/merchant')) onNavigate('merchant');
    else if (url.startsWith('/pedidos')) onNavigate('my-orders');
    else if (url.startsWith('/prestador')) onNavigate('provider');
  };

  const handleClickItem = async (n: AppNotification) => {
    if (!n.is_read) {
      setNotifications(prev => prev.map(x => (x.id === n.id ? { ...x, is_read: 1 } : x)));
      setUnreadCount(c => Math.max(0, c - 1));
      apiRequest(`/api/notifications/${n.id}/read`, { method: 'PATCH' }).catch(() => {});
    }
    setOpen(false);
    navigateFromLink(n.link_url);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={handleToggle}
        style={{
          backgroundColor: 'var(--theme-header-input-bg)',
          color: 'var(--theme-header-text)',
          borderColor: 'color-mix(in srgb, var(--theme-header-text) 16%, transparent)'
        }}
        className="relative p-2 rounded-xl border hover:brightness-110 transition cursor-pointer shrink-0"
        title="Notificações"
        aria-label="Notificações"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span
            style={{
              backgroundColor: 'var(--theme-accent)',
              color: 'var(--theme-accent-text)'
            }}
            className="absolute -top-1.5 -right-1.5 text-[10px] font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center shadow tabular-nums"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{
            backgroundColor: 'var(--theme-card-bg)',
            borderColor: 'var(--theme-card-border)',
            color: 'var(--theme-text-primary)'
          }}
          className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border shadow-xl z-50 overflow-hidden"
        >
          <div
            style={{ borderColor: 'var(--theme-card-border)' }}
            className="px-4 py-3 border-b flex items-center justify-between"
          >
            <span className="text-xs font-bold">Notificações</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleReadAll}
                style={{ color: 'var(--theme-primary)' }}
                className="text-[11px] font-semibold flex items-center gap-1 hover:underline cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Marcar lidas
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[var(--theme-card-border)]">
            {loading && notifications.length === 0 ? (
              <p className="p-6 text-center text-xs text-[var(--theme-text-secondary)]">Carregando...</p>
            ) : notifications.length === 0 ? (
              <p className="p-6 text-center text-xs text-[var(--theme-text-secondary)]">
                Nenhuma notificação por enquanto.
              </p>
            ) : (
              notifications.map(n => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleClickItem(n)}
                  className={`w-full text-left px-4 py-3 hover:bg-black/5 transition cursor-pointer ${
                    n.is_read ? 'opacity-70' : 'bg-[var(--theme-primary)]/5'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold leading-snug">{n.title}</span>
                    {!n.is_read && (
                      <span className="text-[10px] font-bold text-[var(--theme-primary)] shrink-0">Nova</span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5 leading-relaxed">
                    {n.message}
                  </p>
                  <span className="text-[10px] text-[var(--theme-text-secondary)] opacity-75 mt-1 block">
                    {formatDateBR(n.created_at)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// Shop da Cidade - Authentication & User Context (HttpOnly Cookie Session & 2FA)
import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { Courier, ServiceProvider, Store, User, UserRole } from '../worker/types';

export interface LoginResult {
  twoFactorRequired?: boolean;
  tempToken?: string;
  requires2FASetup?: boolean;
  message?: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  confirm_password: string;
  phone: string;
  cpf_cnpj?: string;
  role?: UserRole;
  terms_accepted: boolean;
  captcha_id?: string;
  captcha_answer?: string;
  store_name?: string;
  category?: string;
  neighborhood?: string;
  street?: string;
  number?: string;
  business_name?: string;
  specialty?: string;
  category_id?: string;
}

interface AuthContextType {
  user: User | null;
  store: Store | null;
  provider: ServiceProvider | null;
  courier: Courier | null;
  isLoading: boolean;
  isAuthModalOpen: boolean;
  authModalMode: 'login' | 'register';
  openAuthModal: (mode?: 'login' | 'register') => void;
  closeAuthModal: () => void;
  login: (
    email: string,
    password: string,
    captcha?: { captcha_id?: string; captcha_answer?: string }
  ) => Promise<LoginResult | void>;
  login2FA: (tempToken: string, code: string) => Promise<void>;
  register: (data: RegisterPayload) => Promise<{ requires2FASetup?: boolean }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [provider, setProvider] = useState<ServiceProvider | null>(null);
  const [courier, setCourier] = useState<Courier | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');

  const refreshUser = async () => {
    try {
      const res = await apiRequest<{
        user: User | null;
        store?: Store | null;
        provider?: ServiceProvider | null;
        courier?: Courier | null;
      }>('/api/auth/me');
      setUser(res.user || null);
      setStore(res.store || null);
      setProvider(res.provider || null);
      setCourier(res.courier || null);
    } catch {
      setUser(null);
      setStore(null);
      setProvider(null);
      setCourier(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    try {
      localStorage.removeItem('shop_carajas_token');
    } catch {}
    refreshUser();
  }, []);

  const login = async (
    email: string,
    password: string,
    captcha?: { captcha_id?: string; captcha_answer?: string }
  ): Promise<LoginResult | void> => {
    const res = await apiRequest<{
      success: boolean;
      user?: User;
      two_factor_required?: boolean;
      temp_token?: string;
      requires2FASetup?: boolean;
      message?: string;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        captcha_id: captcha?.captcha_id,
        captcha_answer: captcha?.captcha_answer
      })
    });

    if (res.two_factor_required && res.temp_token) {
      return {
        twoFactorRequired: true,
        tempToken: res.temp_token,
        message: res.message
      };
    }

    await refreshUser();
    setIsAuthModalOpen(false);
    return {
      requires2FASetup: Boolean(res.requires2FASetup)
    };
  };

  const login2FA = async (tempToken: string, code: string): Promise<void> => {
    await apiRequest<{ success: boolean; user: User }>('/api/auth/login-2fa', {
      method: 'POST',
      body: JSON.stringify({ temp_token: tempToken, code })
    });
    await refreshUser();
    setIsAuthModalOpen(false);
  };

  const register = async (data: RegisterPayload): Promise<{ requires2FASetup?: boolean }> => {
    const res = await apiRequest<{ success: boolean; user: User; requires2FASetup?: boolean }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    await refreshUser();
    setIsAuthModalOpen(false);
    return { requires2FASetup: Boolean(res.requires2FASetup) };
  };

  const logout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch (e) {
      console.error(e);
    }
    setUser(null);
    setStore(null);
    setProvider(null);
    setCourier(null);
  };

  const openAuthModal = (mode: 'login' | 'register' = 'login') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  const closeAuthModal = () => {
    setIsAuthModalOpen(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        store,
        provider,
        courier,
        isLoading,
        isAuthModalOpen,
        authModalMode,
        openAuthModal,
        closeAuthModal,
        login,
        login2FA,
        register,
        logout,
        refreshUser
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

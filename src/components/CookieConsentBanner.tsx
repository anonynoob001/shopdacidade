// Shop da Cidade - LGPD Cookie Consent Banner & Granular Preferences
import { Check, Cookie, Settings2, ShieldCheck, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';

export interface CookieConsentState {
  necessary: true;
  preferences: boolean;
  analytics: boolean;
  consentVersion: string;
  timestamp: string;
}

const CONSENT_STORAGE_KEY = 'shop_cidade_cookie_consent';
const CURRENT_CONSENT_VERSION = '2.0';

export function readCookieConsent(): CookieConsentState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.necessary === true && parsed.timestamp) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function openCookiePreferencesModal() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shop-cidade:open-cookie-consent'));
  }
}

export const CookieConsentBanner: React.FC<{ onNavigate?: (view: string) => void }> = ({ onNavigate }) => {
  const [storedConsent, setStoredConsent] = useState<CookieConsentState | null>(() => readCookieConsent());
  const [showBanner, setShowBanner] = useState<boolean>(() => !readCookieConsent());
  const [showModal, setShowModal] = useState(false);

  const [prefEnabled, setPrefEnabled] = useState<boolean>(() => storedConsent?.preferences ?? true);
  const [analyticsEnabled, setAnalyticsEnabled] = useState<boolean>(() => storedConsent?.analytics ?? false);

  useEffect(() => {
    const handler = () => {
      const latest = readCookieConsent();
      setPrefEnabled(latest?.preferences ?? true);
      setAnalyticsEnabled(latest?.analytics ?? false);
      setShowModal(true);
    };
    window.addEventListener('shop-cidade:open-cookie-consent', handler);
    return () => window.removeEventListener('shop-cidade:open-cookie-consent', handler);
  }, []);

  const persistConsent = (preferences: boolean, analytics: boolean) => {
    const nextState: CookieConsentState = {
      necessary: true,
      preferences,
      analytics,
      consentVersion: CURRENT_CONSENT_VERSION,
      timestamp: new Date().toISOString()
    };
    try {
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(nextState));
    } catch {}
    setStoredConsent(nextState);
    setShowBanner(false);
    setShowModal(false);
  };

  return (
    <>
      {showBanner && !showModal && (
        <div
          role="dialog"
          aria-label="Aviso de Cookies e Privacidade LGPD"
          className="fixed bottom-16 md:bottom-4 left-4 right-4 md:left-6 md:right-auto md:max-w-lg z-50 bg-slate-950/95 backdrop-blur-md text-white border border-white/15 rounded-2xl p-4 sm:p-5 shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-400/30 flex items-center justify-center shrink-0 mt-0.5">
              <Cookie className="w-5 h-5 text-blue-300" />
            </div>
            <div className="space-y-2 text-xs leading-relaxed">
              <p className="font-bold text-sm text-white">Privacidade e Cookies (LGPD)</p>
              <p className="text-slate-300">
                Utilizamos cookies essenciais de segurança para manter sua sessão protegida e o funcionamento do carrinho. Cookies opcionais lembram seu bairro e melhorias de navegação.
                {onNavigate && (
                  <>
                    {' '}
                    Leia nossa{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('privacy')}
                      className="underline text-amber-300 hover:text-amber-200 font-semibold cursor-pointer"
                    >
                      Política de Privacidade
                    </button>
                    .
                  </>
                )}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => persistConsent(true, true)}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition cursor-pointer"
                >
                  Aceitar todos
                </button>
                <button
                  type="button"
                  onClick={() => persistConsent(false, false)}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-100 font-semibold text-xs border border-white/15 transition cursor-pointer"
                >
                  Recusar não essenciais
                </button>
                <button
                  type="button"
                  onClick={() => setShowModal(true)}
                  className="px-3 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  Personalizar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Preferências de Cookies"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-white text-slate-900 rounded-3xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Preferências de Privacidade e Cookies</h3>
                  <p className="text-[11px] text-slate-500">Conformidade LGPD (Lei nº 13.709/2018)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition cursor-pointer"
                aria-label="Fechar preferências de cookies"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-4">
                <div>
                  <div className="font-bold text-slate-900 flex items-center gap-2">
                    <span>Cookies Estritamente Necessários</span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                      Sempre ativos
                    </span>
                  </div>
                  <p className="text-slate-600 mt-1 leading-relaxed">
                    Garantem autenticação segura por cookie HttpOnly, proteção contra fraudes, acompanhamento de pedido e itens do carrinho.
                  </p>
                </div>
                <input type="checkbox" checked disabled className="w-4 h-4 accent-blue-600 mt-1 shrink-0" />
              </div>

              <label className="p-4 rounded-2xl bg-white border border-slate-200 flex items-start justify-between gap-4 cursor-pointer hover:border-blue-300 transition">
                <div>
                  <div className="font-bold text-slate-900">Cookies de Preferências Regionais</div>
                  <p className="text-slate-600 mt-1 leading-relaxed">
                    Memoriza seu bairro selecionado em Canaã dos Carajás e preferências visuais do tema da plataforma.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefEnabled}
                  onChange={e => setPrefEnabled(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 mt-1 shrink-0 cursor-pointer"
                />
              </label>

              <label className="p-4 rounded-2xl bg-white border border-slate-200 flex items-start justify-between gap-4 cursor-pointer hover:border-blue-300 transition">
                <div>
                  <div className="font-bold text-slate-900">Métricas e Melhoria de Navegação</div>
                  <p className="text-slate-600 mt-1 leading-relaxed">
                    Ajuda a entender quais categorias e buscas precisam de melhorias no marketplace local, sem venda de dados a terceiros.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={analyticsEnabled}
                  onChange={e => setAnalyticsEnabled(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 mt-1 shrink-0 cursor-pointer"
                />
              </label>

              {storedConsent && (
                <p className="text-[11px] text-slate-500">
                  Última atualização registrada em {new Date(storedConsent.timestamp).toLocaleString('pt-BR')} (Versão {storedConsent.consentVersion}).
                </p>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => persistConsent(false, false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition cursor-pointer"
              >
                Recusar opcionais
              </button>
              <button
                type="button"
                onClick={() => persistConsent(prefEnabled, analyticsEnabled)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Salvar preferências
              </button>
              <button
                type="button"
                onClick={() => persistConsent(true, true)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer"
              >
                Aceitar todos
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

// Shop da Cidade - Footer Component (Dynamic Legal Data & Cookie Preferences)
import { Cookie, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useSiteTheme } from '../context/ThemeContext';
import { apiRequest } from '../services/api';
import { openCookiePreferencesModal } from './CookieConsentBanner';

interface FooterProps {
  onNavigate: (view: string) => void;
}

interface FooterLegalInfo {
  companyName?: string;
  cnpj?: string;
  address?: string;
  officialWhatsapp?: string;
  officialEmail?: string;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const { settings } = useSiteTheme();
  const [legalInfo, setLegalInfo] = useState<FooterLegalInfo | null>(null);

  useEffect(() => {
    apiRequest<{ legal: FooterLegalInfo }>('/api/public/legal')
      .then(res => {
        if (res?.legal) setLegalInfo(res.legal);
      })
      .catch(() => {});
  }, []);

  const displayWhatsapp = settings.official_whatsapp || legalInfo?.officialWhatsapp || '';
  const displayEmail = settings.official_email || legalInfo?.officialEmail || 'atendimento@shopdacidade.com.br';

  return (
    <footer
      style={{
        backgroundColor: 'var(--theme-footer-bg)',
        color: 'var(--theme-footer-text)'
      }}
      className="border-t border-white/10 text-sm transition-colors"
    >
      <div className="max-w-7xl mx-auto px-4 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8">
          {/* Brand Info */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2.5">
              <img
                src={settings.site_logo_url || '/shop-da-cidade-logo-transparente.png'}
                alt={settings.platform_name || 'Shop da Cidade'}
                className="h-12 w-auto max-w-[210px] object-contain drop-shadow"
              />
            </div>
            <p className="text-xs opacity-90 leading-relaxed max-w-sm">
              {settings.site_tagline || 'O shopping virtual da sua cidade'}. Desenvolvido para conectar moradores, comércios locais, prestadores de serviços e entregas integradas em {settings.city_name || 'Canaã dos Carajás'} — {settings.city_state || 'PA'}.
            </p>
            <div className="flex items-center gap-2 text-xs">
              <MapPin style={{ color: 'var(--theme-primary)' }} className="w-4 h-4 shrink-0" />
              <span>{settings.city_name || 'Canaã dos Carajás'}, {settings.city_state || 'PA'}</span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Phone style={{ color: 'var(--theme-primary)' }} className="w-4 h-4 shrink-0" />
              <span>
                WhatsApp Oficial:{' '}
                {displayWhatsapp || (
                  <span className="opacity-70 italic">Pendente de preenchimento no Painel Admin</span>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Mail style={{ color: 'var(--theme-primary)' }} className="w-4 h-4 shrink-0" />
              <span>{displayEmail}</span>
            </div>
          </div>

          {/* Compras & Lojas */}
          <div className="space-y-3">
            <h4 style={{ color: 'var(--theme-header-text)' }} className="text-xs font-bold uppercase tracking-wider">Comprar</h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button type="button" onClick={() => onNavigate('stores')} className="hover:text-[var(--theme-accent)] transition cursor-pointer">
                  Lojas Locais
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('products')} className="hover:text-[var(--theme-accent)] transition cursor-pointer">
                  Catálogo de Produtos
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('cart')} className="hover:text-[var(--theme-accent)] transition cursor-pointer">
                  Meu Carrinho
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('my-orders')} className="hover:text-[var(--theme-accent)] transition cursor-pointer">
                  Acompanhar Pedidos
                </button>
              </li>
            </ul>
          </div>

          {/* Serviços Locais */}
          <div className="space-y-3">
            <h4 style={{ color: 'var(--theme-header-text)' }} className="text-xs font-bold uppercase tracking-wider">Serviços</h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button type="button" onClick={() => onNavigate('services')} className="hover:text-[var(--theme-accent)] transition cursor-pointer">
                  Todos os Prestadores
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('services')} className="hover:text-[var(--theme-accent)] transition cursor-pointer">
                  Climatização & Ar
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('services')} className="hover:text-[var(--theme-accent)] transition cursor-pointer">
                  Eletricistas & Padrão
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('my-quotes')} className="hover:text-[var(--theme-accent)] transition cursor-pointer">
                  Solicitar Orçamento
                </button>
              </li>
            </ul>
          </div>

          {/* Para Parceiros & Segurança */}
          <div className="space-y-3">
            <h4 style={{ color: 'var(--theme-header-text)' }} className="text-xs font-bold uppercase tracking-wider">Parceiros</h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button type="button" onClick={() => onNavigate('partner-register')} style={{ color: 'var(--theme-accent)' }} className="hover:brightness-110 font-semibold transition cursor-pointer">
                  Cadastrar minha Loja
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('partner-register')} style={{ color: 'var(--theme-accent)' }} className="hover:brightness-110 font-semibold transition cursor-pointer">
                  Anunciar Meus Serviços
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('fees')} className="hover:text-[var(--theme-accent)] transition cursor-pointer">
                  Regras de Taxas & Split
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Legal & LGPD Compliance Note */}
        <div className="mt-12 pt-6 border-t border-white/10 flex flex-col lg:flex-row items-center justify-between gap-4 text-xs opacity-90">
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck style={{ color: 'var(--theme-primary)' }} className="w-4 h-4 shrink-0" />
              <span>Conformidade LGPD (Lei 13.709/2018).</span>
            </div>
            <span className="opacity-40">•</span>
            <button type="button" onClick={() => onNavigate('terms')} className="underline hover:text-[var(--theme-accent)] cursor-pointer">
              Termos de Uso
            </button>
            <span className="opacity-40">•</span>
            <button type="button" onClick={() => onNavigate('privacy')} className="underline hover:text-[var(--theme-accent)] cursor-pointer">
              Política de Privacidade
            </button>
            <span className="opacity-40">•</span>
            <button type="button" onClick={() => onNavigate('fees')} className="underline hover:text-[var(--theme-accent)] cursor-pointer">
              Taxas & Entregas
            </button>
            <span className="opacity-40">•</span>
            <button
              type="button"
              onClick={openCookiePreferencesModal}
              className="underline hover:text-[var(--theme-accent)] inline-flex items-center gap-1 cursor-pointer"
            >
              <Cookie className="w-3.5 h-3.5" />
              Preferências de Cookies
            </button>
          </div>
          <div className="text-center lg:text-right space-y-0.5">
            <div>
              © {new Date().getFullYear()} {settings.platform_name || 'Shop da Cidade'} — {settings.city_name || 'Canaã dos Carajás'}, {settings.city_state || 'PA'}.
            </div>
            <div className="text-[11px] opacity-75">
              {legalInfo?.companyName || 'Razão Social: Pendente de preenchimento no Painel Admin'} • CNPJ:{' '}
              {legalInfo?.cnpj || 'Pendente de preenchimento no Painel Admin'}
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};

// Shop da Cidade - Legal Compliance Pages (Termos de Uso, Política de Privacidade LGPD & Regras de Taxas)
import { ArrowLeft, FileText, Lock, Scale, ShieldCheck } from 'lucide-react';
import React from 'react';
import { useSiteTheme } from '../context/ThemeContext';

interface LegalPageProps {
  section: 'terms' | 'privacy' | 'fees';
  onNavigate: (view: string, param?: string) => void;
}

export const LegalPage: React.FC<LegalPageProps> = ({ section, onNavigate }) => {
  const { settings } = useSiteTheme();

  const platformName = settings.platform_name || 'Shop da Cidade';
  const cityLabel = `${settings.city_name || 'Canaã dos Carajás'} — ${settings.city_state || 'PA'}`;
  const officialEmail = settings.official_email || 'atendimento@shopdacidade.com.br';
  const officialWhatsapp = settings.official_whatsapp || '(94) 99123-4567';
  const commissionRate = settings.default_commission_rate || '8.0';

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => onNavigate('home')}
          className="text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Voltar para o Início
        </button>

        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => onNavigate('terms')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              section === 'terms'
                ? 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)]'
                : 'bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]'
            }`}
          >
            Termos de Uso
          </button>
          <button
            onClick={() => onNavigate('privacy')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              section === 'privacy'
                ? 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)]'
                : 'bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]'
            }`}
          >
            Privacidade & LGPD
          </button>
          <button
            onClick={() => onNavigate('fees')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              section === 'fees'
                ? 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)]'
                : 'bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]'
            }`}
          >
            Taxas & Split
          </button>
        </div>
      </div>

      <article className="bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] rounded-3xl p-6 sm:p-10 shadow-xs space-y-6 text-sm text-[var(--theme-text-primary)] leading-relaxed">
        {section === 'terms' && (
          <>
            <div className="flex items-center gap-3 border-b border-[var(--theme-card-border)] pb-4">
              <div className="p-3 rounded-2xl bg-[var(--theme-primary)]/10 text-[var(--theme-primary)]">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight">Termos de Uso da Plataforma</h1>
                <p className="text-xs text-[var(--theme-text-secondary)]">{platformName} • {cityLabel}</p>
              </div>
            </div>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">1. Objeto e Papel da Plataforma</h2>
              <p>
                O <strong>{platformName}</strong> atua como marketplace local e guia digital conectando compradores, lojas comerciais e prestadores de serviço em <strong>{cityLabel}</strong>, com entregas realizadas pela própria loja ou por parceiro logístico integrado (Vai na Bag). Cada estabelecimento parceiro é responsável pela veracidade das ofertas, estoque, emissão fiscal quando aplicável e qualidade dos produtos ou serviços prestados.
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">2. Cadastro e Segurança de Acesso</h2>
              <p>
                Para realizar compras, solicitar orçamentos ou gerenciar lojas, o usuário deve fornecer dados verdadeiros e manter suas credenciais em sigilo. Parceiros comerciais e prestadores podem ativar autenticação em duas etapas (2FA) diretamente em seus painéis.
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">3. Pedidos Multi-Lojas, Cancelamentos e Reembolsos</h2>
              <p>
                Pedidos realizados no carrinho único são divididos automaticamente em subpedidos por loja. Cancelamentos e estornos de pagamentos via PIX ou Cartão processados pelo gateway seguem o Código de Defesa do Consumidor (CDC) e podem ser solicitados pelo suporte oficial ({officialEmail} ou WhatsApp {officialWhatsapp}).
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">4. Obrigações dos Lojistas e Prestadores</h2>
              <p>
                Parceiros comprometem-se a manter preços, horários de funcionamento, taxas por bairro e status de abertura atualizados, além de informar apenas a <strong>Wallet ID</strong> pública para recebimento automático via split, sem compartilhar chaves secretas de API.
              </p>
            </section>
          </>
        )}

        {section === 'privacy' && (
          <>
            <div className="flex items-center gap-3 border-b border-[var(--theme-card-border)] pb-4">
              <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-600">
                <Lock className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight">Política de Privacidade & LGPD</h1>
                <p className="text-xs text-[var(--theme-text-secondary)]">Conformidade com a Lei nº 13.709/2018 • {platformName}</p>
              </div>
            </div>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">1. Quais Dados Coletamos</h2>
              <p>
                Coletamos apenas os dados estritamente necessários para operação do marketplace local: nome completo, e-mail, telefone/WhatsApp, endereço de entrega em {cityLabel} e, quando exigido pelo gateway de pagamento (Asaas) em pagamentos online com cartão/PIX, CPF ou CNPJ.
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">2. Proteção de Segredos e Dados de Pagamento</h2>
              <p>
                Os dados completos de cartão de crédito não ficam armazenados no banco de dados da plataforma e são transmitidos diretamente via HTTPS ao gateway regulado pelo Banco Central (Asaas). Credenciais administrativas e tokens de integração ficam protegidos no servidor com criptografia autenticada <strong>AES-256-GCM</strong>.
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">3. Direitos do Titular (LGPD)</h2>
              <p>
                Você pode solicitar confirmação de tratamento, correção, portabilidade ou exclusão dos seus dados pessoais a qualquer momento através do canal de atendimento oficial: <strong>{officialEmail}</strong> ou WhatsApp <strong>{officialWhatsapp}</strong>.
              </p>
            </section>
          </>
        )}

        {section === 'fees' && (
          <>
            <div className="flex items-center gap-3 border-b border-[var(--theme-card-border)] pb-4">
              <div className="p-3 rounded-2xl bg-amber-500/10 text-amber-600">
                <Scale className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight">Regras de Comissões, Split e Entregas</h1>
                <p className="text-xs text-[var(--theme-text-secondary)]">Transparência comercial para parceiros de {cityLabel}</p>
              </div>
            </div>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">1. Comissão Padrão e Descontos por Plano</h2>
              <p>
                A comissão padrão configurada na plataforma é de <strong>{commissionRate}%</strong> sobre o subtotal dos produtos vendidos (não incide comissão sobre a taxa de entrega). Lojistas no plano <strong>Lojista Pro</strong> recebem desconto automático de comissão conforme descrito na tabela de planos vigente.
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">2. Como Funciona o Split Automático via Asaas</h2>
              <p>
                Quando o lojista preenche sua <strong>Wallet ID Asaas</strong> no painel, cada pedido pago online via PIX ou Cartão realiza a divisão automática no ato da liquidação: o valor líquido da loja (produtos menos comissão + frete) vai diretamente para a carteira Asaas do lojista, enquanto a comissão permanece na conta da plataforma.
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">3. Taxas de Entrega por Bairro</h2>
              <p>
                Cada lojista define sua taxa base de entrega, valor mínimo para frete grátis e eventuais tarifas diferenciadas por bairro de {cityLabel}. Pedidos marcados como "Retirada no Estabelecimento" têm taxa de entrega zerada (R$ 0,00).
              </p>
            </section>
          </>
        )}

        <div className="pt-4 border-t border-[var(--theme-card-border)] flex items-center gap-2 text-xs text-[var(--theme-text-secondary)]">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Dúvidas jurídicas ou comerciais? Fale com a administração pelo e-mail <strong>{officialEmail}</strong>.</span>
        </div>
      </article>
    </div>
  );
};

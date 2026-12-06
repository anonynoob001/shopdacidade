// Shop da Cidade - Legal Compliance Pages (Termos de Uso, Política de Privacidade LGPD & Regras de Taxas/Planos)
import { ArrowLeft, Building2, Cookie, FileText, Lock, Scale, ShieldCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { openCookiePreferencesModal } from '../components/CookieConsentBanner';
import { useSiteTheme } from '../context/ThemeContext';
import { apiRequest, formatBRL } from '../services/api';

interface LegalPageProps {
  section: 'terms' | 'privacy' | 'fees';
  onNavigate: (view: string, param?: string) => void;
}

interface LegalMetadata {
  platformName: string;
  cityName: string;
  cityState: string;
  companyName: string;
  cnpj: string;
  address: string;
  dpoName: string;
  dpoEmail: string;
  dpoPhone: string;
  officialEmail: string;
  officialWhatsapp: string;
  docsVersion: string;
  effectiveDate: string;
  asaasSplitEnabled: boolean;
  feePixDisplay: string;
  feeCardDisplay: string;
  feeWithdrawalDisplay: string;
  deliveryDeadlineText: string;
  cancellationPolicyText: string;
  storeCommissionPercent: number;
  serviceCommissionPercent: number;
}

interface PublicPlan {
  id: string;
  name: string;
  target_audience: string;
  price: number;
  billing_period: string;
  product_limit: number;
  highlight_included: number;
  commission_discount_percent: number;
  description: string;
}

const PENDING_LABEL = 'Pendente de preenchimento no Painel Admin';

export const LegalPage: React.FC<LegalPageProps> = ({ section, onNavigate }) => {
  const { settings } = useSiteTheme();
  const [legal, setLegal] = useState<LegalMetadata | null>(null);
  const [plans, setPlans] = useState<PublicPlan[]>([]);

  useEffect(() => {
    apiRequest<{ legal: LegalMetadata; plans: PublicPlan[] }>('/api/public/legal')
      .then(res => {
        if (res?.legal) setLegal(res.legal);
        if (res?.plans) setPlans(res.plans);
      })
      .catch(() => {});
  }, []);

  const platformName = legal?.platformName || settings.platform_name || 'Shop da Cidade';
  const cityLabel = `${legal?.cityName || settings.city_name || 'Canaã dos Carajás'} — ${legal?.cityState || settings.city_state || 'PA'}`;
  const officialEmail = legal?.officialEmail || settings.official_email || 'atendimento@shopdacidade.com.br';
  const officialWhatsapp = legal?.officialWhatsapp || settings.official_whatsapp || PENDING_LABEL;

  const companyName = legal?.companyName?.trim() || PENDING_LABEL;
  const cnpj = legal?.cnpj?.trim() || PENDING_LABEL;
  const companyAddress = legal?.address?.trim() || PENDING_LABEL;
  const dpoName = legal?.dpoName?.trim() || PENDING_LABEL;
  const dpoEmail = legal?.dpoEmail?.trim() || officialEmail;
  const dpoPhone = legal?.dpoPhone?.trim() || officialWhatsapp;
  const docsVersion = legal?.docsVersion?.trim() || '2.0';
  const effectiveDate = legal?.effectiveDate?.trim() || PENDING_LABEL;

  const storeCommissionRate = legal?.storeCommissionPercent ?? 8.0;
  const serviceCommissionRate = legal?.serviceCommissionPercent ?? 8.0;

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Voltar para o Início
        </button>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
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
            type="button"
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
            type="button"
            onClick={() => onNavigate('fees')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              section === 'fees'
                ? 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)]'
                : 'bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]'
            }`}
          >
            Taxas, Planos & Entregas
          </button>
        </div>
      </div>

      {/* Controller / Operator Identification Box (Live from Admin) */}
      <div className="bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] rounded-2xl p-5 shadow-xs space-y-3 text-xs">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 font-bold text-[var(--theme-text-primary)]">
            <Building2 className="w-4 h-4 text-[var(--theme-primary)]" />
            <span>Identificação da Controladora e Versão Documental</span>
          </div>
          <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold">
            Versão {docsVersion} • Vigência: {effectiveDate}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-[var(--theme-text-secondary)]">
          <div>
            <strong className="text-[var(--theme-text-primary)] block">Razão Social:</strong>
            <span>{companyName}</span>
          </div>
          <div>
            <strong className="text-[var(--theme-text-primary)] block">CNPJ:</strong>
            <span>{cnpj}</span>
          </div>
          <div>
            <strong className="text-[var(--theme-text-primary)] block">Endereço Sede:</strong>
            <span>{companyAddress}</span>
          </div>
          <div>
            <strong className="text-[var(--theme-text-primary)] block">Encarregado de Dados (DPO):</strong>
            <span>{dpoName}</span>
          </div>
          <div>
            <strong className="text-[var(--theme-text-primary)] block">E-mail do DPO / Atendimento:</strong>
            <span>{dpoEmail}</span>
          </div>
          <div>
            <strong className="text-[var(--theme-text-primary)] block">WhatsApp Oficial / DPO:</strong>
            <span>{dpoPhone}</span>
          </div>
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
                <p className="text-xs text-[var(--theme-text-secondary)]">{platformName} • {cityLabel} • Versão {docsVersion}</p>
              </div>
            </div>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">1. Objeto e Papel da Plataforma</h2>
              <p>
                O <strong>{platformName}</strong> atua como marketplace local e catálogo de serviços conectando compradores, lojistas comerciais e prestadores de serviço em <strong>{cityLabel}</strong>, com entregas próprias da loja, retirada no balcão ou despacho local integrado (Vai na Bag). Cada estabelecimento parceiro responde pela oferta, disponibilidade de estoque, garantia e eventual emissão de documento fiscal.
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">2. Cadastro, Senhas e Autenticação em Duas Etapas (2FA)</h2>
              <p>
                Para comprar, contratar ou vender, o usuário deve fornecer dados verídicos, telefone válido com DDD e aceitar expressamente estes Termos. Parceiros comerciais (lojistas e prestadores) devem informar CPF ou CNPJ válido e ativar obrigatoriamente a autenticação em duas etapas (2FA) via aplicativo autenticador para operar seus painéis.
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">3. Preços, Prazos de Entrega e Direito de Arrependimento (CDC)</h2>
              <p>
                Os valores finais do pedido e do frete por bairro são calculados exclusivamente pelo servidor no fechamento da compra. <strong>Prazo de entrega:</strong> {legal?.deliveryDeadlineText || 'Definido por cada loja conforme o bairro em Canaã dos Carajás.'}
              </p>
              <p>
                <strong>Cancelamento e Arrependimento:</strong> {legal?.cancellationPolicyText || 'Direito de arrependimento em até 7 dias corridos após o recebimento, conforme art. 49 do Código de Defesa do Consumidor (CDC), respeitadas as exceções legais para produtos perecíveis ou sob encomenda.'}
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">4. Pagamentos Online e Obrigações dos Parceiros</h2>
              <p>
                Pagamentos com cartão online ocorrem diretamente no ambiente criptografado hospedado pelo gateway Asaas. Lojistas que desejarem repasse automático devem informar somente sua <strong>Wallet ID</strong> pública no painel, sem compartilhar chaves secretas de API.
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
                <h1 className="text-xl sm:text-2xl font-black tracking-tight">Política de Privacidade, LGPD e Cookies</h1>
                <p className="text-xs text-[var(--theme-text-secondary)]">Conformidade com a Lei nº 13.709/2018 • {platformName} • Versão {docsVersion}</p>
              </div>
            </div>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">1. Dados Coletados, Finalidades e Bases Legais</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li><strong>Dados cadastrais e de contato:</strong> nome, e-mail, telefone/WhatsApp e senha protegida por hash PBKDF2-SHA256 com salt exclusivo (base legal: execução de contrato e prevenção à fraude).</li>
                <li><strong>Dados fiscais e de faturamento:</strong> CPF ou CNPJ para emissão de cobranças via gateway e validação de parceiros (base legal: execução de contrato e cumprimento de obrigação legal).</li>
                <li><strong>Dados de entrega:</strong> logradouro, número, bairro e ponto de referência em {cityLabel} para viabilizar o envio do pedido pela loja ou parceiro logístico.</li>
                <li><strong>Registros de auditoria e segurança:</strong> trilhas de alterações administrativas e tentativas de login com proteção contra força bruta (base legal: legítimo interesse e proteção do crédito/segurança).</li>
              </ul>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">2. Compartilhamento, Segurança e Retenção</h2>
              <p>
                Dados bancários de cartão de crédito nunca trafegam nem são armazenados em nossos servidores — o pagamento é processado em checkout hospedado do gateway Asaas. Credenciais administrativas de integração ficam criptografadas no servidor com <strong>AES-256-GCM</strong>. Os dados de pedidos e logs fiscais são mantidos pelo prazo legal aplicável e excluídos ou anonimizados após o término da finalidade.
              </p>
            </section>

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">3. Seus Direitos como Titular (Art. 18 da LGPD)</h2>
              <p>
                Você pode solicitar ao Encarregado pelo Tratamento de Dados (DPO <strong>{dpoName}</strong>, e-mail <strong>{dpoEmail}</strong>) a confirmação da existência de tratamento, acesso aos dados, correção de informações incompletas, portabilidade, eliminação de dados tratados com consentimento, informação sobre compartilhamento e revogação de consentimento a qualquer tempo.
              </p>
            </section>

            <section className="space-y-3 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-[var(--theme-text-primary)] text-base flex items-center gap-2">
                  <Cookie className="w-4 h-4 text-[var(--theme-primary)]" />
                  4. Inventário de Cookies e Armazenamento Local
                </h2>
                <button
                  type="button"
                  onClick={openCookiePreferencesModal}
                  className="px-3.5 py-2 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-primary-text)] font-bold text-xs cursor-pointer hover:brightness-110 transition"
                >
                  Gerenciar Preferências de Cookies
                </button>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-[var(--theme-card-border)]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-800">
                    <tr>
                      <th className="p-3 font-bold">Identificador</th>
                      <th className="p-3 font-bold">Categoria</th>
                      <th className="p-3 font-bold">Finalidade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--theme-card-border)]">
                    <tr>
                      <td className="p-3 font-mono">shop_cidade_session</td>
                      <td className="p-3 font-semibold text-emerald-700">Estritamente Necessário (HttpOnly)</td>
                      <td className="p-3">Mantém a sessão autenticada protegida contra acesso por scripts (validade até 7 dias).</td>
                    </tr>
                    <tr>
                      <td className="p-3 font-mono">shop_cidade_order_*</td>
                      <td className="p-3 font-semibold text-emerald-700">Estritamente Necessário (HttpOnly)</td>
                      <td className="p-3">Autoriza o acompanhamento seguro do pedido recém-criado por até 2 horas.</td>
                    </tr>
                    <tr>
                      <td className="p-3 font-mono">shop_cidade_cookie_consent</td>
                      <td className="p-3 font-semibold text-blue-700">Preferência / Conformidade</td>
                      <td className="p-3">Guarda sua escolha de aceite ou recusa de cookies opcionais e a versão aceita.</td>
                    </tr>
                    <tr>
                      <td className="p-3 font-mono">shop_carajas_cart</td>
                      <td className="p-3 font-semibold text-slate-700">Funcional</td>
                      <td className="p-3">Preserva os itens adicionados ao carrinho no navegador (preços sempre validados no servidor).</td>
                    </tr>
                  </tbody>
                </table>
              </div>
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
                <h1 className="text-xl sm:text-2xl font-black tracking-tight">Regras de Comissões, Taxas, Planos e Entregas</h1>
                <p className="text-xs text-[var(--theme-text-secondary)]">Transparência comercial para compradores e parceiros de {cityLabel}</p>
              </div>
            </div>

            <section className="space-y-3 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">1. Status do Split de Pagamentos e Taxas do Gateway</h2>
              <div className="p-4 rounded-2xl bg-[var(--theme-page-bg)] border border-[var(--theme-card-border)] space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-[var(--theme-text-primary)]">Split Automático Asaas:</strong>
                  <span
                    className={`px-2.5 py-0.5 rounded-lg font-bold ${
                      legal?.asaasSplitEnabled
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {legal?.asaasSplitEnabled
                      ? 'Ativo para lojas com Wallet ID configurada'
                      : 'Desativado temporariamente — repasses conciliados manualmente pela administração'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div>
                    <strong className="text-[var(--theme-text-primary)] block">Comissão padrão de produtos:</strong>
                    <span>{storeCommissionRate}% sobre os produtos (não incide sobre frete)</span>
                  </div>
                  <div>
                    <strong className="text-[var(--theme-text-primary)] block">Comissão padrão de serviços:</strong>
                    <span>{serviceCommissionRate}% sobre o atendimento finalizado</span>
                  </div>
                  <div>
                    <strong className="text-[var(--theme-text-primary)] block">Tarifa PIX (Gateway):</strong>
                    <span>{legal?.feePixDisplay || PENDING_LABEL}</span>
                  </div>
                  <div>
                    <strong className="text-[var(--theme-text-primary)] block">Tarifa Cartão / Antecipação:</strong>
                    <span>{legal?.feeCardDisplay || PENDING_LABEL}</span>
                  </div>
                  <div>
                    <strong className="text-[var(--theme-text-primary)] block">Saque / Transferência:</strong>
                    <span>{legal?.feeWithdrawalDisplay || PENDING_LABEL}</span>
                  </div>
                </div>
              </div>
            </section>

            {plans.length > 0 && (
              <section className="space-y-3 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
                <h2 className="font-bold text-[var(--theme-text-primary)] text-base">2. Planos Ativos de Parceiros</h2>
                <div className="overflow-x-auto rounded-2xl border border-[var(--theme-card-border)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-800">
                      <tr>
                        <th className="p-3 font-bold">Plano</th>
                        <th className="p-3 font-bold">Público</th>
                        <th className="p-3 font-bold">Mensalidade</th>
                        <th className="p-3 font-bold">Limite de Produtos</th>
                        <th className="p-3 font-bold">Desconto Comissão</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--theme-card-border)]">
                      {plans.map(plan => (
                        <tr key={plan.id}>
                          <td className="p-3 font-bold text-[var(--theme-text-primary)]">{plan.name}</td>
                          <td className="p-3 capitalize">{plan.target_audience === 'store' ? 'Lojista' : 'Prestador'}</td>
                          <td className="p-3 font-semibold">{plan.price > 0 ? formatBRL(plan.price) : 'Gratuito'}</td>
                          <td className="p-3">{plan.product_limit >= 9999 ? 'Ilimitado' : plan.product_limit}</td>
                          <td className="p-3">{plan.commission_discount_percent > 0 ? `-${plan.commission_discount_percent}%` : 'Padrão'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section className="space-y-2 text-xs sm:text-sm text-[var(--theme-text-secondary)]">
              <h2 className="font-bold text-[var(--theme-text-primary)] text-base">3. Prazos de Entrega, Retirada e Cancelamento</h2>
              <p>
                <strong>Entregas:</strong> {legal?.deliveryDeadlineText || 'Definido por cada loja conforme o bairro em Canaã dos Carajás.'} Pedidos marcados como Retirada no Estabelecimento têm frete zerado (R$ 0,00).
              </p>
              <p>
                <strong>Cancelamentos:</strong> {legal?.cancellationPolicyText || 'Direito de arrependimento em até 7 dias corridos após o recebimento (art. 49 do CDC).'}
              </p>
            </section>
          </>
        )}

        <div className="pt-4 border-t border-[var(--theme-card-border)] flex items-center gap-2 text-xs text-[var(--theme-text-secondary)]">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Dúvidas jurídicas, comerciais ou solicitações LGPD? Contate <strong>{dpoEmail}</strong> ou <strong>{officialEmail}</strong>.
          </span>
        </div>
      </article>
    </div>
  );
};

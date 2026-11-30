# Shop da Cidade — Marketplace Regional e Serviços (Canaã dos Carajás - PA)

O **Shop da Cidade** é uma plataforma web completa de comércio local e contratação de serviços, conectando moradores, lojas físicas e prestadores de serviços de **Canaã dos Carajás, Pará**, com pagamentos via **Asaas** (PIX, Cartão e Split multi-loja) e logística integrada com **Vai na Bag** ou entrega própria do lojista.

---

## 1. Visão Geral e Recursos

- **Marketplace Multilojas**: Lojas organizadas por categorias com microsite próprio (`/loja/:slug`), cores personalizáveis, tabela de frete por bairro, horários semanais e controle de estoque.
- **Carrinho e Checkout Multilojas**: Separação automática em subpedidos por loja (`sub_orders`) com cálculo determinístico de frete e comissão no backend.
- **Pagamentos Asaas & Split**: PIX dinâmico com QR Code, Cartão de Crédito com parcelamento, assinaturas de planos e Split automático por `asaas_wallet_id` + Webhook autenticado (`/api/payments/webhook`).
- **Prestadores de Serviços**: Catálogo de profissionais (`/prestador/:slug`), solicitação de orçamentos com propostas formais, agenda com bloqueio de conflito de horário e cobrança de comissão.
- **Logística Integrada (Vai na Bag + Entrega Própria)**: Cotação e despacho de entregas diretamente pela API da Vai na Bag no painel do lojista, com atualização via webhook (`/api/deliveries/vainabag/webhook`).
- **Painel Central do Super Admin (`/painel`)**: KPIs, checklist de prontidão para produção, limpeza de dados de demonstração, configuração criptografada (AES-256-GCM) do Asaas e Vai na Bag, personalização total de cores e geração de código de recuperação de senha (15 min).
- **Segurança**: Senhas PBKDF2-SHA256 (100k iterações + salt), 2FA TOTP (RFC 6238) com códigos reserva, proteção anti-força-bruta persistente em banco e criptografia de chaves de API no servidor.

---

## 2. Arquitetura Cloudflare

| Componente | Tecnologia | Função |
| :--- | :--- | :--- |
| **Frontend** | React 19 + TypeScript + Vite + Tailwind v4 | Interface responsiva e PWA |
| **Backend API** | Cloudflare Pages Functions (`functions/api/[[path]].ts`) + Roteador em `src/worker/` | Endpoints REST sob `/api/*` |
| **Banco de Dados** | Cloudflare D1 (SQLite) | Banco relacional (`shop_cidade_db`) |
| **Armazenamento de Mídia** | Cloudflare R2 (`MEDIA_BUCKET`) | Upload de fotos de lojas, banners e produtos |
| **Rotinas Agendadas** | `src/worker/jobs/cron.ts` (`/api/cron/run` ou Worker `scheduled`) | Expiração de orçamentos/sessões/banners/assinaturas |

---

## 3. Executar Localmente (Desenvolvimento)

```bash
npm install
npm run dev
```

O servidor Express + Vite inicia em `http://0.0.0.0:3000`, criando o banco local SQLite em `.data/shop_carajas.db`.

---

## 4. Preparação para Produção na Cloudflare

1. **Banco D1 (`wrangler.toml`)**:
   ```bash
   npx wrangler d1 migrations apply shop_cidade_db --remote
   ```
2. **Bucket R2 para Imagens**:
   ```bash
   npx wrangler r2 bucket create shop-da-cidade-media
   ```
   Descomente `[[r2_buckets]]` no `wrangler.toml`.
3. **Secrets na Cloudflare (obrigatório antes de salvar chaves no painel)**:
   - `SECRETS_ENCRYPTION_KEY`: chave aleatória forte (mínimo 32 caracteres) usada para criptografar as chaves do Asaas e Vai na Bag em AES-256-GCM.
4. **Build e Deploy**:
   ```bash
   npm run build
   npx wrangler pages deploy dist
   ```
5. **No Painel `/painel` antes do lançamento**:
   - Altere a senha padrão do Super Admin e ative o 2FA.
   - Configure o **Webhook Token** do Asaas (`/api/payments/webhook`) e da Vai na Bag (`/api/deliveries/vainabag/webhook`).
   - Execute **"Limpar Dados Demo"** na aba de Prontidão.

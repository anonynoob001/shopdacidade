# Security Summary

Comprehensive security, privacy (LGPD), and business-consistency remediation applied across **Shop da Cidade** (frontend SPA, Express server, and Cloudflare Pages Functions/D1 Worker API) without breaking existing marketplace flows or inventing business/legal values:

1. **Session & Cookie Authentication Hardening**
   - Replaced `localStorage` auth tokens and `sessionStorage` order tokens with server-issued `HttpOnly`, `SameSite=Lax` (`Secure` and `Partitioned` where appropriate on HTTPS/preview iframes) cookies (`shop_cidade_session` and short-lived `shop_cidade_order_<code >`).
   - Enforced session rotation on login/registration and full revocation of prior user sessions (`invalidateUserSessions`) whenever passwords change or reset.
   - Added CSRF origin/referer verification on cookie-authenticated unsafe mutations.

2. **Public Endpoint Allowlists, Pagination & Contact Privacy**
   - Restricted `/api/public/initial-data`, `/api/public/settings`, `/api/stores`, `/api/stores/:slug`, `/api/products`, and `/api/services/providers` to explicit public field allowlists (never exposing `user_id`, `plan_id`, `commission_rate_override`, `asaas_wallet_id`, `zip_code`, `pix_key`, or oversized base64 logos).
   - Added pagination, response cache headers, and per-IP rate limiting persisted in SQLite/D1 (`auth_state`).
   - Removed partner phone/WhatsApp from unauthenticated directory/profile responses; authenticated users retrieve partner contact via rate-limited `GET /api/public/contact-reveal`.

3. **Authentication, Registration Validation & Mandatory 2FA**
   - Enforced minimum 10-character password strength (uppercase, lowercase, and digit) with password confirmation across registration, password reset, first-run Admin setup, and dashboard password forms.
   - Added math CAPTCHA challenges (plus optional Cloudflare Turnstile verification) on registration, login, and password recovery, along with a 15-minute lockout after 5 failed login attempts.
   - Required valid Brazilian DDD phone numbers, valid CPF/CNPJ for merchants/service providers alongside store/service creation fields, and explicit checkbox acceptance of Terms & Privacy Policy (recording timestamp and document version).
   - Enforced mandatory TOTP 2FA (`requireVerifiedStaff2FA`) across Admin, Merchant, and Provider panels; disallowed disabling 2FA for staff/partner roles and added secure device rotation (`/api/auth/2fa/rotate`).
   - Replaced default hardcoded credentials with one-time first-run Super Admin setup (`/api/auth/first-admin-status` and `/api/auth/claim-admin`).

4. **Server-Authoritative Checkout, Local QR Code & Webhook Security**
   - Computed item prices, subtotals, neighborhood delivery fees, and marketplace commissions strictly on the server from database records, ignoring any client-supplied price or total.
   - Removed raw card number/CVV inputs from frontend checkout and blocked raw card payloads (`400`) on `POST /api/orders`, routing card payments exclusively through Asaas hosted checkout (`invoiceUrl`).
   - Replaced external QR code generation (`api.qrserver.com`) with local server/client `qrcode` PNG generation (`QRCode.toDataURL`).
   - Enforced fail-closed secret verification on `/api/payments/webhook` and `/api/deliveries/vainabag/webhook` and restricted order reads to the owning user, staff sub-order owner, or valid short-lived order cookie.

5. **Uploads, Sensitive File Blocking, Headers & LGPD Consistency**
   - Validated uploaded files by binary magic signatures (JPG, PNG, WebP only, max 1.5 MB), rejecting `.svg` files across frontend inputs, `/api/upload`, and `/api/media/*`.
   - Blocked access to dotfiles, configs, SQL migrations, `.data/`, `server.ts`, and `/src/worker/*` in both `server.ts` and Cloudflare Pages `functions/_middleware.ts`.
   - Applied security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY` on API/production, CSP, and HSTS on HTTPS) and added `public/robots.txt` + `public/sitemap.xml`.
   - Centralized legal/company/LGPD/fee/deadline metadata in `GET /api/public/legal`, added `CookieConsentBanner`, and kept unset business/legal values editable in the Admin Panel with *"Pendente de preenchimento no Painel Admin"* notices.

---

## PoC Verification

All checks were executed after the final code changes against the restarted local full-stack server (`http://127.0.0.1:3000`):

- **`compile_applet` & `lint_applet` (`tsc --noEmit`)**: Succeeded with 0 errors.
- **`npm run build && npm run scan:secrets`**:
  - Vite production bundle compiled cleanly (`dist/index.html`, CSS, JS chunks).
  - Bundle secret scanner (`scan:secrets`) exited 0 (`Bundle secret scan OK`) confirming zero leaked secret env keys or default `123456` password literals.
- **Live HTTP/API Security & Functional PoC Suite (10/10 Suites Passed, test data cleaned up afterwards)**:
  1. **Sensitive File Blocking**: `GET /.env`, `/wrangler.toml`, `/server.ts`, `/src/worker/services/auth.ts`, `/.data/shop_carajas.db`, `/migrations/0001_initial_schema.sql` all returned `404`.
  2. **Security Headers**: `/` returned `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`; `/api/public/settings` returned `X-Frame-Options: DENY` and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
  3. **Public Allowlists & Legal Single Source of Truth**: `/api/public/initial-data`, `/api/public/legal`, `/api/stores`, and `/api/services/providers` exposed zero internal IDs/keys/base64 blobs; unconfigured legal/WhatsApp fields returned empty (`""`) pending Admin completion.
  4. **Unauthenticated Access Gating**: `/api/payments/config`, `/api/admin/settings`, `/api/admin/users`, `/api/admin/export-csv`, `/api/merchant/store` returned `401`/`403`; `/api/auth/me` returned `{"user":null}`.
  5. **Auth, HttpOnly Cookie, Session Rotation & Lockout**: Rejected weak passwords (`400`) and unaccepted terms (`400`); customer registration returned `201` with `HttpOnly; SameSite=Lax` cookie and no JSON `token`; password change rotated the cookie and invalidated the old cookie (`user: null`); 5+ consecutive invalid logins triggered `429` lockout.
  6. **Mandatory 2FA, Device Rotation & Store Contact Gating**: New merchant `GET /api/merchant/store` blocked before 2FA (`403`, `code: "2FA_REQUIRED"`); local PNG QR setup + TOTP activation unlocked access (`200`); `POST /api/auth/2fa/disable` blocked for mandatory roles (`403`); `POST /api/auth/2fa/rotate` succeeded (`200`); anonymous store view stripped phone/WhatsApp (`contact_requires_login: true`).
  7. **Upload Security**: SVG upload rejected (`400`); 1x1 valid PNG uploaded (`201`) and served via `/api/media/...` (`200`).
  8. **Webhooks Fail-Closed**: Unauthenticated `POST /api/payments/webhook` and `POST /api/deliveries/vainabag/webhook` rejected (`401`/`403`).
  9. **Checkout Integrity & IDOR Prevention**: Raw `credit_card` fields rejected (`400`); tampered client `total_amount: 0.01` / `price: 0.01` ignored and recalculated from DB (`R$ 200.00` for qty 2); order lookup blocked for anonymous/third-party users (`401`/`403`) and allowed for order owner and valid `HttpOnly` order cookie (`200`).
  10. **SPA Routing**: `/lojas`, `/produtos`, `/servicos`, `/pedidos`, `/termos`, `/privacidade`, `/regras-taxas`, and `/loja/<slug>` all returned `200` HTML.

---

## Pending Business & Legal Configuration (Admin Panel)

The following business/legal values were intentionally not invented and remain editable under **Painel Admin → Identificação Jurídica, LGPD, Prazos & Transparência de Taxas** (and **Financeiro & Gateway**):

- Razão Social (`legal_company_name`)
- CNPJ (`legal_cnpj`)
- Endereço completo da sede (`legal_address`)
- Encarregado de Dados / DPO (`dpo_name`, `dpo_email`, `dpo_phone`)
- Data de vigência dos Termos e Política de Privacidade (`legal_effective_date`) e Versão (`legal_docs_version`)
- WhatsApp e E-mail oficiais de atendimento (`official_whatsapp`, `official_email`)
- Ativação do Split Automático Asaas (`asaas_split_enabled`), chave API Asaas (`asaas_api_key`), ambiente (`asaas_environment`), Wallet IDs de lojistas/prestadores (`asaas_wallet_id`)
- Taxas exibidas ao público (`fee_pix_display`, `fee_card_display`, `fee_withdrawal_display`) e taxa de serviços (`service_commission_rate`)
- Segredos de ambiente em produção (`SECRETS_ENCRYPTION_KEY`, `ASAAS_WEBHOOK_TOKEN`, `VAINABAG_WEBHOOK_TOKEN`, `TURNSTILE_SECRET_KEY`, `R2 / MEDIA_BUCKET`)

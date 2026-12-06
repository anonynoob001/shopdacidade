// Shop da Cidade - Auth Routes & Security (HttpOnly Cookies / CAPTCHA / 2FA / Anti-Brute Force)
import QRCode from 'qrcode';
import { DatabaseAdapter } from '../db';
import {
  checkLoginRateLimit,
  clearFailedLogin,
  createSession,
  createTemp2FASession,
  deleteSession,
  generateBackupCodes,
  generateSalt,
  generateTwoFactorSecret,
  getOtpauthUri,
  getUserByToken,
  hashPassword,
  invalidateUserSessions,
  recordFailedLogin,
  verifyPassword,
  verifyTemp2FASession,
  verifyTotp
} from '../services/auth';
import { getEnvVar } from '../services/secrets';
import { User, UserRole } from '../types';
import {
  buildClearCookieHeader,
  buildCookieHeader,
  checkEndpointRateLimit,
  SESSION_COOKIE_NAME
} from '../utils/httpSecurity';
import {
  createCaptchaChallenge,
  formatPhoneBR,
  isValidCpfOrCnpj,
  isValidEmail,
  isValidPhoneBR,
  normalizeDigits,
  slugifyText,
  validatePasswordStrength,
  validateSafeExternalImageUrl,
  verifyCaptchaSubmission
} from '../utils/security';

const CURRENT_TERMS_VERSION = '2.0';
const CURRENT_PRIVACY_VERSION = '2.0';
const MANDATORY_2FA_ROLES = new Set(['admin', 'superadmin', 'lojista', 'prestador']);

export async function handleAuthRoutes(
  req: {
    method: string;
    path: string;
    body?: any;
    headers: Record<string, string>;
    user?: User | null;
    sessionToken?: string | null;
    isHttps?: boolean;
    origin?: string;
    host?: string;
    clientIp?: string;
  },
  db: DatabaseAdapter
) {
  const { method, path, body, isHttps = false, origin, host, clientIp = '127.0.0.1' } = req;

  const issueSessionCookie = (token: string) =>
    buildCookieHeader(SESSION_COOKIE_NAME, token, {
      maxAgeSeconds: 7 * 24 * 60 * 60,
      isHttps,
      host,
      origin
    });

  // GET /api/auth/captcha
  if (method === 'GET' && path === '/api/auth/captcha') {
    const rl = await checkEndpointRateLimit(db, 'captcha_ip', clientIp, 40, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas solicitações de desafio de segurança. Aguarde alguns segundos.' } };
    }
    const challenge = await createCaptchaChallenge(db);
    return {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
      data: challenge
    };
  }

  // GET /api/auth/first-admin-status (Check whether first-run superadmin setup is available)
  if (method === 'GET' && path === '/api/auth/first-admin-status') {
    const adminRow = await db
      .prepare("SELECT COUNT(*) as cnt FROM users WHERE role IN ('admin', 'superadmin') AND is_active = 1")
      .first<{ cnt: number }>()
      .catch(() => ({ cnt: 0 }));
    return {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
      data: { needsAdminSetup: Number(adminRow?.cnt || 0) === 0 }
    };
  }

  // POST /api/auth/claim-admin (One-time bootstrap ONLY when zero active admins exist)
  if (method === 'POST' && path === '/api/auth/claim-admin') {
    const adminRow = await db
      .prepare("SELECT COUNT(*) as cnt FROM users WHERE role IN ('admin', 'superadmin') AND is_active = 1")
      .first<{ cnt: number }>()
      .catch(() => ({ cnt: 0 }));
    if (Number(adminRow?.cnt || 0) > 0) {
      return { status: 403, data: { error: 'Administrador já configurado neste ambiente.' } };
    }

    const { name, email, phone, password, confirm_password } = body || {};
    if (!name || String(name).trim().length < 3) {
      return { status: 400, data: { error: 'Nome completo obrigatório.' } };
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      return { status: 400, data: { error: 'Informe um e-mail válido.' } };
    }
    if (!isValidPhoneBR(phone)) {
      return { status: 400, data: { error: 'Informe um WhatsApp/telefone brasileiro válido com DDD.' } };
    }
    const pwdCheck = validatePasswordStrength(String(password || ''));
    if (!pwdCheck.valid) {
      return { status: 400, data: { error: pwdCheck.error } };
    }
    if (password !== confirm_password) {
      return { status: 400, data: { error: 'A confirmação de senha não confere.' } };
    }

    const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(cleanEmail).first();
    if (existing) {
      return { status: 400, data: { error: 'Este e-mail já está cadastrado.' } };
    }

    const userId = 'usr_admin_' + crypto.randomUUID().slice(0, 10);
    const salt = generateSalt();
    const passwordHash = await hashPassword(password, salt);
    const nowIso = new Date().toISOString();

    await db.prepare(`
      INSERT INTO users (
        id, name, email, password_hash, salt, phone, role, is_active,
        terms_accepted_at, terms_version, privacy_version
      ) VALUES (?, ?, ?, ?, ?, ?, 'superadmin', 1, ?, ?, ?)
    `).bind(
      userId, String(name).trim(), cleanEmail, passwordHash, salt,
      formatPhoneBR(phone), nowIso, CURRENT_TERMS_VERSION, CURRENT_PRIVACY_VERSION
    ).run();

    const token = await createSession(db, userId);
    const user = await getUserByToken(db, token);

    return {
      status: 201,
      setCookies: [issueSessionCookie(token)],
      data: { success: true, user }
    };
  }

  // POST /api/auth/register
  if (method === 'POST' && path === '/api/auth/register') {
    const rl = await checkEndpointRateLimit(db, 'reg_ip', clientIp, 12, 900);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitos cadastros a partir deste endereço. Aguarde alguns minutos.' } };
    }

    const {
      name,
      email,
      password,
      confirm_password,
      phone,
      cpf_cnpj,
      role = 'cliente',
      terms_accepted,
      captcha_id,
      captcha_answer,
      turnstile_token
    } = body || {};

    const captchaRes = await verifyCaptchaSubmission(db, captcha_id, captcha_answer, turnstile_token);
    if (!captchaRes.valid) {
      return { status: 400, data: { error: captchaRes.error } };
    }

    if (!name || String(name).trim().length < 3) {
      return { status: 400, data: { error: 'Informe seu nome completo (mínimo 3 caracteres).' } };
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      return { status: 400, data: { error: 'Informe um endereço de e-mail válido.' } };
    }

    if (!isValidPhoneBR(phone)) {
      return { status: 400, data: { error: 'Telefone/WhatsApp brasileiro com DDD é obrigatório (ex.: (94) 99999-9999).' } };
    }

    const pwdCheck = validatePasswordStrength(String(password || ''));
    if (!pwdCheck.valid) {
      return { status: 400, data: { error: pwdCheck.error } };
    }

    if (password !== confirm_password) {
      return { status: 400, data: { error: 'A senha e a confirmação de senha devem ser idênticas.' } };
    }

    if (terms_accepted !== true) {
      return { status: 400, data: { error: 'É obrigatório aceitar os Termos de Uso e a Política de Privacidade.' } };
    }

    const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(cleanEmail).first();
    if (existing) {
      return { status: 400, data: { error: 'Este e-mail já está cadastrado.' } };
    }

    const allowedRoles: UserRole[] = ['cliente', 'lojista', 'prestador'];
    const assignedRole: UserRole = allowedRoles.includes(role) ? role : 'cliente';
    const cleanCpfCnpj = normalizeDigits(cpf_cnpj);

    if (assignedRole === 'lojista' || assignedRole === 'prestador') {
      if (!isValidCpfOrCnpj(cleanCpfCnpj)) {
        return { status: 400, data: { error: 'Para cadastrar loja ou serviço, informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.' } };
      }
    } else if (cleanCpfCnpj && !isValidCpfOrCnpj(cleanCpfCnpj)) {
      return { status: 400, data: { error: 'CPF/CNPJ informado é inválido.' } };
    }

    if (assignedRole === 'lojista') {
      if (!body?.store_name || String(body.store_name).trim().length < 3) {
        return { status: 400, data: { error: 'Informe o nome comercial da loja (mínimo 3 caracteres).' } };
      }
      if (!body?.category || !body?.neighborhood) {
        return { status: 400, data: { error: 'Informe a categoria e o bairro da loja.' } };
      }
    }

    if (assignedRole === 'prestador') {
      if (!body?.business_name || String(body.business_name).trim().length < 3) {
        return { status: 400, data: { error: 'Informe o nome profissional ou da empresa (mínimo 3 caracteres).' } };
      }
      if (!body?.specialty || String(body.specialty).trim().length < 3) {
        return { status: 400, data: { error: 'Descreva sua especialidade principal de serviço.' } };
      }
    }

    const formattedPhone = formatPhoneBR(phone);
    const formattedWhatsapp = body?.whatsapp && isValidPhoneBR(body.whatsapp)
      ? formatPhoneBR(body.whatsapp)
      : formattedPhone;

    const userId = 'usr_' + crypto.randomUUID().slice(0, 12);
    const salt = generateSalt();
    const passwordHash = await hashPassword(password, salt);
    const acceptedAt = new Date().toISOString();

    await db.prepare(`
      INSERT INTO users (
        id, name, email, password_hash, salt, phone, cpf_cnpj, role, is_active,
        terms_accepted_at, terms_version, privacy_version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `).bind(
      userId, String(name).trim(), cleanEmail, passwordHash, salt,
      formattedPhone, cleanCpfCnpj || null, assignedRole,
      acceptedAt, CURRENT_TERMS_VERSION, CURRENT_PRIVACY_VERSION
    ).run();

    let createdStore = null;
    if (assignedRole === 'lojista') {
      const storeName = String(body.store_name).trim();
      const baseSlug = slugifyText(storeName, 'loja');
      const uniqueSuffix = Math.floor(Math.random() * 899 + 100);
      const storeSlug = `${baseSlug}-${uniqueSuffix}`;
      const storeId = 'store_' + crypto.randomUUID().slice(0, 10);

      const safeLogo = body?.logo_url ? validateSafeExternalImageUrl(body.logo_url) : null;
      const safeBanner = body?.banner_url ? validateSafeExternalImageUrl(body.banner_url) : null;

      await db.prepare(`
        INSERT INTO stores (
          id, user_id, name, slug, logo_url, banner_url, description, category,
          phone, whatsapp, street, number, neighborhood, city, state, zip_code,
          is_open, accepts_pickup, accepts_delivery, delivery_fee_base, delivery_time_min,
          free_delivery_minimum, plan_id, status, is_featured,
          theme_color_primary, theme_color_secondary
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, 'Canaã dos Carajás', 'PA', '68537-000',
          1, 1, 1, ?, '30-50 min',
          150.00, 'plan_store_free', 'active', 0,
          '#0047F7', '#071536'
        )
      `).bind(
        storeId, userId, storeName, storeSlug,
        safeLogo?.valid ? safeLogo.url : 'https://images.unsplash.com/photo-1581783342308-f792dbdd27c5?w=300&h=300&fit=crop&q=80',
        safeBanner?.valid ? safeBanner.url : 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=1200&h=400&fit=crop&q=80',
        body?.description || `Loja oficial de ${storeName} no Shop da Cidade em Canaã dos Carajás`,
        String(body.category).trim(),
        formattedPhone, formattedWhatsapp,
        body?.street ? String(body.street).trim() : null,
        body?.number ? String(body.number).trim() : null,
        String(body.neighborhood).trim(),
        Math.max(0, Number(body?.delivery_fee_base) || 7.00)
      ).run();
      createdStore = await db.prepare('SELECT * FROM stores WHERE id = ?').bind(storeId).first();
    }

    let createdProvider = null;
    if (assignedRole === 'prestador') {
      const businessName = String(body.business_name).trim();
      const baseSlug = slugifyText(businessName, 'prestador');
      const uniqueSuffix = Math.floor(Math.random() * 899 + 100);
      const providerSlug = `${baseSlug}-${uniqueSuffix}`;
      const providerId = 'prov_' + crypto.randomUUID().slice(0, 10);

      let validCategoryId = body?.category_id || 'scat_obras';
      const catCheck = await db.prepare('SELECT id FROM service_categories WHERE id = ?').bind(validCategoryId).first<{ id: string }>();
      if (!catCheck) {
        const fallbackCat = await db.prepare('SELECT id FROM service_categories WHERE is_active = 1 ORDER BY sort_order ASC LIMIT 1').first<{ id: string }>();
        validCategoryId = fallbackCat?.id || 'scat_obras';
      }

      const specialtyText = String(body.specialty).trim();
      const startingPrice = Math.max(0, Number(body?.starting_price ?? body?.hourly_rate_estimate) || 80.00);
      const safePhoto = body?.photo_url ? validateSafeExternalImageUrl(body.photo_url) : null;

      await db.prepare(`
        INSERT INTO service_providers (
          id, user_id, business_name, slug, photo_url, category_id, specialty,
          description, phone, whatsapp, neighborhoods_json, starting_price,
          availability_status, is_approved, is_featured
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?,
          'available', 1, 0
        )
      `).bind(
        providerId, userId, businessName, providerSlug,
        safePhoto?.valid ? safePhoto.url : 'https://images.unsplash.com/photo-1540569014015-19a7be504e3a?w=300&h=300&fit=crop&q=80',
        validCategoryId, specialtyText,
        body?.description || `Serviços profissionais de ${businessName} em Canaã dos Carajás.`,
        formattedPhone, formattedWhatsapp,
        JSON.stringify([body?.neighborhood || 'Todos os bairros de Canaã dos Carajás']),
        startingPrice
      ).run();
      createdProvider = await db.prepare('SELECT * FROM service_providers WHERE id = ?').bind(providerId).first();
    }

    const token = await createSession(db, userId);
    const user = await getUserByToken(db, token);

    return {
      status: 201,
      setCookies: [issueSessionCookie(token)],
      data: {
        success: true,
        user,
        store: createdStore,
        provider: createdProvider,
        requires2FASetup: MANDATORY_2FA_ROLES.has(assignedRole)
      }
    };
  }

  // POST /api/auth/login (Captcha + 15-min lockout after 5 failures + rotated HttpOnly cookie)
  if (method === 'POST' && path === '/api/auth/login') {
    const ipLimit = await checkEndpointRateLimit(db, 'login_ip', clientIp, 30, 900);
    if (!ipLimit.allowed) {
      return { status: 429, data: { error: 'Muitas tentativas de login deste endereço. Aguarde alguns minutos.' } };
    }

    const { email, password, captcha_id, captcha_answer, turnstile_token } = body || {};
    if (!email || !password) {
      return { status: 400, data: { error: 'E-mail e senha são obrigatórios.' } };
    }

    const captchaRes = await verifyCaptchaSubmission(db, captcha_id, captcha_answer, turnstile_token);
    if (!captchaRes.valid) {
      return { status: 400, data: { error: captchaRes.error } };
    }

    const cleanEmail = String(email).trim().toLowerCase();

    const rateCheck = await checkLoginRateLimit(db, cleanEmail);
    if (!rateCheck.allowed) {
      return {
        status: 429,
        data: {
          error: `Muitas tentativas incorretas. Conta temporariamente bloqueada por segurança. Tente novamente em ${rateCheck.waitMinutes} minutos.`
        }
      };
    }

    const userRecord = await db.prepare('SELECT * FROM users WHERE email = ?').bind(cleanEmail).first<any>();

    if (!userRecord || !userRecord.is_active) {
      await recordFailedLogin(db, cleanEmail);
      return { status: 401, data: { error: 'Credenciais inválidas ou conta inativa.' } };
    }

    const isValid = await verifyPassword(String(password), userRecord.salt, userRecord.password_hash);
    if (!isValid) {
      await recordFailedLogin(db, cleanEmail);
      return { status: 401, data: { error: 'Credenciais inválidas.' } };
    }

    await clearFailedLogin(db, cleanEmail);

    if (userRecord.two_factor_enabled && userRecord.two_factor_secret) {
      const tempToken = await createTemp2FASession(db, userRecord.id);
      return {
        status: 200,
        data: {
          success: true,
          two_factor_required: true,
          temp_token: tempToken,
          message: 'Autenticação em duas etapas necessária. Digite o código de 6 dígitos do seu aplicativo autenticador.'
        }
      };
    }

    const token = await createSession(db, userRecord.id);
    const user: User = {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      phone: userRecord.phone,
      cpf_cnpj: userRecord.cpf_cnpj,
      role: userRecord.role as UserRole,
      is_active: userRecord.is_active,
      two_factor_enabled: Boolean(userRecord.two_factor_enabled),
      created_at: userRecord.created_at,
      updated_at: userRecord.updated_at
    };

    return {
      status: 200,
      setCookies: [issueSessionCookie(token)],
      data: {
        success: true,
        user,
        requires2FASetup: MANDATORY_2FA_ROLES.has(user.role) && !user.two_factor_enabled
      }
    };
  }

  // POST /api/auth/login-2fa
  if (method === 'POST' && path === '/api/auth/login-2fa') {
    const { temp_token, code } = body || {};
    if (!temp_token || !code) {
      return { status: 400, data: { error: 'Token temporário e código de 6 dígitos são obrigatórios.' } };
    }

    const userId = await verifyTemp2FASession(db, temp_token);
    if (!userId) {
      return { status: 401, data: { error: 'Sessão temporária de 2FA expirada ou inválida. Tente fazer login novamente.' } };
    }

    const userRecord = await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<any>();
    if (!userRecord || !userRecord.is_active) {
      return { status: 401, data: { error: 'Usuário não encontrado ou inativo.' } };
    }

    const cleanCode = String(code).trim().replace(/\s+/g, '').toUpperCase();
    let isCodeValid = false;

    if (/^\d{6}$/.test(cleanCode) && userRecord.two_factor_secret) {
      isCodeValid = await verifyTotp(userRecord.two_factor_secret, cleanCode);
    }

    if (!isCodeValid && userRecord.two_factor_backup_codes) {
      try {
        const backupCodes: string[] = JSON.parse(userRecord.two_factor_backup_codes);
        const codeIndex = backupCodes.findIndex(c => c.replace(/-/g, '').toUpperCase() === cleanCode.replace(/-/g, ''));
        if (codeIndex !== -1) {
          isCodeValid = true;
          backupCodes.splice(codeIndex, 1);
          await db.prepare('UPDATE users SET two_factor_backup_codes = ? WHERE id = ?')
            .bind(JSON.stringify(backupCodes), userId).run();
        }
      } catch (_) {}
    }

    if (!isCodeValid) {
      const newTempToken = await createTemp2FASession(db, userId);
      return {
        status: 401,
        data: {
          error: 'Código de 2FA inválido ou expirado.',
          temp_token: newTempToken
        }
      };
    }

    const token = await createSession(db, userRecord.id);
    const user: User = {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      phone: userRecord.phone,
      cpf_cnpj: userRecord.cpf_cnpj,
      role: userRecord.role as UserRole,
      is_active: userRecord.is_active,
      two_factor_enabled: true,
      created_at: userRecord.created_at,
      updated_at: userRecord.updated_at
    };

    return {
      status: 200,
      setCookies: [issueSessionCookie(token)],
      data: { success: true, user }
    };
  }

  // GET /api/auth/2fa/setup
  if (method === 'GET' && path === '/api/auth/2fa/setup') {
    if (!req.user) {
      return { status: 401, data: { error: 'Autenticação necessária.' } };
    }

    const secret = generateTwoFactorSecret();
    const backupCodes = generateBackupCodes(6);
    const otpauthUri = getOtpauthUri(secret, req.user.email, 'Shop da Cidade');

    let qrCodeDataUrl = '';
    try {
      const svgString = await QRCode.toString(otpauthUri, {
        type: 'svg',
        width: 256,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' }
      });
      if (svgString) {
        qrCodeDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
      }
    } catch {
      qrCodeDataUrl = '';
    }

    if (!qrCodeDataUrl) {
      try {
        qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
          width: 256,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' }
        });
      } catch {
        qrCodeDataUrl = '';
      }
    }

    return {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
      data: {
        success: true,
        secret,
        otpauth_uri: otpauthUri,
        qr_code_data_url: qrCodeDataUrl,
        backup_codes: backupCodes,
        server_utc: new Date().toISOString()
      }
    };
  }

  // POST /api/auth/2fa/verify-activate
  if (method === 'POST' && path === '/api/auth/2fa/verify-activate') {
    if (!req.user) {
      return { status: 401, data: { error: 'Autenticação necessária.' } };
    }

    const { secret, code, backup_codes } = body || {};
    if (!secret || !code) {
      return { status: 400, data: { error: 'Chave secreta e código de 6 dígitos são obrigatórios.' } };
    }

    const isValid = await verifyTotp(secret, String(code));
    if (!isValid) {
      return { status: 400, data: { error: 'Código de 6 dígitos inválido.' } };
    }

    const now = new Date().toISOString();
    await db.prepare(`
      UPDATE users 
      SET two_factor_enabled = 1, two_factor_secret = ?, two_factor_backup_codes = ?, updated_at = ?
      WHERE id = ?
    `).bind(secret, JSON.stringify(backup_codes || []), now, req.user.id).run();

    await db.prepare(`
      INSERT INTO audit_logs (id, user_id, user_name, action, entity_type, entity_id, details_json)
      VALUES (?, ?, ?, 'ENABLE_2FA', 'user', ?, ?)
    `).bind('log_' + crypto.randomUUID().slice(0, 8), req.user.id, req.user.name, req.user.id, JSON.stringify({ role: req.user.role })).run().catch(() => {});

    return {
      status: 200,
      data: {
        success: true,
        message: 'Autenticação de Dois Fatores (2FA) ativada com sucesso!'
      }
    };
  }

  // POST /api/auth/2fa/rotate (Mandatory roles can rotate authenticator device without disabling 2FA)
  if (method === 'POST' && path === '/api/auth/2fa/rotate') {
    if (!req.user) {
      return { status: 401, data: { error: 'Autenticação necessária.' } };
    }
    const { password, current_totp, new_secret, new_code, new_backup_codes } = body || {};
    if (!password || !current_totp || !new_secret || !new_code) {
      return { status: 400, data: { error: 'Senha atual, código 2FA atual e novo código são obrigatórios.' } };
    }

    const userRecord = await db.prepare('SELECT * FROM users WHERE id = ?').bind(req.user.id).first<any>();
    if (!userRecord || !userRecord.two_factor_secret) {
      return { status: 404, data: { error: 'Configuração 2FA não encontrada.' } };
    }

    if (!(await verifyPassword(password, userRecord.salt, userRecord.password_hash))) {
      return { status: 401, data: { error: 'Senha atual incorreta.' } };
    }
    if (!(await verifyTotp(userRecord.two_factor_secret, String(current_totp)))) {
      return { status: 401, data: { error: 'Código 2FA atual inválido.' } };
    }
    if (!(await verifyTotp(String(new_secret), String(new_code)))) {
      return { status: 400, data: { error: 'Novo código 2FA inválido.' } };
    }

    const now = new Date().toISOString();
    await db.prepare(`
      UPDATE users
      SET two_factor_enabled = 1, two_factor_secret = ?, two_factor_backup_codes = ?, updated_at = ?
      WHERE id = ?
    `).bind(new_secret, JSON.stringify(new_backup_codes || []), now, req.user.id).run();

    await db.prepare(`
      INSERT INTO audit_logs (id, user_id, user_name, action, entity_type, entity_id, details_json)
      VALUES (?, ?, ?, 'ROTATE_2FA', 'user', ?, ?)
    `).bind('log_' + crypto.randomUUID().slice(0, 8), req.user.id, req.user.name, req.user.id, JSON.stringify({ role: req.user.role })).run().catch(() => {});

    return { status: 200, data: { success: true, message: 'Dispositivo autenticador atualizado com segurança!' } };
  }

  // POST /api/auth/2fa/disable (Requires BOTH password AND current TOTP; disallowed for mandatory roles)
  if (method === 'POST' && path === '/api/auth/2fa/disable') {
    if (!req.user) {
      return { status: 401, data: { error: 'Autenticação necessária.' } };
    }

    if (MANDATORY_2FA_ROLES.has(req.user.role)) {
      return {
        status: 403,
        data: { error: 'O 2FA é obrigatório para lojistas, prestadores e administradores. Para trocar de aparelho, utilize a opção de reconfiguração de 2FA.' }
      };
    }

    const { password, code } = body || {};
    if (!password || !code) {
      return { status: 400, data: { error: 'Senha atual e código 2FA de 6 dígitos são obrigatórios para desativar o 2FA.' } };
    }

    const userRecord = await db.prepare('SELECT * FROM users WHERE id = ?').bind(req.user.id).first<any>();
    if (!userRecord) {
      return { status: 404, data: { error: 'Usuário não encontrado.' } };
    }

    const isValidPwd = await verifyPassword(password, userRecord.salt, userRecord.password_hash);
    if (!isValidPwd) {
      return { status: 401, data: { error: 'Senha incorreta.' } };
    }

    if (!userRecord.two_factor_secret || !(await verifyTotp(userRecord.two_factor_secret, String(code)))) {
      return { status: 401, data: { error: 'Código 2FA atual inválido.' } };
    }

    const now = new Date().toISOString();
    await db.prepare(`
      UPDATE users 
      SET two_factor_enabled = 0, two_factor_secret = NULL, two_factor_backup_codes = NULL, updated_at = ?
      WHERE id = ?
    `).bind(now, req.user.id).run();

    await db.prepare(`
      INSERT INTO audit_logs (id, user_id, user_name, action, entity_type, entity_id, details_json)
      VALUES (?, ?, ?, 'DISABLE_2FA', 'user', ?, ?)
    `).bind('log_' + crypto.randomUUID().slice(0, 8), req.user.id, req.user.name, req.user.id, JSON.stringify({ role: req.user.role })).run().catch(() => {});

    return {
      status: 200,
      data: {
        success: true,
        message: 'Autenticação de Dois Fatores (2FA) desativada com sucesso.'
      }
    };
  }

  // POST /api/auth/change-password (Enforces 10-char strength & revokes all old sessions)
  if (method === 'POST' && path === '/api/auth/change-password') {
    if (!req.user) {
      return { status: 401, data: { error: 'Autenticação necessária.' } };
    }
    const { current_password, new_password, confirm_password } = body || {};
    if (!current_password || !new_password) {
      return { status: 400, data: { error: 'Senha atual e nova senha são obrigatórias.' } };
    }

    const pwdCheck = validatePasswordStrength(String(new_password));
    if (!pwdCheck.valid) {
      return { status: 400, data: { error: pwdCheck.error } };
    }
    if (confirm_password !== undefined && new_password !== confirm_password) {
      return { status: 400, data: { error: 'A confirmação da nova senha não confere.' } };
    }

    const userRecord = await db.prepare('SELECT * FROM users WHERE id = ?').bind(req.user.id).first<any>();
    if (!userRecord) {
      return { status: 404, data: { error: 'Usuário não encontrado.' } };
    }

    const isValid = await verifyPassword(current_password, userRecord.salt, userRecord.password_hash);
    if (!isValid) {
      return { status: 401, data: { error: 'Senha atual incorreta.' } };
    }

    const newSalt = generateSalt();
    const newHash = await hashPassword(new_password, newSalt);
    const now = new Date().toISOString();

    await db.prepare('UPDATE users SET password_hash = ?, salt = ?, updated_at = ? WHERE id = ?')
      .bind(newHash, newSalt, now, req.user.id).run();

    // Revoke ALL existing sessions on password change and issue a fresh rotated session for current client
    await invalidateUserSessions(db, req.user.id);
    const freshToken = await createSession(db, req.user.id);

    await db.prepare(`
      INSERT INTO audit_logs (id, user_id, user_name, action, entity_type, entity_id, details_json)
      VALUES (?, ?, ?, 'PASSWORD_CHANGED', 'user', ?, '{}')
    `).bind('log_' + crypto.randomUUID().slice(0, 8), req.user.id, req.user.name, req.user.id).run().catch(() => {});

    return {
      status: 200,
      setCookies: [issueSessionCookie(freshToken)],
      data: { success: true, message: 'Senha atualizada com sucesso e sessões anteriores encerradas!' }
    };
  }

  // POST /api/auth/forgot-password
  if (method === 'POST' && path === '/api/auth/forgot-password') {
    const rl = await checkEndpointRateLimit(db, 'forgot_ip', clientIp, 10, 900);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas solicitações de recuperação. Tente novamente em alguns minutos.' } };
    }

    const { email } = body || {};
    if (!email || !isValidEmail(String(email))) {
      return { status: 400, data: { error: 'Informe um e-mail válido.' } };
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const userRecord = await db.prepare('SELECT id, name, email, is_active FROM users WHERE email = ?').bind(cleanEmail).first<any>();

    let emailSent = false;
    if (userRecord && userRecord.is_active) {
      const bytes = new Uint32Array(1);
      crypto.getRandomValues(bytes);
      const code = String(100000 + (bytes[0] % 900000));
      const resetId = 'rst_' + crypto.randomUUID().slice(0, 10);
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      await db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').bind(userRecord.id).run();
      await db.prepare(`
        INSERT INTO password_resets (id, user_id, email, code, expires_at, used)
        VALUES (?, ?, ?, ?, ?, 0)
      `).bind(resetId, userRecord.id, cleanEmail, code, expiresAt).run();

      const resendKey = getEnvVar('RESEND_API_KEY');
      if (resendKey) {
        try {
          const fromEmail = getEnvVar('RESEND_FROM_EMAIL') || 'Shop da Cidade <no-reply@shopdacidade.com.br>';
          const mailRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${resendKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              from: fromEmail,
              to: [cleanEmail],
              subject: 'Código de Recuperação de Senha - Shop da Cidade',
              html: `<p>Olá, <strong>${userRecord.name}</strong>!</p><p>Seu código único para redefinir a senha é:</p><h2 style="letter-spacing:4px;font-family:monospace;">${code}</h2><p>Este código expira em 15 minutos e invalida todas as sessões anteriores.</p>`
            })
          });
          emailSent = mailRes.ok;
        } catch (mailErr) {
          console.warn('[Shop da Cidade] Resend email error:', mailErr);
        }
      }

      try {
        await db.prepare(`
          INSERT INTO audit_logs (id, user_id, user_name, action, entity_type, entity_id, details_json)
          VALUES (?, ?, ?, 'FORGOT_PASSWORD_REQUEST', 'user', ?, ?)
        `).bind('log_' + crypto.randomUUID().slice(0, 8), userRecord.id, userRecord.name, userRecord.id, JSON.stringify({ emailSent })).run();
      } catch (_) {}
    }

    return {
      status: 200,
      data: {
        success: true,
        email_sent: emailSent,
        message: emailSent
          ? 'Enviamos um código de 6 dígitos para o seu e-mail! Verifique também a caixa de spam.'
          : 'Se o e-mail estiver cadastrado, o código de recuperação foi registrado com validade de 15 minutos.'
      }
    };
  }

  // POST /api/auth/reset-password
  if (method === 'POST' && path === '/api/auth/reset-password') {
    const { email, code, new_password, confirm_password } = body || {};
    if (!email || !code || !new_password) {
      return { status: 400, data: { error: 'E-mail, código de 6 dígitos e nova senha são obrigatórios.' } };
    }

    const pwdCheck = validatePasswordStrength(String(new_password));
    if (!pwdCheck.valid) {
      return { status: 400, data: { error: pwdCheck.error } };
    }
    if (confirm_password !== undefined && new_password !== confirm_password) {
      return { status: 400, data: { error: 'A confirmação da nova senha não confere.' } };
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanCode = String(code).trim();
    const nowIso = new Date().toISOString();

    const resetRow = await db.prepare(`
      SELECT * FROM password_resets
      WHERE email = ? AND code = ? AND used = 0 AND expires_at > ?
      ORDER BY created_at DESC LIMIT 1
    `).bind(cleanEmail, cleanCode, nowIso).first<any>();

    if (!resetRow) {
      return { status: 400, data: { error: 'Código inválido ou expirado. Solicite um novo código.' } };
    }

    const newSalt = generateSalt();
    const newHash = await hashPassword(String(new_password), newSalt);
    await db.prepare('UPDATE users SET password_hash = ?, salt = ?, updated_at = ? WHERE id = ?')
      .bind(newHash, newSalt, nowIso, resetRow.user_id).run();
    await db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').bind(resetRow.id).run();
    await invalidateUserSessions(db, resetRow.user_id);
    await clearFailedLogin(db, cleanEmail);

    return {
      status: 200,
      setCookies: [buildClearCookieHeader(SESSION_COOKIE_NAME, { isHttps, host, origin })],
      data: {
        success: true,
        message: 'Senha redefinida com sucesso! Entre com sua nova senha.'
      }
    };
  }

  // GET /api/auth/me
  if (method === 'GET' && path === '/api/auth/me') {
    try {
      const user = req.user;
      if (!user) {
        return {
          status: 200,
          headers: { 'Cache-Control': 'no-store' },
          data: { user: null }
        };
      }

      let store = null;
      let provider = null;

      try {
        if (user.role === 'lojista' || user.role === 'superadmin' || user.role === 'admin') {
          store = await db.prepare('SELECT * FROM stores WHERE user_id = ?').bind(user.id).first();
        }
      } catch (_) {}
      try {
        if (user.role === 'prestador' || user.role === 'superadmin' || user.role === 'admin') {
          provider = await db.prepare('SELECT * FROM service_providers WHERE user_id = ?').bind(user.id).first();
        }
      } catch (_) {}

      return {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
        data: { user, store, provider, courier: null }
      };
    } catch {
      return { status: 200, data: { user: null, store: null, provider: null, courier: null } };
    }
  }

  // POST /api/auth/logout
  if (method === 'POST' && path === '/api/auth/logout') {
    if (req.sessionToken) {
      await deleteSession(db, req.sessionToken);
    }
    return {
      status: 200,
      setCookies: [buildClearCookieHeader(SESSION_COOKIE_NAME, { isHttps, host, origin })],
      data: { success: true }
    };
  }

  // GET /api/auth/addresses
  if (method === 'GET' && path === '/api/auth/addresses') {
    if (!req.user) {
      return { status: 401, data: { error: 'Autenticação necessária.' } };
    }
    const { results } = await db.prepare('SELECT * FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC').bind(req.user.id).all();
    return { status: 200, data: { addresses: results } };
  }

  // POST /api/auth/addresses
  if (method === 'POST' && path === '/api/auth/addresses') {
    if (!req.user) {
      return { status: 401, data: { error: 'Autenticação necessária.' } };
    }
    const { label, street, number, complement, neighborhood, reference_point, is_default } = body || {};
    if (!street || !number || !neighborhood) {
      return { status: 400, data: { error: 'Rua, número e bairro são obrigatórios.' } };
    }

    if (is_default) {
      await db.prepare('UPDATE user_addresses SET is_default = 0 WHERE user_id = ?').bind(req.user.id).run();
    }

    const addrId = 'addr_' + crypto.randomUUID().slice(0, 10);
    await db.prepare(`
      INSERT INTO user_addresses (id, user_id, label, street, number, complement, neighborhood, city, state, zip_code, reference_point, is_default)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Canaã dos Carajás', 'PA', '68537-000', ?, ?)
    `).bind(addrId, req.user.id, label || 'Principal', street, number, complement || null, neighborhood, reference_point || null, is_default ? 1 : 0).run();

    return { status: 201, data: { success: true, id: addrId } };
  }

  return null;
}

// Shop Carajás - Universal API Router (Shared between Cloudflare Worker and Express dev server)
import { DatabaseAdapter, getDb } from './db';
import { runCronTasks } from './jobs/cron';
import { handleAdminRoutes } from './routes/admin';
import { handleAuthRoutes } from './routes/auth';
import { handleCommunityRoutes } from './routes/community';
import { handleDeliveriesRoutes } from './routes/deliveries';
import { handleMediaRoutes } from './routes/media';
import { handleOrdersRoutes } from './routes/orders';
import { handlePaymentsRoutes } from './routes/payments';
import { handleProductsRoutes } from './routes/products';
import { handlePublicRoutes } from './routes/public';
import { handleServicesRoutes } from './routes/services';
import { handleStoresRoutes } from './routes/stores';
import { handleSubscriptionsRoutes } from './routes/subscriptions';
import { getUserByToken } from './services/auth';
import { ensureIncrementalSchema, runSchemaMigration } from './schema_ddl';
import { User } from './types';
import { extractClientIp, isEmbeddedPreviewHost, parseCookies, SESSION_COOKIE_NAME, verifyCsrfProtection } from './utils/httpSecurity';

export interface ApiRequest {
  method: string;
  path: string;
  query?: Record<string, string>;
  headers: Record<string, string>;
  cookies?: Record<string, string>;
  body?: any;
  user?: User | null;
  sessionToken?: string | null;
  isHttps?: boolean;
  origin?: string;
  host?: string;
  clientIp?: string;
  mediaBucket?: any;
  saveLocalMedia?: (objectKey: string, bytes: Uint8Array, contentType: string) => Promise<string>;
}

export interface ApiResponse {
  status: number;
  headers?: Record<string, string>;
  setCookies?: string[];
  data: any;
}

export function requireVerifiedStaff2FA(user: User | null | undefined, allowedRoles: string[]): { ok: true } | { ok: false; response: ApiResponse } {
  if (!user) {
    return { ok: false, response: { status: 401, data: { error: 'Autenticação necessária.' } } };
  }
  if (!allowedRoles.includes(user.role)) {
    return { ok: false, response: { status: 403, data: { error: 'Acesso restrito.' } } };
  }
  if (!user.two_factor_enabled) {
    return {
      ok: false,
      response: {
        status: 403,
        data: {
          error: 'Ative a autenticação em duas etapas (2FA) para acessar ou operar este painel.',
          code: '2FA_REQUIRED'
        }
      }
    };
  }
  return { ok: true };
}

let dbReady = false;

async function ensureDatabaseReady(db: DatabaseAdapter) {
  if (dbReady) return;

  try {
    const usersTable = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").first().catch(() => null);
    const settingsTable = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='platform_settings'").first().catch(() => null);

    if (!usersTable || !settingsTable) {
      console.log('[Shop da Cidade] Initializing complete D1 schema and initial seeds...');
      await runSchemaMigration(db);
      console.log('[Shop da Cidade] D1 database initialized successfully.');
    } else {
      await ensureIncrementalSchema(db);
    }

    const verified = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").first().catch(() => null);
    if (verified) {
      dbReady = true;
    }
  } catch (err) {
    console.error('[Shop da Cidade] DB auto-init error:', err);
  }
}

export async function dispatchApiRequest(req: ApiRequest, db: DatabaseAdapter): Promise<ApiResponse> {
  try {
    await ensureDatabaseReady(db);

    const parsedCookies = req.cookies || parseCookies(req.headers['cookie']);
    req.cookies = parsedCookies;
    req.host = req.host || req.headers['x-forwarded-host'] || req.headers['host'];
    req.origin = req.origin || req.headers['origin'];
    req.isHttps = req.isHttps ?? (
      req.headers['x-forwarded-proto'] === 'https' ||
      String(req.origin || '').startsWith('https://') ||
      String(req.headers['referer'] || '').startsWith('https://') ||
      isEmbeddedPreviewHost(req.host, req.origin)
    );
    req.clientIp = req.clientIp || extractClientIp(req.headers);

    // Prefer HttpOnly session cookie, fallback to Authorization Bearer header
    const cookieToken = parsedCookies[SESSION_COOKIE_NAME];
    const authHeader = req.headers['authorization'] || req.headers['Authorization'];
    const bearerToken = authHeader?.replace(/^Bearer\s+/i, '');
    const token = cookieToken || bearerToken || undefined;
    req.sessionToken = token || null;

    if (token) {
      try {
        req.user = await getUserByToken(db, token);
      } catch (err) {
        console.warn('[Shop da Cidade] Auth token resolution failed:', err);
        req.user = null;
      }
    }

    // CSRF protection for cookie-authenticated or browser-originated mutations
    const csrfCheck = verifyCsrfProtection({
      method: req.method,
      path: req.path,
      headers: req.headers,
      usedCookieAuth: Boolean(cookieToken)
    });
    if (!csrfCheck.allowed) {
      return { status: 403, data: { error: csrfCheck.error || 'Requisição bloqueada por proteção CSRF.' } };
    }

    // 1. Public routes
    const pubRes = await handlePublicRoutes(req, db);
    if (pubRes) return pubRes;

    // 2. Auth routes
    const authRes = await handleAuthRoutes(req, db);
    if (authRes) return authRes;

    // 2.5. Media upload routes
    const mediaRes = await handleMediaRoutes(req);
    if (mediaRes) return mediaRes;

    // 3. Products routes
    const prodRes = await handleProductsRoutes(req, db);
    if (prodRes) return prodRes;

    // 4. Stores routes
    const storeRes = await handleStoresRoutes(req, db);
    if (storeRes) return storeRes;

    // 5. Orders routes
    const orderRes = await handleOrdersRoutes(req, db);
    if (orderRes) return orderRes;

    // 6. Deliveries routes
    const delivRes = await handleDeliveriesRoutes(req, db);
    if (delivRes) return delivRes;

    // 7. Services routes
    const servRes = await handleServicesRoutes(req, db);
    if (servRes) return servRes;

    // 8. Subscription Plans & Billing routes
    const subRes = await handleSubscriptionsRoutes(req, db);
    if (subRes) return subRes;

    // 9. Asaas Payments routes
    const payRes = await handlePaymentsRoutes(req, db);
    if (payRes) return payRes;

    // 9.5. Community routes (Reviews, Notifications, Favorites, Coupons)
    const commRes = await handleCommunityRoutes(req, db);
    if (commRes) return commRes;

    // 10. Admin routes (/api/admin/*)
    const adminRes = await handleAdminRoutes(req, db);
    if (adminRes) return adminRes;

    // 11. Manual Cron Trigger endpoint (requires admin + 2FA)
    if (req.method === 'POST' && req.path === '/api/cron/run') {
      const check = requireVerifiedStaff2FA(req.user, ['admin', 'superadmin']);
      if (!check.ok) return check.response;
      const cronSummary = await runCronTasks(db);
      return { status: 200, data: { success: true, summary: cronSummary } };
    }

    return { status: 404, data: { error: `Endpoint não encontrado: ${req.method} ${req.path}` } };
  } catch (error: any) {
    console.error('Unhandled API Router Error:', error);
    return {
      status: 500,
      data: {
        error: 'Ocorreu um erro interno ao processar a solicitação no servidor.'
      }
    };
  }
}

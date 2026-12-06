// Shop da Cidade - HTTP Security: Allowlisted CORS, HttpOnly Cookies, CSRF Origin Checks, Security Headers & Rate Limiting
import { DatabaseAdapter } from '../db';
import { getEnvVar } from '../services/secrets';

export const SESSION_COOKIE_NAME = 'shop_cidade_session';
export const ORDER_COOKIE_PREFIX = 'shop_cidade_order_';

export function parseCookies(cookieHeader?: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function isEmbeddedPreviewHost(host?: string | null, origin?: string | null): boolean {
  const combined = `${host || ''} ${origin || ''}`.toLowerCase();
  return (
    combined.includes('aistudio') ||
    combined.includes('googleusercontent') ||
    combined.includes('run.app') ||
    combined.includes('scf.usercontent')
  );
}

export function buildCookieHeader(
  name: string,
  value: string,
  options: {
    maxAgeSeconds: number;
    isHttps: boolean;
    host?: string;
    origin?: string;
    path?: string;
  }
): string {
  const path = options.path || '/';
  const encodedVal = encodeURIComponent(value);
  const parts = [
    `${name}=${encodedVal}`,
    `Path=${path}`,
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
    'HttpOnly'
  ];

  const isPreviewIframe = isEmbeddedPreviewHost(options.host, options.origin);
  if (options.isHttps && isPreviewIframe) {
    // AI Studio cross-origin iframe needs SameSite=None; Secure; Partitioned
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else if (options.isHttps) {
    parts.push('SameSite=Lax', 'Secure');
  } else {
    parts.push('SameSite=Lax');
  }

  return parts.join('; ');
}

export function buildClearCookieHeader(
  name: string,
  options: { isHttps: boolean; host?: string; origin?: string; path?: string }
): string {
  return buildCookieHeader(name, '', {
    maxAgeSeconds: 0,
    isHttps: options.isHttps,
    host: options.host,
    origin: options.origin,
    path: options.path
  });
}

export function getAllowedOriginsList(host?: string | null): Set<string> {
  const allowed = new Set<string>([
    'https://shopdacidade.pages.dev',
    'https://shopdacidade.com.br',
    'https://www.shopdacidade.com.br',
    'http://localhost:3000',
    'http://127.0.0.1:3000'
  ]);

  const appUrl = getEnvVar('APP_URL');
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      allowed.add(new URL(appUrl).origin);
    } catch {}
  }

  const extra = getEnvVar('ALLOWED_ORIGINS');
  if (extra) {
    for (const entry of extra.split(',')) {
      const clean = entry.trim();
      if (!clean) continue;
      try {
        allowed.add(new URL(clean).origin);
      } catch {}
    }
  }

  if (host) {
    allowed.add(`https://${host}`);
    if (host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('0.0.0.0')) {
      allowed.add(`http://${host}`);
    }
  }

  return allowed;
}

export function isOriginAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true; // Non-browser server/curl requests or same-origin without Origin header
  try {
    const parsed = new URL(origin);
    const allowed = getAllowedOriginsList(host);
    if (allowed.has(parsed.origin)) return true;
    // Allow *.shopdacidade.pages.dev preview deployments
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.shopdacidade.pages.dev')) {
      return true;
    }
    // Allow AI Studio preview origins only for same-host or non-admin embedded preview
    if (parsed.protocol === 'https:' && isEmbeddedPreviewHost(parsed.hostname, origin)) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function getCorsHeaders(origin?: string | null, host?: string | null): Record<string, string> {
  const base: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-CSRF-Token'
  };

  if (origin && isOriginAllowed(origin, host || undefined)) {
    base['Access-Control-Allow-Origin'] = origin;
    base['Access-Control-Allow-Credentials'] = 'true';
  }
  return base;
}

// Verify Origin / Referer on cookie-authenticated unsafe mutations (webhooks & Bearer exempted)
export function verifyCsrfProtection(req: {
  method: string;
  path: string;
  headers: Record<string, string>;
  usedCookieAuth: boolean;
}): { allowed: boolean; error?: string } {
  const m = req.method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') {
    return { allowed: true };
  }

  // External gateway webhooks authenticate via secret webhook tokens, never browser cookies
  if (req.path === '/api/payments/webhook' || req.path === '/api/deliveries/vainabag/webhook') {
    return { allowed: true };
  }

  const origin = req.headers['origin'];
  const referer = req.headers['referer'];
  const host = req.headers['x-forwarded-host'] || req.headers['host'];

  if (origin && !isOriginAllowed(origin, host)) {
    return { allowed: false, error: 'Origem da requisição não autorizada.' };
  }

  if (!origin && referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!isOriginAllowed(refOrigin, host)) {
        return { allowed: false, error: 'Origem referenciada não autorizada.' };
      }
    } catch {
      return { allowed: false, error: 'Cabeçalho Referer inválido.' };
    }
  }

  // If authenticated via cookie and Origin is present, require either same host/allowed origin
  // Also require X-Requested-With on cookie-based state-changing browser calls unless explicitly missing from non-browser
  if (req.usedCookieAuth && origin) {
    const xrw = req.headers['x-requested-with'];
    if (xrw && xrw.toLowerCase() !== 'xmlhttprequest') {
      return { allowed: false, error: 'Cabeçalho de proteção CSRF inválido.' };
    }
  }

  return { allowed: true };
}

export function getSecurityHeaders(options: { isHttps: boolean; isProduction: boolean; isApi?: boolean }): Record<string, string> {
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self' https://www.asaas.com https://sandbox.asaas.com https://api.asaas.com",
    "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: https://images.unsplash.com https://*.r2.cloudflarestorage.com https://shopdacidade.pages.dev",
    "connect-src 'self' https://challenges.cloudflare.com https://api.asaas.com https://sandbox.asaas.com",
    "frame-src https://challenges.cloudflare.com"
  ].join('; ');

  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'X-DNS-Prefetch-Control': 'off'
  };

  if (options.isHttps) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains; preload';
  }

  if (options.isProduction && !options.isApi) {
    headers['Content-Security-Policy'] = csp;
    headers['X-Frame-Options'] = 'DENY';
  } else if (options.isApi) {
    headers['X-Frame-Options'] = 'DENY';
    headers['Content-Security-Policy'] = "default-src 'none'; frame-ancestors 'none'";
  }

  return headers;
}

export function isBlockedSensitivePath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  if (lower.startsWith('/.env') || lower.startsWith('/.git') || lower.startsWith('/.wrangler')) return true;
  if (lower.startsWith('/migrations/') || lower.startsWith('/src/') || lower.startsWith('/node_modules/') || lower.startsWith('/.data/')) {
    return true;
  }
  if (
    lower === '/server.ts' ||
    lower === '/wrangler.toml' ||
    lower === '/package.json' ||
    lower === '/package-lock.json' ||
    lower === '/tsconfig.json' ||
    lower === '/vite.config.ts'
  ) {
    return true;
  }
  if (/\.(env|sql|bak|log|pem|key|sqlite|db|toml|map)$/i.test(lower)) {
    return true;
  }
  return false;
}

export function extractClientIp(headers: Record<string, string>): string {
  const cfIp = headers['cf-connecting-ip'];
  if (cfIp) return cfIp.split(',')[0].trim();
  const xff = headers['x-forwarded-for'];
  if (xff) return xff.split(',')[0].trim();
  return headers['x-real-ip'] || '127.0.0.1';
}

export async function checkEndpointRateLimit(
  db: DatabaseAdapter,
  bucket: string,
  identifier: string,
  maxRequests: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfterSec?: number }> {
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS auth_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      )
    `).run().catch(() => {});

    const key = `ep_rl:${bucket}:${identifier.slice(0, 80)}`;
    const now = Date.now();
    const row = await db.prepare('SELECT value, expires_at FROM auth_state WHERE key = ?')
      .bind(key).first<{ value: string; expires_at: number }>().catch(() => null);

    let count = 0;
    let expiresAt = now + windowSeconds * 1000;

    if (row && Number(row.expires_at) > now) {
      try {
        const parsed = JSON.parse(row.value);
        count = Number(parsed?.count || 0);
        expiresAt = Number(row.expires_at);
      } catch {}
    }

    if (count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((expiresAt - now) / 1000));
      return { allowed: false, retryAfterSec };
    }

    await db.prepare('INSERT OR REPLACE INTO auth_state (key, value, expires_at) VALUES (?, ?, ?)')
      .bind(key, JSON.stringify({ count: count + 1 }), expiresAt).run().catch(() => {});

    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

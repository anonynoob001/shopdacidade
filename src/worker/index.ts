// Shop da Cidade - Cloudflare Workers Main Entry Point (Security Headers, Allowlisted CORS, 404 Hardening)
import { getDb } from './db';
import { runCronTasks } from './jobs/cron';
import { dispatchApiRequest } from './router';
import { setRuntimeEnv } from './services/secrets';
import { getCorsHeaders, getSecurityHeaders, isBlockedSensitivePath } from './utils/httpSecurity';

export interface Env {
  DB: any;
  ASSETS: any;
  MEDIA_BUCKET?: any;
  ENVIRONMENT?: string;
  APP_URL?: string;
  CITY_NAME?: string;
  SECRETS_ENCRYPTION_KEY?: string;
  ALLOWED_ORIGINS?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
  ASAAS_API_KEY?: string;
  ASAAS_WEBHOOK_TOKEN?: string;
  ASAAS_ENVIRONMENT?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    setRuntimeEnv(env);
    const url = new URL(request.url);
    const origin = request.headers.get('origin') || undefined;
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
    const isHttps = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';

    // Block access to dotfiles, raw source, configs, backups, SQL & lockfiles
    if (isBlockedSensitivePath(url.pathname)) {
      return new Response('Not Found', {
        status: 404,
        headers: getSecurityHeaders({ isHttps, isProduction: true, isApi: true })
      });
    }

    // Handle CORS preflight without wildcard
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...getCorsHeaders(origin, host),
          ...getSecurityHeaders({ isHttps, isProduction: true, isApi: true })
        }
      });
    }

    // Serve uploaded binary media from Cloudflare R2 (reject SVG / invalid paths)
    if (request.method === 'GET' && url.pathname.startsWith('/api/media/')) {
      const key = url.pathname.replace(/^\/api\/media\//, '');
      if (!key || key.includes('..') || /\.svg$/i.test(key)) {
        return new Response('Not Found', { status: 404 });
      }
      if (env.MEDIA_BUCKET) {
        const obj = await env.MEDIA_BUCKET.get(key);
        if (!obj) {
          return new Response('Media not found', { status: 404 });
        }
        const headers = new Headers({
          ...getSecurityHeaders({ isHttps, isProduction: true, isApi: false })
        });
        obj.writeHttpMetadata?.(headers);
        headers.set('etag', obj.httpEtag || '');
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        return new Response(obj.body, { status: 200, headers });
      }
      return new Response('Media storage not configured', { status: 404 });
    }

    // Route /api/* to the universal API Router
    if (url.pathname.startsWith('/api/')) {
      const db = getDb(env);

      const headersObj: Record<string, string> = {};
      request.headers.forEach((value, key) => {
        headersObj[key.toLowerCase()] = value;
      });

      const queryObj: Record<string, string> = {};
      url.searchParams.forEach((value, key) => {
        queryObj[key] = value;
      });

      let body: any = undefined;
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        const contentType = request.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          try {
            body = await request.json();
          } catch {
            body = undefined;
          }
        }
      }

      const apiRes = await dispatchApiRequest(
        {
          method: request.method,
          path: url.pathname,
          query: queryObj,
          headers: headersObj,
          body,
          origin,
          host,
          isHttps,
          mediaBucket: env.MEDIA_BUCKET
        },
        db
      );

      const responseHeaders = new Headers({
        'Content-Type': 'application/json; charset=utf-8',
        ...getCorsHeaders(origin, host),
        ...getSecurityHeaders({ isHttps, isProduction: true, isApi: true }),
        ...(apiRes.headers || {})
      });

      if (Array.isArray(apiRes.setCookies)) {
        for (const cookieStr of apiRes.setCookies) {
          responseHeaders.append('Set-Cookie', cookieStr);
        }
      }

      const bodyContent = typeof apiRes.data === 'string' ? apiRes.data : JSON.stringify(apiRes.data);
      return new Response(bodyContent, {
        status: apiRes.status,
        headers: responseHeaders
      });
    }

    // Cloudflare Static Assets binding (Real 404 for unknown file extensions, SPA fallback only for page routes)
    if (env.ASSETS) {
      try {
        const assetRes = await env.ASSETS.fetch(request);
        const secHeaders = getSecurityHeaders({ isHttps, isProduction: true, isApi: false });

        if (assetRes.status === 404) {
          const lastSegment = url.pathname.split('/').pop() || '';
          const hasExtension = /\.[a-zA-Z0-9]{1,8}$/.test(lastSegment);
          if (hasExtension) {
            return new Response('Not Found', { status: 404, headers: secHeaders });
          }
          const spaRes = await env.ASSETS.fetch(new Request(new URL('/', request.url), request));
          const merged = new Headers(spaRes.headers);
          for (const [k, v] of Object.entries(secHeaders)) merged.set(k, v);
          return new Response(spaRes.body, { status: spaRes.status, headers: merged });
        }

        const merged = new Headers(assetRes.headers);
        for (const [k, v] of Object.entries(secHeaders)) merged.set(k, v);
        return new Response(assetRes.body, { status: assetRes.status, headers: merged });
      } catch (e) {
        console.error('Asset fetch error:', e);
      }
    }

    return new Response('Shop da Cidade Worker online.', { status: 200 });
  },

  async scheduled(_event: any, env: Env, ctx: any): Promise<void> {
    ctx.waitUntil(
      (async () => {
        const db = getDb(env);
        await runCronTasks(db);
      })()
    );
  }
};

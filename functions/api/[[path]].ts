// Cloudflare Pages Function adapter for /api/* routes (Allowlisted CORS, HttpOnly Cookies, Security Headers)
import { getDb } from '../../src/worker/db';
import { dispatchApiRequest } from '../../src/worker/router';
import { setRuntimeEnv } from '../../src/worker/services/secrets';
import { getCorsHeaders, getSecurityHeaders, isBlockedSensitivePath } from '../../src/worker/utils/httpSecurity';

export async function onRequest(context: any): Promise<Response> {
  const { request, env } = context;
  setRuntimeEnv(env);
  const url = new URL(request.url);
  const origin = request.headers.get('origin') || undefined;
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
  const isHttps = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';

  if (isBlockedSensitivePath(url.pathname)) {
    return new Response('Not Found', {
      status: 404,
      headers: getSecurityHeaders({ isHttps, isProduction: true, isApi: true })
    });
  }

  // Handle OPTIONS preflight with allowlisted origin
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...getCorsHeaders(origin, host),
        ...getSecurityHeaders({ isHttps, isProduction: true, isApi: true })
      }
    });
  }

  // Serve uploaded binary media from Cloudflare R2
  if (request.method === 'GET' && url.pathname.startsWith('/api/media/')) {
    const key = url.pathname.replace(/^\/api\/media\//, '');
    if (!key || key.includes('..') || /\.svg$/i.test(key)) {
      return new Response('Media not found', { status: 404 });
    }
    if (env?.MEDIA_BUCKET) {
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

  const headersObj: Record<string, string> = {};
  request.headers.forEach((value: string, key: string) => {
    headersObj[key.toLowerCase()] = value;
  });

  const queryObj: Record<string, string> = {};
  url.searchParams.forEach((value: string, key: string) => {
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

  try {
    const db = getDb(env);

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
        mediaBucket: env?.MEDIA_BUCKET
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
  } catch (err: any) {
    console.error('Unhandled Pages Function error:', err);
    return new Response(
      JSON.stringify({
        error: 'Erro interno no servidor ao processar a solicitação.'
      }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...getCorsHeaders(origin, host),
          ...getSecurityHeaders({ isHttps, isProduction: true, isApi: true })
        }
      }
    );
  }
}

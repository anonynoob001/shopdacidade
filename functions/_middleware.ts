// Cloudflare Pages Global Middleware: Blocks sensitive paths, enforces real 404s for missing file extensions, and attaches security headers
import { getSecurityHeaders, isBlockedSensitivePath } from '../src/worker/utils/httpSecurity';

export async function onRequest(context: any): Promise<Response> {
  const { request, next } = context;
  const url = new URL(request.url);
  const isHttps = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';

  // Let /api/* be handled by functions/api/[[path]].ts
  if (url.pathname.startsWith('/api/')) {
    return next();
  }

  if (isBlockedSensitivePath(url.pathname)) {
    return new Response('Not Found', {
      status: 404,
      headers: getSecurityHeaders({ isHttps, isProduction: true, isApi: false })
    });
  }

  const response = await next();
  const lastSegment = url.pathname.split('/').pop() || '';
  const hasExtension = /\.[a-zA-Z0-9]{1,8}$/.test(lastSegment);

  // Return genuine 404 for unknown paths with file extensions instead of SPA fallback
  if (hasExtension && (response.status === 404 || response.headers.get('content-type')?.includes('text/html'))) {
    const isHtmlRoute = /\.html?$/i.test(lastSegment);
    if (!isHtmlRoute) {
      return new Response('Not Found', {
        status: 404,
        headers: getSecurityHeaders({ isHttps, isProduction: true, isApi: false })
      });
    }
  }

  const secHeaders = getSecurityHeaders({ isHttps, isProduction: true, isApi: false });
  const newHeaders = new Headers(response.headers);
  for (const [k, v] of Object.entries(secHeaders)) {
    newHeaders.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: newHeaders
  });
}

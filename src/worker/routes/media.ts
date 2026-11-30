// Shop da Cidade - Media Upload Handler (Cloudflare R2 + Local Disk + Safe Fallback)
import { User } from '../types';

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/svg+xml': 'svg'
};

function decodeBase64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export async function handleMediaRoutes(req: {
  method: string;
  path: string;
  body?: any;
  user?: User | null;
  mediaBucket?: any;
  saveLocalMedia?: (objectKey: string, bytes: Uint8Array, contentType: string) => Promise<string>;
}) {
  const { method, path, body, user, mediaBucket, saveLocalMedia } = req;

  // POST /api/upload
  if (method === 'POST' && path === '/api/upload') {
    if (!user) {
      return { status: 401, data: { error: 'Autenticação necessária para enviar imagens.' } };
    }

    const { dataUrl, folder = 'general' } = body || {};
    if (!dataUrl || typeof dataUrl !== 'string') {
      return { status: 400, data: { error: 'Arquivo de imagem inválido.' } };
    }

    // If it's already an HTTP/HTTPS URL or local path, validate & return directly
    if (dataUrl.startsWith('https://') || dataUrl.startsWith('http://') || dataUrl.startsWith('/')) {
      return { status: 200, data: { success: true, url: dataUrl, storage: 'external_url' } };
    }

    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+)(?:;charset=[^;,]+)?(;base64)?,([\s\S]+)$/);
    if (!match) {
      return { status: 400, data: { error: 'Formato de imagem não suportado.' } };
    }

    const mimeType = match[1].toLowerCase();
    const isBase64 = Boolean(match[2]);
    const payload = match[3];
    const ext = ALLOWED_MIMES[mimeType];

    if (!ext) {
      return { status: 400, data: { error: 'Envie apenas imagens JPG, PNG, WebP ou SVG.' } };
    }

    let bytes: Uint8Array;
    try {
      if (isBase64) {
        bytes = decodeBase64ToUint8Array(payload);
      } else {
        bytes = new TextEncoder().encode(decodeURIComponent(payload));
      }
    } catch {
      return { status: 400, data: { error: 'Falha ao decodificar arquivo de imagem.' } };
    }

    const MAX_BYTES = 1.5 * 1024 * 1024;
    if (bytes.byteLength > MAX_BYTES) {
      return { status: 413, data: { error: 'A imagem excede o limite de 1,5 MB após otimização.' } };
    }

    const safeFolder = String(folder).toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'general';
    const objectKey = `${safeFolder}/${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${ext}`;

    // 1. Prefer Cloudflare R2 bucket if bound
    if (mediaBucket && typeof mediaBucket.put === 'function') {
      await mediaBucket.put(objectKey, bytes, {
        httpMetadata: { contentType: mimeType }
      });
      return {
        status: 201,
        data: {
          success: true,
          url: `/api/media/${objectKey}`,
          storage: 'r2'
        }
      };
    }

    // 2. Local Node server disk storage (.data/uploads)
    if (saveLocalMedia) {
      const publicUrl = await saveLocalMedia(objectKey, bytes, mimeType);
      return {
        status: 201,
        data: {
          success: true,
          url: publicUrl,
          storage: 'local_disk'
        }
      };
    }

    // 3. Safe inline fallback when R2 bucket is not bound yet on Cloudflare
    if (dataUrl.length <= 220_000) {
      return {
        status: 200,
        data: {
          success: true,
          url: dataUrl,
          storage: 'inline_fallback',
          warning: 'Para alto volume de imagens em produção, conecte o bucket R2 (MEDIA_BUCKET) na Cloudflare.'
        }
      };
    }

    return {
      status: 413,
      data: {
        error: 'Imagem grande demais para salvar sem Cloudflare R2. Conecte o bucket MEDIA_BUCKET ou use uma imagem menor / link externo.'
      }
    };
  }

  return null;
}

// Shop da Cidade - Hardened Media Upload Handler (Partner/Admin + 2FA, Magic Bytes, Zero SVG)
import { ApiRequest, requireVerifiedStaff2FA } from '../router';
import { detectSafeImageMime, validateSafeExternalImageUrl } from '../utils/security';

const MIME_TO_EXT: Record<'image/jpeg' | 'image/png' | 'image/webp', string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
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

export async function handleMediaRoutes(req: ApiRequest) {
  const { method, path, body, user, mediaBucket, saveLocalMedia } = req;

  // POST /api/upload (Restricted to verified partners & admins with active 2FA)
  if (method === 'POST' && path === '/api/upload') {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'prestador', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const { dataUrl, folder = 'general' } = body || {};
    if (!dataUrl || typeof dataUrl !== 'string') {
      return { status: 400, data: { error: 'Arquivo de imagem inválido.' } };
    }

    // Validate external URL (HTTPS public host or safe local non-SVG asset only)
    if (dataUrl.startsWith('https://') || dataUrl.startsWith('http://') || dataUrl.startsWith('/')) {
      const urlCheck = validateSafeExternalImageUrl(dataUrl);
      if (!urlCheck.valid) {
        return { status: 400, data: { error: urlCheck.error || 'URL de imagem não permitida.' } };
      }
      return { status: 200, data: { success: true, url: urlCheck.url, storage: 'external_url' } };
    }

    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return { status: 400, data: { error: 'Formato inválido. Envie apenas arquivos JPG, PNG ou WebP em base64.' } };
    }

    const declaredMime = match[1].toLowerCase();
    if (declaredMime === 'image/svg+xml' || declaredMime.includes('svg')) {
      return { status: 400, data: { error: 'Arquivos SVG não são permitidos por política de segurança.' } };
    }

    let bytes: Uint8Array;
    try {
      bytes = decodeBase64ToUint8Array(match[2]);
    } catch {
      return { status: 400, data: { error: 'Falha ao decodificar arquivo de imagem.' } };
    }

    const MAX_BYTES = 1.5 * 1024 * 1024;
    if (bytes.byteLength > MAX_BYTES) {
      return { status: 413, data: { error: 'A imagem excede o limite de 1,5 MB após otimização.' } };
    }

    // Verify true file signature (magic bytes) rather than trusting client MIME string
    const realMime = detectSafeImageMime(bytes);
    if (!realMime) {
      return { status: 400, data: { error: 'Conteúdo inválido. Envie apenas imagens reais JPG, PNG ou WebP.' } };
    }

    const ext = MIME_TO_EXT[realMime];
    const safeFolder = String(folder).toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'general';
    const objectKey = `${safeFolder}/${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${ext}`;

    // 1. Prefer Cloudflare R2 bucket if bound
    if (mediaBucket && typeof mediaBucket.put === 'function') {
      await mediaBucket.put(objectKey, bytes, {
        httpMetadata: { contentType: realMime }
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
      const publicUrl = await saveLocalMedia(objectKey, bytes, realMime);
      return {
        status: 201,
        data: {
          success: true,
          url: publicUrl,
          storage: 'local_disk'
        }
      };
    }

    // 3. Safe inline fallback when R2 bucket is not bound yet on Cloudflare (strictly binary-verified raster only)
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
        error: 'Imagem grande demais para salvar sem Cloudflare R2. Conecte o bucket MEDIA_BUCKET ou use uma imagem menor.'
      }
    };
  }

  return null;
}

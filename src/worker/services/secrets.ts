// Shop da Cidade - Server-Side Secret Encryption & Masking (Web Crypto AES-256-GCM)
// Works cleanly in both Node.js (server.ts) and Cloudflare Workers.

const ENC_PREFIX = 'enc:v1:';
let runtimeMasterKey = '';
let runtimeEnvObj: Record<string, any> = {};

export function setMasterSecretKey(secret: string) {
  if (secret && secret.trim()) {
    runtimeMasterKey = secret.trim();
  }
}

export function setRuntimeEnv(env?: Record<string, any> | null) {
  if (env && typeof env === 'object') {
    runtimeEnvObj = env;
  }
}

export function getEnvVar(name: string): string {
  try {
    if (runtimeEnvObj && typeof runtimeEnvObj[name] === 'string' && runtimeEnvObj[name]) {
      return runtimeEnvObj[name];
    }
    if (typeof process !== 'undefined' && process.env && typeof process.env[name] === 'string') {
      return process.env[name] || '';
    }
  } catch {}
  return '';
}

export function hasEnvMasterSecretKey(): boolean {
  return Boolean(getEnvVar('SECRETS_ENCRYPTION_KEY') || getEnvVar('ASAAS_ENCRYPTION_KEY'));
}

export function hasMasterSecretKeyConfigured(): boolean {
  return Boolean(
    getEnvVar('SECRETS_ENCRYPTION_KEY') ||
    getEnvVar('ASAAS_ENCRYPTION_KEY') ||
    runtimeMasterKey
  );
}

function getMasterSeed(): string {
  const configured =
    getEnvVar('SECRETS_ENCRYPTION_KEY') ||
    getEnvVar('ASAAS_ENCRYPTION_KEY') ||
    runtimeMasterKey;
  if (!configured) {
    throw new Error(
      'SECRETS_ENCRYPTION_KEY não configurada no ambiente do servidor. Configure esta variável secreta na Cloudflare antes de salvar chaves de API.'
    );
  }
  return configured;
}

async function getAesKey(): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const seedBytes = enc.encode(getMasterSeed());
  const hashBuffer = await crypto.subtle.digest('SHA-256', seedBytes);
  return crypto.subtle.importKey(
    'raw',
    hashBuffer,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encryptSecret(plainText: string): Promise<string> {
  const trimmed = (plainText || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith(ENC_PREFIX)) return trimmed;

  const key = await getAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(trimmed);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  return `${ENC_PREFIX}${toBase64(iv)}:${toBase64(new Uint8Array(cipherBuf))}`;
}

export async function decryptSecret(storedValue?: string | null): Promise<string> {
  if (!storedValue) return '';
  const trimmed = String(storedValue).trim();
  if (!trimmed) return '';

  // Legacy plaintext compatibility: return directly if not encrypted yet
  if (!trimmed.startsWith(ENC_PREFIX)) {
    return trimmed;
  }

  try {
    const payload = trimmed.slice(ENC_PREFIX.length);
    const parts = payload.split(':');
    if (parts.length !== 2) return '';

    const iv = fromBase64(parts[0]);
    const cipherBytes = fromBase64(parts[1]);
    const key = await getAesKey();
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      cipherBytes as BufferSource
    );
    return new TextDecoder().decode(plainBuf);
  } catch (err) {
    console.warn('[Secrets] Failed to decrypt stored secret:', err);
    return '';
  }
}

export function constantTimeEqual(a?: string | null, b?: string | null): boolean {
  const strA = String(a ?? '');
  const strB = String(b ?? '');
  if (!strA || !strB) return false;
  const maxLen = Math.max(strA.length, strB.length);
  let diff = strA.length ^ strB.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < strA.length ? strA.charCodeAt(i) : 0;
    const cb = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function maskSecret(plainOrEmpty: string): string {
  const val = (plainOrEmpty || '').trim();
  if (!val) return '';
  if (val.length <= 6) return '••••••';
  return `••••••••••••${val.slice(-4)}`;
}

export function isMaskedPlaceholder(val?: string | null): boolean {
  if (!val) return false;
  return String(val).includes('••••');
}

export const SENSITIVE_SETTING_KEYS = new Set([
  'asaas_api_key',
  'asaas_webhook_token',
  'vainabag_client_secret',
  'vainabag_webhook_token'
]);

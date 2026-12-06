// Shop da Cidade - Shared Security Validators, CAPTCHA & Sanitizers
import { DatabaseAdapter } from '../db';
import { constantTimeEqual, getEnvVar } from '../services/secrets';

export function validatePasswordStrength(password: string): { valid: boolean; error?: string } {
  const pwd = String(password || '');
  if (pwd.length < 10) {
    return { valid: false, error: 'A senha deve ter no mínimo 10 caracteres.' };
  }
  if (!/[A-Z]/.test(pwd)) {
    return { valid: false, error: 'A senha deve conter pelo menos uma letra maiúscula.' };
  }
  if (!/[a-z]/.test(pwd)) {
    return { valid: false, error: 'A senha deve conter pelo menos uma letra minúscula.' };
  }
  if (!/[0-9]/.test(pwd)) {
    return { valid: false, error: 'A senha deve conter pelo menos um número.' };
  }
  return { valid: true };
}

export function isValidEmail(email: string): boolean {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || clean.length > 180) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
}

export function normalizeDigits(val?: string | null): string {
  return String(val || '').replace(/\D/g, '');
}

export function formatPhoneBR(val?: string | null): string {
  const digits = normalizeDigits(val);
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return String(val || '').trim();
}

export function isValidPhoneBR(phone?: string | null): boolean {
  const digits = normalizeDigits(phone);
  if (digits.length !== 10 && digits.length !== 11) return false;
  const ddd = Number(digits.slice(0, 2));
  if (ddd < 11 || ddd > 99) return false;
  // Reject repeated identical digits like 99999999999
  if (/^(\d)\1+$/.test(digits)) return false;
  // Mobile numbers with 11 digits must start with 9 after DDD
  if (digits.length === 11 && digits[2] !== '9') return false;
  return true;
}

export function isValidCPF(raw: string): boolean {
  const cpf = normalizeDigits(raw);
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(cpf[i]) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== Number(cpf[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(cpf[i]) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  return rev === Number(cpf[10]);
}

export function isValidCNPJ(raw: string): boolean {
  const cnpj = normalizeDigits(raw);
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;

  const calc = (base: string, weights: number[]) => {
    let total = 0;
    for (let i = 0; i < weights.length; i++) {
      total += Number(base[i]) * weights[i];
    }
    const mod = total % 11;
    return mod < 2 ? 0 : 11 - mod;
  };

  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d1 = calc(cnpj, w1);
  if (d1 !== Number(cnpj[12])) return false;

  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d2 = calc(cnpj, w2);
  return d2 === Number(cnpj[13]);
}

export function isValidCpfOrCnpj(raw?: string | null): boolean {
  const digits = normalizeDigits(raw);
  if (digits.length === 11) return isValidCPF(digits);
  if (digits.length === 14) return isValidCNPJ(digits);
  return false;
}

export function slugifyText(input: string, fallback = 'item'): string {
  const normalized = String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || fallback;
}

export function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? '').replace(/"/g, '""');
  const trimmedStart = str.trimStart();
  const safe = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${str}` : str;
  return `"${safe}"`;
}

// Validate uploaded binary header matches real JPG, PNG or WebP (never SVG or arbitrary payload)
export function detectSafeImageMime(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (!bytes || bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === 'exemplo.com' ||
    host.endsWith('.exemplo.com') ||
    host === 'example.com' ||
    host.endsWith('.example.com')
  ) {
    return true;
  }

  // Block IPv4 loopback / private / link-local / CGNAT
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.').map(Number);
    if (parts.some(p => Number.isNaN(p) || p < 0 || p > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  // Block IPv6 loopback / private
  if (host.includes(':')) {
    if (host === '::1' || host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
      return true;
    }
  }

  return false;
}

export function validateSafeExternalImageUrl(rawUrl: string): { valid: boolean; url?: string; error?: string } {
  const clean = String(rawUrl || '').trim();
  if (!clean) return { valid: false, error: 'URL vazia.' };
  // Allow safe internal static asset paths
  if (clean.startsWith('/') && !clean.startsWith('//') && !clean.includes('..') && !/[\r\n]/.test(clean)) {
    if (/\.svg(\?|$)/i.test(clean)) {
      return { valid: false, error: 'Imagens SVG não são permitidas por segurança.' };
    }
    return { valid: true, url: clean };
  }

  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return { valid: false, error: 'URL de imagem inválida.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Apenas URLs externas HTTPS são permitidas para imagens.' };
  }

  if (isBlockedHostname(parsed.hostname)) {
    return { valid: false, error: 'Domínio ou endereço de rede não permitido.' };
  }

  if (/\.svg(\?|$)/i.test(parsed.pathname)) {
    return { valid: false, error: 'Imagens SVG não são permitidas por segurança.' };
  }

  return { valid: true, url: parsed.toString() };
}

export function sanitizeLinkUrl(rawUrl?: string | null): string | null {
  const clean = String(rawUrl || '').trim();
  if (!clean || clean === '#') return null;
  if (clean.startsWith('/') && !clean.startsWith('//') && !clean.includes('..')) {
    return clean;
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === 'https:' && !isBlockedHostname(parsed.hostname)) {
      return parsed.toString();
    }
  } catch {}
  return null;
}

// -------------------------------------------------------------
// Server-Verified Human Challenge (Math CAPTCHA + optional Turnstile)
// -------------------------------------------------------------
async function ensureAuthState(db: DatabaseAdapter): Promise<void> {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS auth_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    )
  `).run().catch(() => {});
}

export async function createCaptchaChallenge(db: DatabaseAdapter): Promise<{
  captcha_id: string;
  question: string;
  turnstile_site_key?: string;
}> {
  await ensureAuthState(db);
  const rand = new Uint8Array(2);
  crypto.getRandomValues(rand);
  const a = (rand[0] % 8) + 2; // 2..9
  const b = (rand[1] % 8) + 2; // 2..9
  const answer = String(a + b);
  const captchaId = 'cap_' + crypto.randomUUID().replace(/-/g, '');
  const expiresAt = Date.now() + 10 * 60 * 1000;

  await db.prepare(`
    INSERT OR REPLACE INTO auth_state (key, value, expires_at)
    VALUES (?, ?, ?)
  `).bind(`captcha:${captchaId}`, JSON.stringify({ answer }), expiresAt).run();

  const turnstileSiteKey = getEnvVar('TURNSTILE_SITE_KEY') || getEnvVar('VITE_TURNSTILE_SITE_KEY') || '';
  return {
    captcha_id: captchaId,
    question: `Quanto é ${a} + ${b}?`,
    ...(turnstileSiteKey ? { turnstile_site_key: turnstileSiteKey } : {})
  };
}

export async function verifyCaptchaSubmission(
  db: DatabaseAdapter,
  captchaId?: string,
  captchaAnswer?: string,
  turnstileToken?: string
): Promise<{ valid: boolean; error?: string }> {
  const turnstileSecret = getEnvVar('TURNSTILE_SECRET_KEY');
  if (turnstileSecret && turnstileToken) {
    try {
      const form = new URLSearchParams();
      form.append('secret', turnstileSecret);
      form.append('response', String(turnstileToken));
      const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: form
      });
      const json = await res.json().catch(() => null);
      if (json?.success) {
        return { valid: true };
      }
      return { valid: false, error: 'Verificação Turnstile falhou. Tente novamente.' };
    } catch {
      return { valid: false, error: 'Falha ao validar verificação humana.' };
    }
  }

  if (!captchaId || captchaAnswer === undefined || captchaAnswer === null || String(captchaAnswer).trim() === '') {
    return { valid: false, error: 'Complete a verificação de segurança (CAPTCHA) para continuar.' };
  }

  await ensureAuthState(db);
  const key = `captcha:${String(captchaId).trim()}`;
  const row = await db.prepare('SELECT value, expires_at FROM auth_state WHERE key = ?')
    .bind(key).first<{ value: string; expires_at: number }>().catch(() => null);
  await db.prepare('DELETE FROM auth_state WHERE key = ?').bind(key).run().catch(() => {});

  if (!row || Date.now() > Number(row.expires_at)) {
    return { valid: false, error: 'Verificação CAPTCHA expirada. Atualize o desafio e tente novamente.' };
  }

  try {
    const parsed = JSON.parse(row.value);
    if (constantTimeEqual(String(captchaAnswer).trim(), String(parsed?.answer || ''))) {
      return { valid: true };
    }
  } catch {}

  return { valid: false, error: 'Resposta do CAPTCHA incorreta. Tente novamente.' };
}

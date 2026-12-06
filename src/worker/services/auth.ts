// Shop Carajás - Secure Cross-Platform Auth & Cryptography (Web Crypto API & TOTP 2FA)
import { DatabaseAdapter } from '../db';
import { User, UserRole } from '../types';

export interface AuthSession {
  user: User;
  token: string;
}

// Generates a cryptographically secure hex salt
export function generateSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Hashes a password using PBKDF2 with SHA-256 (100,000 iterations)
export async function hashPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );

  const key = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );

  const hashArray = Array.from(new Uint8Array(key));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyPassword(password: string, salt: string, storedHash: string): Promise<boolean> {
  if (!password || !salt || !storedHash) return false;
  const hash = await hashPassword(password, salt);
  if (hash.length !== storedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) {
    diff |= hash.charCodeAt(i) ^ storedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function generateToken(): string {
  return `${crypto.randomUUID()}-${crypto.randomUUID()}`.replace(/-/g, '');
}

export async function createSession(db: DatabaseAdapter, userId: string, daysValid = 7): Promise<string> {
  const token = generateToken();
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + daysValid * 24 * 60 * 60 * 1000).toISOString();

  await db.prepare(`
    INSERT INTO sessions (id, user_id, token, expires_at)
    VALUES (?, ?, ?, ?)
  `).bind(sessionId, userId, token, expiresAt).run();

  return token;
}

export async function invalidateUserSessions(db: DatabaseAdapter, userId: string): Promise<void> {
  if (!userId) return;
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run().catch(() => {});
}

export async function getUserByToken(db: DatabaseAdapter, token?: string): Promise<User | null> {
  if (!token) return null;

  try {
    const nowIso = new Date().toISOString();
    const session = await db.prepare(`
      SELECT s.user_id, s.expires_at, u.*
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1
    `).bind(token, nowIso).first<any>().catch(() => null);

    if (!session) return null;

    const user: User = {
      id: session.id,
      name: session.name,
      email: session.email,
      phone: session.phone,
      cpf_cnpj: session.cpf_cnpj,
      role: session.role as UserRole,
      is_active: session.is_active,
      email_verified: Boolean(session.email_verified),
      two_factor_enabled: Boolean(session.two_factor_enabled),
      terms_accepted_at: session.terms_accepted_at,
      terms_version: session.terms_version,
      privacy_version: session.privacy_version,
      created_at: session.created_at,
      updated_at: session.updated_at
    };

    return user;
  } catch (err) {
    console.warn('[Shop da Cidade] getUserByToken error:', err);
    return null;
  }
}

export async function deleteSession(db: DatabaseAdapter, token: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
}

// -------------------------------------------------------------
// Two-Factor Authentication (2FA / TOTP RFC 6238)
// Compatible with Google Authenticator, Authy, Microsoft Authenticator
// -------------------------------------------------------------
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTwoFactorSecret(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str: string): Uint8Array {
  const cleanStr = str.replace(/=+$/, '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < cleanStr.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleanStr[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(bytes);
}

export async function calculateTotp(secret: string, offset = 0, epochSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const timeStep = 30;
  const counter = Math.floor(epochSec / timeStep) + offset;
  const counterBytes = new Uint8Array(8);
  let temp = BigInt(counter);
  for (let i = 7; i >= 0; i--) {
    counterBytes[i] = Number(temp & 0xffn);
    temp >>= 8n;
  }

  const keyBytes = base32Decode(secret);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes as any,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, counterBytes as any);
  const hmac = new Uint8Array(signature);
  const hmacOffset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[hmacOffset] & 0x7f) << 24) |
    ((hmac[hmacOffset + 1] & 0xff) << 16) |
    ((hmac[hmacOffset + 2] & 0xff) << 8) |
    (hmac[hmacOffset + 3] & 0xff);

  const otp = binary % 1000000;
  return otp.toString().padStart(6, '0');
}

export async function verifyTotp(secret: string, userCode: string): Promise<boolean> {
  const cleanCode = String(userCode || '').trim().replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return false;

  for (const offset of [-2, -1, 0, 1, 2]) {
    const validCode = await calculateTotp(secret, offset);
    if (validCode === cleanCode) return true;
  }
  return false;
}

export function getOtpauthUri(secret: string, email: string, issuer = 'Shop da Cidade'): string {
  const encodedIssuer = encodeURIComponent(issuer);
  const encodedEmail = encodeURIComponent(email);
  return `otpauth://totp/${encodedIssuer}:${encodedEmail}?secret=${secret}&issuer=${encodedIssuer}&digits=6&period=30`;
}

export function generateBackupCodes(count = 6): string[] {
  const codes: string[] = [];
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let i = 0; i < count; i++) {
    let code = '';
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    for (let j = 0; j < 8; j++) {
      code += chars[bytes[j] % chars.length];
      if (j === 3) code += '-';
    }
    codes.push(code);
  }
  return codes;
}

// -------------------------------------------------------------
// Short-Lived 2FA Temp Tokens (Persisted in DB for serverless)
// -------------------------------------------------------------
async function ensureAuthStateTable(db: DatabaseAdapter): Promise<void> {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS auth_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    )
  `).run().catch(() => {});
}

export async function createTemp2FASession(db: DatabaseAdapter, userId: string): Promise<string> {
  await ensureAuthStateTable(db);
  const tempToken = 't2fa_' + crypto.randomUUID().replace(/-/g, '');
  const expiresAt = Date.now() + 5 * 60 * 1000;
  await db.prepare(`
    INSERT OR REPLACE INTO auth_state (key, value, expires_at)
    VALUES (?, ?, ?)
  `).bind(`2fa:${tempToken}`, JSON.stringify({ userId }), expiresAt).run();
  return tempToken;
}

export async function verifyTemp2FASession(db: DatabaseAdapter, tempToken: string): Promise<string | null> {
  if (!tempToken || !tempToken.startsWith('t2fa_')) return null;
  await ensureAuthStateTable(db);
  const key = `2fa:${tempToken}`;
  const row = await db.prepare('SELECT value, expires_at FROM auth_state WHERE key = ?')
    .bind(key).first<{ value: string; expires_at: number }>().catch(() => null);
  await db.prepare('DELETE FROM auth_state WHERE key = ?').bind(key).run().catch(() => {});

  if (!row || Date.now() > Number(row.expires_at)) {
    return null;
  }
  try {
    const parsed = JSON.parse(row.value);
    return parsed?.userId || null;
  } catch {
    return null;
  }
}

// -------------------------------------------------------------
// Rate Limiter for Login (Persisted in DB across Workers)
// -------------------------------------------------------------
export async function checkLoginRateLimit(db: DatabaseAdapter, identifier: string): Promise<{ allowed: boolean; waitMinutes?: number }> {
  await ensureAuthStateTable(db);
  const key = `rl:${identifier.toLowerCase()}`;
  const row = await db.prepare('SELECT value, expires_at FROM auth_state WHERE key = ?')
    .bind(key).first<{ value: string; expires_at: number }>().catch(() => null);
  if (!row) return { allowed: true };

  const now = Date.now();
  let record: { attempts: number; blockedUntil: number };
  try {
    record = JSON.parse(row.value);
  } catch {
    return { allowed: true };
  }

  if (record.blockedUntil > now) {
    const waitMinutes = Math.ceil((record.blockedUntil - now) / 60000);
    return { allowed: false, waitMinutes };
  }

  if (now > Number(row.expires_at) || (record.blockedUntil <= now && record.attempts >= 5)) {
    await db.prepare('DELETE FROM auth_state WHERE key = ?').bind(key).run().catch(() => {});
    return { allowed: true };
  }

  return { allowed: true };
}

export async function recordFailedLogin(db: DatabaseAdapter, identifier: string): Promise<void> {
  await ensureAuthStateTable(db);
  const key = `rl:${identifier.toLowerCase()}`;
  const row = await db.prepare('SELECT value FROM auth_state WHERE key = ?')
    .bind(key).first<{ value: string }>().catch(() => null);

  let record = { attempts: 0, blockedUntil: 0 };
  if (row?.value) {
    try {
      const parsed = JSON.parse(row.value);
      if (typeof parsed?.attempts === 'number') record = parsed;
    } catch {}
  }

  record.attempts += 1;
  const now = Date.now();
  if (record.attempts >= 5) {
    record.blockedUntil = now + 15 * 60 * 1000; // 15 minutes block
  }
  const expiresAt = Math.max(record.blockedUntil, now + 15 * 60 * 1000);

  await db.prepare(`
    INSERT OR REPLACE INTO auth_state (key, value, expires_at)
    VALUES (?, ?, ?)
  `).bind(key, JSON.stringify(record), expiresAt).run().catch(() => {});
}

export async function clearFailedLogin(db: DatabaseAdapter, identifier: string): Promise<void> {
  const key = `rl:${identifier.toLowerCase()}`;
  await db.prepare('DELETE FROM auth_state WHERE key = ?').bind(key).run().catch(() => {});
}


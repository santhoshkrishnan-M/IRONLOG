// Password hashing and encryption with the browser's Web Crypto API. Nothing here is home-made
// cryptography: PBKDF2-SHA256 derives keys, AES-256-GCM encrypts, and salts and IVs are random.

import { AppError } from '@/lib/errors';

export const PBKDF2_ITERATIONS = 310_000;

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new AppError('Secure cryptography is unavailable. Open ATLYS over HTTPS or localhost.', 'validation');
  return s;
}

export function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

export function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<ArrayBuffer> {
  const base = await subtle().importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, base, 256);
}

export interface PasswordHash {
  algo: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  hash: string;
}

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<PasswordHash> {
  const salt = randomBytes(16);
  return { algo: 'PBKDF2-SHA256', iterations, salt: toB64(salt), hash: toB64(await pbkdf2(password, salt, iterations)) };
}

/** Compares in constant time with respect to the hash contents. */
export async function verifyPassword(password: string, stored: PasswordHash): Promise<boolean> {
  const got = new Uint8Array(await pbkdf2(password, fromB64(stored.salt), stored.iterations));
  const want = fromB64(stored.hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i]! ^ want[i]!;
  return diff === 0;
}

export const ENCRYPTED_FORMAT = 'atlys-encrypted';
export const LEGACY_ENCRYPTED_FORMAT = 'ironlog-encrypted';

export interface EncryptedFile {
  format: typeof ENCRYPTED_FORMAT | typeof LEGACY_ENCRYPTED_FORMAT;
  v: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

async function aesKey(password: string, salt: Uint8Array, iterations: number, usage: KeyUsage) {
  const bits = await pbkdf2(password, salt, iterations);
  return subtle().importKey('raw', bits, 'AES-GCM', false, [usage]);
}

export async function encryptText(plain: string, password: string): Promise<EncryptedFile> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await aesKey(password, salt, PBKDF2_ITERATIONS, 'encrypt');
  const data = await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(plain));
  return { format: ENCRYPTED_FORMAT, v: 1, kdf: 'PBKDF2-SHA256', iterations: PBKDF2_ITERATIONS, salt: toB64(salt), iv: toB64(iv), data: toB64(data) };
}

/** Throws "wrong password" when authentication fails (AES-GCM detects tampering too). */
export async function decryptText(file: EncryptedFile, password: string): Promise<string> {
  if (file.iterations < 100_000 || file.iterations > 5_000_000) throw new AppError('This encrypted file uses unsupported settings.', 'import');
  const key = await aesKey(password, fromB64(file.salt), file.iterations, 'decrypt');
  try {
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(file.iv) as BufferSource }, key, fromB64(file.data) as BufferSource);
    return new TextDecoder().decode(plain);
  } catch {
    throw new AppError('Wrong password, or the file has been changed.', 'import');
  }
}

export function isEncryptedFile(raw: unknown): raw is EncryptedFile {
  const r = raw as Partial<EncryptedFile> | null;
  return !!r && (r.format === ENCRYPTED_FORMAT || r.format === LEGACY_ENCRYPTED_FORMAT) && r.v === 1 && typeof r.salt === 'string' && typeof r.iv === 'string' && typeof r.data === 'string' && typeof r.iterations === 'number';
}

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'passw0rd',
  'p@ssword',
  'p@ssw0rd',
  '12345678',
  '123456789',
  '1234567890',
  '987654321',
  '87654321',
  'qwertyui',
  'qwertyuiop',
  'qwerty123',
  'asdfghjk',
  'zxcvbnm1',
  'abcdefgh',
  'abc12345',
  'admin123',
  'admin1234',
  'adminadmin',
  'letmein1',
  'welcome1',
  'welcome123',
  'changeme',
  'default1',
  'iloveyou',
  'test1234',
  'atlys',
  'atlys1',
  'atlys123',
  'ironlog',
  'ironlog1',
  'ironlog123',
]);

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Generates a 120-bit (24-character) cryptographic recovery key formatted in 4-char groups. */
export function generateRecoveryKey(): string {
  const bytes = randomBytes(24);
  let raw = '';
  for (let i = 0; i < bytes.length; i++) {
    raw += RECOVERY_ALPHABET[bytes[i]! & 31];
  }
  return raw.match(/.{1,4}/g)!.join('-');
}

/** Normalizes user-entered recovery keys by removing whitespace/dashes and uppercasing. */
export function normalizeRecoveryKey(key: string): string {
  return key.replace(/[\s-]+/g, '').toUpperCase();
}

/** Basic strength rules: long enough, not trivially repetitive, generic, or matching profile name. */
export function passwordProblem(pw: string, profileName?: string): string | null {
  const trimmed = pw.trim();
  if (trimmed.length < 8) return 'Use at least 8 characters.';
  if (pw.length > 256) return 'Use at most 256 characters.';
  if (/^(.)\1+$/.test(trimmed)) return 'Don’t repeat a single character.';
  if (COMMON_PASSWORDS.has(trimmed.toLowerCase())) return 'That password is too common.';
  if (profileName && trimmed.toLowerCase() === profileName.trim().toLowerCase()) return 'Don’t use your profile name as your password.';
  return null;
}

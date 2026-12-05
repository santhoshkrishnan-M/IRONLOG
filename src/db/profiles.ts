// Profiles let several people share one device. Each profile has its own IndexedDB database,
// so data never mixes, and may be protected by a password (stored only as a PBKDF2 hash).
import Dexie, { type EntityTable } from 'dexie';
import { IronlogDB } from './db';
import { hashPassword, passwordProblem, verifyPassword, type PasswordHash } from '@/security/crypto';
import { AppError } from '@/lib/errors';
import { uid } from '@/lib/id';

export interface Profile {
  id: string;
  name: string;
  dbName: string;
  color: number;
  password: PasswordHash | null;
  /** Minutes of inactivity before a password-protected profile locks. 0 = never. */
  autoLockMinutes: number;
  failedAttempts: number;
  lockedUntil: number;
  createdAt: number;
  lastUsedAt: number;
}

export type PublicProfile = Omit<Profile, 'password'> & { hasPassword: boolean };

class RegistryDB extends Dexie {
  profiles!: EntityTable<Profile, 'id'>;
  constructor() {
    super('ironlog-registry');
    this.version(1).stores({ profiles: 'id, lastUsedAt' });
  }
}

export const registry = new RegistryDB();

export const MAX_PROFILES = 12;
export const PROFILE_COLORS = ['#F2C230', '#4FA3F7', '#4AC680', '#F05C52', '#B58CFF', '#F59A3D'];

function toPublic({ password, ...p }: Profile): PublicProfile {
  return { ...p, hasPassword: !!password };
}

/** Removes an auto-created empty legacy "Me" profile so first-time users start on Create user. */
export async function removeEmptyDefaultProfile(): Promise<void> {
  const def = await registry.profiles.get('default');
  if (!def || def.name !== 'Me' || def.password) return;
  const d = new IronlogDB(def.dbName);
  try {
    const [w, r, b] = await Promise.all([d.workouts.count(), d.routines.count(), d.bodyEntries.count()]);
    if (w === 0 && r === 0 && b === 0) {
      await registry.profiles.delete('default');
    }
  } finally {
    d.close();
  }
}

export async function listProfiles(): Promise<PublicProfile[]> {
  return (await registry.profiles.orderBy('lastUsedAt').reverse().toArray()).map(toPublic);
}

export async function getProfile(id: string): Promise<PublicProfile | undefined> {
  const p = await registry.profiles.get(id);
  return p && toPublic(p);
}

function cleanName(name: string): string {
  const n = name.trim().replace(/\s+/g, ' ');
  if (!n) throw new AppError('Enter a profile name.', 'validation');
  if (n.length > 40) throw new AppError('Keep the name under 40 characters.', 'validation');
  return n;
}

export async function createProfile(name: string, password: string | null): Promise<PublicProfile> {
  const n = cleanName(name);
  if ((await registry.profiles.count()) >= MAX_PROFILES) throw new AppError(`A device can hold up to ${MAX_PROFILES} profiles.`, 'validation');
  if (await registry.profiles.filter((p) => p.name.toLowerCase() === n.toLowerCase()).first()) throw new AppError('A profile with that name already exists.', 'validation');
  if (password != null) {
    const problem = passwordProblem(password);
    if (problem) throw new AppError(problem, 'validation');
  }
  const id = uid();
  const now = Date.now();
  const p: Profile = {
    id,
    name: n,
    dbName: `ironlog-p-${id}`,
    color: (await registry.profiles.count()) % PROFILE_COLORS.length,
    password: password != null ? await hashPassword(password) : null,
    autoLockMinutes: 15,
    failedAttempts: 0,
    lockedUntil: 0,
    createdAt: now,
    lastUsedAt: now,
  };
  await registry.profiles.add(p);
  return toPublic(p);
}

/** Lockout after repeated failures: 5 tries, then 30 s doubling up to 15 minutes. */
export function lockoutMs(failedAttempts: number): number {
  if (failedAttempts < 5) return 0;
  return Math.min(15 * 60_000, 30_000 * 2 ** (failedAttempts - 5));
}

export type UnlockResult = { ok: true; profile: PublicProfile } | { ok: false; reason: 'wrong' | 'locked'; retryAt?: number; attemptsLeft?: number };

export async function unlockProfile(id: string, password: string | null, now = Date.now()): Promise<UnlockResult> {
  const p = await registry.profiles.get(id);
  if (!p) throw new AppError('That profile no longer exists.', 'not_found');
  if (p.password) {
    if (p.lockedUntil > now) return { ok: false, reason: 'locked', retryAt: p.lockedUntil };
    const good = password != null && (await verifyPassword(password, p.password));
    if (!good) {
      const failed = p.failedAttempts + 1;
      const wait = lockoutMs(failed);
      await registry.profiles.update(id, { failedAttempts: failed, lockedUntil: wait ? now + wait : 0 });
      return wait ? { ok: false, reason: 'locked', retryAt: now + wait } : { ok: false, reason: 'wrong', attemptsLeft: 5 - failed };
    }
  }
  await registry.profiles.update(id, { failedAttempts: 0, lockedUntil: 0, lastUsedAt: now });
  return { ok: true, profile: toPublic({ ...p, failedAttempts: 0, lockedUntil: 0, lastUsedAt: now }) };
}

async function requireCurrentPassword(p: Profile, current: string | null) {
  if (!p.password) return;
  if (current == null || !(await verifyPassword(current, p.password))) throw new AppError('The current password is wrong.', 'validation');
}

export async function setProfilePassword(id: string, current: string | null, next: string | null): Promise<void> {
  const p = await registry.profiles.get(id);
  if (!p) throw new AppError('That profile no longer exists.', 'not_found');
  await requireCurrentPassword(p, current);
  if (next != null) {
    const problem = passwordProblem(next);
    if (problem) throw new AppError(problem, 'validation');
  }
  await registry.profiles.update(id, { password: next != null ? await hashPassword(next) : null, failedAttempts: 0, lockedUntil: 0 });
}

export async function updateProfile(id: string, patch: { name?: string; autoLockMinutes?: number; color?: number }): Promise<void> {
  const next: Partial<Profile> = {};
  if (patch.name !== undefined) {
    const n = cleanName(patch.name);
    if (await registry.profiles.filter((p) => p.id !== id && p.name.toLowerCase() === n.toLowerCase()).first()) throw new AppError('A profile with that name already exists.', 'validation');
    next.name = n;
  }
  if (patch.autoLockMinutes !== undefined) {
    if (![0, 1, 5, 15, 30, 60].includes(patch.autoLockMinutes)) throw new AppError('Choose a listed auto-lock time.', 'validation');
    next.autoLockMinutes = patch.autoLockMinutes;
  }
  if (patch.color !== undefined) next.color = Math.abs(Math.trunc(patch.color)) % PROFILE_COLORS.length;
  await registry.profiles.update(id, next);
}

/**
 * Deletes a profile and its entire database. Requires the password if one is set.
 * Removes the registry record and invokes `onUnregister` (to unmount live queries
 * and close the open DB handle) before deleting the underlying IndexedDB database.
 */
export async function deleteProfile(id: string, password: string | null, onUnregister?: () => Promise<void>): Promise<void> {
  const p = await registry.profiles.get(id);
  if (!p) return;
  await requireCurrentPassword(p, password);
  await registry.profiles.delete(id);
  if (onUnregister) await onUnregister();
  await Promise.race([
    Dexie.delete(p.dbName).catch(() => {}),
    new Promise<void>((resolve) => setTimeout(resolve, 2000)),
  ]);
}

// Profiles let several people share one device. Each profile has its own IndexedDB database,
// so data never mixes, and may be protected by a password (stored only as a PBKDF2 hash).
import Dexie, { type EntityTable } from 'dexie';
import { AtlysDB } from './db';
import { generateRecoveryKey, hashPassword, normalizeRecoveryKey, passwordProblem, verifyPassword, type PasswordHash } from '@/security/crypto';
import { AppError } from '@/lib/errors';
import { uid } from '@/lib/id';

export interface Profile {
  id: string;
  name: string;
  dbName: string;
  color: number;
  password: PasswordHash | null;
  recoveryKeyHash?: PasswordHash | null;
  /** Minutes of inactivity before a password-protected profile locks. 0 = never. */
  autoLockMinutes: number;
  failedAttempts: number;
  lockedUntil: number;
  createdAt: number;
  lastUsedAt: number;
}

export type PublicProfile = Omit<Profile, 'password' | 'recoveryKeyHash'> & { hasPassword: boolean; hasRecoveryKey: boolean };

export type MigrationStatus = 'pending' | 'in_progress' | 'completed' | 'rolled_back' | 'failed';

export interface MigrationCounts {
  workouts: number;
  routines: number;
  folders: number;
  exercises: number;
  bodyEntries: number;
  photos: number;
  corruptedSkipped: number;
}

export interface MigrationRecord {
  id: string;
  sourceDbName: string;
  targetDbName: string;
  profileId: string;
  profileName: string;
  status: MigrationStatus;
  startedAt: number;
  completedAt: number | null;
  backupId: string | null;
  counts: MigrationCounts;
  warnings: string[];
  error: string | null;
}

export interface MigrationBackupRecord {
  id: string;
  migrationId: string;
  sourceDbName: string;
  targetDbName: string;
  createdAt: number;
  backupJson: string;
  targetSnapshotJson: string | null;
  counts: Omit<MigrationCounts, 'corruptedSkipped'>;
}

class RegistryDB extends Dexie {
  profiles!: EntityTable<Profile, 'id'>;
  migrations!: EntityTable<MigrationRecord, 'id'>;
  migrationBackups!: EntityTable<MigrationBackupRecord, 'id'>;
  constructor() {
    super('atlys-registry');
    this.version(1).stores({ profiles: 'id, lastUsedAt' });
    this.version(2).stores({
      profiles: 'id, lastUsedAt',
      migrations: 'id, sourceDbName, targetDbName, status',
      migrationBackups: 'id, migrationId, sourceDbName, targetDbName, createdAt',
    });
  }
}

export const registry = new RegistryDB();

export const MAX_PROFILES = 12;
export const PROFILE_COLORS = ['#F2C230', '#4FA3F7', '#4AC680', '#F05C52', '#B58CFF', '#F59A3D'];

function toPublic({ password, recoveryKeyHash, ...p }: Profile): PublicProfile {
  return { ...p, hasPassword: !!password, hasRecoveryKey: !!recoveryKeyHash };
}

/** Removes an auto-created empty legacy "Me" profile only if it contains no user data at all. */
export async function removeEmptyDefaultProfile(): Promise<void> {
  const def = await registry.profiles.get('default');
  if (!def || def.name !== 'Me' || def.password) return;
  const d = new AtlysDB(def.dbName);
  try {
    const [w, r, f, b, ph, ex, act] = await Promise.all([
      d.workouts.count(),
      d.routines.count(),
      d.folders.count(),
      d.bodyEntries.count(),
      d.photos.count(),
      d.exercises.filter((e) => e.isCustom || !!e.pinnedNote).count(),
      d.active.count(),
    ]);
    if (w === 0 && r === 0 && f === 0 && b === 0 && ph === 0 && ex === 0 && act === 0) {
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

export async function createProfile(name: string, password: string | null, opts?: { recoveryKey?: string }): Promise<PublicProfile> {
  const n = cleanName(name);
  if ((await registry.profiles.count()) >= MAX_PROFILES) throw new AppError(`A device can hold up to ${MAX_PROFILES} profiles.`, 'validation');
  if (await registry.profiles.filter((p) => p.name.toLowerCase() === n.toLowerCase()).first()) throw new AppError('A profile with that name already exists.', 'validation');
  if (password != null) {
    const problem = passwordProblem(password, n);
    if (problem) throw new AppError(problem, 'validation');
  }
  const id = uid();
  const now = Date.now();
  const p: Profile = {
    id,
    name: n,
    dbName: `atlys-p-${id}`,
    color: (await registry.profiles.count()) % PROFILE_COLORS.length,
    password: password != null ? await hashPassword(password) : null,
    recoveryKeyHash: password != null && opts?.recoveryKey ? await hashPassword(normalizeRecoveryKey(opts.recoveryKey)) : null,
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

export type AuthFailure = { ok: false; reason: 'wrong' | 'locked'; retryAt?: number; attemptsLeft?: number };
export type UnlockResult = { ok: true; profile: PublicProfile } | AuthFailure;
export type RecoveryResult =
  | { ok: true; profile: PublicProfile; recoveryKey: string }
  | AuthFailure
  | { ok: false; reason: 'unavailable' };

async function recordFailedAttempt(id: string, p: Profile, now: number): Promise<AuthFailure> {
  const failed = p.failedAttempts + 1;
  const wait = lockoutMs(failed);
  await registry.profiles.update(id, { failedAttempts: failed, lockedUntil: wait ? now + wait : 0 });
  return wait ? { ok: false, reason: 'locked', retryAt: now + wait } : { ok: false, reason: 'wrong', attemptsLeft: 5 - failed };
}

export async function unlockProfile(id: string, password: string | null, now = Date.now()): Promise<UnlockResult> {
  const p = await registry.profiles.get(id);
  if (!p) throw new AppError('That profile no longer exists.', 'not_found');
  if (p.password) {
    if (p.lockedUntil > now) return { ok: false, reason: 'locked', retryAt: p.lockedUntil };
    const good = password != null && (await verifyPassword(password, p.password));
    if (!good) return recordFailedAttempt(id, p, now);
  }
  await registry.profiles.update(id, { failedAttempts: 0, lockedUntil: 0, lastUsedAt: now });
  return { ok: true, profile: toPublic({ ...p, failedAttempts: 0, lockedUntil: 0, lastUsedAt: now }) };
}

async function requireCurrentPassword(p: Profile, current: string | null) {
  if (!p.password) return;
  if (current == null || !(await verifyPassword(current, p.password))) throw new AppError('The current password is wrong.', 'validation');
}

export async function setProfilePassword(id: string, current: string | null, next: string | null, opts?: { recoveryKey?: string }): Promise<void> {
  const p = await registry.profiles.get(id);
  if (!p) throw new AppError('That profile no longer exists.', 'not_found');
  await requireCurrentPassword(p, current);
  if (next != null) {
    const problem = passwordProblem(next, p.name);
    if (problem) throw new AppError(problem, 'validation');
  }
  await registry.profiles.update(id, {
    password: next != null ? await hashPassword(next) : null,
    recoveryKeyHash: next == null ? null : opts?.recoveryKey ? await hashPassword(normalizeRecoveryKey(opts.recoveryKey)) : p.recoveryKeyHash ?? null,
    failedAttempts: 0,
    lockedUntil: 0,
  });
}

/** Issues a new recovery key (requiring the current password) and stores only its PBKDF2 hash. */
export async function regenerateRecoveryKey(id: string, currentPassword: string | null): Promise<string> {
  const p = await registry.profiles.get(id);
  if (!p) throw new AppError('That profile no longer exists.', 'not_found');
  if (!p.password) throw new AppError('Set a password before creating a recovery key.', 'validation');
  await requireCurrentPassword(p, currentPassword);
  const key = generateRecoveryKey();
  await registry.profiles.update(id, { recoveryKeyHash: await hashPassword(normalizeRecoveryKey(key)) });
  return key;
}

/**
 * Resets a forgotten password using the profile's recovery key.
 * Shares the same brute-force lockout counter as password unlock attempts and rotates the recovery key on success.
 */
export async function resetPasswordWithRecoveryKey(id: string, recoveryKey: string, nextPassword: string, now = Date.now()): Promise<RecoveryResult> {
  const p = await registry.profiles.get(id);
  if (!p) throw new AppError('That profile no longer exists.', 'not_found');
  if (!p.password || !p.recoveryKeyHash) return { ok: false, reason: 'unavailable' };
  if (p.lockedUntil > now) return { ok: false, reason: 'locked', retryAt: p.lockedUntil };
  const normalized = normalizeRecoveryKey(recoveryKey);
  const good = normalized.length >= 20 && (await verifyPassword(normalized, p.recoveryKeyHash));
  if (!good) return recordFailedAttempt(id, p, now);
  const problem = passwordProblem(nextPassword, p.name);
  if (problem) throw new AppError(problem, 'validation');
  const nextKey = generateRecoveryKey();
  const nextHash = await hashPassword(nextPassword);
  const nextRecHash = await hashPassword(normalizeRecoveryKey(nextKey));
  await registry.profiles.update(id, {
    password: nextHash,
    recoveryKeyHash: nextRecHash,
    failedAttempts: 0,
    lockedUntil: 0,
    lastUsedAt: now,
  });
  return {
    ok: true,
    profile: toPublic({ ...p, password: nextHash, recoveryKeyHash: nextRecHash, failedAttempts: 0, lockedUntil: 0, lastUsedAt: now }),
    recoveryKey: nextKey,
  };
}

/**
 * Erases a locked profile when both password and recovery key are lost.
 * Requires confirming the profile name; never unlocks or exposes existing data.
 */
export async function eraseLockedProfile(id: string, confirmName: string): Promise<void> {
  const p = await registry.profiles.get(id);
  if (!p) return;
  if (confirmName.trim().toLowerCase() !== p.name.toLowerCase()) {
    throw new AppError('Type the profile name to confirm erasing it.', 'validation');
  }
  await registry.profiles.delete(id);
  await Promise.race([
    Dexie.delete(p.dbName).catch(() => {}),
    new Promise<void>((resolve) => setTimeout(resolve, 2000)),
  ]);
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

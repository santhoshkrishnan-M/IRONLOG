import { afterEach, describe, expect, it } from 'vitest';
import { decryptText, encryptText, generateRecoveryKey, hashPassword, isEncryptedFile, normalizeRecoveryKey, passwordProblem, verifyPassword } from './crypto';
import { createProfile, deleteProfile, eraseLockedProfile, listProfiles, lockoutMs, regenerateRecoveryKey, registry, removeEmptyDefaultProfile, resetPasswordWithRecoveryKey, setProfilePassword, unlockProfile, updateProfile } from '@/db/profiles';
import { DB_NAME } from '@/db/db';
import Dexie from 'dexie';

describe('password hashing', () => {
  it('verifies the right password and rejects others, with a unique salt each time', async () => {
    const a = await hashPassword('correct horse', 1000);
    const b = await hashPassword('correct horse', 1000);
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
    expect(JSON.stringify(a)).not.toContain('correct horse');
    expect(await verifyPassword('correct horse', a)).toBe(true);
    expect(await verifyPassword('correct horsE', a)).toBe(false);
  });

  it('rejects weak passwords', () => {
    expect(passwordProblem('short')).toMatch(/8 characters/);
    expect(passwordProblem('        ')).toMatch(/8 characters/);
    expect(passwordProblem('aaaaaaaaaa')).toMatch(/repeat/);
    for (const generic of ['password', 'Password123', '1234567890', 'qwertyuiop', 'admin123', 'ironlog1', 'ironlog123']) {
      expect(passwordProblem(generic)).toMatch(/common/);
    }
    expect(passwordProblem('alexander', 'Alexander')).toMatch(/profile name/);
    expect(passwordProblem('lift-heavy-2026')).toBeNull();
  });

  it('generates formatted 24-char recovery keys and normalizes input', () => {
    const k1 = generateRecoveryKey();
    const k2 = generateRecoveryKey();
    expect(k1).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){5}$/);
    expect(k1).not.toBe(k2);
    expect(normalizeRecoveryKey(` ${k1.toLowerCase()} `)).toBe(k1.replace(/-/g, ''));
  });
});

describe('encryption', () => {
  it('round-trips text and detects a wrong password or tampering', async () => {
    const enc = await encryptText('{"secret":true}', 'backup-pass-1');
    expect(isEncryptedFile(enc)).toBe(true);
    expect(enc.data).not.toContain('secret');
    expect(await decryptText(enc, 'backup-pass-1')).toBe('{"secret":true}');
    await expect(decryptText(enc, 'wrong-pass-1')).rejects.toThrow(/Wrong password/);
    const tampered = { ...enc, data: enc.data.slice(0, -4) + (enc.data.endsWith('AAAA') ? 'BBBB' : 'AAAA') };
    await expect(decryptText(tampered, 'backup-pass-1')).rejects.toThrow(/Wrong password|changed/);
  });
});

describe('profiles', () => {
  afterEach(async () => {
    for (const p of await registry.profiles.toArray()) await Dexie.delete(p.dbName);
    await registry.profiles.clear();
  });

  it('removes an empty legacy Me profile and starts with no profiles', async () => {
    const now = Date.now();
    await registry.profiles.add({ id: 'default', name: 'Me', dbName: DB_NAME, color: 0, password: null, autoLockMinutes: 15, failedAttempts: 0, lockedUntil: 0, createdAt: now, lastUsedAt: now });
    await removeEmptyDefaultProfile();
    expect(await listProfiles()).toHaveLength(0);
    const created = await createProfile('Alex', null);
    const list = await listProfiles();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: created.id, name: 'Alex', hasPassword: false });
    expect(list[0]).not.toHaveProperty('password');
  });

  it('gives each profile its own database and validates names', async () => {
    const a = await createProfile('Asha', null);
    const b = await createProfile('Ravi', 'gym-strong-77');
    expect(a.dbName).not.toBe(b.dbName);
    expect(b.hasPassword).toBe(true);
    await expect(createProfile('asha', null)).rejects.toThrow(/already exists/);
    await expect(createProfile('  ', null)).rejects.toThrow(/name/);
    await expect(createProfile('Kim', 'short')).rejects.toThrow(/8 characters/);
    const stored = await registry.profiles.get(b.id);
    expect(JSON.stringify(stored)).not.toContain('gym-strong-77');
  });

  it('unlocks with the right password and locks out after repeated failures', async () => {
    const p = await createProfile('Ravi', 'gym-strong-77');
    expect((await unlockProfile(p.id, 'nope-nope-1')).ok).toBe(false);
    const ok = await unlockProfile(p.id, 'gym-strong-77');
    expect(ok.ok).toBe(true);
    const t = Date.now();
    let last;
    for (let i = 0; i < 5; i++) last = await unlockProfile(p.id, 'wrong-wrong-1', t);
    expect(last).toMatchObject({ ok: false, reason: 'locked' });
    // Even the right password is refused during the lockout.
    expect(await unlockProfile(p.id, 'gym-strong-77', t + 1000)).toMatchObject({ ok: false, reason: 'locked' });
    expect((await unlockProfile(p.id, 'gym-strong-77', t + lockoutMs(5) + 1)).ok).toBe(true);
    expect(lockoutMs(4)).toBe(0);
    expect(lockoutMs(20)).toBe(15 * 60_000);
  });

  it('changes and removes passwords only with the current one, and protects deletion', async () => {
    const p = await createProfile('Mia', null);
    await setProfilePassword(p.id, null, 'first-pass-1');
    await expect(setProfilePassword(p.id, 'bad-guess-1', 'second-pass-2')).rejects.toThrow(/current password/);
    await setProfilePassword(p.id, 'first-pass-1', 'second-pass-2');
    expect((await unlockProfile(p.id, 'second-pass-2')).ok).toBe(true);
    await expect(updateProfile(p.id, { autoLockMinutes: 7 })).rejects.toThrow();
    await expect(deleteProfile(p.id, 'first-pass-1')).rejects.toThrow(/current password/);
    let unregisteredBeforeDbDelete = false;
    await deleteProfile(p.id, 'second-pass-2', async () => {
      unregisteredBeforeDbDelete = (await registry.profiles.get(p.id)) === undefined;
    });
    expect(unregisteredBeforeDbDelete).toBe(true);
    expect(await registry.profiles.get(p.id)).toBeUndefined();
  });

  it('resets forgotten passwords with a recovery key, rotates the key, and shares lockout', async () => {
    const key = generateRecoveryKey();
    const p = await createProfile('Nora', 'initial-pass-1', { recoveryKey: key });
    expect(p.hasRecoveryKey).toBe(true);
    const stored = await registry.profiles.get(p.id);
    expect(JSON.stringify(stored)).not.toContain(normalizeRecoveryKey(key));
    expect(p).not.toHaveProperty('recoveryKeyHash');

    // Weak new password is rejected without consuming the recovery key.
    await expect(resetPasswordWithRecoveryKey(p.id, key, 'password123')).rejects.toThrow(/common/);

    // Wrong recovery key increments shared lockout counter; 5 failures lock both unlock and reset.
    const t = Date.now();
    for (let i = 0; i < 5; i++) await resetPasswordWithRecoveryKey(p.id, 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', 'new-strong-pass-2', t);
    expect(await unlockProfile(p.id, 'initial-pass-1', t + 1000)).toMatchObject({ ok: false, reason: 'locked' });
    expect(await resetPasswordWithRecoveryKey(p.id, key, 'new-strong-pass-2', t + 1000)).toMatchObject({ ok: false, reason: 'locked' });

    // After lockout expires, lowercase/unhyphenated recovery key works and rotates the key.
    const res = await resetPasswordWithRecoveryKey(p.id, key.toLowerCase().replace(/-/g, ' '), 'new-strong-pass-2', t + lockoutMs(5) + 1);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    expect(res.recoveryKey).not.toBe(key);
    expect((await unlockProfile(p.id, 'initial-pass-1')).ok).toBe(false);
    expect((await unlockProfile(p.id, 'new-strong-pass-2')).ok).toBe(true);
    // Old recovery key can no longer be reused.
    expect((await resetPasswordWithRecoveryKey(p.id, key, 'another-pass-3')).ok).toBe(false);

    // Regenerating requires current password and replaces the key.
    await expect(regenerateRecoveryKey(p.id, 'wrong-pass-1')).rejects.toThrow(/current password/);
    const rotated = await regenerateRecoveryKey(p.id, 'new-strong-pass-2');
    expect((await resetPasswordWithRecoveryKey(p.id, res.recoveryKey, 'another-pass-3')).ok).toBe(false);
    expect((await resetPasswordWithRecoveryKey(p.id, rotated, 'another-pass-3')).ok).toBe(true);

    // Erasing a locked profile requires confirming the profile name.
    await expect(eraseLockedProfile(p.id, 'wrong-name')).rejects.toThrow(/profile name/);
    await eraseLockedProfile(p.id, 'nora');
    expect(await registry.profiles.get(p.id)).toBeUndefined();
  });
});

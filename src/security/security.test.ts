import { afterEach, describe, expect, it } from 'vitest';
import { decryptText, encryptText, hashPassword, isEncryptedFile, passwordProblem, verifyPassword } from './crypto';
import { createProfile, deleteProfile, ensureDefaultProfile, listProfiles, lockoutMs, registry, setProfilePassword, unlockProfile, updateProfile } from '@/db/profiles';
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
    expect(passwordProblem('lift-heavy-2026')).toBeNull();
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

  it('creates a default profile that keeps the original database', async () => {
    await ensureDefaultProfile();
    await ensureDefaultProfile();
    const list = await listProfiles();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'default', dbName: 'ironlog', hasPassword: false });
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
    await deleteProfile(p.id, 'second-pass-2');
    expect(await registry.profiles.get(p.id)).toBeUndefined();
  });
});

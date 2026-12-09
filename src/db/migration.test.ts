import { afterEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { AtlysDB, defaultSettings } from './db';
import {
  applyBackup,
  createBackup,
  getLastBackup,
  inspectBackupDuplicates,
  parseBackup,
  recordLastBackup,
} from './backup';
import {
  LEGACY_DB_NAME,
  LEGACY_REGISTRY_NAME,
  LEGACY_THEME_KEY,
  THEME_KEY,
  listExistingDbNames,
  listMigrationBackups,
  listMigrations,
  migrateLegacyIronlogData,
  rollbackMigration,
} from './migration';
import { registry } from './profiles';
import { builtInExercises } from './seed/exercises';
import { decryptText, encryptText, hashPassword, isEncryptedFile } from '@/security/crypto';
import { parseRoutinePayload } from '@/lib/routineShare';
import type { BodyEntry, Folder, Routine, Workout } from './types';

function createLegacyDb(dbName: string, version: 1 | 2): Dexie {
  const d = new Dexie(dbName);
  d.version(1).stores({
    exercises: 'id, name, isCustom, equipment, category, *primaryMuscles',
    workouts: 'id, startedAt, routineId',
    routines: 'id, order, folderId',
    folders: 'id, order',
    bodyEntries: 'id, date',
    photos: 'id, date',
    settings: 'id',
    active: 'id',
    meta: 'key',
  });
  if (version === 2) {
    d.version(2).stores({ workouts: 'id, startedAt, endedAt, routineId' });
  }
  return d;
}

function createLegacyRegistry(): Dexie {
  const r = new Dexie(LEGACY_REGISTRY_NAME);
  r.version(1).stores({ profiles: 'id, lastUsedAt' });
  return r;
}

function makeWorkout(index: number, setsCount = 1, exerciseId = 'squat-barbell'): Workout {
  const startedAt = 1_700_000_000_000 + index * 86_400_000;
  const endedAt = startedAt + 3600_000;
  return {
    id: `w-legacy-${index}`,
    name: `Legacy Workout ${index}`,
    notes: `Note ${index}`,
    startedAt,
    endedAt,
    routineId: index % 2 === 0 ? 'r-legacy-1' : null,
    exercises: [
      {
        id: `we-${index}`,
        exerciseId,
        notes: '',
        restSec: 90,
        supersetId: null,
        sets: Array.from({ length: setsCount }, (_, s) => ({
          id: `s-${index}-${s}`,
          type: 'normal',
          weight: 100 + s * 5 + (index % 10),
          reps: 5,
          durationSec: null,
          distanceM: null,
          rpe: null,
          completed: true,
          completedAt: endedAt,
        })),
      },
    ],
    summary: { volumeKg: 0, sets: 0, reps: 0, exerciseCount: 1, durationSec: 3600 },
    createdAt: startedAt,
    updatedAt: endedAt,
  };
}

describe('IRONLOG -> ATLYS migration and recovery', () => {
  const createdDbs = new Set<string>([LEGACY_REGISTRY_NAME, LEGACY_DB_NAME, 'atlys', 'ironlog-p-user2', 'atlys-p-user2']);

  afterEach(async () => {
    localStorage.removeItem(LEGACY_THEME_KEY);
    localStorage.removeItem(THEME_KEY);
    for (const p of await registry.profiles.toArray()) createdDbs.add(p.dbName);
    await Promise.all([
      registry.profiles.clear(),
      registry.migrations.clear(),
      registry.migrationBackups.clear(),
    ]);
    for (const name of createdDbs) {
      await Dexie.delete(name).catch(() => {});
    }
  });

  it('starts cleanly with empty storage and creates no spurious legacy databases', async () => {
    const res = await migrateLegacyIronlogData();
    expect(res.detectedDatabases).toEqual([]);
    expect(res.migratedCount).toBe(0);
    expect(await registry.profiles.count()).toBe(0);
    const dbs = await listExistingDbNames();
    expect(dbs.has(LEGACY_DB_NAME)).toBe(false);
    expect(dbs.has(LEGACY_REGISTRY_NAME)).toBe(false);
  });

  it('migrates hundreds of workouts, thousands of sets, templates, PRs, body metrics, theme, and preserves original DB', async () => {
    localStorage.setItem(LEGACY_THEME_KEY, 'light');

    const legReg = createLegacyRegistry();
    await legReg.open();
    const now = 1_700_000_000_000;
    await legReg.table('profiles').add({
      id: 'default',
      name: 'Me',
      dbName: LEGACY_DB_NAME,
      color: 0,
      password: null,
      autoLockMinutes: 15,
      failedAttempts: 0,
      lockedUntil: 0,
      createdAt: now,
      lastUsedAt: now,
    });
    legReg.close();

    // Seed older v1 schema legacy `ironlog` DB (without summary / endedAt index)
    const legDb = createLegacyDb(LEGACY_DB_NAME, 1);
    await legDb.open();
    await legDb.table('exercises').bulkAdd([
      ...builtInExercises(now),
      {
        id: 'custom-zercher',
        name: 'Zercher Squat',
        type: 'weight_reps',
        category: 'strength',
        equipment: 'barbell',
        primaryMuscles: ['quads'],
        secondaryMuscles: ['glutes'],
        instructions: ['Hold in elbow crease'],
        pinnedNote: 'Keep elbows up',
        isCustom: true,
        archived: false,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const folder: Folder = { id: 'f-legacy-1', name: 'Strength', order: 1, createdAt: now };
    const routine: Routine = {
      id: 'r-legacy-1',
      name: 'Legacy Push',
      notes: 'Heavy day',
      folderId: folder.id,
      days: [1, 4],
      order: 1,
      exercises: [
        {
          id: 're-1',
          exerciseId: 'bench-press-barbell',
          notes: '',
          restSec: 120,
          supersetId: null,
          sets: [{ id: 'rs-1', type: 'normal', weight: 100, repsMin: 5, repsMax: 5, durationSec: null, distanceM: null }],
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    const bodyEntry: BodyEntry = {
      id: 'b-legacy-1',
      date: '2026-10-01',
      weightKg: 82.5,
      bodyFatPct: 14.2,
      measurements: { waist: 81, chest: 104 },
      note: 'Morning fasted',
      createdAt: now,
      updatedAt: now,
    };

    // 250 workouts * 10 sets = 2,500 exercise set records, with v1 missing summary/updatedAt
    const legacyWorkouts = Array.from({ length: 250 }, (_, i) => {
      const w = makeWorkout(i, 10, i === 249 ? 'custom-zercher' : 'squat-barbell');
      const { summary: _dropSummary, updatedAt: _dropUpdated, ...v1Workout } = w;
      void _dropSummary;
      void _dropUpdated;
      return v1Workout;
    });

    await legDb.table('folders').add(folder);
    await legDb.table('routines').add(routine);
    await legDb.table('bodyEntries').add(bodyEntry);
    await legDb.table('workouts').bulkAdd(legacyWorkouts);
    await legDb.table('settings').put({ ...defaultSettings(now), displayName: 'Santhosh', unit: 'lb', barWeightKg: 20 });
    legDb.close();

    const summary = await migrateLegacyIronlogData();
    expect(summary.migratedCount).toBe(1);
    expect(summary.failedCount).toBe(0);
    expect(localStorage.getItem(THEME_KEY)).toBe('light');

    // Verify migrated profile & data in ATLYS
    const targetProfile = await registry.profiles.get('default');
    expect(targetProfile).toMatchObject({ id: 'default', name: 'Me', dbName: 'atlys' });

    const atlysDb = new AtlysDB('atlys');
    await atlysDb.open();
    expect(await atlysDb.workouts.count()).toBe(250);
    const totalSets = (await atlysDb.workouts.toArray()).reduce(
      (n, w) => n + w.exercises.reduce((s, e) => s + e.sets.length, 0),
      0,
    );
    expect(totalSets).toBe(2500);
    expect(await atlysDb.routines.get('r-legacy-1')).toMatchObject({ name: 'Legacy Push', folderId: 'f-legacy-1' });
    expect(await atlysDb.bodyEntries.get('b-legacy-1')).toMatchObject({ weightKg: 82.5, bodyFatPct: 14.2 });
    expect(await atlysDb.exercises.get('custom-zercher')).toMatchObject({ name: 'Zercher Squat', isCustom: true });
    expect(await atlysDb.settings.get('app')).toMatchObject({ displayName: 'Santhosh', unit: 'lb' });
    // v1 workout summaries were computed during migration
    const lastWorkout = await atlysDb.workouts.get('w-legacy-249');
    expect(lastWorkout?.summary.sets).toBe(10);
    expect(lastWorkout?.summary.volumeKg).toBeGreaterThan(0);
    expect(await getLastBackup(atlysDb)).toBeTruthy();
    atlysDb.close();

    // Automatic pre-migration backup was recorded and original IRONLOG DB remains intact
    const backups = await listMigrationBackups();
    expect(backups).toHaveLength(1);
    const parsedPreBackup = parseBackup(backups[0]!.backupJson);
    expect(parsedPreBackup.workouts).toHaveLength(250);

    const verifyOrig = createLegacyDb(LEGACY_DB_NAME, 1);
    await verifyOrig.open();
    expect(await verifyOrig.table('workouts').count()).toBe(250);
    verifyOrig.close();

    // Repeated migration is completely idempotent (zero duplicates)
    const secondRun = await migrateLegacyIronlogData({ force: true });
    expect(secondRun.failedCount).toBe(0);
    const atlysCheck = new AtlysDB('atlys');
    await atlysCheck.open();
    expect(await atlysCheck.workouts.count()).toBe(250);
    atlysCheck.close();
  });

  it('preserves valid records alongside partially corrupted records, recovers from interrupted migration, and rolls back cleanly', async () => {
    const legReg = createLegacyRegistry();
    await legReg.open();
    const pwHash = await hashPassword('lift-strong-2026', 1000);
    const now = 1_700_000_000_000;
    await legReg.table('profiles').add({
      id: 'user2',
      name: 'Priya',
      dbName: 'ironlog-p-user2',
      color: 2,
      password: pwHash,
      autoLockMinutes: 5,
      failedAttempts: 0,
      lockedUntil: 0,
      createdAt: now,
      lastUsedAt: now,
    });
    legReg.close();

    const legDb = createLegacyDb('ironlog-p-user2', 2);
    await legDb.open();
    await legDb.table('exercises').bulkAdd(builtInExercises(now));
    await legDb.table('workouts').bulkAdd([
      makeWorkout(1, 2),
      { id: 'corrupt-1', name: '', startedAt: 'invalid-date' },
    ]);
    legDb.close();

    // Simulate an interrupted prior migration
    await registry.migrations.put({
      id: 'ironlog-p-user2->atlys-p-user2',
      sourceDbName: 'ironlog-p-user2',
      targetDbName: 'atlys-p-user2',
      profileId: 'user2',
      profileName: 'Priya',
      status: 'in_progress',
      startedAt: now - 5000,
      completedAt: null,
      backupId: null,
      counts: { workouts: 0, routines: 0, folders: 0, exercises: 0, bodyEntries: 0, photos: 0, corruptedSkipped: 0 },
      warnings: [],
      error: null,
    });

    const summary = await migrateLegacyIronlogData();
    expect(summary.migratedCount).toBe(1);
    const rec = (await listMigrations()).find((m) => m.profileId === 'user2');
    expect(rec?.status).toBe('completed');
    expect(rec?.counts.workouts).toBe(1);
    expect(rec?.counts.corruptedSkipped).toBe(1);
    expect(rec?.warnings.length).toBeGreaterThan(0);

    // Password hash was preserved
    const migratedProfile = await registry.profiles.get('user2');
    expect(migratedProfile?.password).toEqual(pwHash);

    // Roll back removes newly created target DB while leaving original `ironlog-p-user2` untouched
    await rollbackMigration(rec!.id);
    const afterRollback = await registry.migrations.get(rec!.id);
    expect(afterRollback?.status).toBe('rolled_back');
    expect(await registry.profiles.get('user2')).toBeUndefined();

    const origStillExists = createLegacyDb('ironlog-p-user2', 2);
    await origStillExists.open();
    expect(await origStillExists.table('workouts').count()).toBe(2);
    origStillExists.close();
  });

  it('supports legacy ironlog-backup, ironlog-encrypted, and ironlog-routine imports and detects duplicates', async () => {
    const dbTest = new AtlysDB('atlys');
    await dbTest.open();
    const w = makeWorkout(10, 2);
    await dbTest.workouts.put(w);

    const legacyJson = JSON.stringify({
      format: 'ironlog-backup',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      appVersion: '1.0.0',
      data: {
        settings: null,
        exercises: [],
        builtInNotes: {},
        workouts: [w, makeWorkout(11, 2)],
        routines: [],
        folders: [],
        bodyEntries: [],
      },
    });

    const parsed = parseBackup(legacyJson);
    const dups = await inspectBackupDuplicates(parsed, dbTest);
    expect(dups.workouts).toBe(1);

    const report = await applyBackup(parsed, 'merge', dbTest);
    expect(report.workouts).toBe(2);
    expect(await dbTest.workouts.count()).toBe(2);

    await recordLastBackup(1_750_000_000_000, dbTest);
    expect(await getLastBackup(dbTest)).toBe(1_750_000_000_000);

    const enc = await encryptText(legacyJson, 'vault-pass-99');
    const legacyEnc = { ...enc, format: 'ironlog-encrypted' as const };
    expect(isEncryptedFile(legacyEnc)).toBe(true);
    expect(await decryptText(legacyEnc, 'vault-pass-99')).toBe(legacyJson);

    const routinePayload = parseRoutinePayload(
      JSON.stringify({
        format: 'ironlog-routine',
        v: 1,
        routine: { name: 'Legacy Routine', notes: '', exercises: [] },
        customExercises: [],
      }),
    );
    expect(routinePayload.routine.name).toBe('Legacy Routine');
    await createBackup({ includePhotos: false }, dbTest);
    dbTest.close();
  });
});

// Automatic discovery, pre-migration backup, validation, and idempotent migration
// from legacy IRONLOG IndexedDB databases and localStorage into ATLYS.
// Never deletes or mutates original IRONLOG databases.
import Dexie from 'dexie';
import { AtlysDB, DB_NAME, defaultSettings, SCHEMA_VERSION } from './db';
import {
  applyBackup,
  BACKUP_FORMAT,
  createBackup,
  parseBackup,
  recordLastBackup,
  type BackupFile,
} from './backup';
import {
  registry,
  type MigrationBackupRecord,
  type MigrationCounts,
  type MigrationRecord,
  type Profile,
} from './profiles';
import {
  bodyEntrySchema,
  exerciseSchema,
  folderSchema,
  photoMetaSchema,
  routineSchema,
  settingsSchema,
  workoutSchema,
} from './schemas';
import type {
  ActiveSession,
  BodyEntry,
  Exercise,
  Folder,
  ProgressPhoto,
  Routine,
  Settings,
  Workout,
} from './types';
import { builtInExercises } from './seed/exercises';
import { computeSummary } from '@/lib/calc';
import { uid } from '@/lib/id';
import { EMPTY_SUMMARY } from '@/lib/workoutOps';

export const LEGACY_REGISTRY_NAME = 'ironlog-registry';
export const LEGACY_DB_NAME = 'ironlog';
export const LEGACY_THEME_KEY = 'ironlog-theme';
export const THEME_KEY = 'atlys-theme';

export interface MigrationSummary {
  detectedDatabases: string[];
  migratedCount: number;
  skippedCount: number;
  failedCount: number;
  records: MigrationRecord[];
}

interface RawLegacyDump {
  exercises: unknown[];
  workouts: unknown[];
  routines: unknown[];
  folders: unknown[];
  bodyEntries: unknown[];
  photos: unknown[];
  settings: unknown | null;
  active: unknown | null;
}

interface NormalizedLegacyData {
  settings: Settings | null;
  exercises: Exercise[];
  builtInNotes: Record<string, string>;
  workouts: Workout[];
  routines: Routine[];
  folders: Folder[];
  bodyEntries: BodyEntry[];
  photos: ProgressPhoto[];
  active: ActiveSession | null;
  corruptedSkipped: number;
  warnings: string[];
}

/** Lists existing IndexedDB database names without creating empty stub databases. */
export async function listExistingDbNames(): Promise<Set<string>> {
  const names = new Set<string>();
  if (typeof indexedDB === 'undefined') return names;
  if (typeof indexedDB.databases === 'function') {
    try {
      const list = await indexedDB.databases();
      for (const info of list) {
        if (info.name) names.add(info.name);
      }
      return names;
    } catch {
      /* fall back to non-destructive probe */
    }
  }
  for (const candidate of [LEGACY_REGISTRY_NAME, LEGACY_DB_NAME]) {
    if (await probeDbExists(candidate)) names.add(candidate);
  }
  return names;
}

function probeDbExists(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(name);
      let createdNew = false;
      req.onupgradeneeded = (e) => {
        if (e.oldVersion === 0) {
          createdNew = true;
          req.transaction?.abort();
        }
      };
      req.onsuccess = () => {
        req.result.close();
        if (createdNew) {
          try {
            indexedDB.deleteDatabase(name);
          } catch {
            /* ignore */
          }
          resolve(false);
        } else {
          resolve(true);
        }
      };
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function openReadOnlyIdb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(`Couldn’t open database ${name}.`));
    req.onblocked = () => reject(new Error(`Database ${name} is busy in another tab.`));
  });
}

function readStoreAll(dbConn: IDBDatabase, storeName: string): Promise<unknown[]> {
  if (!dbConn.objectStoreNames.contains(storeName)) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const tx = dbConn.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error ?? new Error(`Couldn’t read ${storeName}.`));
  });
}

async function readLegacyProfiles(existingDbs: Set<string>): Promise<Profile[]> {
  if (!existingDbs.has(LEGACY_REGISTRY_NAME)) return [];
  const conn = await openReadOnlyIdb(LEGACY_REGISTRY_NAME);
  try {
    const rows = (await readStoreAll(conn, 'profiles')) as Profile[];
    return rows.filter((p) => p && typeof p.id === 'string' && typeof p.dbName === 'string');
  } finally {
    conn.close();
  }
}

async function readRawLegacyDatabase(dbName: string): Promise<RawLegacyDump> {
  const conn = await openReadOnlyIdb(dbName);
  try {
    const [exercises, workouts, routines, folders, bodyEntries, photos, settingsRows, activeRows] = await Promise.all([
      readStoreAll(conn, 'exercises'),
      readStoreAll(conn, 'workouts'),
      readStoreAll(conn, 'routines'),
      readStoreAll(conn, 'folders'),
      readStoreAll(conn, 'bodyEntries'),
      readStoreAll(conn, 'photos'),
      readStoreAll(conn, 'settings'),
      readStoreAll(conn, 'active'),
    ]);
    const settings = (settingsRows as Array<{ id?: string }>).find((s) => s?.id === 'app') ?? settingsRows[0] ?? null;
    const active = (activeRows as Array<{ id?: string }>).find((a) => a?.id === 'current') ?? activeRows[0] ?? null;
    return { exercises, workouts, routines, folders, bodyEntries, photos, settings, active };
  } finally {
    conn.close();
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function normalizeWorkoutCandidate(raw: Record<string, unknown>): Record<string, unknown> {
  const startedAt = typeof raw.startedAt === 'number' ? raw.startedAt : undefined;
  const exercises = Array.isArray(raw.exercises) ? raw.exercises : [];
  return {
    ...raw,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Workout',
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    routineId: typeof raw.routineId === 'string' ? raw.routineId : null,
    endedAt: raw.endedAt === undefined ? null : raw.endedAt,
    exercises,
    summary: isObject(raw.summary) ? raw.summary : { ...EMPTY_SUMMARY },
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : startedAt,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : startedAt,
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function hasCustomSettingsDiff(s: Settings): boolean {
  const def = defaultSettings(s.createdAt);
  return (
    s.displayName !== '' ||
    s.unit !== def.unit ||
    s.distanceUnit !== def.distanceUnit ||
    s.heightCm !== null ||
    s.theme !== def.theme ||
    s.defaultRestSec !== def.defaultRestSec ||
    s.rpeEnabled !== def.rpeEnabled ||
    s.countWarmups !== def.countWarmups ||
    s.weeklyGoal !== def.weeklyGoal ||
    s.barWeightKg !== def.barWeightKg
  );
}

/** Validates and repairs legacy records individually so partial corruption never drops valid history. */
function normalizeLegacyDump(raw: RawLegacyDump): NormalizedLegacyData {
  const warnings: string[] = [];
  let corruptedSkipped = 0;

  let settings: Settings | null = null;
  if (raw.settings != null) {
    const parsedSettings = settingsSchema.safeParse(raw.settings);
    if (parsedSettings.success) {
      settings = parsedSettings.data as Settings;
    } else if (isObject(raw.settings)) {
      const merged = settingsSchema.safeParse({ ...defaultSettings(), ...raw.settings, id: 'app' });
      if (merged.success) settings = merged.data as Settings;
      else {
        corruptedSkipped++;
        warnings.push('Legacy settings had invalid fields; default ATLYS settings kept.');
      }
    }
  }

  const builtInIds = new Set(builtInExercises(0).map((e) => e.id));
  const builtInNotes: Record<string, string> = {};
  const exercises: Exercise[] = [];
  const seenExercises = new Set<string>();

  for (const item of raw.exercises) {
    if (!isObject(item)) {
      corruptedSkipped++;
      continue;
    }
    if (!item.isCustom && typeof item.id === 'string' && builtInIds.has(item.id)) {
      if (typeof item.pinnedNote === 'string' && item.pinnedNote.trim()) {
        builtInNotes[item.id] = item.pinnedNote.slice(0, 500);
      }
      continue;
    }
    const candidate = {
      ...item,
      pinnedNote: typeof item.pinnedNote === 'string' ? item.pinnedNote : '',
      archived: typeof item.archived === 'boolean' ? item.archived : false,
      instructions: Array.isArray(item.instructions) ? item.instructions : [],
      secondaryMuscles: Array.isArray(item.secondaryMuscles) ? item.secondaryMuscles : [],
    };
    const res = exerciseSchema.safeParse(candidate);
    if (res.success) {
      if (!seenExercises.has(res.data.id)) {
        seenExercises.add(res.data.id);
        exercises.push({ ...res.data, isCustom: true } as Exercise);
      }
    } else {
      corruptedSkipped++;
      warnings.push(`Skipped invalid custom exercise (${String(item.name ?? item.id ?? 'unknown')}).`);
    }
  }

  const exMap = new Map<string, Exercise>(builtInExercises(0).map((e) => [e.id, e]));
  for (const ex of exercises) exMap.set(ex.id, ex);

  const workouts: Workout[] = [];
  const seenWorkouts = new Set<string>();
  const countWarmups = settings?.countWarmups ?? false;

  for (const item of raw.workouts) {
    if (!isObject(item)) {
      corruptedSkipped++;
      continue;
    }
    const res = workoutSchema.safeParse(normalizeWorkoutCandidate(item));
    if (res.success) {
      if (!seenWorkouts.has(res.data.id)) {
        seenWorkouts.add(res.data.id);
        const w = res.data as Workout;
        workouts.push({
          ...w,
          summary: computeSummary(w, exMap, countWarmups),
        });
      }
    } else {
      corruptedSkipped++;
      warnings.push(`Skipped corrupted workout (${String(item.name ?? item.id ?? 'unknown')}).`);
    }
  }

  const routines: Routine[] = [];
  const seenRoutines = new Set<string>();
  for (const item of raw.routines) {
    if (!isObject(item)) {
      corruptedSkipped++;
      continue;
    }
    const res = routineSchema.safeParse({
      ...item,
      notes: typeof item.notes === 'string' ? item.notes : '',
      folderId: typeof item.folderId === 'string' ? item.folderId : null,
      days: Array.isArray(item.days) ? item.days : [],
    });
    if (res.success && !seenRoutines.has(res.data.id)) {
      seenRoutines.add(res.data.id);
      routines.push(res.data as Routine);
    } else if (!res.success) {
      corruptedSkipped++;
      warnings.push(`Skipped corrupted routine (${String(item.name ?? item.id ?? 'unknown')}).`);
    }
  }

  const folders: Folder[] = [];
  const seenFolders = new Set<string>();
  for (const item of raw.folders) {
    if (!isObject(item)) {
      corruptedSkipped++;
      continue;
    }
    const res = folderSchema.safeParse(item);
    if (res.success && !seenFolders.has(res.data.id)) {
      seenFolders.add(res.data.id);
      folders.push(res.data as Folder);
    } else if (!res.success) {
      corruptedSkipped++;
      warnings.push(`Skipped corrupted folder (${String(item.name ?? item.id ?? 'unknown')}).`);
    }
  }

  const bodyEntries: BodyEntry[] = [];
  const seenBody = new Set<string>();
  for (const item of raw.bodyEntries) {
    if (!isObject(item)) {
      corruptedSkipped++;
      continue;
    }
    const res = bodyEntrySchema.safeParse({
      ...item,
      measurements: isObject(item.measurements) ? item.measurements : {},
      note: typeof item.note === 'string' ? item.note : '',
    });
    if (res.success && !seenBody.has(res.data.id)) {
      seenBody.add(res.data.id);
      bodyEntries.push(res.data as BodyEntry);
    } else if (!res.success) {
      corruptedSkipped++;
      warnings.push(`Skipped corrupted body entry (${String(item.date ?? item.id ?? 'unknown')}).`);
    }
  }

  const photos: ProgressPhoto[] = [];
  const seenPhotos = new Set<string>();
  for (const item of raw.photos) {
    if (!isObject(item) || !(item.blob instanceof Blob)) {
      corruptedSkipped++;
      continue;
    }
    const metaCheck = photoMetaSchema.omit({ dataUrl: true }).safeParse(item);
    if (metaCheck.success && !seenPhotos.has(metaCheck.data.id)) {
      seenPhotos.add(metaCheck.data.id);
      photos.push({ ...metaCheck.data, blob: item.blob } as ProgressPhoto);
    } else if (!metaCheck.success) {
      corruptedSkipped++;
      warnings.push('Skipped corrupted progress photo.');
    }
  }

  let active: ActiveSession | null = null;
  if (isObject(raw.active) && isObject(raw.active.workout)) {
    const wRes = workoutSchema.safeParse(normalizeWorkoutCandidate(raw.active.workout));
    if (wRes.success) {
      active = {
        id: 'current',
        workout: wRes.data as Workout,
        restTimer: isObject(raw.active.restTimer) ? (raw.active.restTimer as unknown as ActiveSession['restTimer']) : null,
      };
    }
  }

  return {
    settings,
    exercises,
    builtInNotes,
    workouts,
    routines,
    folders,
    bodyEntries,
    photos,
    active,
    corruptedSkipped,
    warnings,
  };
}

function hasAnyUserData(data: NormalizedLegacyData): boolean {
  return (
    data.workouts.length > 0 ||
    data.routines.length > 0 ||
    data.folders.length > 0 ||
    data.exercises.length > 0 ||
    Object.keys(data.builtInNotes).length > 0 ||
    data.bodyEntries.length > 0 ||
    data.photos.length > 0 ||
    data.active !== null ||
    (data.settings !== null && hasCustomSettingsDiff(data.settings))
  );
}

async function buildLegacyBackupJson(data: NormalizedLegacyData): Promise<string> {
  const photos = await Promise.all(
    data.photos.map(async ({ blob, ...rest }) => ({ ...rest, dataUrl: await blobToDataUrl(blob) })),
  );
  const file: BackupFile = {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion: __APP_VERSION__,
    data: {
      settings: data.settings,
      exercises: data.exercises,
      builtInNotes: data.builtInNotes,
      workouts: data.workouts,
      routines: data.routines,
      folders: data.folders,
      bodyEntries: data.bodyEntries,
      ...(photos.length ? { photos } : {}),
    },
  };
  return JSON.stringify(file);
}

function migrateThemeLocalStorage(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy && !localStorage.getItem(THEME_KEY)) {
      localStorage.setItem(THEME_KEY, legacy);
    }
  } catch {
    /* ignore storage restrictions */
  }
}

async function resolveTargetProfile(
  sourceProfile: Profile,
  existingDbs: Set<string>,
): Promise<{ targetProfile: Profile; targetExisted: boolean; createdProfileRow: boolean }> {
  const byId = await registry.profiles.get(sourceProfile.id);
  if (byId) {
    return {
      targetProfile: byId,
      targetExisted: existingDbs.has(byId.dbName),
      createdProfileRow: false,
    };
  }

  const allTargetProfiles = await registry.profiles.toArray();
  const usedNames = new Set(allTargetProfiles.map((p) => p.name.toLowerCase()));
  const usedDbNames = new Set(allTargetProfiles.map((p) => p.dbName));

  let name = sourceProfile.name;
  if (usedNames.has(name.toLowerCase())) {
    name = `${sourceProfile.name} (IRONLOG)`.slice(0, 40);
    if (usedNames.has(name.toLowerCase())) {
      name = `${sourceProfile.name.slice(0, 32)} ${uid().slice(0, 4)}`;
    }
  }

  let dbName = sourceProfile.id === 'default' ? DB_NAME : `atlys-p-${sourceProfile.id}`;
  if (usedDbNames.has(dbName)) {
    dbName = `atlys-p-${sourceProfile.id}-${uid().slice(0, 6)}`;
  }

  const targetProfile: Profile = {
    ...sourceProfile,
    name,
    dbName,
  };
  await registry.profiles.add(targetProfile);
  return {
    targetProfile,
    targetExisted: existingDbs.has(dbName),
    createdProfileRow: true,
  };
}

async function migrateSingleDatabase(
  sourceProfile: Profile,
  existingDbs: Set<string>,
  force: boolean,
): Promise<MigrationRecord | null> {
  if (!existingDbs.has(sourceProfile.dbName)) return null;

  const raw = await readRawLegacyDatabase(sourceProfile.dbName);
  const data = normalizeLegacyDump(raw);

  // Skip an auto-created empty "Me" profile that never stored any data,
  // unless it had a password or custom data.
  if (sourceProfile.id === 'default' && !sourceProfile.password && !hasAnyUserData(data)) {
    return null;
  }

  const previous = await registry.migrations.filter((m) => m.sourceDbName === sourceProfile.dbName).first();
  if (!force && previous) {
    if (previous.status === 'rolled_back') return previous;
    if (
      previous.status === 'completed' &&
      previous.counts.workouts >= data.workouts.length &&
      previous.counts.routines >= data.routines.length &&
      previous.counts.bodyEntries >= data.bodyEntries.length &&
      previous.counts.exercises >= data.exercises.length
    ) {
      return previous;
    }
  }

  const { targetProfile, targetExisted } = await resolveTargetProfile(sourceProfile, existingDbs);
  const migrationId = `${sourceProfile.dbName}->${targetProfile.dbName}`;
  const now = Date.now();
  const counts: MigrationCounts = {
    workouts: data.workouts.length,
    routines: data.routines.length,
    folders: data.folders.length,
    exercises: data.exercises.length,
    bodyEntries: data.bodyEntries.length,
    photos: data.photos.length,
    corruptedSkipped: data.corruptedSkipped,
  };

  const record: MigrationRecord = {
    id: migrationId,
    sourceDbName: sourceProfile.dbName,
    targetDbName: targetProfile.dbName,
    profileId: targetProfile.id,
    profileName: targetProfile.name,
    status: 'in_progress',
    startedAt: previous?.startedAt ?? now,
    completedAt: null,
    backupId: previous?.backupId ?? null,
    counts,
    warnings: [...data.warnings],
    error: null,
  };
  await registry.migrations.put(record);

  const targetDb = new AtlysDB(targetProfile.dbName);
  try {
    await targetDb.open();

    // Phase 4: Automatic pre-migration backup of both legacy source and any existing target DB.
    const backupId = uid();
    const backupJson = await buildLegacyBackupJson(data);
    let targetSnapshotJson: string | null = null;
    if (targetExisted) {
      const [tw, tr, tb, te] = await Promise.all([
        targetDb.workouts.count(),
        targetDb.routines.count(),
        targetDb.bodyEntries.count(),
        targetDb.exercises.filter((e) => e.isCustom).count(),
      ]);
      if (tw + tr + tb + te > 0) {
        targetSnapshotJson = JSON.stringify(await createBackup({ includePhotos: true }, targetDb));
      }
    }
    const backupRecord: MigrationBackupRecord = {
      id: backupId,
      migrationId,
      sourceDbName: sourceProfile.dbName,
      targetDbName: targetProfile.dbName,
      createdAt: now,
      backupJson,
      targetSnapshotJson,
      counts: {
        workouts: data.workouts.length,
        routines: data.routines.length,
        folders: data.folders.length,
        exercises: data.exercises.length,
        bodyEntries: data.bodyEntries.length,
        photos: data.photos.length,
      },
    };
    await registry.migrationBackups.put(backupRecord);
    record.backupId = backupId;
    await registry.migrations.put(record);

    const builtIns = builtInExercises(now);
    const builtInIds = new Set(builtIns.map((e) => e.id));

    await targetDb.transaction(
      'rw',
      [
        targetDb.exercises,
        targetDb.workouts,
        targetDb.routines,
        targetDb.folders,
        targetDb.bodyEntries,
        targetDb.photos,
        targetDb.settings,
        targetDb.active,
        targetDb.meta,
      ],
      async () => {
        const existingExIds = new Set(await targetDb.exercises.toCollection().primaryKeys());
        const missingBuiltIns = builtIns.filter((e) => !existingExIds.has(e.id));
        if (missingBuiltIns.length) await targetDb.exercises.bulkPut(missingBuiltIns);
        if (data.exercises.length) await targetDb.exercises.bulkPut(data.exercises);

        for (const [id, note] of Object.entries(data.builtInNotes)) {
          if (builtInIds.has(id)) {
            const cur = await targetDb.exercises.get(id);
            if (cur && !cur.pinnedNote) await targetDb.exercises.update(id, { pinnedNote: note });
          }
        }

        if (data.settings) {
          const curSettings = await targetDb.settings.get('app');
          if (!curSettings || !hasCustomSettingsDiff(curSettings)) {
            await targetDb.settings.put(data.settings);
          }
        }

        if (data.workouts.length) await targetDb.workouts.bulkPut(data.workouts);
        if (data.routines.length) await targetDb.routines.bulkPut(data.routines);
        if (data.folders.length) await targetDb.folders.bulkPut(data.folders);
        if (data.bodyEntries.length) await targetDb.bodyEntries.bulkPut(data.bodyEntries);
        if (data.photos.length) await targetDb.photos.bulkPut(data.photos);

        if (data.active && !(await targetDb.active.get('current'))) {
          await targetDb.active.put(data.active);
        }

        await targetDb.meta.put({ key: 'migratedFrom', value: sourceProfile.dbName });
        await targetDb.meta.put({ key: 'migratedAt', value: Date.now() });
        await recordLastBackup(now, targetDb);
      },
    );

    const completed: MigrationRecord = {
      ...record,
      status: 'completed',
      completedAt: Date.now(),
    };
    await registry.migrations.put(completed);
    return completed;
  } catch (err) {
    const failed: MigrationRecord = {
      ...record,
      status: 'failed',
      error: err instanceof Error ? err.message : String(err),
    };
    await registry.migrations.put(failed);
    return failed;
  } finally {
    targetDb.close();
  }
}

/**
 * Automatically discovers and migrates legacy IRONLOG IndexedDB databases and preferences
 * into ATLYS. Safe to call on every boot (idempotent) and never deletes legacy databases.
 */
export async function migrateLegacyIronlogData(opts: { force?: boolean } = {}): Promise<MigrationSummary> {
  migrateThemeLocalStorage();
  const existingDbs = await listExistingDbNames();
  const legacyProfiles = await readLegacyProfiles(existingDbs);
  const coveredDbNames = new Set(legacyProfiles.map((p) => p.dbName));

  const sources: Profile[] = [...legacyProfiles];

  // Handle pre-profile or standalone `ironlog` / `ironlog-p-*` databases not in ironlog-registry.
  const now = Date.now();
  if (existingDbs.has(LEGACY_DB_NAME) && !coveredDbNames.has(LEGACY_DB_NAME)) {
    sources.unshift({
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
    coveredDbNames.add(LEGACY_DB_NAME);
  }
  for (const name of existingDbs) {
    if (name.startsWith('ironlog-p-') && !coveredDbNames.has(name)) {
      const id = name.slice('ironlog-p-'.length) || uid();
      sources.push({
        id,
        name: `Recovered ${id.slice(0, 6)}`,
        dbName: name,
        color: sources.length % 6,
        password: null,
        autoLockMinutes: 15,
        failedAttempts: 0,
        lockedUntil: 0,
        createdAt: now,
        lastUsedAt: now,
      });
    }
  }

  const detectedDatabases = sources.map((s) => s.dbName).filter((n) => existingDbs.has(n));
  const records: MigrationRecord[] = [];
  let migratedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const src of sources) {
    const rec = await migrateSingleDatabase(src, existingDbs, !!opts.force);
    if (!rec) {
      skippedCount++;
      continue;
    }
    records.push(rec);
    if (rec.status === 'completed') migratedCount++;
    else if (rec.status === 'failed') failedCount++;
    else skippedCount++;
  }

  return {
    detectedDatabases,
    migratedCount,
    skippedCount,
    failedCount,
    records,
  };
}

/** Lists all recorded IRONLOG -> ATLYS migrations. */
export async function listMigrations(): Promise<MigrationRecord[]> {
  return registry.migrations.toArray();
}

/** Lists available pre-migration backups stored in the registry. */
export async function listMigrationBackups(): Promise<MigrationBackupRecord[]> {
  return registry.migrationBackups.orderBy('createdAt').reverse().toArray();
}

/**
 * Rolls back a migration using its pre-migration target snapshot, or removes the newly
 * created ATLYS target profile if none existed prior. Original IRONLOG data is never deleted.
 */
export async function rollbackMigration(migrationId: string, onBeforeDeleteTarget?: () => Promise<void>): Promise<void> {
  const rec = await registry.migrations.get(migrationId);
  if (!rec) return;
  const backup = rec.backupId ? await registry.migrationBackups.get(rec.backupId) : undefined;
  const targetDb = new AtlysDB(rec.targetDbName);
  try {
    await targetDb.open();
    if (backup?.targetSnapshotJson) {
      await applyBackup(parseBackup(backup.targetSnapshotJson), 'replace', targetDb);
    } else {
      targetDb.close();
      await registry.profiles.delete(rec.profileId);
      if (onBeforeDeleteTarget) await onBeforeDeleteTarget();
      await Dexie.delete(rec.targetDbName).catch(() => {});
    }
  } finally {
    targetDb.close();
  }
  await registry.migrations.put({ ...rec, status: 'rolled_back' });
}

/** Ensures a clean Dexie reference is not needed externally; re-export for convenience. */
export { Dexie };

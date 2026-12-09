import Dexie, { type EntityTable, type Transaction } from 'dexie';
import type {
  ActiveSession,
  BodyEntry,
  Exercise,
  Folder,
  MetaRecord,
  ProgressPhoto,
  Routine,
  Settings,
  Workout,
} from './types';
import { builtInExercises, SEED_VERSION } from './seed/exercises';
import { computeSummary } from '@/lib/calc';

export const DB_NAME = 'atlys';
/** Current schema version. Backups record this so imports can be migrated or rejected. */
export const SCHEMA_VERSION = 2;

export function defaultSettings(now = Date.now()): Settings {
  return {
    id: 'app',
    displayName: '',
    unit: 'kg',
    distanceUnit: 'km',
    heightCm: null,
    theme: 'dark',
    defaultRestSec: 90,
    restSound: true,
    restVibrate: true,
    restNotifications: false,
    timerVolume: 0.6,
    rpeEnabled: false,
    showSetDelete: true,
    countWarmups: false,
    keepAwake: true,
    prAlerts: true,
    previousValues: 'any',
    weekStartsOn: 1,
    weeklyGoal: 3,
    barWeightKg: 20,
    plateInventoryKg: [25, 20, 15, 10, 5, 2.5, 1.25],
    warmupScheme: [
      { pct: 40, reps: 8 },
      { pct: 60, reps: 5 },
      { pct: 80, reps: 3 },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export class AtlysDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>;
  workouts!: EntityTable<Workout, 'id'>;
  routines!: EntityTable<Routine, 'id'>;
  folders!: EntityTable<Folder, 'id'>;
  bodyEntries!: EntityTable<BodyEntry, 'id'>;
  photos!: EntityTable<ProgressPhoto, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  active!: EntityTable<ActiveSession, 'id'>;
  meta!: EntityTable<MetaRecord, 'key'>;

  constructor(name = DB_NAME) {
    super(name);
    defineSchema(this);
    this.on('populate', (tx) => populate(tx));
  }
}

/**
 * Schema history. Never edit a released version: add a new one with an upgrade function.
 *  v1  initial release.
 *  v2  caches a per-workout `summary` (volume, sets, reps, duration) and indexes `endedAt`.
 */
export function defineSchema(db: Dexie) {
  db.version(1).stores({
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
  db.version(2)
    .stores({ workouts: 'id, startedAt, endedAt, routineId' })
    .upgrade(async (tx) => {
      const exercises = (await tx.table('exercises').toArray()) as Exercise[];
      const exMap = new Map(exercises.map((e) => [e.id, e]));
      const settings = (await tx.table('settings').get('app')) as Settings | undefined;
      const countWarmups = settings?.countWarmups ?? false;
      await tx
        .table('workouts')
        .toCollection()
        .modify((w: Workout) => {
          w.summary = computeSummary(w, exMap, countWarmups);
          w.updatedAt = w.updatedAt ?? w.startedAt;
        });
    });
}

async function populate(tx: Transaction) {
  const now = Date.now();
  await tx.table('exercises').bulkAdd(builtInExercises(now));
  await tx.table('settings').add(defaultSettings(now));
  await tx.table('meta').put({ key: 'seedVersion', value: SEED_VERSION });
}

/**
 * The open profile's database. Reassigned when the user switches profile; ES module live
 * bindings mean every importer sees the current database.
 */
export let db = new AtlysDB();

/** Closes the current database and opens (creating if needed) the given profile's database. */
export async function switchDatabase(dbName: string): Promise<AtlysDB> {
  if (db.name !== dbName || !db.isOpen()) {
    db.close();
    db = new AtlysDB(dbName);
  }
  await db.open();
  await ensureSeed(db);
  return db;
}

/**
 * Adds built-in exercises introduced by a newer app version without touching user edits.
 * Also repairs a missing settings row (e.g. after a partial import).
 */
export async function ensureSeed(database: AtlysDB = db): Promise<void> {
  await database.transaction('rw', database.exercises, database.settings, database.meta, async () => {
    const meta = await database.meta.get('seedVersion');
    if (!meta || (meta.value as number) < SEED_VERSION) {
      const existing = new Set(await database.exercises.toCollection().primaryKeys());
      const missing = builtInExercises(Date.now()).filter((e) => !existing.has(e.id));
      if (missing.length) await database.exercises.bulkAdd(missing);
      await database.meta.put({ key: 'seedVersion', value: SEED_VERSION });
    }
    if (!(await database.settings.get('app'))) await database.settings.put(defaultSettings());
  });
}

/** Asks the browser to keep IndexedDB data even under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

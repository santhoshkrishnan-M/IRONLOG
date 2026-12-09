// Backup and restore. JSON backups are complete; CSV covers workouts and body entries for
// spreadsheets. All imports are validated before anything is written.
import { z } from 'zod';
import { db, SCHEMA_VERSION, type AtlysDB } from './db';
import type { BodyEntry, Exercise, Folder, ProgressPhoto, Routine, Settings, Workout, WorkoutExercise } from './types';
import { EXERCISE_TYPES, MEASUREMENT_KEYS, SET_TYPES } from './types';
import {
  bodyEntrySchema,
  exerciseSchema,
  folderSchema,
  photoMetaSchema,
  routineSchema,
  settingsSchema,
  workoutSchema,
} from './schemas';
import { builtInExercises } from './seed/exercises';
import { computeSummary } from '@/lib/calc';
import { parseCsvObjects, toCsv, unguard } from '@/lib/csv';
import { AppError } from '@/lib/errors';
import { uid } from '@/lib/id';
import { EMPTY_SUMMARY, blankSet } from '@/lib/workoutOps';

export const BACKUP_FORMAT = 'atlys-backup';
export const LEGACY_BACKUP_FORMAT = 'ironlog-backup';
export const MAX_IMPORT_BYTES = 200 * 1024 * 1024;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  appVersion: string;
  data: {
    settings: Settings | null;
    exercises: Exercise[];
    builtInNotes: Record<string, string>;
    workouts: Workout[];
    routines: Routine[];
    folders: Folder[];
    bodyEntries: BodyEntry[];
    photos?: Array<Omit<ProgressPhoto, 'blob'> & { dataUrl: string }>;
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

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64 = ''] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head ?? '')?.[1] ?? 'application/octet-stream';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function createBackup(opts: { includePhotos: boolean }, database: AtlysDB = db): Promise<BackupFile> {
  const [settings, exercises, workouts, routines, folders, bodyEntries] = await Promise.all([
    database.settings.get('app'),
    database.exercises.toArray(),
    database.workouts.orderBy('startedAt').toArray(),
    database.routines.toArray(),
    database.folders.toArray(),
    database.bodyEntries.toArray(),
  ]);
  const builtInNotes: Record<string, string> = {};
  for (const e of exercises) if (!e.isCustom && e.pinnedNote) builtInNotes[e.id] = e.pinnedNote;
  const file: BackupFile = {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion: __APP_VERSION__,
    data: { settings: settings ?? null, exercises: exercises.filter((e) => e.isCustom), builtInNotes, workouts, routines, folders, bodyEntries },
  };
  if (opts.includePhotos) {
    const photos = await database.photos.toArray();
    file.data.photos = await Promise.all(
      photos.map(async ({ blob, ...rest }) => ({ ...rest, dataUrl: await blobToDataUrl(blob) })),
    );
  }
  return file;
}

// --- Import -------------------------------------------------------------------

const envelopeSchema = z.object({
  format: z.enum([BACKUP_FORMAT, LEGACY_BACKUP_FORMAT]),
  schemaVersion: z.number().int().min(1),
  exportedAt: z.string().optional(),
  data: z.object({
    settings: z.unknown().optional(),
    exercises: z.array(z.unknown()).default([]),
    builtInNotes: z.record(z.string().max(100), z.string().max(500)).default({}),
    workouts: z.array(z.unknown()).default([]),
    routines: z.array(z.unknown()).default([]),
    folders: z.array(z.unknown()).default([]),
    bodyEntries: z.array(z.unknown()).default([]),
    photos: z.array(z.unknown()).optional(),
  }),
});

export interface ImportReport {
  workouts: number;
  routines: number;
  folders: number;
  exercises: number;
  bodyEntries: number;
  photos: number;
  settings: boolean;
  placeholders: number;
}

export interface ParsedBackup {
  schemaVersion: number;
  settings: Settings | null;
  exercises: Exercise[];
  builtInNotes: Record<string, string>;
  workouts: Workout[];
  routines: Routine[];
  folders: Folder[];
  bodyEntries: BodyEntry[];
  photos: ProgressPhoto[];
}

function validateList<T>(items: unknown[], schema: z.ZodType<T>, label: string): T[] {
  const out: T[] = [];
  const errors: string[] = [];
  items.forEach((item, i) => {
    const r = schema.safeParse(item);
    if (r.success) out.push(r.data);
    else if (errors.length < 3) {
      const iss = r.error.issues[0];
      errors.push(`${label} #${i + 1}${iss?.path.length ? ` (${iss.path.join('.')})` : ''}: ${iss?.message ?? 'invalid'}`);
    }
  });
  if (errors.length) throw new AppError(`The backup file has invalid data. ${errors.join('; ')}`, 'import');
  return out;
}

export interface BackupDuplicateSummary {
  workouts: number;
  routines: number;
  folders: number;
  exercises: number;
  bodyEntries: number;
  photos: number;
}

/** Counts how many records in a parsed backup already exist in the target database by primary key. */
export async function inspectBackupDuplicates(parsed: ParsedBackup, database: AtlysDB = db): Promise<BackupDuplicateSummary> {
  const [wIds, rIds, fIds, eIds, bIds, pIds] = await Promise.all([
    database.workouts.toCollection().primaryKeys(),
    database.routines.toCollection().primaryKeys(),
    database.folders.toCollection().primaryKeys(),
    database.exercises.toCollection().primaryKeys(),
    database.bodyEntries.toCollection().primaryKeys(),
    database.photos.toCollection().primaryKeys(),
  ]);
  const countMatches = (existing: unknown[], incoming: Array<{ id: string }>) => {
    const set = new Set(existing);
    return incoming.filter((item) => set.has(item.id)).length;
  };
  return {
    workouts: countMatches(wIds, parsed.workouts),
    routines: countMatches(rIds, parsed.routines),
    folders: countMatches(fIds, parsed.folders),
    exercises: countMatches(eIds, parsed.exercises),
    bodyEntries: countMatches(bIds, parsed.bodyEntries),
    photos: countMatches(pIds, parsed.photos),
  };
}

export async function recordLastBackup(at = Date.now(), database: AtlysDB = db): Promise<number> {
  await database.meta.put({ key: 'lastBackupAt', value: at });
  return at;
}

export async function getLastBackup(database: AtlysDB = db): Promise<number | null> {
  const rec = await database.meta.get('lastBackupAt');
  return typeof rec?.value === 'number' ? rec.value : null;
}

/** Parses and fully validates a JSON backup without writing anything. */
export function parseBackup(json: string): ParsedBackup {
  if (json.length > MAX_IMPORT_BYTES) throw new AppError('That file is too large to import (over 200 MB).', 'import');
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new AppError('That file isn’t valid JSON. Choose an ATLYS backup (.json).', 'import');
  }
  const env = envelopeSchema.safeParse(raw);
  if (!env.success) throw new AppError('That file isn’t an ATLYS backup.', 'import');
  const { schemaVersion, data } = env.data;
  if (schemaVersion > SCHEMA_VERSION) {
    throw new AppError(`This backup was made by a newer version of ATLYS (format ${schemaVersion}). Update the app, then import again.`, 'import');
  }
  let settings: Settings | null = null;
  if (data.settings != null) {
    const s = settingsSchema.safeParse(data.settings);
    if (!s.success) throw new AppError('The settings in this backup are invalid.', 'import');
    settings = s.data as Settings;
  }
  const exercises = validateList(data.exercises, exerciseSchema, 'Exercise').map((e) => ({ ...e, isCustom: true }) as Exercise);
  const workouts = validateList(data.workouts, workoutSchema, 'Workout').map((w) => ({ ...w, summary: w.summary ?? { ...EMPTY_SUMMARY } }) as Workout);
  const routines = validateList(data.routines, routineSchema, 'Routine') as Routine[];
  const folders = validateList(data.folders, folderSchema, 'Folder') as Folder[];
  const bodyEntries = validateList(data.bodyEntries, bodyEntrySchema, 'Body entry') as BodyEntry[];
  const photos = validateList(data.photos ?? [], photoMetaSchema, 'Photo').map(({ dataUrl, ...p }) => ({ ...p, blob: dataUrlToBlob(dataUrl) }) as ProgressPhoto);
  for (const w of workouts) {
    if (w.endedAt != null && w.endedAt < w.startedAt) throw new AppError(`Workout “${w.name}” ends before it starts.`, 'import');
  }
  return { schemaVersion, settings, exercises, builtInNotes: data.builtInNotes, workouts, routines, folders, bodyEntries, photos };
}

/** Writes a parsed backup. "merge" keeps existing data and overwrites matching ids; "replace" clears first. */
export async function applyBackup(parsed: ParsedBackup, mode: 'merge' | 'replace', database: AtlysDB = db): Promise<ImportReport> {
  const builtIns = builtInExercises(Date.now());
  const builtInIds = new Set(builtIns.map((e) => e.id));
  // Custom exercises must not shadow built-in ids.
  const customs = parsed.exercises.filter((e) => !builtInIds.has(e.id));

  return database.transaction(
    'rw',
    [database.exercises, database.workouts, database.routines, database.folders, database.bodyEntries, database.photos, database.settings],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          database.workouts.clear(),
          database.routines.clear(),
          database.folders.clear(),
          database.bodyEntries.clear(),
          database.photos.clear(),
          database.exercises.filter((e) => e.isCustom).delete(),
        ]);
        await database.exercises.bulkPut(builtIns);
      }
      await database.exercises.bulkPut(customs);
      for (const [id, note] of Object.entries(parsed.builtInNotes)) {
        if (builtInIds.has(id)) await database.exercises.update(id, { pinnedNote: note });
      }

      // Any exercise referenced but not present becomes an archived placeholder so no history is lost.
      const known = new Set(await database.exercises.toCollection().primaryKeys());
      const referenced = new Set<string>();
      for (const w of parsed.workouts) for (const e of w.exercises) referenced.add(e.exerciseId);
      for (const r of parsed.routines) for (const e of r.exercises) referenced.add(e.exerciseId);
      const now = Date.now();
      const placeholders: Exercise[] = [...referenced]
        .filter((id) => !known.has(id))
        .map((id) => ({
          id, name: `Imported exercise ${id.slice(0, 8)}`, type: 'weight_reps', category: 'strength', equipment: 'other',
          primaryMuscles: ['full_body'], secondaryMuscles: [], instructions: [], pinnedNote: '', isCustom: true, archived: true, createdAt: now, updatedAt: now,
        }));
      if (placeholders.length) await database.exercises.bulkPut(placeholders);

      const exMap = new Map((await database.exercises.toArray()).map((e) => [e.id, e]));
      const settings = parsed.settings ?? (await database.settings.get('app')) ?? null;
      if (parsed.settings) await database.settings.put(parsed.settings);
      const countWarmups = settings?.countWarmups ?? false;
      const workouts = parsed.workouts.map((w) => ({ ...w, summary: computeSummary(w, exMap, countWarmups) }));
      await database.workouts.bulkPut(workouts);
      await database.routines.bulkPut(parsed.routines);
      await database.folders.bulkPut(parsed.folders);
      await database.bodyEntries.bulkPut(parsed.bodyEntries);
      if (parsed.photos.length) await database.photos.bulkPut(parsed.photos);
      if (parsed.settings) {
        try {
          localStorage.setItem('atlys-theme', parsed.settings.theme);
        } catch {
          /* ignore */
        }
      }
      return {
        workouts: workouts.length,
        routines: parsed.routines.length,
        folders: parsed.folders.length,
        exercises: customs.length,
        bodyEntries: parsed.bodyEntries.length,
        photos: parsed.photos.length,
        settings: !!parsed.settings,
        placeholders: placeholders.length,
      };
    },
  );
}

// --- CSV ------------------------------------------------------------------------

export const WORKOUT_CSV_HEADER = [
  'workout_id', 'workout_name', 'start_time', 'end_time', 'workout_notes', 'exercise_id', 'exercise', 'exercise_type',
  'superset_id', 'exercise_notes', 'set_index', 'set_type', 'weight_kg', 'reps', 'distance_m', 'duration_s', 'rpe',
];
const WORKOUT_TEXT_COLS = new Set([1, 4, 6, 9]);

export async function workoutsToCsv(database: AtlysDB = db): Promise<string> {
  const [workouts, exercises] = await Promise.all([database.workouts.orderBy('startedAt').toArray(), database.exercises.toArray()]);
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const rows: unknown[][] = [];
  for (const w of workouts) {
    if (w.endedAt == null) continue;
    for (const we of w.exercises) {
      const ex = exMap.get(we.exerciseId);
      we.sets.forEach((s, i) => {
        if (!s.completed) return;
        rows.push([
          w.id, w.name, new Date(w.startedAt).toISOString(), new Date(w.endedAt!).toISOString(), w.notes,
          we.exerciseId, ex?.name ?? 'Unknown exercise', ex?.type ?? 'weight_reps', we.supersetId ?? '', we.notes,
          i + 1, s.type, s.weight ?? '', s.reps ?? '', s.distanceM ?? '', s.durationSec ?? '', s.rpe ?? '',
        ]);
      });
    }
  }
  return toCsv(WORKOUT_CSV_HEADER, rows, WORKOUT_TEXT_COLS);
}

export const BODY_CSV_HEADER = ['date', 'weight_kg', 'body_fat_pct', ...MEASUREMENT_KEYS.map((k) => `${k}_cm`), 'note'];

export async function bodyToCsv(database: AtlysDB = db): Promise<string> {
  const entries = await database.bodyEntries.orderBy('date').toArray();
  const rows = entries.map((e) => [e.date, e.weightKg ?? '', e.bodyFatPct ?? '', ...MEASUREMENT_KEYS.map((k) => e.measurements[k] ?? ''), e.note]);
  return toCsv(BODY_CSV_HEADER, rows, new Set([BODY_CSV_HEADER.length - 1]));
}

function num(s: string | undefined, label: string, row: number, int = false): number | null {
  const t = (s ?? '').trim();
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || (int && !Number.isInteger(n))) throw new AppError(`Row ${row}: “${t}” isn’t a valid ${label}.`, 'import');
  return n;
}

/** Imports workouts from ATLYS's CSV format. Unknown exercises are created as custom exercises. */
export async function importWorkoutsCsv(text: string, database: AtlysDB = db): Promise<{ workouts: number; sets: number; newExercises: number }> {
  if (text.length > MAX_IMPORT_BYTES) throw new AppError('That file is too large to import.', 'import');
  let rows: Array<Record<string, string>>;
  try {
    rows = parseCsvObjects(text);
  } catch (e) {
    throw new AppError(e instanceof Error ? e.message : 'The CSV file couldn’t be read.', 'import');
  }
  if (!rows.length) throw new AppError('The CSV file has no rows.', 'import');
  const required = ['workout_name', 'start_time', 'exercise'];
  for (const k of required) if (!(k in rows[0]!)) throw new AppError(`The CSV is missing the “${k}” column. Use a file exported from ATLYS.`, 'import');

  const exercises = await database.exercises.toArray();
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const byName = new Map(exercises.map((e) => [e.name.toLowerCase(), e]));
  const created: Exercise[] = [];
  const workouts = new Map<string, Workout>();
  let sets = 0;

  rows.forEach((r, i) => {
    const line = i + 2;
    const start = Date.parse(r.start_time ?? '');
    if (!Number.isFinite(start)) throw new AppError(`Row ${line}: the start time isn’t a valid date.`, 'import');
    const endRaw = r.end_time ? Date.parse(r.end_time) : start;
    const end = Number.isFinite(endRaw) && endRaw >= start ? endRaw : start;
    const name = unguard(r.workout_name ?? '').trim().slice(0, 120) || 'Imported workout';
    const key = (r.workout_id ?? '').trim() || `${name}|${start}`;
    let w = workouts.get(key);
    if (!w) {
      w = {
        id: /^[\w-]{1,100}$/.test(r.workout_id ?? '') ? r.workout_id! : uid(),
        name, notes: unguard(r.workout_notes ?? '').slice(0, 5000), startedAt: start, endedAt: end, routineId: null,
        exercises: [], summary: { ...EMPTY_SUMMARY }, createdAt: Date.now(), updatedAt: Date.now(),
      };
      workouts.set(key, w);
    }
    const exName = unguard(r.exercise ?? '').trim().slice(0, 80);
    if (!exName) throw new AppError(`Row ${line}: the exercise name is empty.`, 'import');
    let ex = (r.exercise_id && byId.get(r.exercise_id)) || byName.get(exName.toLowerCase());
    if (!ex) {
      const type = (EXERCISE_TYPES as readonly string[]).includes(r.exercise_type ?? '') ? (r.exercise_type as Exercise['type']) : 'weight_reps';
      ex = { id: `custom-${uid()}`, name: exName, type, category: 'strength', equipment: 'other', primaryMuscles: ['full_body'], secondaryMuscles: [], instructions: [], pinnedNote: '', isCustom: true, archived: false, createdAt: Date.now(), updatedAt: Date.now() };
      created.push(ex);
      byId.set(ex.id, ex);
      byName.set(exName.toLowerCase(), ex);
    }
    const setType = (SET_TYPES as readonly string[]).includes(r.set_type ?? '') ? (r.set_type as WorkoutExercise['sets'][number]['type']) : 'normal';
    const supersetKey = (r.superset_id ?? '').trim() || null;
    // Consecutive rows for the same exercise belong to the same block.
    let we = w.exercises[w.exercises.length - 1];
    if (!we || we.exerciseId !== ex.id) {
      we = { id: uid(), exerciseId: ex.id, notes: unguard(r.exercise_notes ?? '').slice(0, 2000), restSec: null, supersetId: supersetKey, sets: [] };
      w.exercises.push(we);
    }
    const rpe = num(r.rpe, 'RPE', line);
    we.sets.push(
      blankSet({
        type: setType,
        weight: num(r.weight_kg, 'weight', line),
        reps: num(r.reps, 'rep count', line, true),
        distanceM: num(r.distance_m, 'distance', line),
        durationSec: num(r.duration_s, 'duration', line, true),
        rpe: rpe != null && rpe >= 1 && rpe <= 10 ? rpe : null,
        completed: true,
        completedAt: end,
      }),
    );
    sets++;
  });

  const exMap = new Map([...byId.entries()]);
  const settings = await database.settings.get('app');
  const list = [...workouts.values()].map((w) => ({ ...w, summary: computeSummary(w, exMap, settings?.countWarmups ?? false) }));
  for (const w of list) {
    const r = workoutSchema.safeParse(w);
    if (!r.success) throw new AppError(`Workout “${w.name}” is invalid: ${r.error.issues[0]?.message}`, 'import');
  }
  await database.transaction('rw', database.exercises, database.workouts, async () => {
    if (created.length) await database.exercises.bulkAdd(created);
    await database.workouts.bulkPut(list);
  });
  return { workouts: list.length, sets, newExercises: created.length };
}

/** Triggers a file download in the browser. */
export function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

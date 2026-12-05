// Data-access layer. Components read with useLiveQuery and write through these functions,
// which validate input and keep derived data (workout summaries) consistent.
import { db, defaultSettings, type IronlogDB } from './db';
import type { BodyEntry, Exercise, Folder, ProgressPhoto, Routine, Settings, Workout, ActiveSession } from './types';
import { bodyEntrySchema, exerciseSchema, firstIssue, routineSchema, settingsSchema, workoutSchema } from './schemas';
import { computeSummary, type ExerciseMap } from '@/lib/calc';
import { AppError } from '@/lib/errors';
import { uid } from '@/lib/id';

export async function exerciseMap(database: IronlogDB = db): Promise<ExerciseMap> {
  const all = await database.exercises.toArray();
  return new Map(all.map((e) => [e.id, e]));
}

// --- Settings ---------------------------------------------------------------

export async function getSettings(database: IronlogDB = db): Promise<Settings> {
  return (await database.settings.get('app')) ?? defaultSettings();
}

export async function updateSettings(patch: Partial<Omit<Settings, 'id' | 'createdAt'>>, database: IronlogDB = db): Promise<Settings> {
  const current = await getSettings(database);
  const next = { ...current, ...patch, updatedAt: Date.now() };
  const parsed = settingsSchema.safeParse(next);
  if (!parsed.success) throw new AppError(firstIssue(parsed.error), 'validation');
  await database.settings.put(parsed.data as Settings);
  if (patch.theme) {
    try {
      localStorage.setItem('ironlog-theme', patch.theme);
    } catch {
      /* storage may be unavailable in private mode */
    }
  }
  if (patch.countWarmups !== undefined && patch.countWarmups !== current.countWarmups) {
    await recomputeSummaries(database);
  }
  return parsed.data as Settings;
}

// --- Exercises --------------------------------------------------------------

export type ExerciseInput = Pick<Exercise, 'name' | 'type' | 'category' | 'equipment' | 'primaryMuscles' | 'secondaryMuscles' | 'instructions' | 'pinnedNote'>;

export async function saveCustomExercise(input: ExerciseInput, existingId?: string, database: IronlogDB = db): Promise<Exercise> {
  const now = Date.now();
  const prev = existingId ? await database.exercises.get(existingId) : undefined;
  if (prev && !prev.isCustom) throw new AppError('Built-in exercises can’t be edited. Create a custom exercise instead.', 'validation');
  const candidate: Exercise = {
    id: prev?.id ?? `custom-${uid()}`,
    ...input,
    instructions: input.instructions.map((s) => s.trim()).filter(Boolean),
    secondaryMuscles: input.secondaryMuscles.filter((m) => !input.primaryMuscles.includes(m)),
    isCustom: true,
    archived: prev?.archived ?? false,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };
  const parsed = exerciseSchema.safeParse(candidate);
  if (!parsed.success) throw new AppError(firstIssue(parsed.error), 'validation');
  const dup = await database.exercises
    .filter((e) => !e.archived && e.id !== candidate.id && e.name.toLowerCase() === candidate.name.trim().toLowerCase())
    .first();
  if (dup) throw new AppError(`An exercise called “${dup.name}” already exists.`, 'validation');
  await database.exercises.put(parsed.data as Exercise);
  if (prev && prev.type !== candidate.type) await recomputeSummaries(database);
  return parsed.data as Exercise;
}

export async function setPinnedNote(id: string, note: string, database: IronlogDB = db) {
  await database.exercises.update(id, { pinnedNote: note.slice(0, 500), updatedAt: Date.now() });
}

export async function exerciseUsage(id: string, database: IronlogDB = db): Promise<{ workouts: number; routines: number }> {
  const workouts = await database.workouts.filter((w) => w.exercises.some((e) => e.exerciseId === id)).count();
  const routines = await database.routines.filter((r) => r.exercises.some((e) => e.exerciseId === id)).count();
  return { workouts, routines };
}

/** Deletes an unused custom exercise; one with history is archived so past workouts keep their names. */
export async function deleteCustomExercise(id: string, database: IronlogDB = db): Promise<'deleted' | 'archived'> {
  const ex = await database.exercises.get(id);
  if (!ex) throw new AppError('That exercise no longer exists.', 'not_found');
  if (!ex.isCustom) throw new AppError('Built-in exercises can’t be deleted.', 'validation');
  return database.transaction('rw', database.exercises, database.workouts, database.routines, async () => {
    const usage = await exerciseUsage(id, database);
    // Remove from routines either way: a routine can't reference a hidden exercise.
    if (usage.routines) {
      await database.routines.toCollection().modify((r) => {
        r.exercises = r.exercises.filter((e) => e.exerciseId !== id);
      });
    }
    if (usage.workouts) {
      await database.exercises.update(id, { archived: true, updatedAt: Date.now() });
      return 'archived';
    }
    await database.exercises.delete(id);
    return 'deleted';
  });
}

export async function restoreExercise(id: string, database: IronlogDB = db) {
  await database.exercises.update(id, { archived: false, updatedAt: Date.now() });
}

// --- Workouts ---------------------------------------------------------------

export async function saveWorkout(w: Workout, database: IronlogDB = db): Promise<Workout> {
  const [exMap, settings] = await Promise.all([exerciseMap(database), getSettings(database)]);
  const withSummary: Workout = { ...w, name: w.name.trim() || 'Workout', summary: computeSummary(w, exMap, settings.countWarmups), updatedAt: Date.now() };
  const parsed = workoutSchema.safeParse(withSummary);
  if (!parsed.success) throw new AppError(`This workout couldn’t be saved: ${firstIssue(parsed.error)}`, 'validation');
  if (withSummary.endedAt != null && withSummary.endedAt < withSummary.startedAt) throw new AppError('The end time must be after the start time.', 'validation');
  await database.workouts.put(withSummary);
  return withSummary;
}

export async function deleteWorkout(id: string, database: IronlogDB = db) {
  await database.workouts.delete(id);
}

export async function recomputeSummaries(database: IronlogDB = db) {
  const [exMap, settings] = await Promise.all([exerciseMap(database), getSettings(database)]);
  await database.workouts.toCollection().modify((w) => {
    w.summary = computeSummary(w, exMap, settings.countWarmups);
  });
}

// --- Active session ---------------------------------------------------------

export async function loadActive(database: IronlogDB = db): Promise<ActiveSession | undefined> {
  return database.active.get('current');
}

export async function storeActive(session: ActiveSession | null, database: IronlogDB = db) {
  if (session) await database.active.put(session);
  else await database.active.delete('current');
}

// --- Routines & folders -----------------------------------------------------

export async function saveRoutine(r: Routine, database: IronlogDB = db): Promise<Routine> {
  const next = { ...r, name: r.name.trim(), updatedAt: Date.now() };
  const parsed = routineSchema.safeParse(next);
  if (!parsed.success) throw new AppError(firstIssue(parsed.error), 'validation');
  await database.routines.put(next);
  return next;
}

export async function saveRoutines(list: Routine[], database: IronlogDB = db) {
  for (const r of list) {
    const parsed = routineSchema.safeParse(r);
    if (!parsed.success) throw new AppError(firstIssue(parsed.error), 'validation');
  }
  await database.routines.bulkPut(list);
}

export async function deleteRoutine(id: string, database: IronlogDB = db) {
  await database.routines.delete(id);
}

export async function saveFolder(name: string, existing?: Folder, database: IronlogDB = db): Promise<Folder> {
  const trimmed = name.trim();
  if (!trimmed) throw new AppError('Folder name is required.', 'validation');
  if (trimmed.length > 60) throw new AppError('Keep the folder name under 60 characters.', 'validation');
  const f: Folder = existing ? { ...existing, name: trimmed } : { id: uid(), name: trimmed, order: Date.now(), createdAt: Date.now() };
  await database.folders.put(f);
  return f;
}

/** Deleting a folder keeps its routines; they move to "My routines". */
export async function deleteFolder(id: string, database: IronlogDB = db) {
  await database.transaction('rw', database.folders, database.routines, async () => {
    await database.routines.where('folderId').equals(id).modify({ folderId: null });
    await database.folders.delete(id);
  });
}

// --- Body -------------------------------------------------------------------

export async function saveBodyEntry(entry: BodyEntry, database: IronlogDB = db): Promise<BodyEntry> {
  const next = { ...entry, updatedAt: Date.now() };
  const parsed = bodyEntrySchema.safeParse(next);
  if (!parsed.success) throw new AppError(firstIssue(parsed.error), 'validation');
  if (next.weightKg == null && next.bodyFatPct == null && Object.keys(next.measurements).length === 0) {
    throw new AppError('Enter at least one value.', 'validation');
  }
  await database.bodyEntries.put(next);
  return next;
}

export async function deleteBodyEntry(id: string, database: IronlogDB = db) {
  await database.bodyEntries.delete(id);
}

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export async function addPhoto(p: Omit<ProgressPhoto, 'id' | 'createdAt'>, database: IronlogDB = db): Promise<ProgressPhoto> {
  if (!(PHOTO_TYPES as readonly string[]).includes(p.mime)) throw new AppError('Use a JPEG, PNG or WebP image.', 'validation');
  if (p.blob.size > MAX_PHOTO_BYTES) throw new AppError('That image is larger than 8 MB. Choose a smaller one.', 'validation');
  const photo: ProgressPhoto = { ...p, id: uid(), createdAt: Date.now() };
  await database.photos.add(photo);
  return photo;
}

export async function deletePhoto(id: string, database: IronlogDB = db) {
  await database.photos.delete(id);
}

// --- Danger zone ------------------------------------------------------------

export async function resetAllData(database: IronlogDB = db) {
  await database.delete();
  await database.open();
  try {
    localStorage.removeItem('ironlog-theme');
  } catch {
    /* ignore */
  }
}

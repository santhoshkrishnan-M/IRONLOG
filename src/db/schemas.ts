// Runtime validation for everything that enters the database from forms or backup files.
import { z } from 'zod';
import { CATEGORIES, EQUIPMENT, EXERCISE_TYPES, MEASUREMENT_KEYS, MUSCLES, SET_TYPES } from './types';

const id = z.string().min(1).max(100);
const text = (max: number) => z.string().max(max);
const ts = z.number().int().nonnegative().max(8.64e15);
const nnum = (max: number) => z.number().finite().min(0).max(max).nullable();

export const muscleSchema = z.enum(MUSCLES);
export const setTypeSchema = z.enum(SET_TYPES);

export const exerciseSchema = z.object({
  id,
  name: z.string().trim().min(1, 'Name is required').max(80, 'Keep the name under 80 characters'),
  type: z.enum(EXERCISE_TYPES),
  category: z.enum(CATEGORIES),
  equipment: z.enum(EQUIPMENT),
  primaryMuscles: z.array(muscleSchema).min(1, 'Pick at least one primary muscle').max(6),
  secondaryMuscles: z.array(muscleSchema).max(10),
  instructions: z.array(text(500)).max(20),
  pinnedNote: text(500).default(''),
  isCustom: z.boolean(),
  archived: z.boolean().default(false),
  createdAt: ts,
  updatedAt: ts,
});

export const workoutSetSchema = z.object({
  id,
  type: setTypeSchema,
  weight: z.number().finite().min(0).max(5000).nullable(),
  reps: z.number().int().min(0).max(10000).nullable(),
  durationSec: z.number().int().min(0).max(864000).nullable(),
  distanceM: nnum(10_000_000),
  rpe: z.number().min(1).max(10).nullable(),
  completed: z.boolean(),
  completedAt: ts.nullable(),
});

export const workoutExerciseSchema = z.object({
  id,
  exerciseId: id,
  notes: text(2000),
  restSec: z.number().int().min(0).max(3600).nullable(),
  supersetId: id.nullable(),
  sets: z.array(workoutSetSchema).max(200),
});

export const summarySchema = z.object({
  volumeKg: z.number().finite().min(0),
  sets: z.number().int().min(0),
  reps: z.number().int().min(0),
  exerciseCount: z.number().int().min(0),
  durationSec: z.number().int().min(0),
});

export const workoutSchema = z.object({
  id,
  name: z.string().trim().min(1).max(120),
  notes: text(5000),
  startedAt: ts,
  endedAt: ts.nullable(),
  routineId: id.nullable(),
  exercises: z.array(workoutExerciseSchema).max(100),
  // Optional so schema-v1 backups (no cached summary) still validate; it is recomputed on import.
  summary: summarySchema.optional(),
  createdAt: ts,
  updatedAt: ts,
});

export const routineSetSchema = z.object({
  id,
  type: setTypeSchema,
  weight: z.number().finite().min(0).max(5000).nullable(),
  repsMin: z.number().int().min(0).max(10000).nullable(),
  repsMax: z.number().int().min(0).max(10000).nullable(),
  durationSec: z.number().int().min(0).max(864000).nullable(),
  distanceM: nnum(10_000_000),
});

export const routineSchema = z.object({
  id,
  name: z.string().trim().min(1, 'Name is required').max(120),
  notes: text(5000),
  folderId: id.nullable(),
  days: z.array(z.number().int().min(0).max(6)).max(7),
  exercises: z
    .array(
      z.object({
        id,
        exerciseId: id,
        notes: text(2000),
        restSec: z.number().int().min(0).max(3600).nullable(),
        supersetId: id.nullable(),
        sets: z.array(routineSetSchema).max(100),
      }),
    )
    .max(100),
  order: z.number().finite(),
  createdAt: ts,
  updatedAt: ts,
});

export const folderSchema = z.object({ id, name: z.string().trim().min(1).max(60), order: z.number().finite(), createdAt: ts });

export const bodyEntrySchema = z.object({
  id,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date'),
  weightKg: z.number().finite().min(1).max(700).nullable(),
  bodyFatPct: z.number().finite().min(1).max(80).nullable(),
  measurements: z.record(z.enum(MEASUREMENT_KEYS), z.number().finite().min(1).max(400)),
  note: text(1000),
  createdAt: ts,
  updatedAt: ts,
});

export const settingsSchema = z.object({
  id: z.literal('app'),
  displayName: text(60),
  unit: z.enum(['kg', 'lb']),
  distanceUnit: z.enum(['km', 'mi']),
  heightCm: z.number().finite().min(50).max(272).nullable(),
  theme: z.enum(['dark', 'light', 'system']),
  defaultRestSec: z.number().int().min(0).max(3600),
  restSound: z.boolean(),
  restVibrate: z.boolean(),
  restNotifications: z.boolean(),
  timerVolume: z.number().min(0).max(1),
  rpeEnabled: z.boolean(),
  showSetDelete: z.boolean().default(true),
  countWarmups: z.boolean(),
  keepAwake: z.boolean(),
  prAlerts: z.boolean(),
  previousValues: z.enum(['any', 'routine']),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]),
  weeklyGoal: z.number().int().min(1).max(14),
  barWeightKg: z.number().finite().min(0).max(100),
  plateInventoryKg: z.array(z.number().finite().positive().max(100)).max(20),
  warmupScheme: z.array(z.object({ pct: z.number().min(1).max(100), reps: z.number().int().min(1).max(50) })).max(10),
  createdAt: ts,
  updatedAt: ts,
});

export const photoMetaSchema = z.object({
  id,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  pose: z.enum(['front', 'side', 'back', 'other']),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  note: text(1000),
  createdAt: ts,
  /** base64 data URL, only present when photos were included in the backup. */
  dataUrl: z
    .string()
    .max(30_000_000)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Photo data is not a valid image'),
});

export function firstIssue(err: z.ZodError): string {
  const i = err.issues[0];
  if (!i) return 'Invalid data';
  return i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message;
}

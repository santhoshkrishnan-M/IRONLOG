// Domain model for ATLYS. All weights are stored in kilograms, distances in metres,
// durations in seconds and timestamps as epoch milliseconds. Display conversion happens in the UI.

export const MUSCLES = [
  'chest',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'lats',
  'upper_back',
  'traps',
  'lower_back',
  'glutes',
  'quads',
  'hamstrings',
  'calves',
  'adductors',
  'abductors',
  'neck',
  'full_body',
  'cardio',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const EQUIPMENT = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'bodyweight',
  'kettlebell',
  'band',
  'smith_machine',
  'ez_bar',
  'trap_bar',
  'plate',
  'cardio_machine',
  'other',
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const CATEGORIES = ['strength', 'cardio', 'mobility', 'power'] as const;
export type Category = (typeof CATEGORIES)[number];

export const EXERCISE_TYPES = [
  'weight_reps',
  'reps_only',
  'weighted_bodyweight',
  'assisted_bodyweight',
  'duration',
  'distance_duration',
] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

export const SET_TYPES = ['warmup', 'normal', 'drop', 'failure'] as const;
export type SetType = (typeof SET_TYPES)[number];

export type Unit = 'kg' | 'lb';
export type DistanceUnit = 'km' | 'mi';
export type Theme = 'dark' | 'light' | 'system';

export interface Exercise {
  id: string;
  name: string;
  type: ExerciseType;
  category: Category;
  equipment: Equipment;
  primaryMuscles: Muscle[];
  secondaryMuscles: Muscle[];
  instructions: string[];
  /** Note shown every time the exercise is added to a workout. */
  pinnedNote: string;
  isCustom: boolean;
  /** Archived custom exercises are hidden from the library but still resolve in history. */
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WorkoutSet {
  id: string;
  type: SetType;
  weight: number | null;
  reps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  rpe: number | null;
  completed: boolean;
  completedAt: number | null;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  notes: string;
  /** Rest after each set, in seconds. null means the rest timer is off for this exercise. */
  restSec: number | null;
  /** Exercises sharing a supersetId are performed back to back. */
  supersetId: string | null;
  sets: WorkoutSet[];
}

export interface WorkoutSummary {
  volumeKg: number;
  sets: number;
  reps: number;
  exerciseCount: number;
  durationSec: number;
}

export interface Workout {
  id: string;
  name: string;
  notes: string;
  startedAt: number;
  endedAt: number | null;
  routineId: string | null;
  exercises: WorkoutExercise[];
  summary: WorkoutSummary;
  createdAt: number;
  updatedAt: number;
}

export interface RoutineSet {
  id: string;
  type: SetType;
  weight: number | null;
  repsMin: number | null;
  repsMax: number | null;
  durationSec: number | null;
  distanceM: number | null;
}

export interface RoutineExercise {
  id: string;
  exerciseId: string;
  notes: string;
  restSec: number | null;
  supersetId: string | null;
  sets: RoutineSet[];
}

export interface Routine {
  id: string;
  name: string;
  notes: string;
  folderId: string | null;
  /** Scheduled weekdays, 0 = Sunday ... 6 = Saturday. */
  days: number[];
  exercises: RoutineExercise[];
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface Folder {
  id: string;
  name: string;
  order: number;
  createdAt: number;
}

export const MEASUREMENT_KEYS = [
  'neck',
  'shoulders',
  'chest',
  'leftArm',
  'rightArm',
  'leftForearm',
  'rightForearm',
  'waist',
  'hips',
  'leftThigh',
  'rightThigh',
  'leftCalf',
  'rightCalf',
] as const;
export type MeasurementKey = (typeof MEASUREMENT_KEYS)[number];

export interface BodyEntry {
  id: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  weightKg: number | null;
  bodyFatPct: number | null;
  /** Centimetres. */
  measurements: Partial<Record<MeasurementKey, number>>;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export type PhotoPose = 'front' | 'side' | 'back' | 'other';

export interface ProgressPhoto {
  id: string;
  date: string;
  pose: PhotoPose;
  blob: Blob;
  mime: string;
  note: string;
  createdAt: number;
}

export interface WarmupStep {
  pct: number;
  reps: number;
}

export interface Settings {
  id: 'app';
  displayName: string;
  unit: Unit;
  distanceUnit: DistanceUnit;
  heightCm: number | null;
  theme: Theme;
  defaultRestSec: number;
  restSound: boolean;
  restVibrate: boolean;
  restNotifications: boolean;
  timerVolume: number;
  rpeEnabled: boolean;
  showSetDelete: boolean;
  countWarmups: boolean;
  keepAwake: boolean;
  prAlerts: boolean;
  previousValues: 'any' | 'routine';
  weekStartsOn: 0 | 1;
  weeklyGoal: number;
  barWeightKg: number;
  plateInventoryKg: number[];
  warmupScheme: WarmupStep[];
  createdAt: number;
  updatedAt: number;
}

export interface RestTimerState {
  workoutExerciseId: string;
  durationSec: number;
  endsAt: number;
  /** When paused, the remaining milliseconds; endsAt is ignored. */
  pausedRemainingMs: number | null;
}

export interface ActiveSession {
  id: 'current';
  workout: Workout;
  restTimer: RestTimerState | null;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

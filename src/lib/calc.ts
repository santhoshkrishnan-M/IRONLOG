import type { Exercise, ExerciseType, Muscle, Workout, WorkoutSet, WorkoutSummary } from '@/db/types';
import { addDays, startOfMonth, addMonths, startOfWeek } from './dates';

export type ExerciseMap = Map<string, Exercise>;

/** Estimated one-rep max using the Epley formula. Returns null when it cannot be estimated. */
export function e1rm(weightKg: number | null, reps: number | null): number | null {
  if (weightKg == null || reps == null || weightKg <= 0 || reps <= 0) return null;
  if (reps === 1) return weightKg;
  const r = Math.min(reps, 30);
  return weightKg * (1 + r / 30);
}

export function usesWeightVolume(type: ExerciseType): boolean {
  return type === 'weight_reps' || type === 'weighted_bodyweight';
}

/** Completed sets that count toward stats. Warm-ups count only when the user enables it. */
export function isCounted(set: WorkoutSet, countWarmups: boolean): boolean {
  return set.completed && (countWarmups || set.type !== 'warmup');
}

/** Sets eligible for personal records: completed and never warm-ups. */
export function isPrEligible(set: WorkoutSet): boolean {
  return set.completed && set.type !== 'warmup';
}

export function setVolume(set: WorkoutSet, type: ExerciseType): number {
  if (!usesWeightVolume(type)) return 0;
  return (set.weight ?? 0) * (set.reps ?? 0);
}

export function computeSummary(workout: Workout, exMap: ExerciseMap, countWarmups: boolean): WorkoutSummary {
  let volumeKg = 0;
  let sets = 0;
  let reps = 0;
  let exerciseCount = 0;
  for (const we of workout.exercises) {
    const type = exMap.get(we.exerciseId)?.type ?? 'weight_reps';
    let counted = 0;
    for (const s of we.sets) {
      if (!isCounted(s, countWarmups)) continue;
      counted++;
      volumeKg += setVolume(s, type);
      reps += s.reps ?? 0;
    }
    sets += counted;
    if (counted > 0) exerciseCount++;
  }
  const durationSec = workout.endedAt ? Math.max(0, Math.round((workout.endedAt - workout.startedAt) / 1000)) : 0;
  return { volumeKg, sets, reps, exerciseCount, durationSec };
}

// ---------------------------------------------------------------------------
// Personal records

export type RecordKind = 'weight' | 'e1rm' | 'setVolume' | 'reps' | 'duration' | 'distance' | 'sessionVolume';

export const RECORD_LABEL: Record<RecordKind, string> = {
  weight: 'Heaviest weight',
  e1rm: 'Best est. 1RM',
  setVolume: 'Best set volume',
  reps: 'Most reps',
  duration: 'Longest duration',
  distance: 'Longest distance',
  sessionVolume: 'Best session volume',
};

export function recordKindsFor(type: ExerciseType): RecordKind[] {
  switch (type) {
    case 'weight_reps':
      return ['weight', 'e1rm', 'setVolume', 'sessionVolume'];
    case 'weighted_bodyweight':
      return ['weight', 'reps', 'sessionVolume'];
    case 'assisted_bodyweight':
    case 'reps_only':
      return ['reps'];
    case 'duration':
      return ['duration'];
    case 'distance_duration':
      return ['distance', 'duration'];
  }
}

/** Value of one set for a record kind (session volume handled separately). */
export function setRecordValue(set: WorkoutSet, kind: RecordKind): number | null {
  switch (kind) {
    case 'weight':
      return set.weight && set.weight > 0 && (set.reps ?? 0) > 0 ? set.weight : null;
    case 'e1rm':
      return e1rm(set.weight, set.reps);
    case 'setVolume': {
      const v = (set.weight ?? 0) * (set.reps ?? 0);
      return v > 0 ? v : null;
    }
    case 'reps':
      return set.reps && set.reps > 0 ? set.reps : null;
    case 'duration':
      return set.durationSec && set.durationSec > 0 ? set.durationSec : null;
    case 'distance':
      return set.distanceM && set.distanceM > 0 ? set.distanceM : null;
    case 'sessionVolume':
      return null;
  }
}

export interface RecordValue {
  value: number;
  workoutId: string;
  at: number;
  setId: string | null;
}

export type ExerciseBests = Partial<Record<RecordKind, RecordValue>>;

export interface PrEvent {
  workoutId: string;
  exerciseId: string;
  kind: RecordKind;
  value: number;
  previous: number;
  at: number;
  setId: string | null;
}

export interface PrTimeline {
  events: PrEvent[];
  bests: Map<string, ExerciseBests>;
}

/**
 * Walks workouts in chronological order and records every time a best improved.
 * The first performance of an exercise establishes a baseline and is not an event.
 */
export function computePrTimeline(workouts: Workout[], exMap: ExerciseMap): PrTimeline {
  const sorted = [...workouts].filter((w) => w.endedAt != null).sort((a, b) => a.startedAt - b.startedAt);
  const bests = new Map<string, ExerciseBests>();
  const events: PrEvent[] = [];
  for (const w of sorted) {
    for (const we of w.exercises) {
      const ex = exMap.get(we.exerciseId);
      if (!ex) continue;
      const kinds = recordKindsFor(ex.type);
      const b = bests.get(we.exerciseId) ?? {};
      bests.set(we.exerciseId, b);
      const candidates = sessionCandidates(we.sets, kinds);
      for (const kind of kinds) {
        const c = candidates[kind];
        if (!c) continue;
        const prev = b[kind];
        if (!prev || c.value > prev.value + 1e-9) {
          if (prev) events.push({ workoutId: w.id, exerciseId: we.exerciseId, kind, value: c.value, previous: prev.value, at: w.startedAt, setId: c.setId });
          b[kind] = { value: c.value, workoutId: w.id, at: w.startedAt, setId: c.setId };
        }
      }
    }
  }
  return { events, bests };
}

function sessionCandidates(sets: WorkoutSet[], kinds: RecordKind[]): Partial<Record<RecordKind, { value: number; setId: string | null }>> {
  const out: Partial<Record<RecordKind, { value: number; setId: string | null }>> = {};
  let session = 0;
  for (const s of sets) {
    if (!isPrEligible(s)) continue;
    session += (s.weight ?? 0) * (s.reps ?? 0);
    for (const k of kinds) {
      if (k === 'sessionVolume') continue;
      const v = setRecordValue(s, k);
      if (v == null) continue;
      const cur = out[k];
      if (!cur || v > cur.value) out[k] = { value: v, setId: s.id };
    }
  }
  if (kinds.includes('sessionVolume') && session > 0) out.sessionVolume = { value: session, setId: null };
  return out;
}

/**
 * Live PR check for a set being completed during a workout. Compares against historical bests
 * and against sets already completed earlier in the current session.
 */
export function livePrKinds(
  set: WorkoutSet,
  type: ExerciseType,
  historical: ExerciseBests | undefined,
  earlierSessionSets: WorkoutSet[],
): RecordKind[] {
  if (!historical || set.type === 'warmup') return [];
  const kinds = recordKindsFor(type).filter((k) => k !== 'sessionVolume');
  const hits: RecordKind[] = [];
  for (const k of kinds) {
    const v = setRecordValue(set, k);
    const prev = historical[k];
    if (v == null || !prev) continue;
    const sessionBest = Math.max(0, ...earlierSessionSets.filter(isPrEligible).map((s) => setRecordValue(s, k) ?? 0));
    if (v > prev.value + 1e-9 && v > sessionBest + 1e-9) hits.push(k);
  }
  return hits;
}

/** Best weight lifted for each rep count; a set of N reps also counts for every count below N. */
export function repMaxes(workouts: Workout[], exerciseId: string, maxReps = 12): Array<{ reps: number; weight: number; at: number } | null> {
  const best: Array<{ reps: number; weight: number; at: number } | null> = Array.from({ length: maxReps }, () => null);
  for (const w of workouts) {
    if (w.endedAt == null) continue;
    for (const we of w.exercises) {
      if (we.exerciseId !== exerciseId) continue;
      for (const s of we.sets) {
        if (!isPrEligible(s) || !s.weight || !s.reps) continue;
        for (let r = 1; r <= Math.min(s.reps, maxReps); r++) {
          const cur = best[r - 1];
          if (!cur || s.weight > cur.weight) best[r - 1] = { reps: r, weight: s.weight, at: w.startedAt };
        }
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Exercise history

export interface ExerciseSession {
  workoutId: string;
  workoutName: string;
  at: number;
  sets: WorkoutSet[];
  maxWeight: number;
  bestE1rm: number;
  volume: number;
  totalReps: number;
  maxReps: number;
  maxDuration: number;
  maxDistance: number;
  bestSet: WorkoutSet | null;
}

export function exerciseHistory(workouts: Workout[], exerciseId: string, countWarmups: boolean): ExerciseSession[] {
  const out: ExerciseSession[] = [];
  for (const w of workouts) {
    if (w.endedAt == null) continue;
    const sets = w.exercises.filter((we) => we.exerciseId === exerciseId).flatMap((we) => we.sets);
    const counted = sets.filter((s) => isCounted(s, countWarmups));
    if (counted.length === 0) continue;
    let maxWeight = 0, bestE1rm = 0, volume = 0, totalReps = 0, maxReps = 0, maxDuration = 0, maxDistance = 0;
    let bestSet: WorkoutSet | null = null;
    let bestScore = -1;
    for (const s of counted) {
      const wgt = s.weight ?? 0;
      const reps = s.reps ?? 0;
      maxWeight = Math.max(maxWeight, wgt);
      const est = e1rm(s.weight, s.reps) ?? 0;
      bestE1rm = Math.max(bestE1rm, est);
      volume += wgt * reps;
      totalReps += reps;
      maxReps = Math.max(maxReps, reps);
      maxDuration = Math.max(maxDuration, s.durationSec ?? 0);
      maxDistance = Math.max(maxDistance, s.distanceM ?? 0);
      const score = est || wgt * 1000 + reps || (s.distanceM ?? 0) * 10 + (s.durationSec ?? 0);
      if (score > bestScore) {
        bestScore = score;
        bestSet = s;
      }
    }
    out.push({ workoutId: w.id, workoutName: w.name, at: w.startedAt, sets, maxWeight, bestE1rm, volume, totalReps, maxReps, maxDuration, maxDistance, bestSet });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Sets from the most recent finished workout containing this exercise, for the PREVIOUS column. */
export function previousSets(
  workoutsNewestFirst: Workout[],
  exerciseId: string,
  opts: { routineId?: string | null; mode?: 'any' | 'routine'; excludeWorkoutId?: string } = {},
): WorkoutSet[] {
  for (const w of workoutsNewestFirst) {
    if (w.endedAt == null || w.id === opts.excludeWorkoutId) continue;
    if (opts.mode === 'routine' && opts.routineId && w.routineId !== opts.routineId) continue;
    const sets = w.exercises.filter((we) => we.exerciseId === exerciseId).flatMap((we) => we.sets).filter((s) => s.completed);
    if (sets.length) return sets;
  }
  return [];
}

// ---------------------------------------------------------------------------
// Aggregations

export interface Bucket {
  start: Date;
  label: string;
  workouts: number;
  volumeKg: number;
  durationSec: number;
  sets: number;
  reps: number;
}

function emptyBucket(start: Date, label: string): Bucket {
  return { start, label, workouts: 0, volumeKg: 0, durationSec: 0, sets: 0, reps: 0 };
}

function addToBucket(b: Bucket, w: Workout) {
  b.workouts++;
  b.volumeKg += w.summary.volumeKg;
  b.durationSec += w.summary.durationSec;
  b.sets += w.summary.sets;
  b.reps += w.summary.reps;
}

export function weeklyBuckets(workouts: Workout[], weeks: number, weekStartsOn: 0 | 1, now = Date.now()): Bucket[] {
  const thisWeek = startOfWeek(now, weekStartsOn);
  const buckets: Bucket[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDays(thisWeek, -7 * i);
    buckets.push(emptyBucket(start, new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(start)));
  }
  const first = buckets[0]?.start.getTime() ?? 0;
  for (const w of workouts) {
    if (w.endedAt == null || w.startedAt < first) continue;
    const idx = Math.floor((startOfWeek(w.startedAt, weekStartsOn).getTime() - first) / (7 * 86_400_000) + 0.01);
    const b = buckets[idx];
    if (b) addToBucket(b, w);
  }
  return buckets;
}

export function monthlyBuckets(workouts: Workout[], months: number, now = Date.now()): Bucket[] {
  const thisMonth = startOfMonth(now);
  const buckets: Bucket[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const start = addMonths(thisMonth, -i);
    buckets.push(emptyBucket(start, new Intl.DateTimeFormat(undefined, { month: 'short', year: months > 12 ? '2-digit' : undefined }).format(start)));
  }
  for (const w of workouts) {
    if (w.endedAt == null) continue;
    const s = startOfMonth(w.startedAt).getTime();
    const b = buckets.find((x) => x.start.getTime() === s);
    if (b) addToBucket(b, w);
  }
  return buckets;
}

/**
 * Consecutive weeks (ending with the current week) that contain at least one workout.
 * An empty current week does not break the streak until it ends.
 */
export function weekStreak(workouts: Workout[], weekStartsOn: 0 | 1, now = Date.now()): number {
  const weeks = new Set(workouts.filter((w) => w.endedAt != null).map((w) => startOfWeek(w.startedAt, weekStartsOn).getTime()));
  let cursor = startOfWeek(now, weekStartsOn);
  if (!weeks.has(cursor.getTime())) cursor = addDays(cursor, -7);
  let streak = 0;
  while (weeks.has(cursor.getTime())) {
    streak++;
    cursor = addDays(cursor, -7);
  }
  return streak;
}

/** Consecutive days with a workout ending today (or yesterday, if today has none yet). */
export function dayStreak(workouts: Workout[], now = Date.now()): number {
  const days = new Set(workouts.filter((w) => w.endedAt != null).map((w) => new Date(w.startedAt).toDateString()));
  let cursor = new Date(now);
  if (!days.has(cursor.toDateString())) cursor = addDays(cursor, -1);
  let n = 0;
  while (days.has(cursor.toDateString())) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

/** Sets per muscle: a primary muscle gets 1 per set, a secondary muscle 0.5. */
export function setsPerMuscle(workouts: Workout[], exMap: ExerciseMap, countWarmups: boolean): Map<Muscle, number> {
  const out = new Map<Muscle, number>();
  for (const w of workouts) {
    if (w.endedAt == null) continue;
    for (const we of w.exercises) {
      const ex = exMap.get(we.exerciseId);
      if (!ex) continue;
      const n = we.sets.filter((s) => isCounted(s, countWarmups)).length;
      if (!n) continue;
      for (const m of ex.primaryMuscles) out.set(m, (out.get(m) ?? 0) + n);
      for (const m of ex.secondaryMuscles) out.set(m, (out.get(m) ?? 0) + n * 0.5);
    }
  }
  return out;
}

export function bmi(weightKg: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) return null;
  const m = heightCm / 100;
  return weightKg / (m * m);
}

export function bmiCategory(value: number): string {
  if (value < 18.5) return 'Underweight';
  if (value < 25) return 'Healthy range';
  if (value < 30) return 'Overweight';
  return 'Obese';
}

/** Plates per side to reach a target, greedy over the inventory. */
export function plateBreakdown(targetKg: number, barKg: number, platesKg: number[]): { perSide: number[]; achievedKg: number; remainderKg: number } {
  const perSide: number[] = [];
  let remaining = (targetKg - barKg) / 2;
  const sorted = [...platesKg].filter((p) => p > 0).sort((a, b) => b - a);
  if (remaining <= 0) return { perSide, achievedKg: barKg, remainderKg: 0 };
  for (const p of sorted) {
    while (remaining >= p - 1e-9) {
      perSide.push(p);
      remaining -= p;
    }
  }
  const achievedKg = barKg + perSide.reduce((a, b) => a + b, 0) * 2;
  return { perSide, achievedKg, remainderKg: Math.max(0, targetKg - achievedKg) };
}

/** Warm-up ramp toward a working weight, rounded to the nearest loadable increment. */
export function warmupSets(workingKg: number, scheme: Array<{ pct: number; reps: number }>, barKg: number, incrementKg: number): Array<{ weight: number; reps: number }> {
  return scheme
    .map((s) => {
      const raw = (workingKg * s.pct) / 100;
      const rounded = Math.max(barKg, Math.round(raw / incrementKg) * incrementKg);
      return { weight: rounded, reps: s.reps };
    })
    .filter((s, i, arr) => s.weight < workingKg && (i === 0 || s.weight !== arr[i - 1]?.weight));
}

import type { Muscle, Workout } from '@/db/types';
import { setsPerMuscle, type ExerciseMap, type PrEvent } from '@/lib/calc';

export interface PeriodReport {
  workouts: Workout[];
  count: number;
  durationSec: number;
  volumeKg: number;
  sets: number;
  reps: number;
  prs: PrEvent[];
  topExercises: Array<[string, number]>;
  muscles: Map<Muscle, number>;
  favoriteWeekday: number | null;
  activeDays: number;
}

/** Aggregates finished workouts between two timestamps (start inclusive, end exclusive). */
export function buildReport(all: Workout[], start: number, end: number, exMap: ExerciseMap, events: PrEvent[], countWarmups: boolean): PeriodReport {
  const workouts = all.filter((w) => w.startedAt >= start && w.startedAt < end);
  const ids = new Set(workouts.map((w) => w.id));
  const ex = new Map<string, number>();
  const weekdays = new Array(7).fill(0) as number[];
  const days = new Set<string>();
  for (const w of workouts) {
    const d = new Date(w.startedAt);
    weekdays[d.getDay()]!++;
    days.add(d.toDateString());
    for (const e of w.exercises) ex.set(e.exerciseId, (ex.get(e.exerciseId) ?? 0) + e.sets.filter((s) => s.completed).length);
  }
  const maxDay = Math.max(...weekdays);
  return {
    workouts,
    count: workouts.length,
    durationSec: workouts.reduce((a, w) => a + w.summary.durationSec, 0),
    volumeKg: workouts.reduce((a, w) => a + w.summary.volumeKg, 0),
    sets: workouts.reduce((a, w) => a + w.summary.sets, 0),
    reps: workouts.reduce((a, w) => a + w.summary.reps, 0),
    prs: events.filter((e) => ids.has(e.workoutId)),
    topExercises: [...ex.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5),
    muscles: setsPerMuscle(workouts, exMap, countWarmups),
    favoriteWeekday: maxDay > 0 ? weekdays.indexOf(maxDay) : null,
    activeDays: days.size,
  };
}

export function normalize(m: Map<Muscle, number>): Map<Muscle, number> {
  const max = Math.max(1, ...m.values());
  return new Map([...m.entries()].map(([k, v]) => [k, v / max]));
}

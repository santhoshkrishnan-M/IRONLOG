import { describe, expect, it } from 'vitest';
import {
  bmi,
  bmiCategory,
  computePrTimeline,
  computeSummary,
  dayStreak,
  e1rm,
  exerciseHistory,
  livePrKinds,
  plateBreakdown,
  previousSets,
  repMaxes,
  setsPerMuscle,
  warmupSets,
  weekStreak,
  weeklyBuckets,
} from './calc';
import { builtInExercises } from '@/db/seed/exercises';
import type { Workout, WorkoutSet } from '@/db/types';
import { blankSet, newWorkout } from './workoutOps';

const exMap = new Map(builtInExercises().map((e) => [e.id, e]));
const DAY = 86_400_000;

function workout(at: number, exerciseId: string, sets: Array<Partial<WorkoutSet>>, extra: Partial<Workout> = {}): Workout {
  const w = newWorkout('Test', at);
  return {
    ...w,
    endedAt: at + 3600_000,
    exercises: [{ id: `we-${at}`, exerciseId, notes: '', restSec: 90, supersetId: null, sets: sets.map((s) => blankSet({ completed: true, ...s })) }],
    ...extra,
  };
}

describe('e1rm', () => {
  it('uses Epley and returns the weight itself for a single', () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 5)).toBeCloseTo(116.667, 2);
    expect(e1rm(0, 5)).toBeNull();
    expect(e1rm(100, null)).toBeNull();
  });
});

describe('computeSummary', () => {
  it('counts only completed sets and excludes warm-ups unless enabled', () => {
    const w = workout(0, 'bench-press-barbell', [
      { weight: 40, reps: 10, type: 'warmup' },
      { weight: 100, reps: 5 },
      { weight: 100, reps: 5, completed: false },
    ]);
    expect(computeSummary(w, exMap, false)).toMatchObject({ volumeKg: 500, sets: 1, reps: 5, exerciseCount: 1, durationSec: 3600 });
    expect(computeSummary(w, exMap, true)).toMatchObject({ volumeKg: 900, sets: 2, reps: 15 });
  });

  it('does not count volume for bodyweight or cardio exercises', () => {
    const w = workout(0, 'pull-up', [{ reps: 10 }]);
    expect(computeSummary(w, exMap, false).volumeKg).toBe(0);
  });
});

describe('personal records', () => {
  const t0 = new Date(2026, 0, 5).getTime();
  const history = [
    workout(t0, 'squat-barbell', [{ weight: 100, reps: 5 }]),
    workout(t0 + 2 * DAY, 'squat-barbell', [{ weight: 105, reps: 3 }]),
    workout(t0 + 4 * DAY, 'squat-barbell', [{ weight: 90, reps: 12 }, { weight: 60, reps: 10, type: 'warmup' }]),
  ];

  it('treats the first session as a baseline and records later improvements', () => {
    const { events, bests } = computePrTimeline(history, exMap);
    const b = bests.get('squat-barbell')!;
    expect(b.weight?.value).toBe(105);
    expect(b.e1rm?.value).toBeCloseTo(126, 0); // 90 x 12
    expect(events.some((e) => e.kind === 'weight' && e.value === 105 && e.previous === 100)).toBe(true);
    expect(events.filter((e) => e.workoutId === history[0]!.id)).toHaveLength(0);
  });

  it('ignores warm-up sets for records', () => {
    const w = workout(t0, 'bench-press-barbell', [{ weight: 200, reps: 1, type: 'warmup' }, { weight: 80, reps: 5 }]);
    const { bests } = computePrTimeline([w], exMap);
    expect(bests.get('bench-press-barbell')?.weight?.value).toBe(80);
  });

  it('flags a live PR only when it beats history and earlier sets in this session', () => {
    const { bests } = computePrTimeline(history, exMap);
    const h = bests.get('squat-barbell');
    const set = blankSet({ weight: 110, reps: 1, completed: true });
    expect(livePrKinds(set, 'weight_reps', h, [])).toContain('weight');
    expect(livePrKinds(set, 'weight_reps', h, [blankSet({ weight: 112, reps: 1, completed: true })])).not.toContain('weight');
    expect(livePrKinds(blankSet({ weight: 120, reps: 1, type: 'warmup' }), 'weight_reps', h, [])).toEqual([]);
    expect(livePrKinds(set, 'weight_reps', undefined, [])).toEqual([]);
  });

  it('builds a rep-max table where heavier sets fill lower rep counts', () => {
    const rm = repMaxes(history, 'squat-barbell', 5);
    expect(rm[0]?.weight).toBe(105);
    expect(rm[2]?.weight).toBe(105);
    expect(rm[3]?.weight).toBe(100);
    expect(rm[4]?.weight).toBe(100);
  });
});

describe('history helpers', () => {
  it('returns sessions oldest first with best values', () => {
    const t = Date.now();
    const s = exerciseHistory([workout(t, 'squat-barbell', [{ weight: 100, reps: 5 }]), workout(t - DAY, 'squat-barbell', [{ weight: 80, reps: 8 }])], 'squat-barbell', false);
    expect(s.map((x) => x.maxWeight)).toEqual([80, 100]);
    expect(s[1]?.volume).toBe(500);
  });

  it('finds previous values, optionally limited to the same routine', () => {
    const a = workout(2000, 'squat-barbell', [{ weight: 100, reps: 5 }], { routineId: 'r1' });
    const b = workout(3000, 'squat-barbell', [{ weight: 50, reps: 5 }], { routineId: 'r2' });
    const newestFirst = [b, a];
    expect(previousSets(newestFirst, 'squat-barbell')[0]?.weight).toBe(50);
    expect(previousSets(newestFirst, 'squat-barbell', { mode: 'routine', routineId: 'r1' })[0]?.weight).toBe(100);
    expect(previousSets(newestFirst, 'deadlift-barbell')).toEqual([]);
  });
});

describe('streaks and buckets', () => {
  const now = new Date(2026, 5, 17, 12).getTime(); // Wednesday
  it('counts consecutive weeks and does not break on an empty current week', () => {
    const ws = [workout(now - 7 * DAY, 'squat-barbell', [{ weight: 1, reps: 1 }]), workout(now - 14 * DAY, 'squat-barbell', [{ weight: 1, reps: 1 }])];
    expect(weekStreak(ws, 1, now)).toBe(2);
    expect(weekStreak([...ws, workout(now, 'squat-barbell', [{ weight: 1, reps: 1 }])], 1, now)).toBe(3);
    expect(weekStreak([workout(now - 21 * DAY, 'squat-barbell', [{ weight: 1, reps: 1 }])], 1, now)).toBe(0);
  });

  it('counts consecutive days', () => {
    const ws = [workout(now, 'squat-barbell', []), workout(now - DAY, 'squat-barbell', []), workout(now - 3 * DAY, 'squat-barbell', [])];
    expect(dayStreak(ws, now)).toBe(2);
  });

  it('puts workouts in the right week', () => {
    const w = { ...workout(now - DAY, 'squat-barbell', [{ weight: 100, reps: 5 }]) };
    w.summary = computeSummary(w, exMap, false);
    const b = weeklyBuckets([w], 4, 1, now);
    expect(b).toHaveLength(4);
    expect(b[3]?.workouts).toBe(1);
    expect(b[3]?.volumeKg).toBe(500);
  });
});

describe('muscles, BMI and tools', () => {
  it('weights secondary muscles at half a set', () => {
    const m = setsPerMuscle([workout(0, 'bench-press-barbell', [{ weight: 50, reps: 5 }, { weight: 50, reps: 5 }])], exMap, false);
    expect(m.get('chest')).toBe(2);
    expect(m.get('triceps')).toBe(1);
  });

  it('computes BMI and its category', () => {
    expect(bmi(80, 180)).toBeCloseTo(24.69, 2);
    expect(bmiCategory(24.69)).toBe('Healthy range');
    expect(bmi(null, 180)).toBeNull();
  });

  it('loads plates per side greedily', () => {
    expect(plateBreakdown(100, 20, [25, 20, 15, 10, 5, 2.5, 1.25])).toEqual({ perSide: [25, 15], achievedKg: 100, remainderKg: 0 });
    expect(plateBreakdown(101, 20, [25, 20, 15, 10, 5, 2.5, 1.25]).remainderKg).toBeCloseTo(1);
    expect(plateBreakdown(15, 20, [25]).perSide).toEqual([]);
  });

  it('builds a warm-up ramp below the working weight', () => {
    expect(warmupSets(100, [{ pct: 40, reps: 8 }, { pct: 60, reps: 5 }, { pct: 80, reps: 3 }], 20, 2.5)).toEqual([
      { weight: 40, reps: 8 },
      { weight: 60, reps: 5 },
      { weight: 80, reps: 3 },
    ]);
    expect(warmupSets(30, [{ pct: 40, reps: 8 }, { pct: 50, reps: 5 }], 20, 2.5)).toEqual([{ weight: 20, reps: 8 }]);
  });
});

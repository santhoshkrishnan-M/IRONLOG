// Ready-made programs users can copy into their own routines. Original programming.
import type { Routine } from '../types';
import { uid } from '@/lib/id';

interface TplExercise {
  id: string;
  sets: number;
  reps: [number, number] | number;
  rest: number;
  warmups?: number;
}
interface TplRoutine {
  name: string;
  days: number[];
  exercises: TplExercise[];
}
export interface Program {
  id: string;
  name: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  daysPerWeek: number;
  description: string;
  routines: TplRoutine[];
}

export const PROGRAMS: Program[] = [
  {
    id: 'ppl',
    name: 'Push Pull Legs',
    level: 'Intermediate',
    daysPerWeek: 3,
    description: 'Three sessions split by movement: pressing, pulling and legs. Run it once or twice a week.',
    routines: [
      { name: 'Push', days: [1], exercises: [
        { id: 'bench-press-barbell', sets: 4, reps: [5, 8], rest: 150, warmups: 2 },
        { id: 'overhead-press-dumbbell', sets: 3, reps: [8, 10], rest: 120 },
        { id: 'incline-bench-press-dumbbell', sets: 3, reps: [8, 12], rest: 90 },
        { id: 'lateral-raise-dumbbell', sets: 3, reps: [12, 15], rest: 60 },
        { id: 'triceps-pushdown', sets: 3, reps: [10, 12], rest: 60 },
        { id: 'overhead-triceps-extension-cable', sets: 2, reps: [10, 15], rest: 60 },
      ] },
      { name: 'Pull', days: [3], exercises: [
        { id: 'deadlift-barbell', sets: 3, reps: [3, 5], rest: 180, warmups: 2 },
        { id: 'pull-up', sets: 3, reps: [6, 10], rest: 120 },
        { id: 'seated-cable-row', sets: 3, reps: [8, 12], rest: 90 },
        { id: 'face-pull', sets: 3, reps: [12, 15], rest: 60 },
        { id: 'bicep-curl-dumbbell', sets: 3, reps: [10, 12], rest: 60 },
        { id: 'hammer-curl', sets: 2, reps: [10, 12], rest: 60 },
      ] },
      { name: 'Legs', days: [5], exercises: [
        { id: 'squat-barbell', sets: 4, reps: [5, 8], rest: 180, warmups: 2 },
        { id: 'romanian-deadlift-barbell', sets: 3, reps: [8, 10], rest: 120 },
        { id: 'leg-press', sets: 3, reps: [10, 12], rest: 120 },
        { id: 'lying-leg-curl', sets: 3, reps: [10, 12], rest: 60 },
        { id: 'standing-calf-raise', sets: 4, reps: [10, 15], rest: 60 },
        { id: 'hanging-leg-raise', sets: 3, reps: [10, 15], rest: 60 },
      ] },
    ],
  },
  {
    id: 'upper-lower',
    name: 'Upper Lower',
    level: 'Intermediate',
    daysPerWeek: 4,
    description: 'Four days alternating upper and lower body, with a heavier and a lighter day for each.',
    routines: [
      { name: 'Upper A', days: [1], exercises: [
        { id: 'bench-press-barbell', sets: 4, reps: [4, 6], rest: 180, warmups: 2 },
        { id: 'bent-over-row-barbell', sets: 4, reps: [6, 8], rest: 120 },
        { id: 'overhead-press-dumbbell', sets: 3, reps: [8, 10], rest: 90 },
        { id: 'lat-pulldown-cable', sets: 3, reps: [8, 12], rest: 90 },
        { id: 'ez-bar-curl', sets: 2, reps: [10, 12], rest: 60 },
        { id: 'skull-crusher', sets: 2, reps: [10, 12], rest: 60 },
      ] },
      { name: 'Lower A', days: [2], exercises: [
        { id: 'squat-barbell', sets: 4, reps: [4, 6], rest: 180, warmups: 2 },
        { id: 'romanian-deadlift-barbell', sets: 3, reps: [6, 8], rest: 150 },
        { id: 'leg-extension', sets: 3, reps: [10, 15], rest: 60 },
        { id: 'seated-leg-curl', sets: 3, reps: [10, 15], rest: 60 },
        { id: 'standing-calf-raise', sets: 4, reps: [8, 12], rest: 60 },
      ] },
      { name: 'Upper B', days: [4], exercises: [
        { id: 'incline-bench-press-dumbbell', sets: 3, reps: [8, 12], rest: 120 },
        { id: 'chest-supported-row', sets: 3, reps: [8, 12], rest: 90 },
        { id: 'chin-up', sets: 3, reps: [6, 10], rest: 120 },
        { id: 'lateral-raise-cable', sets: 3, reps: [12, 15], rest: 60 },
        { id: 'rope-pushdown', sets: 3, reps: [12, 15], rest: 60 },
        { id: 'incline-curl', sets: 3, reps: [12, 15], rest: 60 },
      ] },
      { name: 'Lower B', days: [5], exercises: [
        { id: 'deadlift-barbell', sets: 3, reps: [3, 5], rest: 180, warmups: 2 },
        { id: 'bulgarian-split-squat', sets: 3, reps: [8, 10], rest: 90 },
        { id: 'hip-thrust-barbell', sets: 3, reps: [8, 12], rest: 90 },
        { id: 'lying-leg-curl', sets: 3, reps: [10, 12], rest: 60 },
        { id: 'seated-calf-raise', sets: 3, reps: [12, 15], rest: 60 },
      ] },
    ],
  },
  {
    id: 'full-body',
    name: 'Full Body',
    level: 'Beginner',
    daysPerWeek: 3,
    description: 'Two whole-body sessions alternated across three days a week. A good starting point.',
    routines: [
      { name: 'Full Body A', days: [1, 5], exercises: [
        { id: 'squat-barbell', sets: 3, reps: [6, 8], rest: 150, warmups: 1 },
        { id: 'bench-press-barbell', sets: 3, reps: [6, 8], rest: 150 },
        { id: 'dumbbell-row', sets: 3, reps: [8, 12], rest: 90 },
        { id: 'lateral-raise-dumbbell', sets: 2, reps: [12, 15], rest: 60 },
        { id: 'plank', sets: 3, reps: 1, rest: 60 },
      ] },
      { name: 'Full Body B', days: [3], exercises: [
        { id: 'deadlift-barbell', sets: 3, reps: [4, 6], rest: 180, warmups: 1 },
        { id: 'overhead-press-barbell', sets: 3, reps: [6, 8], rest: 150 },
        { id: 'lat-pulldown-cable', sets: 3, reps: [8, 12], rest: 90 },
        { id: 'walking-lunge', sets: 2, reps: [10, 12], rest: 90 },
        { id: 'hanging-knee-raise', sets: 3, reps: [10, 15], rest: 60 },
      ] },
    ],
  },
  {
    id: 'strength-5x5',
    name: 'Strength 5x5',
    level: 'Beginner',
    daysPerWeek: 3,
    description: 'Two alternating barbell sessions of five sets of five, adding a little weight each session.',
    routines: [
      { name: '5x5 A', days: [1, 5], exercises: [
        { id: 'squat-barbell', sets: 5, reps: 5, rest: 180, warmups: 2 },
        { id: 'bench-press-barbell', sets: 5, reps: 5, rest: 180, warmups: 1 },
        { id: 'bent-over-row-barbell', sets: 5, reps: 5, rest: 150 },
      ] },
      { name: '5x5 B', days: [3], exercises: [
        { id: 'squat-barbell', sets: 5, reps: 5, rest: 180, warmups: 2 },
        { id: 'overhead-press-barbell', sets: 5, reps: 5, rest: 180, warmups: 1 },
        { id: 'deadlift-barbell', sets: 1, reps: 5, rest: 180, warmups: 2 },
      ] },
    ],
  },
  {
    id: 'bro-split',
    name: 'Five Day Body Part Split',
    level: 'Advanced',
    daysPerWeek: 5,
    description: 'One muscle group per day for high weekly volume per session.',
    routines: [
      { name: 'Chest', days: [1], exercises: [
        { id: 'bench-press-barbell', sets: 4, reps: [6, 8], rest: 150, warmups: 2 },
        { id: 'incline-bench-press-dumbbell', sets: 3, reps: [8, 10], rest: 120 },
        { id: 'chest-press-machine', sets: 3, reps: [10, 12], rest: 90 },
        { id: 'cable-crossover', sets: 3, reps: [12, 15], rest: 60 },
      ] },
      { name: 'Back', days: [2], exercises: [
        { id: 'deadlift-barbell', sets: 3, reps: [4, 6], rest: 180, warmups: 2 },
        { id: 'pull-up', sets: 4, reps: [6, 10], rest: 120 },
        { id: 't-bar-row', sets: 3, reps: [8, 10], rest: 90 },
        { id: 'straight-arm-pulldown', sets: 3, reps: [12, 15], rest: 60 },
      ] },
      { name: 'Shoulders', days: [3], exercises: [
        { id: 'overhead-press-barbell', sets: 4, reps: [6, 8], rest: 150, warmups: 1 },
        { id: 'lateral-raise-dumbbell', sets: 4, reps: [12, 15], rest: 60 },
        { id: 'reverse-pec-deck', sets: 3, reps: [12, 15], rest: 60 },
        { id: 'shrug-dumbbell', sets: 3, reps: [10, 12], rest: 60 },
      ] },
      { name: 'Legs', days: [4], exercises: [
        { id: 'squat-barbell', sets: 4, reps: [6, 8], rest: 180, warmups: 2 },
        { id: 'hack-squat', sets: 3, reps: [8, 12], rest: 120 },
        { id: 'lying-leg-curl', sets: 3, reps: [10, 12], rest: 60 },
        { id: 'leg-extension', sets: 3, reps: [12, 15], rest: 60 },
        { id: 'standing-calf-raise', sets: 4, reps: [10, 15], rest: 60 },
      ] },
      { name: 'Arms', days: [5], exercises: [
        { id: 'close-grip-bench-press', sets: 3, reps: [6, 8], rest: 120 },
        { id: 'ez-bar-curl', sets: 3, reps: [8, 10], rest: 90 },
        { id: 'rope-pushdown', sets: 3, reps: [12, 15], rest: 60 },
        { id: 'hammer-curl', sets: 3, reps: [10, 12], rest: 60 },
        { id: 'wrist-curl', sets: 2, reps: [15, 20], rest: 45 },
      ] },
    ],
  },
  {
    id: 'home-bodyweight',
    name: 'Home Bodyweight',
    level: 'Beginner',
    daysPerWeek: 3,
    description: 'No equipment beyond a pull-up bar. Progress by adding reps, then harder variations.',
    routines: [
      { name: 'Bodyweight Circuit', days: [1, 3, 5], exercises: [
        { id: 'push-up', sets: 3, reps: [8, 15], rest: 60 },
        { id: 'bodyweight-squat', sets: 3, reps: [15, 20], rest: 60 },
        { id: 'inverted-row', sets: 3, reps: [8, 12], rest: 60 },
        { id: 'reverse-lunge', sets: 3, reps: [10, 12], rest: 60 },
        { id: 'pike-push-up', sets: 3, reps: [6, 10], rest: 60 },
        { id: 'plank', sets: 3, reps: 1, rest: 45 },
      ] },
    ],
  },
];

/** Materializes a program into user routines. Duration exercises get a 45-second target. */
export function programToRoutines(p: Program, isDuration: (exerciseId: string) => boolean, now = Date.now()): Routine[] {
  return p.routines.map((r, ri) => ({
    id: uid(),
    name: r.name,
    notes: '',
    folderId: null,
    days: r.days,
    order: now + ri,
    createdAt: now,
    updatedAt: now,
    exercises: r.exercises.map((e) => {
      const [min, max] = Array.isArray(e.reps) ? e.reps : [e.reps, null];
      const dur = isDuration(e.id);
      const warm = Array.from({ length: e.warmups ?? 0 }, () => ({ id: uid(), type: 'warmup' as const, weight: null, repsMin: dur ? null : 8, repsMax: null, durationSec: null, distanceM: null }));
      const work = Array.from({ length: e.sets }, () => ({
        id: uid(),
        type: 'normal' as const,
        weight: null,
        repsMin: dur ? null : min,
        repsMax: dur ? null : max,
        durationSec: dur ? 45 : null,
        distanceM: null,
      }));
      return { id: uid(), exerciseId: e.id, notes: '', restSec: e.rest, supersetId: null, sets: [...warm, ...work] };
    }),
  }));
}

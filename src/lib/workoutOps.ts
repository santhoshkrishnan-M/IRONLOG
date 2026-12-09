// Pure, immutable operations on workouts and routines. The UI and stores call these so the
// logic can be unit tested without a browser.
import type {
  Exercise,
  Routine,
  RoutineExercise,
  RoutineSet,
  SetType,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '@/db/types';
import { uid } from './id';

export const EMPTY_SUMMARY = { volumeKg: 0, sets: 0, reps: 0, exerciseCount: 0, durationSec: 0 };

export function blankSet(partial: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id: uid(),
    type: 'normal',
    weight: null,
    reps: null,
    durationSec: null,
    distanceM: null,
    rpe: null,
    completed: false,
    completedAt: null,
    ...partial,
  };
}

export function blankRoutineSet(partial: Partial<RoutineSet> = {}): RoutineSet {
  return { id: uid(), type: 'normal', weight: null, repsMin: null, repsMax: null, durationSec: null, distanceM: null, ...partial };
}

export function defaultWorkoutName(at = Date.now()): string {
  const h = new Date(at).getHours();
  if (h < 5) return 'Night workout';
  if (h < 12) return 'Morning workout';
  if (h < 17) return 'Afternoon workout';
  if (h < 21) return 'Evening workout';
  return 'Night workout';
}

export function newWorkout(name?: string, now = Date.now()): Workout {
  return {
    id: uid(),
    name: name?.trim() || defaultWorkoutName(now),
    notes: '',
    startedAt: now,
    endedAt: null,
    routineId: null,
    exercises: [],
    summary: { ...EMPTY_SUMMARY },
    createdAt: now,
    updatedAt: now,
  };
}

export interface AddExerciseContext {
  defaultRestSec: number;
  /** Previous completed sets for an exercise, used to pre-fill a sensible number of sets. */
  previous?: (exerciseId: string) => WorkoutSet[];
  exercise?: (exerciseId: string) => Exercise | undefined;
}

export function makeWorkoutExercise(exerciseId: string, ctx: AddExerciseContext): WorkoutExercise {
  const prev = ctx.previous?.(exerciseId) ?? [];
  const sets = prev.length
    ? prev.map((p) => blankSet({ type: p.type === 'warmup' ? 'warmup' : 'normal' }))
    : [blankSet()];
  return {
    id: uid(),
    exerciseId,
    notes: ctx.exercise?.(exerciseId)?.pinnedNote ?? '',
    restSec: ctx.defaultRestSec > 0 ? ctx.defaultRestSec : null,
    supersetId: null,
    sets,
  };
}

function touch(w: Workout): Workout {
  return { ...w, updatedAt: Date.now() };
}

export function addExercises(w: Workout, exerciseIds: string[], ctx: AddExerciseContext): Workout {
  return touch({ ...w, exercises: [...w.exercises, ...exerciseIds.map((id) => makeWorkoutExercise(id, ctx))] });
}

export function removeExercise(w: Workout, weId: string): Workout {
  const remaining = w.exercises.filter((e) => e.id !== weId);
  return touch({ ...w, exercises: cleanSupersets(remaining) });
}

export function replaceExercise(w: Workout, weId: string, exerciseId: string): Workout {
  return touch({ ...w, exercises: w.exercises.map((e) => (e.id === weId ? { ...e, exerciseId } : e)) });
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item as T);
  return copy;
}

export function moveExercise(w: Workout, weId: string, delta: -1 | 1): Workout {
  const i = w.exercises.findIndex((e) => e.id === weId);
  return touch({ ...w, exercises: moveItem(w.exercises, i, i + delta) });
}

export function updateExercise(w: Workout, weId: string, patch: Partial<Omit<WorkoutExercise, 'id' | 'sets'>>): Workout {
  return touch({ ...w, exercises: w.exercises.map((e) => (e.id === weId ? { ...e, ...patch } : e)) });
}

export function addSet(w: Workout, weId: string, type: SetType = 'normal'): Workout {
  return touch({
    ...w,
    exercises: w.exercises.map((e) => {
      if (e.id !== weId) return e;
      const last = e.sets[e.sets.length - 1];
      // Carry the previous set's load forward so the next set is one tap away.
      const set = blankSet({
        type,
        weight: last?.weight ?? null,
        reps: last?.reps ?? null,
        durationSec: last?.durationSec ?? null,
        distanceM: last?.distanceM ?? null,
      });
      return { ...e, sets: [...e.sets, set] };
    }),
  });
}

export function insertSets(w: Workout, weId: string, sets: WorkoutSet[], atStart = true): Workout {
  return touch({
    ...w,
    exercises: w.exercises.map((e) => (e.id === weId ? { ...e, sets: atStart ? [...sets, ...e.sets] : [...e.sets, ...sets] } : e)),
  });
}

export function removeSet(w: Workout, weId: string, setId: string): Workout {
  return touch({
    ...w,
    exercises: w.exercises.map((e) => (e.id === weId ? { ...e, sets: e.sets.filter((s) => s.id !== setId) } : e)),
  });
}

/** Re-inserts a removed set at its original index in the exercise; no-op if the exercise is gone. */
export function restoreSet(w: Workout, weId: string, set: WorkoutSet, index: number): Workout {
  if (!w.exercises.some((e) => e.id === weId)) return w;
  return touch({
    ...w,
    exercises: w.exercises.map((e) => {
      if (e.id !== weId) return e;
      if (e.sets.some((s) => s.id === set.id)) return e;
      const sets = [...e.sets];
      sets.splice(Math.max(0, Math.min(index, sets.length)), 0, set);
      return { ...e, sets };
    }),
  });
}

export function updateSet(w: Workout, weId: string, setId: string, patch: Partial<Omit<WorkoutSet, 'id'>>): Workout {
  return touch({
    ...w,
    exercises: w.exercises.map((e) =>
      e.id === weId ? { ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) } : e,
    ),
  });
}

export function findSet(w: Workout, weId: string, setId: string): { we: WorkoutExercise; set: WorkoutSet; index: number } | null {
  const we = w.exercises.find((e) => e.id === weId);
  if (!we) return null;
  const index = we.sets.findIndex((s) => s.id === setId);
  const set = we.sets[index];
  return set ? { we, set, index } : null;
}

/** Links an exercise with the next one into a superset, or removes it from its superset. */
export function toggleSupersetWithNext(w: Workout, weId: string): Workout {
  const i = w.exercises.findIndex((e) => e.id === weId);
  const cur = w.exercises[i];
  const next = w.exercises[i + 1];
  if (!cur) return w;
  let exercises = [...w.exercises];
  if (cur.supersetId) {
    exercises[i] = { ...cur, supersetId: null };
  } else if (next) {
    const id = next.supersetId ?? uid();
    exercises[i] = { ...cur, supersetId: id };
    exercises[i + 1] = { ...next, supersetId: id };
  }
  exercises = cleanSupersets(exercises);
  return touch({ ...w, exercises });
}

/** A superset must contain at least two adjacent exercises; orphaned ids are cleared. */
export function cleanSupersets<T extends { supersetId: string | null }>(list: T[]): T[] {
  return list.map((e, i) => {
    if (!e.supersetId) return e;
    const prev = list[i - 1];
    const next = list[i + 1];
    const linked = prev?.supersetId === e.supersetId || next?.supersetId === e.supersetId;
    return linked ? e : { ...e, supersetId: null };
  });
}

/** The exercise that follows within the same superset (wrapping), used for smart scrolling. */
export function nextInSuperset(w: Workout, weId: string): WorkoutExercise | null {
  const i = w.exercises.findIndex((e) => e.id === weId);
  const cur = w.exercises[i];
  if (!cur?.supersetId) return null;
  const group = w.exercises.filter((e) => e.supersetId === cur.supersetId);
  const gi = group.findIndex((e) => e.id === weId);
  return group[(gi + 1) % group.length] ?? null;
}

export function isLastInSuperset(w: Workout, weId: string): boolean {
  const cur = w.exercises.find((e) => e.id === weId);
  if (!cur?.supersetId) return true;
  const group = w.exercises.filter((e) => e.supersetId === cur.supersetId);
  return group[group.length - 1]?.id === weId;
}

export function countIncomplete(w: Workout): number {
  return w.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.completed).length, 0);
}

export function countCompleted(w: Workout): number {
  return w.exercises.reduce((n, e) => n + e.sets.filter((s) => s.completed).length, 0);
}

/** Prepares a workout for saving: resolves incomplete sets and drops empty exercises. */
export function finalizeWorkout(w: Workout, incomplete: 'discard' | 'complete', endedAt = Date.now()): Workout {
  const exercises = w.exercises
    .map((e) => ({
      ...e,
      sets:
        incomplete === 'discard'
          ? e.sets.filter((s) => s.completed)
          : e.sets.map((s) => (s.completed ? s : { ...s, completed: true, completedAt: endedAt })),
    }))
    .filter((e) => e.sets.length > 0);
  return { ...w, exercises: cleanSupersets(exercises), endedAt: w.endedAt ?? endedAt, updatedAt: endedAt };
}

/** Copies a finished workout into a fresh session, keeping loads but clearing completion. */
export function duplicateWorkout(src: Workout, now = Date.now()): Workout {
  const supersetMap = new Map<string, string>();
  return {
    ...newWorkout(src.name, now),
    routineId: src.routineId,
    exercises: src.exercises.map((e) => ({
      ...e,
      id: uid(),
      supersetId: e.supersetId ? (supersetMap.get(e.supersetId) ?? supersetMap.set(e.supersetId, uid()).get(e.supersetId)!) : null,
      sets: e.sets.map((s) => ({ ...s, id: uid(), completed: false, completedAt: null })),
    })),
  };
}

/** Starts a workout from a routine. Routine targets win; otherwise previous values fill the load. */
export function workoutFromRoutine(r: Routine, previous: (exerciseId: string) => WorkoutSet[], now = Date.now()): Workout {
  const supersetMap = new Map<string, string>();
  return {
    ...newWorkout(r.name, now),
    routineId: r.id,
    exercises: r.exercises.map((re) => {
      const prev = previous(re.exerciseId);
      return {
        id: uid(),
        exerciseId: re.exerciseId,
        notes: re.notes,
        restSec: re.restSec,
        supersetId: re.supersetId ? (supersetMap.get(re.supersetId) ?? supersetMap.set(re.supersetId, uid()).get(re.supersetId)!) : null,
        sets: re.sets.map((rs, i) => {
          const p = prev[i];
          return blankSet({
            type: rs.type,
            weight: rs.weight ?? p?.weight ?? null,
            reps: rs.repsMax ?? rs.repsMin ?? p?.reps ?? null,
            durationSec: rs.durationSec ?? p?.durationSec ?? null,
            distanceM: rs.distanceM ?? p?.distanceM ?? null,
          });
        }),
      };
    }),
  };
}

export function routineFromWorkout(w: Workout, name?: string, now = Date.now()): Routine {
  return {
    id: uid(),
    name: name?.trim() || w.name,
    notes: w.notes,
    folderId: null,
    days: [],
    order: now,
    createdAt: now,
    updatedAt: now,
    exercises: w.exercises.map(
      (e): RoutineExercise => ({
        id: uid(),
        exerciseId: e.exerciseId,
        notes: e.notes,
        restSec: e.restSec,
        supersetId: e.supersetId,
        sets: e.sets.map((s) =>
          blankRoutineSet({ type: s.type, weight: s.weight, repsMin: s.reps, repsMax: null, durationSec: s.durationSec, distanceM: s.distanceM }),
        ),
      }),
    ),
  };
}

export function duplicateRoutine(r: Routine, now = Date.now()): Routine {
  return {
    ...r,
    id: uid(),
    name: `${r.name} (copy)`,
    days: [],
    order: now,
    createdAt: now,
    updatedAt: now,
    exercises: r.exercises.map((e) => ({ ...e, id: uid(), sets: e.sets.map((s) => ({ ...s, id: uid() })) })),
  };
}

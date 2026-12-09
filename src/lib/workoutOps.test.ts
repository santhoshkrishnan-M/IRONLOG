import { describe, expect, it } from 'vitest';
import {
  addExercises,
  addSet,
  blankSet,
  cleanSupersets,
  duplicateWorkout,
  finalizeWorkout,
  moveExercise,
  newWorkout,
  nextInSuperset,
  removeExercise,
  removeSet,
  restoreSet,
  routineFromWorkout,
  toggleSupersetWithNext,
  updateSet,
  workoutFromRoutine,
} from './workoutOps';

const ctx = { defaultRestSec: 90 };

describe('workout operations', () => {
  it('adds exercises with one empty set and the default rest timer', () => {
    const w = addExercises(newWorkout(), ['squat-barbell', 'bench-press-barbell'], ctx);
    expect(w.exercises).toHaveLength(2);
    expect(w.exercises[0]?.sets).toHaveLength(1);
    expect(w.exercises[0]?.restSec).toBe(90);
  });

  it('matches the previous set count when adding an exercise done before', () => {
    const w = addExercises(newWorkout(), ['squat-barbell'], { ...ctx, previous: () => [blankSet({ type: 'warmup' }), blankSet(), blankSet()] });
    expect(w.exercises[0]?.sets.map((s) => s.type)).toEqual(['warmup', 'normal', 'normal']);
  });

  it('carries the last set’s load into a new set', () => {
    let w = addExercises(newWorkout(), ['squat-barbell'], ctx);
    const we = w.exercises[0]!;
    w = updateSet(w, we.id, we.sets[0]!.id, { weight: 100, reps: 5 });
    w = addSet(w, we.id);
    expect(w.exercises[0]?.sets[1]).toMatchObject({ weight: 100, reps: 5, completed: false });
  });

  it('reorders exercises and ignores moves past the ends', () => {
    let w = addExercises(newWorkout(), ['a', 'b', 'c'], ctx);
    const [a, b] = w.exercises;
    w = moveExercise(w, a!.id, 1);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['b', 'a', 'c']);
    const same = moveExercise(w, b!.id, -1);
    expect(same.exercises.map((e) => e.exerciseId)).toEqual(['b', 'a', 'c']);
  });

  it('links supersets and clears orphans when an exercise is removed', () => {
    let w = addExercises(newWorkout(), ['a', 'b', 'c'], ctx);
    w = toggleSupersetWithNext(w, w.exercises[0]!.id);
    expect(w.exercises[0]?.supersetId).toBeTruthy();
    expect(w.exercises[0]?.supersetId).toBe(w.exercises[1]?.supersetId);
    expect(nextInSuperset(w, w.exercises[0]!.id)?.id).toBe(w.exercises[1]?.id);
    w = removeExercise(w, w.exercises[1]!.id);
    expect(w.exercises.every((e) => e.supersetId === null)).toBe(true);
    expect(cleanSupersets([{ supersetId: 'x' }])).toEqual([{ supersetId: null }]);
  });

  it('finishes by discarding or completing unfinished sets and dropping empty exercises', () => {
    let w = addExercises(newWorkout(), ['a', 'b'], ctx);
    const [a] = w.exercises;
    w = updateSet(w, a!.id, a!.sets[0]!.id, { weight: 50, reps: 5, completed: true });
    const discarded = finalizeWorkout(w, 'discard', w.startedAt + 1000);
    expect(discarded.exercises).toHaveLength(1);
    expect(discarded.endedAt).toBe(w.startedAt + 1000);
    const completed = finalizeWorkout(w, 'complete');
    expect(completed.exercises).toHaveLength(2);
    expect(completed.exercises.every((e) => e.sets.every((s) => s.completed))).toBe(true);
  });

  it('round-trips a workout into a routine and back', () => {
    let w = addExercises(newWorkout('Push'), ['bench-press-barbell'], ctx);
    const we = w.exercises[0]!;
    w = updateSet(w, we.id, we.sets[0]!.id, { weight: 80, reps: 8, completed: true });
    const r = routineFromWorkout(w);
    expect(r.name).toBe('Push');
    expect(r.exercises[0]?.sets[0]).toMatchObject({ weight: 80, repsMin: 8 });
    const started = workoutFromRoutine(r, () => []);
    expect(started.routineId).toBe(r.id);
    expect(started.exercises[0]?.sets[0]).toMatchObject({ weight: 80, reps: 8, completed: false });
  });

  it('fills missing routine targets from previous values', () => {
    let w = addExercises(newWorkout(), ['squat-barbell'], ctx);
    const r = routineFromWorkout(w);
    r.exercises[0]!.sets[0] = { ...r.exercises[0]!.sets[0]!, weight: null, repsMin: null };
    w = workoutFromRoutine(r, () => [blankSet({ weight: 120, reps: 3, completed: true })]);
    expect(w.exercises[0]?.sets[0]).toMatchObject({ weight: 120, reps: 3 });
  });

  it('duplicates a workout with fresh ids and nothing completed', () => {
    let w = addExercises(newWorkout('Legs'), ['squat-barbell'], ctx);
    w = updateSet(w, w.exercises[0]!.id, w.exercises[0]!.sets[0]!.id, { weight: 100, reps: 5, completed: true });
    const d = duplicateWorkout({ ...w, endedAt: w.startedAt + 1 });
    expect(d.id).not.toBe(w.id);
    expect(d.endedAt).toBeNull();
    expect(d.exercises[0]?.sets[0]).toMatchObject({ weight: 100, reps: 5, completed: false });
    expect(d.exercises[0]?.sets[0]?.id).not.toBe(w.exercises[0]?.sets[0]?.id);
  });

  it('restores a deleted set at its original index and is a no-op if the exercise was removed', () => {
    let w = addExercises(newWorkout(), ['squat-barbell'], ctx);
    const weId = w.exercises[0]!.id;
    w = addSet(w, weId);
    w = addSet(w, weId);
    const s1 = w.exercises[0]!.sets[0]!;
    const s2 = w.exercises[0]!.sets[1]!;
    const s3 = w.exercises[0]!.sets[2]!;
    w = updateSet(w, weId, s2.id, { weight: 115, reps: 6, completed: true, completedAt: 12345 });
    const removedSet = w.exercises[0]!.sets[1]!;

    const afterDelete = removeSet(w, weId, s2.id);
    expect(afterDelete.exercises[0]?.sets.map((s) => s.id)).toEqual([s1.id, s3.id]);

    const restored = restoreSet(afterDelete, weId, removedSet, 1);
    expect(restored.exercises[0]?.sets.map((s) => s.id)).toEqual([s1.id, s2.id, s3.id]);
    expect(restored.exercises[0]?.sets[1]).toEqual(removedSet);

    const withoutExercise = removeExercise(afterDelete, weId);
    expect(restoreSet(withoutExercise, weId, removedSet, 1)).toBe(withoutExercise);
  });
});

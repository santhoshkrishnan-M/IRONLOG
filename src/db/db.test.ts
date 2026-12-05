import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IronlogDB, ensureSeed, SCHEMA_VERSION } from './db';
import { applyBackup, createBackup, importWorkoutsCsv, parseBackup, workoutsToCsv, bodyToCsv } from './backup';
import { deleteCustomExercise, saveBodyEntry, saveCustomExercise, saveWorkout, updateSettings, exerciseUsage, saveRoutine } from './repo';
import { addExercises, blankSet, newWorkout, updateSet, routineFromWorkout } from '@/lib/workoutOps';
import { builtInExercises } from './seed/exercises';

let n = 0;
let database: IronlogDB;

beforeEach(async () => {
  database = new IronlogDB(`test-${++n}`);
  await database.open();
});
afterEach(async () => {
  await database.delete();
});

async function finishedWorkout(weight = 100, reps = 5) {
  let w = addExercises(newWorkout('Legs'), ['squat-barbell'], { defaultRestSec: 90 });
  const we = w.exercises[0]!;
  w = updateSet(w, we.id, we.sets[0]!.id, { weight, reps, completed: true, completedAt: Date.now() });
  return saveWorkout({ ...w, endedAt: w.startedAt + 60_000 }, database);
}

describe('database', () => {
  it('seeds built-in exercises and default settings on first open', async () => {
    expect(await database.exercises.count()).toBe(builtInExercises().length);
    expect((await database.settings.get('app'))?.unit).toBe('kg');
  });

  it('migrates a v1 database by backfilling workout summaries', async () => {
    const name = `legacy-${++n}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      exercises: 'id, name, isCustom, equipment, category, *primaryMuscles',
      workouts: 'id, startedAt, routineId',
      routines: 'id, order, folderId', folders: 'id, order', bodyEntries: 'id, date', photos: 'id, date',
      settings: 'id', active: 'id', meta: 'key',
    });
    await v1.open();
    await v1.table('exercises').bulkAdd(builtInExercises());
    const legacy = {
      id: 'w1', name: 'Old', notes: '', startedAt: 1000, endedAt: 61_000, routineId: null, createdAt: 1000, updatedAt: 1000,
      exercises: [{ id: 'e1', exerciseId: 'squat-barbell', notes: '', restSec: null, supersetId: null, sets: [blankSet({ weight: 100, reps: 5, completed: true })] }],
    };
    await v1.table('workouts').add(legacy);
    v1.close();

    const upgraded = new IronlogDB(name);
    await upgraded.open();
    expect(upgraded.verno).toBe(SCHEMA_VERSION);
    const w = await upgraded.workouts.get('w1');
    expect(w?.summary).toMatchObject({ volumeKg: 500, sets: 1, durationSec: 60 });
    await upgraded.delete();
  });

  it('ensureSeed restores missing built-ins without touching user notes', async () => {
    await database.exercises.update('squat-barbell', { pinnedNote: 'Belt on' });
    await database.exercises.delete('deadlift-barbell');
    await database.meta.put({ key: 'seedVersion', value: 0 });
    await ensureSeed(database);
    expect(await database.exercises.get('deadlift-barbell')).toBeTruthy();
    expect((await database.exercises.get('squat-barbell'))?.pinnedNote).toBe('Belt on');
  });

  it('validates and saves custom exercises, rejecting duplicates and bad input', async () => {
    const base = { name: 'Zercher Squat', type: 'weight_reps' as const, category: 'strength' as const, equipment: 'barbell' as const, primaryMuscles: ['quads' as const], secondaryMuscles: ['quads' as const, 'glutes' as const], instructions: [' Hold the bar in your elbows. ', ''], pinnedNote: '' };
    const ex = await saveCustomExercise(base, undefined, database);
    expect(ex.isCustom).toBe(true);
    expect(ex.secondaryMuscles).toEqual(['glutes']);
    expect(ex.instructions).toEqual(['Hold the bar in your elbows.']);
    await expect(saveCustomExercise(base, undefined, database)).rejects.toThrow(/already exists/);
    await expect(saveCustomExercise({ ...base, name: '  ' }, undefined, database)).rejects.toThrow(/required/);
    await expect(saveCustomExercise({ ...base, name: 'X', primaryMuscles: [] }, undefined, database)).rejects.toThrow(/primary muscle/);
    await expect(saveCustomExercise(base, 'squat-barbell', database)).rejects.toThrow(/Built-in/);
  });

  it('deletes unused custom exercises and archives ones with history', async () => {
    const mk = (name: string) => saveCustomExercise({ name, type: 'weight_reps', category: 'strength', equipment: 'other', primaryMuscles: ['chest'], secondaryMuscles: [], instructions: [], pinnedNote: '' }, undefined, database);
    const unused = await mk('Unused');
    expect(await deleteCustomExercise(unused.id, database)).toBe('deleted');
    const used = await mk('Used');
    let w = addExercises(newWorkout(), [used.id], { defaultRestSec: 0 });
    w = updateSet(w, w.exercises[0]!.id, w.exercises[0]!.sets[0]!.id, { weight: 10, reps: 10, completed: true });
    await saveWorkout({ ...w, endedAt: w.startedAt + 1 }, database);
    await saveRoutine(routineFromWorkout(w), database);
    expect(await exerciseUsage(used.id, database)).toEqual({ workouts: 1, routines: 1 });
    expect(await deleteCustomExercise(used.id, database)).toBe('archived');
    expect((await database.exercises.get(used.id))?.archived).toBe(true);
    expect((await exerciseUsage(used.id, database)).routines).toBe(0);
  });

  it('recomputes summaries when the warm-up setting changes', async () => {
    let w = addExercises(newWorkout(), ['squat-barbell'], { defaultRestSec: 0 });
    const we = w.exercises[0]!;
    w = updateSet(w, we.id, we.sets[0]!.id, { weight: 60, reps: 5, completed: true, type: 'warmup' });
    const saved = await saveWorkout({ ...w, endedAt: w.startedAt + 1 }, database);
    expect(saved.summary.sets).toBe(0);
    await updateSettings({ countWarmups: true }, database);
    expect((await database.workouts.get(saved.id))?.summary.sets).toBe(1);
  });

  it('rejects invalid workouts and settings', async () => {
    const w = await finishedWorkout();
    await expect(saveWorkout({ ...w, endedAt: w.startedAt - 1 }, database)).rejects.toThrow(/end time/);
    await expect(updateSettings({ defaultRestSec: -5 }, database)).rejects.toThrow();
  });
});

describe('backup and restore', () => {
  it('round-trips a full JSON backup into an empty database', async () => {
    await finishedWorkout(120, 3);
    await saveBodyEntry({ id: 'b1', date: '2026-01-01', weightKg: 80, bodyFatPct: null, measurements: { waist: 82 }, note: '<img src=x onerror=alert(1)>', createdAt: 1, updatedAt: 1 }, database);
    await database.exercises.update('squat-barbell', { pinnedNote: 'High bar' });
    await updateSettings({ unit: 'lb', displayName: 'Sam' }, database);
    const file = await createBackup({ includePhotos: false }, database);
    const json = JSON.stringify(file);

    const target = new IronlogDB(`restore-${++n}`);
    await target.open();
    const report = await applyBackup(parseBackup(json), 'replace', target);
    expect(report).toMatchObject({ workouts: 1, bodyEntries: 1, settings: true, placeholders: 0 });
    expect((await target.settings.get('app'))?.unit).toBe('lb');
    expect((await target.exercises.get('squat-barbell'))?.pinnedNote).toBe('High bar');
    // Text is stored verbatim; React escapes it on render.
    expect((await target.bodyEntries.get('b1'))?.note).toBe('<img src=x onerror=alert(1)>');
    expect((await target.workouts.toArray())[0]?.summary.volumeKg).toBe(360);
    await target.delete();
  });

  it('merges without removing existing data', async () => {
    const a = await finishedWorkout();
    const file = await createBackup({ includePhotos: false }, database);
    await database.workouts.clear();
    const other = await finishedWorkout(50, 5);
    await applyBackup(parseBackup(JSON.stringify(file)), 'merge', database);
    const ids = (await database.workouts.toArray()).map((w) => w.id).sort();
    expect(ids).toEqual([a.id, other.id].sort());
  });

  it('rejects corrupted, foreign and newer backups with a clear message', () => {
    expect(() => parseBackup('{not json')).toThrow(/valid JSON/);
    expect(() => parseBackup(JSON.stringify({ hello: 'world' }))).toThrow(/isn’t an IRONLOG backup/);
    expect(() => parseBackup(JSON.stringify({ format: 'ironlog-backup', schemaVersion: 99, data: {} }))).toThrow(/newer version/);
    const bad = { format: 'ironlog-backup', schemaVersion: 2, data: { workouts: [{ id: 'x', name: 'Bad', startedAt: 'yesterday' }] } };
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/Workout #1/);
    const proto = '{"format":"ironlog-backup","schemaVersion":2,"data":{"__proto__":{"polluted":true}}}';
    parseBackup(proto);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('accepts a schema-1 backup without cached summaries and recomputes them', async () => {
    const w = await finishedWorkout(100, 5);
    const legacy = { format: 'ironlog-backup', schemaVersion: 1, data: { workouts: [{ ...w, summary: undefined }] } };
    await database.workouts.clear();
    const report = await applyBackup(parseBackup(JSON.stringify(legacy)), 'merge', database);
    expect(report.workouts).toBe(1);
    expect((await database.workouts.get(w.id))?.summary.volumeKg).toBe(500);
  });

  it('creates placeholders for exercises missing from a backup', async () => {
    const w = await finishedWorkout();
    const file = { format: 'ironlog-backup', schemaVersion: 2, data: { workouts: [{ ...w, exercises: [{ ...w.exercises[0]!, exerciseId: 'custom-gone' }] }] } };
    const report = await applyBackup(parseBackup(JSON.stringify(file)), 'merge', database);
    expect(report.placeholders).toBe(1);
    expect((await database.exercises.get('custom-gone'))?.archived).toBe(true);
  });

  it('exports workouts to CSV and re-imports them idempotently', async () => {
    const w = await finishedWorkout(100, 5);
    await database.workouts.update(w.id, { name: '=cmd|calc' });
    const csv = await workoutsToCsv(database);
    expect(csv).toContain("'=cmd|calc");
    await database.workouts.clear();
    const r1 = await importWorkoutsCsv(csv, database);
    expect(r1).toEqual({ workouts: 1, sets: 1, newExercises: 0 });
    const back = await database.workouts.get(w.id);
    expect(back?.name).toBe('=cmd|calc');
    expect(back?.summary.volumeKg).toBe(500);
    await importWorkoutsCsv(csv, database);
    expect(await database.workouts.count()).toBe(1);
  });

  it('imports CSV with unknown exercises and rejects bad numbers', async () => {
    const csv = 'workout_name,start_time,exercise,weight_kg,reps\nDay 1,2026-03-01T10:00:00Z,Log Press,90,5\n';
    expect(await importWorkoutsCsv(csv, database)).toMatchObject({ workouts: 1, newExercises: 1 });
    await expect(importWorkoutsCsv('workout_name,start_time,exercise,reps\nA,2026-03-01,Squat,five\n', database)).rejects.toThrow(/Row 2/);
    await expect(importWorkoutsCsv('foo,bar\n1,2\n', database)).rejects.toThrow(/missing/);
  });

  it('exports body entries to CSV', async () => {
    await saveBodyEntry({ id: 'b1', date: '2026-01-01', weightKg: 80.5, bodyFatPct: 15, measurements: { waist: 82 }, note: '', createdAt: 1, updatedAt: 1 }, database);
    const csv = await bodyToCsv(database);
    expect(csv.split('\r\n')[1]).toContain('2026-01-01,80.5,15');
    await expect(saveBodyEntry({ id: 'b2', date: '2026-01-02', weightKg: null, bodyFatPct: null, measurements: {}, note: '', createdAt: 1, updatedAt: 1 }, database)).rejects.toThrow(/at least one/);
  });
});

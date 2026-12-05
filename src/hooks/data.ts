import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, defaultSettings } from '@/db/db';
import type { Exercise, Settings, Workout } from '@/db/types';
import { computePrTimeline, type ExerciseMap } from '@/lib/calc';

const FALLBACK_SETTINGS = defaultSettings(0);

export function useSettings(): Settings {
  return useLiveQuery(() => db.settings.get('app'), []) ?? FALLBACK_SETTINGS;
}

export function useSettingsLoaded(): Settings | undefined {
  return useLiveQuery(() => db.settings.get('app'), []);
}

export function useExercises(): Exercise[] | undefined {
  return useLiveQuery(() => db.exercises.orderBy('name').toArray(), []);
}

export function useExerciseMap(): ExerciseMap {
  const list = useExercises();
  return useMemo(() => new Map((list ?? []).map((e) => [e.id, e])), [list]);
}

/** Finished workouts, newest first. */
export function useWorkouts(): Workout[] | undefined {
  return useLiveQuery(async () => (await db.workouts.orderBy('startedAt').reverse().toArray()).filter((w) => w.endedAt != null), []);
}

export function useWorkout(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await db.workouts.get(id)) ?? null) : null), [id]);
}

export function useRoutines() {
  return useLiveQuery(() => db.routines.orderBy('order').toArray(), []);
}

export function useFolders() {
  return useLiveQuery(() => db.folders.orderBy('order').toArray(), []);
}

export function useBodyEntries() {
  return useLiveQuery(() => db.bodyEntries.orderBy('date').toArray(), []);
}

export function usePhotos() {
  return useLiveQuery(() => db.photos.orderBy('date').reverse().toArray(), []);
}

export function usePrTimeline(workouts: Workout[] | undefined, exMap: ExerciseMap) {
  return useMemo(() => computePrTimeline(workouts ?? [], exMap), [workouts, exMap]);
}

export function exerciseName(exMap: ExerciseMap, id: string): string {
  return exMap.get(id)?.name ?? 'Unknown exercise';
}

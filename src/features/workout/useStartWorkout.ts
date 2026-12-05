import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '@/db/db';
import type { Routine, Workout } from '@/db/types';
import { getSettings } from '@/db/repo';
import { previousSets } from '@/lib/calc';
import { duplicateWorkout, newWorkout, workoutFromRoutine } from '@/lib/workoutOps';
import { useActiveWorkout } from '@/stores/activeWorkout';
import { confirm, toast } from '@/stores/ui';
import { acquireWakeLock, unlockAudio } from '@/lib/alerts';

/** Starts a workout, asking before replacing one already in progress. */
export function useStartWorkout() {
  const navigate = useNavigate();
  const start = useActiveWorkout((s) => s.start);

  const begin = useCallback(
    async (build: () => Promise<Workout> | Workout) => {
      unlockAudio();
      const current = useActiveWorkout.getState().session;
      if (current) {
        const ok = await confirm({
          title: 'Workout in progress',
          body: `“${current.workout.name}” hasn’t been finished. Starting a new workout discards it.`,
          confirmLabel: 'Discard and start',
          cancelLabel: 'Keep current',
          danger: true,
        });
        if (!ok) {
          navigate('/workout');
          return;
        }
      }
      try {
        const w = await build();
        await start(w);
        const settings = await getSettings();
        if (settings.keepAwake) void acquireWakeLock();
        navigate('/workout');
      } catch (e) {
        toast.error(e, 'start workout');
      }
    },
    [navigate, start],
  );

  const startEmpty = useCallback(() => begin(() => newWorkout()), [begin]);

  const startFromRoutine = useCallback(
    (r: Routine) =>
      begin(async () => {
        const [history, settings] = await Promise.all([db.workouts.orderBy('startedAt').reverse().toArray(), getSettings()]);
        return workoutFromRoutine(r, (exerciseId) => previousSets(history, exerciseId, { routineId: r.id, mode: settings.previousValues }));
      }),
    [begin],
  );

  const repeatWorkout = useCallback((w: Workout) => begin(() => duplicateWorkout(w)), [begin]);

  return { startEmpty, startFromRoutine, repeatWorkout };
}

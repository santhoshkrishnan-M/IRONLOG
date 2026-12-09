import { useCallback, useMemo, useState } from 'react';
import { Plus, Dumbbell } from 'lucide-react';
import type { Workout, WorkoutExercise, WorkoutSet } from '@/db/types';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/Feedback';
import { ExercisePicker } from '@/components/ExercisePicker';
import { useExerciseMap, useSettings, useWorkouts } from '@/hooks/data';
import { computePrTimeline, livePrKinds, previousSets, warmupSets, isPrEligible } from '@/lib/calc';
import {
  addExercises,
  addSet,
  blankSet,
  findSet,
  insertSets,
  moveExercise,
  removeExercise,
  removeSet,
  replaceExercise,
  restoreSet,
  toggleSupersetWithNext,
  updateExercise,
  updateSet,
} from '@/lib/workoutOps';
import { ExerciseBlock } from './ExerciseBlock';
import { confirm, toast } from '@/stores/ui';
import { fieldsFor } from '@/lib/labels';

export interface CompletionEvent {
  we: WorkoutExercise;
  set: WorkoutSet;
  workout: Workout;
  prKinds: string[];
}

interface Props {
  workout: Workout;
  update: (fn: (w: Workout) => Workout) => void;
  live: boolean;
  onSetCompleted?: (e: CompletionEvent) => void;
}

export function WorkoutEditor({ workout, update, live, onSetCompleted }: Props) {
  const settings = useSettings();
  const exMap = useExerciseMap();
  const allWorkouts = useWorkouts();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);

  // History excluding this workout, newest first.
  const history = useMemo(() => (allWorkouts ?? []).filter((w) => w.id !== workout.id), [allWorkouts, workout.id]);
  const bests = useMemo(() => computePrTimeline(history, exMap).bests, [history, exMap]);

  const previousFor = useCallback(
    (exerciseId: string) => previousSets(history, exerciseId, { routineId: workout.routineId, mode: settings.previousValues }),
    [history, workout.routineId, settings.previousValues],
  );

  // Sets that are personal records relative to history and earlier sets in this session.
  const prSetIds = useMemo(() => {
    const ids = new Set<string>();
    for (const we of workout.exercises) {
      const ex = exMap.get(we.exerciseId);
      if (!ex) continue;
      const earlier: WorkoutSet[] = [];
      for (const s of we.sets) {
        if (s.completed && livePrKinds(s, ex.type, bests.get(we.exerciseId), earlier).length) ids.add(s.id);
        if (isPrEligible(s)) earlier.push(s);
      }
    }
    return ids;
  }, [workout.exercises, exMap, bests]);

  const supersetLabels = useMemo(() => {
    const map = new Map<string, string>();
    let letter = 0;
    for (const e of workout.exercises) if (e.supersetId && !map.has(e.supersetId)) map.set(e.supersetId, `Superset ${String.fromCharCode(65 + letter++)}`);
    return map;
  }, [workout.exercises]);

  const onSetChange = useCallback((weId: string, setId: string, patch: Partial<WorkoutSet>) => update((w) => updateSet(w, weId, setId, patch)), [update]);

  const onToggle = useCallback(
    (weId: string, setId: string) => {
      const we = workout.exercises.find((e) => e.id === weId);
      const set = we?.sets.find((s) => s.id === setId);
      if (!we || !set) return;
      if (set.completed) {
        update((w) => updateSet(w, weId, setId, { completed: false, completedAt: null }));
        return;
      }
      const ex = exMap.get(we.exerciseId);
      const type = ex?.type ?? 'weight_reps';
      const idx = we.sets.findIndex((s) => s.id === setId);
      const prev = previousFor(we.exerciseId)[idx];
      // An empty field takes the greyed-out previous value, like tapping the placeholder.
      const filled: WorkoutSet = {
        ...set,
        weight: set.weight ?? prev?.weight ?? null,
        reps: set.reps ?? prev?.reps ?? null,
        durationSec: set.durationSec ?? prev?.durationSec ?? null,
        distanceM: set.distanceM ?? prev?.distanceM ?? null,
      };
      const f = fieldsFor(type);
      const missing =
        (f.includes('reps') && !filled.reps) ||
        (f.includes('duration') && !filled.durationSec && !f.includes('distance')) ||
        (f.includes('distance') && !filled.distanceM && !filled.durationSec);
      if (missing) {
        toast.info(f.includes('reps') ? 'Enter reps before completing the set.' : 'Enter a time or distance before completing the set.');
        return;
      }
      const done: WorkoutSet = { ...filled, completed: true, completedAt: Date.now() };
      const earlier = we.sets.slice(0, idx).filter(isPrEligible);
      const prKinds = live ? livePrKinds(done, type, bests.get(we.exerciseId), earlier) : [];
      let next: Workout | null = null;
      update((w) => {
        next = updateSet(w, weId, setId, done);
        return next;
      });
      if (next) onSetCompleted?.({ we, set: done, workout: next, prKinds });
    },
    [workout.exercises, exMap, previousFor, bests, live, update, onSetCompleted],
  );

  const onRemoveSet = useCallback(
    (weId: string, setId: string) => {
      const found = findSet(workout, weId, setId);
      if (!found) return;
      const { set, index } = found;
      setOpenSwipeId((cur) => (cur === setId ? null : cur));
      update((w) => removeSet(w, weId, setId));
      toast.success('Set deleted.', {
        label: 'Undo',
        run: () => update((w) => restoreSet(w, weId, set, index)),
      });
    },
    [workout, update],
  );
  const onAddSet = useCallback((weId: string) => update((w) => addSet(w, weId)), [update]);
  const onPatch = useCallback((weId: string, patch: Partial<WorkoutExercise>) => update((w) => updateExercise(w, weId, patch)), [update]);
  const onMove = useCallback((weId: string, d: -1 | 1) => update((w) => moveExercise(w, weId, d)), [update]);
  const onSuperset = useCallback((weId: string) => update((w) => toggleSupersetWithNext(w, weId)), [update]);

  const onRemove = useCallback(
    async (weId: string) => {
      const we = workout.exercises.find((e) => e.id === weId);
      const doneSets = we?.sets.filter((s) => s.completed).length ?? 0;
      if (doneSets > 0) {
        const ok = await confirm({ title: 'Remove exercise?', body: `This removes ${doneSets} completed set${doneSets > 1 ? 's' : ''} from the workout.`, confirmLabel: 'Remove', danger: true });
        if (!ok) return;
      }
      update((w) => removeExercise(w, weId));
    },
    [workout.exercises, update],
  );

  const onWarmup = useCallback(
    (weId: string) => {
      const we = workout.exercises.find((e) => e.id === weId);
      const working = we?.sets.find((s) => s.type !== 'warmup' && s.weight)?.weight ?? previousFor(we?.exerciseId ?? '').find((s) => s.type !== 'warmup')?.weight;
      if (!we || !working) {
        toast.info('Enter the weight of your first working set, then add warm-ups.');
        return;
      }
      const inc = settings.unit === 'kg' ? 2.5 : 2.26796;
      const ramp = warmupSets(working, settings.warmupScheme, settings.barWeightKg, inc);
      if (!ramp.length) {
        toast.info('That weight is too light for warm-up sets.');
        return;
      }
      update((w) => insertSets(w, weId, ramp.map((r) => blankSet({ type: 'warmup', weight: r.weight, reps: r.reps }))));
      toast.success(`Added ${ramp.length} warm-up set${ramp.length > 1 ? 's' : ''}.`);
    },
    [workout.exercises, previousFor, settings, update],
  );

  return (
    <div className="space-y-3">
      {workout.exercises.length === 0 && (
        <EmptyState icon={<Dumbbell />} title="No exercises yet" body="Add the exercises you’re doing. You can reorder them later." />
      )}
      {workout.exercises.map((we, i) => (
        <ExerciseBlock
          key={we.id}
          we={we}
          index={i}
          total={workout.exercises.length}
          exercise={exMap.get(we.exerciseId)}
          settings={settings}
          previous={previousFor(we.exerciseId)}
          prSetIds={prSetIds}
          supersetLabel={we.supersetId ? (supersetLabels.get(we.supersetId) ?? null) : null}
          live={live}
          openSwipeId={openSwipeId}
          onSetChange={onSetChange}
          onToggle={onToggle}
          onRemoveSet={onRemoveSet}
          onSwipeOpen={setOpenSwipeId}
          onAddSet={onAddSet}
          onPatch={onPatch}
          onMove={onMove}
          onRemove={onRemove}
          onReplace={setReplacing}
          onSuperset={onSuperset}
          onWarmup={onWarmup}
        />
      ))}
      <Button variant="outline" size="lg" block icon={<Plus size={20} />} onClick={() => setPickerOpen(true)}>
        Add exercise
      </Button>

      <ExercisePicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(ids) =>
          update((w) =>
            addExercises(w, ids, {
              defaultRestSec: settings.defaultRestSec,
              previous: previousFor,
              exercise: (id) => exMap.get(id),
            }),
          )
        }
      />
      <ExercisePicker
        open={!!replacing}
        multi={false}
        title="Replace exercise"
        onClose={() => setReplacing(null)}
        onPick={([id]) => {
          if (replacing && id) update((w) => replaceExercise(w, replacing, id));
        }}
      />
    </div>
  );
}

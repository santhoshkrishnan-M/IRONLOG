import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Dumbbell, StickyNote, Trash2, AlertTriangle } from 'lucide-react';
import { useActiveWorkout } from '@/stores/activeWorkout';
import { useExerciseMap, useSettings } from '@/hooks/data';
import { Button, IconButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/Feedback';
import { TextArea } from '@/components/ui/Form';
import { WorkoutEditor, type CompletionEvent } from './WorkoutEditor';
import { RestTimerBar } from './RestTimer';
import { useStartWorkout } from './useStartWorkout';
import { computeSummary, RECORD_LABEL, type RecordKind } from '@/lib/calc';
import { countCompleted, countIncomplete, isLastInSuperset, nextInSuperset } from '@/lib/workoutOps';
import { formatClock, formatVolume } from '@/lib/units';
import { beep, acquireWakeLock } from '@/lib/alerts';
import { confirm, toast } from '@/stores/ui';
import type { Workout } from '@/db/types';

function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="num">{formatClock((now - startedAt) / 1000)}</span>;
}

export default function ActiveWorkout() {
  const session = useActiveWorkout((s) => s.session);
  const saveError = useActiveWorkout((s) => s.saveError);
  const { update, startRest, discard, finish } = useActiveWorkout.getState();
  const settings = useSettings();
  const exMap = useExerciseMap();
  const navigate = useNavigate();
  const { startEmpty } = useStartWorkout();
  const [showNotes, setShowNotes] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    document.title = 'Workout | IRONLOG';
  }, []);

  // Re-acquire the screen wake lock when returning to the app (browsers drop it when hidden).
  useEffect(() => {
    if (!session || !settings.keepAwake) return;
    void acquireWakeLock();
    const onVis = () => document.visibilityState === 'visible' && void acquireWakeLock();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [session, settings.keepAwake]);

  const onSetCompleted = useCallback(
    ({ we, set, workout, prKinds }: CompletionEvent) => {
      if (prKinds.length && settings.prAlerts) {
        const ex = exMap.get(we.exerciseId);
        toast.pr(`New PR on ${ex?.name ?? 'exercise'}: ${prKinds.map((k, i) => { const l = RECORD_LABEL[k as RecordKind]; return i === 0 ? l.charAt(0).toLowerCase() + l.slice(1) : l.replace(/^Best /, 'best ').replace(/^Heaviest /, 'heaviest ').replace(/^Most /, 'most ').replace(/^Longest /, 'longest '); }).join(', ')}`);
        if (settings.restSound) beep(settings.timerVolume, [660, 880, 1100, 1320]);
      }
      // In a superset, move on to the next exercise instead of resting.
      if (we.supersetId && !isLastInSuperset(workout, we.id)) {
        const next = nextInSuperset(workout, we.id);
        if (next) document.querySelector(`[data-exercise-block="${next.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      const sets = workout.exercises.find((e) => e.id === we.id)?.sets ?? [];
      const i = sets.findIndex((s) => s.id === set.id);
      const nextSet = sets[i + 1];
      // Drop sets are done back to back, so no rest before one.
      if (nextSet?.type === 'drop') return;
      const restExercise = we.supersetId ? workout.exercises.find((e) => e.supersetId === we.supersetId && e.restSec) : we;
      const rest = restExercise?.restSec ?? we.restSec;
      if (rest) startRest(we.id, rest);
    },
    [exMap, settings, startRest],
  );

  if (!session) {
    return (
      <div className="mx-auto max-w-3xl px-4 pt-10">
        <EmptyState
          icon={<Dumbbell />}
          title="No workout in progress"
          body="Start an empty workout or pick one of your routines."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => void startEmpty()}>
                Start empty workout
              </Button>
              <Button onClick={() => navigate('/train')}>Choose a routine</Button>
            </div>
          }
        />
      </div>
    );
  }

  const w = session.workout;
  const live = computeSummary(w, exMap, settings.countWarmups);
  const incomplete = countIncomplete(w);
  const completed = countCompleted(w);

  const doFinish = async (mode: 'discard' | 'complete') => {
    setSaving(true);
    try {
      const saved = await finish(mode);
      setFinishing(false);
      navigate(`/workout/summary/${saved.id}`, { replace: true });
    } catch (e) {
      toast.error(e, 'finish workout');
    } finally {
      setSaving(false);
    }
  };

  const onFinish = async () => {
    if (completed === 0) {
      const ok = await confirm({
        title: 'Nothing to save yet',
        body: 'Complete at least one set by tapping its check mark. Do you want to discard this workout instead?',
        confirmLabel: 'Discard workout',
        cancelLabel: 'Keep going',
        danger: true,
      });
      if (ok) {
        await discard();
        navigate('/', { replace: true });
      }
      return;
    }
    if (incomplete > 0) setFinishing(true);
    else void doFinish('discard');
  };

  const onDiscard = async () => {
    const ok = await confirm({ title: 'Discard workout?', body: 'Everything logged in this session will be deleted.', confirmLabel: 'Discard', danger: true });
    if (!ok) return;
    await discard();
    toast.info('Workout discarded.');
    navigate('/', { replace: true });
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-3 sm:px-6 pb-40">
      <header className="sticky top-0 z-20 -mx-3 sm:-mx-6 flex h-16 items-center gap-2 border-b border-line bg-bg/95 px-2 sm:px-4 backdrop-blur safe-top box-content">
        <IconButton label="Minimise workout" onClick={() => navigate(-1)}>
          <ChevronDown size={24} />
        </IconButton>
        <div className="flex-1 text-center">
          <p className="text-[12px] text-muted">Duration</p>
          <p className="text-2xl font-bold leading-none" aria-label="Elapsed time">
            <Elapsed startedAt={w.startedAt} />
          </p>
        </div>
        <Button variant="primary" onClick={() => void onFinish()} disabled={saving}>
          Finish
        </Button>
      </header>

      {saveError && (
        <p role="alert" className="mt-3 flex items-center gap-2 rounded bg-danger/15 px-3 py-2 text-sm text-danger">
          <AlertTriangle size={16} /> {saveError}
        </p>
      )}

      <div className="pt-4 pb-3">
        <h1 className="sr-only">Workout in progress</h1>
        <label htmlFor="workout-name" className="sr-only">
          Workout name
        </label>
        <input
          id="workout-name"
          className="w-full bg-transparent font-display text-[30px] font-semibold leading-tight outline-none focus:underline decoration-accent underline-offset-4"
          value={w.name}
          maxLength={120}
          onChange={(e) => update((x: Workout) => ({ ...x, name: e.target.value }))}
          onBlur={(e) => !e.target.value.trim() && update((x: Workout) => ({ ...x, name: 'Workout' }))}
        />
        <dl className="mt-2 flex gap-6 text-sm">
          <div>
            <dt className="text-muted">Volume</dt>
            <dd className="num text-xl font-semibold">{formatVolume(live.volumeKg, settings.unit)}</dd>
          </div>
          <div>
            <dt className="text-muted">Sets</dt>
            <dd className="num text-xl font-semibold" data-testid="live-sets">
              {live.sets}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Exercises</dt>
            <dd className="num text-xl font-semibold">{w.exercises.length}</dd>
          </div>
        </dl>
        {showNotes || w.notes ? (
          <TextArea
            className="mt-3"
            aria-label="Workout notes"
            placeholder="How did it go?"
            value={w.notes}
            maxLength={5000}
            onChange={(e) => update((x: Workout) => ({ ...x, notes: e.target.value }))}
          />
        ) : (
          <button type="button" className="mt-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink" onClick={() => setShowNotes(true)}>
            <StickyNote size={15} /> Add workout note
          </button>
        )}
      </div>

      <WorkoutEditor workout={w} update={update} live onSetCompleted={onSetCompleted} />

      <Button variant="danger" block className="mt-6" icon={<Trash2 size={18} />} onClick={() => void onDiscard()}>
        Discard workout
      </Button>

      <RestTimerBar />

      <Dialog
        open={finishing}
        onClose={() => setFinishing(false)}
        title="Unfinished sets"
        variant="center"
        size="sm"
        footer={
          <div className="flex w-full flex-col gap-2">
            <Button variant="primary" block disabled={saving} onClick={() => void doFinish('discard')}>
              Discard unfinished sets
            </Button>
            <Button block disabled={saving} onClick={() => void doFinish('complete')}>
              Mark them complete
            </Button>
            <Button variant="ghost" block onClick={() => setFinishing(false)}>
              Keep going
            </Button>
          </div>
        }
      >
        <p className="text-muted">
          {incomplete} set{incomplete > 1 ? 's are' : ' is'} not checked off. Unchecked sets aren’t counted unless you mark them complete.
        </p>
      </Dialog>
    </div>
  );
}

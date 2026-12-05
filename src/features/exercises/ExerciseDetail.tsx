import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MoreVertical, Pencil, Trash2, Trophy, Undo2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Page } from '@/components/layout/Page';
import { IconButton, Button } from '@/components/ui/Button';
import { Menu } from '@/components/ui/Menu';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Segmented, TextArea } from '@/components/ui/Form';
import { MuscleMap } from '@/components/MuscleMap';
import { ChartCard, TrendLine } from '@/components/charts/Charts';
import { db } from '@/db/db';
import { deleteCustomExercise, restoreExercise, setPinnedNote } from '@/db/repo';
import { useExerciseMap, usePrTimeline, useSettings, useWorkouts } from '@/hooks/data';
import { RECORD_LABEL, exerciseHistory, recordKindsFor, repMaxes, type ExerciseSession, type RecordKind } from '@/lib/calc';
import { CATEGORY_LABEL, EQUIPMENT_LABEL, EXERCISE_TYPE_LABEL, MUSCLE_LABEL } from '@/lib/labels';
import { formatDate, relativeDay } from '@/lib/dates';
import { formatClock, formatDistance, formatNumber, formatVolume, formatWeight, toDisplayWeight } from '@/lib/units';
import { bestSetText } from '@/lib/share';
import { confirm, toast } from '@/stores/ui';

type Metric = 'e1rm' | 'weight' | 'volume' | 'reps' | 'duration' | 'distance';
type Range = '90' | '365' | 'all';

export default function ExerciseDetail() {
  const { id = '' } = useParams();
  const exercise = useLiveQuery(async () => (await db.exercises.get(id)) ?? null, [id]);
  const workouts = useWorkouts();
  const exMap = useExerciseMap();
  const settings = useSettings();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'summary' | 'history' | 'records'>('summary');
  const [metric, setMetric] = useState<Metric | null>(null);
  const [range, setRange] = useState<Range>('all');
  const [note, setNote] = useState<string | null>(null);
  const { bests } = usePrTimeline(workouts, exMap);

  const sessions = useMemo(() => exerciseHistory(workouts ?? [], id, settings.countWarmups), [workouts, id, settings.countWarmups]);
  const rm = useMemo(() => repMaxes(workouts ?? [], id, 10), [workouts, id]);

  if (exercise === undefined || !workouts) return <Spinner />;
  if (!exercise) return <Page title="Exercise" back="/exercises"><EmptyState title="Exercise not found" body="It may have been deleted." /></Page>;

  const type = exercise.type;
  const metrics: Array<{ value: Metric; label: string }> =
    type === 'weight_reps'
      ? [{ value: 'e1rm', label: 'Est. 1RM' }, { value: 'weight', label: 'Heaviest' }, { value: 'volume', label: 'Volume' }, { value: 'reps', label: 'Best reps' }]
      : type === 'weighted_bodyweight'
        ? [{ value: 'weight', label: 'Added weight' }, { value: 'reps', label: 'Best reps' }, { value: 'volume', label: 'Volume' }]
        : type === 'duration'
          ? [{ value: 'duration', label: 'Longest time' }]
          : type === 'distance_duration'
            ? [{ value: 'distance', label: 'Distance' }, { value: 'duration', label: 'Time' }]
            : [{ value: 'reps', label: 'Best reps' }];
  const m = metric && metrics.some((x) => x.value === metric) ? metric : metrics[0]!.value;
  const since = range === 'all' ? 0 : Date.now() - Number(range) * 86_400_000;
  const pick = (s: ExerciseSession) => ({ e1rm: s.bestE1rm, weight: s.maxWeight, volume: s.volume, reps: s.maxReps, duration: s.maxDuration, distance: s.maxDistance })[m];
  const fmt = (v: number) =>
    m === 'reps' ? `${formatNumber(v, 0)} reps` : m === 'duration' ? formatClock(v) : m === 'distance' ? formatDistance(v, settings.distanceUnit) : m === 'volume' ? formatVolume(v, settings.unit) : formatWeight(v, settings.unit);
  const points = sessions.filter((s) => s.at >= since && pick(s) > 0).map((s) => ({ label: formatDate(s.at, { day: 'numeric', month: 'short' }), detail: formatDate(s.at), value: pick(s) }));

  const b = bests.get(id) ?? {};
  const fmtRecord = (k: RecordKind, v: number) =>
    k === 'reps' ? `${v} reps` : k === 'duration' ? formatClock(v) : k === 'distance' ? formatDistance(v, settings.distanceUnit) : k === 'setVolume' || k === 'sessionVolume' ? formatVolume(v, settings.unit) : formatWeight(v, settings.unit);

  const onDelete = async () => {
    const ok = await confirm({
      title: 'Delete exercise?',
      body: sessions.length ? 'It has workout history, so it will be hidden from the library but kept in past workouts. It will be removed from routines.' : 'This custom exercise will be removed from the library and from any routines.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      const r = await deleteCustomExercise(exercise.id);
      toast.success(r === 'archived' ? 'Exercise hidden. Past workouts keep it.' : 'Exercise deleted.');
      navigate('/exercises', { replace: true });
    } catch (e) {
      toast.error(e);
    }
  };

  const noteValue = note ?? exercise.pinnedNote;

  return (
    <Page
      title={exercise.name}
      back="/exercises"
      actions={
        exercise.isCustom && (
          <Menu
            label="Exercise options"
            trigger={(t) => (
              <IconButton label={t['aria-label']} onClick={t.onClick} aria-expanded={t['aria-expanded']} aria-haspopup="menu" aria-controls={t['aria-controls']}>
                <MoreVertical size={20} />
              </IconButton>
            )}
            items={[
              { label: 'Edit exercise', icon: <Pencil />, onSelect: () => navigate(`/exercises/${exercise.id}/edit`) },
              exercise.archived
                ? { label: 'Restore to library', icon: <Undo2 />, onSelect: () => void restoreExercise(exercise.id).then(() => toast.success('Exercise restored.')) }
                : { label: 'Delete exercise', icon: <Trash2 />, danger: true, onSelect: () => void onDelete() },
            ]}
          />
        )
      }
      subtitle={
        <span>
          {EXERCISE_TYPE_LABEL[type]}, {EQUIPMENT_LABEL[exercise.equipment].toLowerCase()}, {CATEGORY_LABEL[exercise.category].toLowerCase()}
          {exercise.archived && ', hidden from library'}
        </span>
      }
    >
      <div className="mb-5">
        <Segmented label="Section" value={tab} onChange={setTab} options={[{ value: 'summary', label: 'Summary' }, { value: 'history', label: `History (${sessions.length})` }, { value: 'records', label: 'Records' }]} />
      </div>

      {tab === 'summary' && (
        <div className="space-y-5">
          {sessions.length > 0 && (
            <ChartCard title="Progress" action={<Segmented size="sm" label="Range" value={range} onChange={setRange} options={[{ value: '90', label: '3M' }, { value: '365', label: '1Y' }, { value: 'all', label: 'All' }]} />} empty={points.length < 1 ? 'No sessions in this range.' : null}>
              <div className="mb-3">
                <Segmented size="sm" label="Metric" value={m} onChange={setMetric} options={metrics} />
              </div>
              <TrendLine data={points} format={fmt} ariaLabel={`${exercise.name}: ${metrics.find((x) => x.value === m)?.label} over time`} />
            </ChartCard>
          )}
          <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
            <div className="card p-3">
              <MuscleMap primary={exercise.primaryMuscles} secondary={exercise.secondaryMuscles} className="w-full" />
            </div>
            <div className="space-y-3">
              <div>
                <h2 className="text-lg">Primary</h2>
                <p className="text-muted">{exercise.primaryMuscles.map((x) => MUSCLE_LABEL[x]).join(', ')}</p>
              </div>
              {exercise.secondaryMuscles.length > 0 && (
                <div>
                  <h2 className="text-lg">Secondary</h2>
                  <p className="text-muted">{exercise.secondaryMuscles.map((x) => MUSCLE_LABEL[x]).join(', ')}</p>
                </div>
              )}
            </div>
          </div>
          {exercise.instructions.length > 0 && (
            <section>
              <h2 className="mb-2 text-xl">How to do it</h2>
              <ol className="list-decimal space-y-1.5 pl-5">
                {exercise.instructions.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </section>
          )}
          <section>
            <h2 className="mb-1 text-xl">Pinned note</h2>
            <p className="mb-2 text-sm text-muted">Shown every time you add this exercise to a workout.</p>
            <TextArea aria-label="Pinned note" value={noteValue} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="For example, seat height 4" />
            {note != null && note !== exercise.pinnedNote && (
              <Button
                className="mt-2"
                variant="primary"
                size="sm"
                onClick={async () => {
                  await setPinnedNote(exercise.id, note);
                  setNote(null);
                  toast.success('Note saved.');
                }}
              >
                Save note
              </Button>
            )}
          </section>
        </div>
      )}

      {tab === 'history' &&
        (sessions.length === 0 ? (
          <EmptyState title="Not logged yet" body="Sessions with this exercise will appear here." />
        ) : (
          <ul className="space-y-3">
            {[...sessions].reverse().map((s) => (
              <li key={s.workoutId}>
                <Link to={`/history/${s.workoutId}`} className="card block p-4 hover:border-faint">
                  <div className="flex justify-between gap-3">
                    <h3 className="truncate text-lg">{s.workoutName}</h3>
                    <span className="shrink-0 text-sm text-muted">{relativeDay(s.at)}</span>
                  </div>
                  <ul className="mt-1 num text-[17px]">
                    {s.sets.filter((x) => x.completed).map((x, i) => (
                      <li key={x.id} className="flex gap-3">
                        <span className="w-6 text-faint">{x.type === 'warmup' ? 'W' : i + 1}</span>
                        <span>{bestSetText({ id: '', exerciseId: id, notes: '', restSec: null, supersetId: null, sets: [x] }, exMap, settings)}</span>
                      </li>
                    ))}
                  </ul>
                </Link>
              </li>
            ))}
          </ul>
        ))}

      {tab === 'records' && (
        <div className="space-y-6">
          {Object.keys(b).length === 0 ? (
            <EmptyState icon={<Trophy />} title="No records yet" body="Complete a set to set your first record." />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {recordKindsFor(type).map((k) => {
                const r = b[k];
                if (!r) return null;
                return (
                  <li key={k} className="card p-4">
                    <p className="text-sm text-muted">{RECORD_LABEL[k]}</p>
                    <p className="num text-3xl font-semibold">{fmtRecord(k, r.value)}</p>
                    <Link to={`/history/${r.workoutId}`} className="text-sm text-faint hover:underline">
                      {formatDate(r.at)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {type === 'weight_reps' && rm.some(Boolean) && (
            <section>
              <h2 className="mb-2 text-xl">Best weight by reps</h2>
              <div className="card overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-line text-left text-sm text-muted">
                      <th className="p-3 font-medium">Reps</th>
                      <th className="p-3 font-medium">Weight</th>
                      <th className="p-3 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rm.map((r, i) =>
                      r ? (
                        <tr key={i} className="border-b border-line last:border-0">
                          <td className="p-3 num text-lg">{i + 1}RM</td>
                          <td className="p-3 num text-lg font-semibold">{formatNumber(toDisplayWeight(r.weight, settings.unit), 2)} {settings.unit}</td>
                          <td className="p-3 text-sm text-muted">{formatDate(r.at)}</td>
                        </tr>
                      ) : null,
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </Page>
  );
}

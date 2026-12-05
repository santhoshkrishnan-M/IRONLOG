import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import clsx from 'clsx';
import { Page } from '@/components/layout/Page';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Select } from '@/components/ui/Form';
import { useExerciseMap, useSettings, useWorkout, useWorkouts } from '@/hooks/data';
import { exerciseHistory } from '@/lib/calc';
import { formatDate } from '@/lib/dates';
import { formatDuration, formatVolume, formatWeight } from '@/lib/units';
import type { Workout } from '@/db/types';

function Delta({ a, b, fmt }: { a: number; b: number; fmt: (n: number) => string }) {
  const d = a - b;
  const Icon = d > 0 ? ArrowUp : d < 0 ? ArrowDown : Minus;
  return (
    <span className={clsx('inline-flex items-center gap-0.5 text-sm', d > 0 ? 'text-good' : d < 0 ? 'text-danger' : 'text-faint')}>
      <Icon size={14} aria-hidden="true" />
      <span className="sr-only">{d > 0 ? 'up' : d < 0 ? 'down' : 'no change'}</span>
      {d !== 0 && fmt(Math.abs(d))}
    </span>
  );
}

/** Side-by-side comparison with an earlier session (same routine or name by default). */
export default function CompareWorkout() {
  const { id } = useParams();
  const current = useWorkout(id);
  const workouts = useWorkouts();
  const exMap = useExerciseMap();
  const settings = useSettings();

  const candidates = useMemo(() => {
    if (!current || !workouts) return [];
    const earlier = workouts.filter((w) => w.id !== current.id && w.startedAt < current.startedAt);
    const similar = earlier.filter((w) => (current.routineId && w.routineId === current.routineId) || w.name === current.name);
    return [...similar, ...earlier.filter((w) => !similar.includes(w))];
  }, [current, workouts]);
  const [otherId, setOtherId] = useState<string>('');
  const other: Workout | undefined = candidates.find((w) => w.id === otherId) ?? candidates[0];

  if (current === undefined || !workouts) return <Spinner />;
  if (!current) return <Page title="Compare" back="/history"><EmptyState title="Workout not found" /></Page>;
  if (!other) return <Page title="Compare" back={`/history/${current.id}`}><EmptyState title="Nothing to compare yet" body="There’s no earlier workout to compare with." /></Page>;

  const ids = [...new Set([...current.exercises.map((e) => e.exerciseId), ...other.exercises.map((e) => e.exerciseId)])];
  const stats = (w: Workout, exId: string) => exerciseHistory([w], exId, settings.countWarmups)[0];

  return (
    <Page title="Compare workouts" back={`/history/${current.id}`}>
      <label className="label" htmlFor="cmp-other">
        Compare with
      </label>
      <Select id="cmp-other" value={other.id} onChange={(e) => setOtherId(e.target.value)} className="mb-5">
        {candidates.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}, {formatDate(w.startedAt)}
          </option>
        ))}
      </Select>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[480px] text-left">
          <thead>
            <tr className="border-b border-line text-sm text-muted">
              <th className="p-3 font-medium">Metric</th>
              <th className="p-3 font-medium">{formatDate(current.startedAt, { day: 'numeric', month: 'short' })}</th>
              <th className="p-3 font-medium">{formatDate(other.startedAt, { day: 'numeric', month: 'short' })}</th>
            </tr>
          </thead>
          <tbody className="num text-lg">
            <tr className="border-b border-line">
              <th className="p-3 font-sans text-base font-medium">Duration</th>
              <td className="p-3">{formatDuration(current.summary.durationSec)} <Delta a={current.summary.durationSec} b={other.summary.durationSec} fmt={formatDuration} /></td>
              <td className="p-3">{formatDuration(other.summary.durationSec)}</td>
            </tr>
            <tr className="border-b border-line">
              <th className="p-3 font-sans text-base font-medium">Volume</th>
              <td className="p-3">{formatVolume(current.summary.volumeKg, settings.unit)} <Delta a={current.summary.volumeKg} b={other.summary.volumeKg} fmt={(n) => formatVolume(n, settings.unit)} /></td>
              <td className="p-3">{formatVolume(other.summary.volumeKg, settings.unit)}</td>
            </tr>
            <tr>
              <th className="p-3 font-sans text-base font-medium">Sets</th>
              <td className="p-3">{current.summary.sets} <Delta a={current.summary.sets} b={other.summary.sets} fmt={String} /></td>
              <td className="p-3">{other.summary.sets}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <h2 className="mb-3 mt-8 text-2xl">By exercise</h2>
      <div className="space-y-3">
        {ids.map((exId) => {
          const a = stats(current, exId);
          const b = stats(other, exId);
          return (
            <div key={exId} className="card p-4">
              <h3 className="text-lg">{exMap.get(exId)?.name ?? 'Unknown exercise'}</h3>
              <div className="mt-2 grid grid-cols-2 gap-4 text-sm">
                {[a, b].map((s, i) => (
                  <div key={i}>
                    <p className="text-faint">{i === 0 ? 'This workout' : 'Earlier'}</p>
                    {s ? (
                      <p className="num text-lg">
                        {s.sets.filter((x) => x.completed).length} sets, top {formatWeight(s.maxWeight, settings.unit)}, {formatVolume(s.volume, settings.unit)}
                      </p>
                    ) : (
                      <p className="text-muted">Not performed</p>
                    )}
                  </div>
                ))}
              </div>
              {a && b && (
                <p className="mt-2 flex flex-wrap gap-4">
                  <span>Top weight <Delta a={a.maxWeight} b={b.maxWeight} fmt={(n) => formatWeight(n, settings.unit)} /></span>
                  <span>Volume <Delta a={a.volume} b={b.volume} fmt={(n) => formatVolume(n, settings.unit)} /></span>
                </p>
              )}
            </div>
          );
        })}
      </div>
    </Page>
  );
}

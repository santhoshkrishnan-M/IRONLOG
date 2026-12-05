import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Image as ImageIcon, Share2, Trophy } from 'lucide-react';
import clsx from 'clsx';
import type { Settings, Workout } from '@/db/types';
import { MuscleMap } from '@/components/MuscleMap';
import { Button } from '@/components/ui/Button';
import { RECORD_LABEL, e1rm, setsPerMuscle, type ExerciseMap, type PrEvent } from '@/lib/calc';
import { formatDate, formatTime } from '@/lib/dates';
import { SET_TYPE_SHORT, fieldsFor } from '@/lib/labels';
import { formatClock, formatDistance, formatDuration, formatNumber, formatVolume, formatWeight, toDisplayWeight } from '@/lib/units';
import { renderShareImage, shareWorkout, workoutShareText } from '@/lib/share';
import { toast } from '@/stores/ui';

export function StatRow({ items }: { items: Array<[string, string]> }) {
  return (
    <dl className="grid grid-cols-3 gap-3">
      {items.map(([k, v]) => (
        <div key={k} className="card px-3 py-3">
          <dt className="text-sm text-muted">{k}</dt>
          <dd className="num text-2xl font-semibold leading-tight">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PrList({ prs, exMap, settings }: { prs: PrEvent[]; exMap: ExerciseMap; settings: Settings }) {
  if (!prs.length) return null;
  const fmt = (p: PrEvent) => {
    if (p.kind === 'reps') return `${p.value} reps`;
    if (p.kind === 'duration') return formatClock(p.value);
    if (p.kind === 'distance') return formatDistance(p.value, settings.distanceUnit);
    if (p.kind === 'sessionVolume' || p.kind === 'setVolume') return formatVolume(p.value, settings.unit);
    return formatWeight(p.value, settings.unit);
  };
  return (
    <ul className="space-y-2" aria-label="Personal records">
      {prs.map((p, i) => (
        <li key={i} className="flex items-center gap-3 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2.5">
          <Trophy size={18} className="shrink-0 text-accent-ink" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{exMap.get(p.exerciseId)?.name ?? 'Exercise'}</p>
            <p className="text-sm text-muted">{RECORD_LABEL[p.kind]}</p>
          </div>
          <p className="num text-lg font-semibold">{fmt(p)}</p>
        </li>
      ))}
    </ul>
  );
}

export function ShareButtons({ workout, exMap, settings, prs }: { workout: Workout; exMap: ExerciseMap; settings: Settings; prs: PrEvent[] }) {
  const [busy, setBusy] = useState(false);
  const run = async (asImage: boolean) => {
    setBusy(true);
    try {
      const text = workoutShareText(workout, exMap, settings, prs);
      const img = asImage ? await renderShareImage(workout, exMap, settings, prs) : null;
      const r = await shareWorkout(text, img, `ironlog-${workout.name.replace(/[^\w-]+/g, '-').toLowerCase()}.png`);
      if (r === 'copied') toast.success('Workout summary copied.');
      if (r === 'downloaded') toast.success('Image saved to your downloads.');
    } catch (e) {
      toast.error(e, 'share');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex gap-2">
      <Button icon={<Share2 size={18} />} disabled={busy} onClick={() => void run(false)}>
        Share text
      </Button>
      <Button icon={<ImageIcon size={18} />} disabled={busy} onClick={() => void run(true)}>
        Share image
      </Button>
    </div>
  );
}

export function WorkoutBody({ workout, exMap, settings, prs }: { workout: Workout; exMap: ExerciseMap; settings: Settings; prs: PrEvent[] }) {
  const prSetIds = useMemo(() => new Set(prs.map((p) => p.setId).filter(Boolean)), [prs]);
  const muscles = useMemo(() => {
    const m = setsPerMuscle([workout], exMap, settings.countWarmups);
    const max = Math.max(1, ...m.values());
    return new Map([...m.entries()].map(([k, v]) => [k, v / max]));
  }, [workout, exMap, settings.countWarmups]);

  return (
    <div className="space-y-6">
      <p className="text-muted">
        {formatDate(workout.startedAt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, {formatTime(workout.startedAt)}
      </p>
      <StatRow items={[['Duration', formatDuration(workout.summary.durationSec)], ['Volume', formatVolume(workout.summary.volumeKg, settings.unit)], ['Sets', String(workout.summary.sets)]]} />
      {workout.notes && <p className="whitespace-pre-wrap rounded-lg bg-raised px-4 py-3">{workout.notes}</p>}
      {prs.length > 0 && (
        <section>
          <h2 className="mb-2 text-xl">Personal records</h2>
          <PrList prs={prs} exMap={exMap} settings={settings} />
        </section>
      )}
      <section className="grid gap-4 sm:grid-cols-[1fr_200px]">
        <div className="space-y-3">
          {workout.exercises.map((we) => {
            const ex = exMap.get(we.exerciseId);
            const type = ex?.type ?? 'weight_reps';
            const f = fieldsFor(type);
            let n = 0;
            return (
              <article key={we.id} className={clsx('card p-4', we.supersetId && 'border-l-4 border-l-accent')}>
                <h3 className="text-xl">{ex ? <Link to={`/exercises/${ex.id}`} className="hover:underline">{ex.name}</Link> : 'Unknown exercise'}</h3>
                {we.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{we.notes}</p>}
                <table className="mt-2 w-full text-[15px]">
                  <thead className="sr-only">
                    <tr>
                      <th>Set</th>
                      <th>Result</th>
                      <th>Estimated 1RM</th>
                    </tr>
                  </thead>
                  <tbody>
                    {we.sets.map((s) => {
                      const label = SET_TYPE_SHORT[s.type] || String(++n);
                      const parts: string[] = [];
                      if (f.includes('weight')) parts.push(formatWeight(s.weight ?? 0, settings.unit));
                      if (f.includes('reps')) parts.push(`${f.includes('weight') ? '× ' : ''}${s.reps ?? 0}${f.includes('weight') ? '' : ' reps'}`);
                      if (f.includes('distance')) parts.push(formatDistance(s.distanceM, settings.distanceUnit));
                      if (f.includes('duration')) parts.push(formatClock(s.durationSec ?? 0));
                      const est = type === 'weight_reps' ? e1rm(s.weight, s.reps) : null;
                      return (
                        <tr key={s.id} className="border-t border-line first:border-0">
                          <td className={clsx('w-10 py-1.5 font-display text-lg font-bold', s.type === 'warmup' && 'text-warmup', s.type === 'drop' && 'text-drop', s.type === 'failure' && 'text-failure')}>{label}</td>
                          <td className="py-1.5 num text-lg">
                            {parts.join(' ')}
                            {s.rpe != null && <span className="ml-2 text-sm text-muted">RPE {s.rpe}</span>}
                            {prSetIds.has(s.id) && <Trophy size={14} className="ml-2 inline text-accent-ink" aria-label="Personal record" />}
                          </td>
                          <td className="py-1.5 text-right text-sm text-faint">{est ? `${formatNumber(toDisplayWeight(est, settings.unit), 1)} ${settings.unit} e1RM` : ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </article>
            );
          })}
        </div>
        <div className="card h-fit p-3">
          <h2 className="mb-1 text-base text-muted">Muscles trained</h2>
          <MuscleMap intensity={muscles} className="w-full" />
        </div>
      </section>
    </div>
  );
}

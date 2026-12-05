import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Page, Section } from '@/components/layout/Page';
import { IconButton } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { MuscleMap } from '@/components/MuscleMap';
import { useExerciseMap, usePrTimeline, useSettings, useWorkouts } from '@/hooks/data';
import { addMonths, startOfMonth, formatDate, addDays, startOfWeek, isoDate } from '@/lib/dates';
import { formatDuration, formatNumber, formatVolume } from '@/lib/units';
import { WEEKDAY_LONG, WEEKDAY_SHORT } from '@/lib/labels';
import { PrList } from '@/features/history/WorkoutView';
import { buildReport, normalize } from './reportData';
import clsx from 'clsx';

function parseMonth(s?: string): Date {
  if (s && /^\d{4}-\d{2}$/.test(s)) {
    const [y, m] = s.split('-').map(Number);
    return new Date(y!, m! - 1, 1);
  }
  return startOfMonth(Date.now());
}
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function Delta({ now, before, fmt }: { now: number; before: number; fmt: (n: number) => string }) {
  if (now === before) return <span className="text-sm text-faint">same as before</span>;
  const up = now > before;
  return <span className={clsx('text-sm', up ? 'text-good' : 'text-danger')}>{up ? '+' : '-'}{fmt(Math.abs(now - before))} vs previous</span>;
}

export default function MonthlyReport() {
  const { month: param } = useParams();
  const navigate = useNavigate();
  const month = parseMonth(param);
  const workouts = useWorkouts();
  const exMap = useExerciseMap();
  const settings = useSettings();
  const { events } = usePrTimeline(workouts, exMap);

  const [cur, prev] = useMemo(() => {
    const ws = workouts ?? [];
    const s = month.getTime();
    const e = addMonths(month, 1).getTime();
    const ps = addMonths(month, -1).getTime();
    return [buildReport(ws, s, e, exMap, events, settings.countWarmups), buildReport(ws, ps, s, exMap, events, settings.countWarmups)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workouts, exMap, events, settings.countWarmups, key(month)]);

  if (!workouts) return <Spinner />;
  const title = formatDate(month, { month: 'long', year: 'numeric' });
  const isFuture = addMonths(month, 1).getTime() > startOfMonth(addMonths(new Date(), 1)).getTime();
  const trained = new Set(cur.workouts.map((w) => isoDate(w.startedAt)));
  const gridStart = startOfWeek(month, settings.weekStartsOn);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)).filter((d, i) => i < 35 || d.getMonth() === month.getMonth());

  return (
    <Page
      title="Monthly report"
      back="/progress"
      subtitle={
        <div className="flex items-center gap-2">
          <IconButton label="Previous month" onClick={() => navigate(`/progress/report/${key(addMonths(month, -1))}`)}>
            <ChevronLeft size={20} />
          </IconButton>
          <span className="min-w-[150px] text-center text-lg font-semibold text-ink">{title}</span>
          <IconButton label="Next month" disabled={isFuture} onClick={() => navigate(`/progress/report/${key(addMonths(month, 1))}`)}>
            <ChevronRight size={20} />
          </IconButton>
        </div>
      }
    >
      {cur.count === 0 ? (
        <EmptyState title={`No workouts in ${title}`} body="Pick another month with the arrows." />
      ) : (
        <>
          <dl className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Workouts', String(cur.count), <Delta key="a" now={cur.count} before={prev.count} fmt={String} />],
              ['Time', formatDuration(cur.durationSec), <Delta key="b" now={cur.durationSec} before={prev.durationSec} fmt={formatDuration} />],
              ['Volume', formatVolume(cur.volumeKg, settings.unit), <Delta key="c" now={cur.volumeKg} before={prev.volumeKg} fmt={(n) => formatVolume(n, settings.unit)} />],
              ['Sets', String(cur.sets), <Delta key="d" now={cur.sets} before={prev.sets} fmt={String} />],
            ].map(([k, v, d]) => (
              <div key={String(k)} className="card p-4">
                <dt className="text-sm text-muted">{k}</dt>
                <dd className="num text-[28px] font-semibold leading-tight">{v}</dd>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>

          <div className="mb-8 grid gap-4 sm:grid-cols-2">
            <section className="card p-4" aria-label="Training days">
              <h2 className="mb-3 text-xl">Training days</h2>
              <div className="grid grid-cols-7 gap-1 text-center">
                {Array.from({ length: 7 }, (_, i) => (
                  <span key={i} className="text-[12px] text-faint">{WEEKDAY_SHORT[(i + settings.weekStartsOn) % 7]}</span>
                ))}
                {days.map((d) => (
                  <span key={isoDate(d)} className={clsx('flex aspect-square items-center justify-center rounded text-sm num', d.getMonth() !== month.getMonth() && 'opacity-30', trained.has(isoDate(d)) ? 'bg-accent font-bold text-on-accent' : 'bg-raised text-muted')}>
                    {d.getDate()}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-sm text-muted">
                {cur.activeDays} active day{cur.activeDays === 1 ? '' : 's'}
                {cur.favoriteWeekday != null && `, most often on ${WEEKDAY_LONG[cur.favoriteWeekday]}s`}.
              </p>
            </section>
            <section className="card p-4">
              <h2 className="mb-1 text-xl">Muscles trained</h2>
              <MuscleMap intensity={normalize(cur.muscles)} className="w-full" />
            </section>
          </div>

          <Section title="Top exercises">
            <ol className="card divide-y divide-line">
              {cur.topExercises.map(([id, sets], i) => (
                <li key={id} className="flex items-center gap-3 px-4 py-3">
                  <span className="num w-5 text-faint">{i + 1}</span>
                  <span className="flex-1 truncate">{exMap.get(id)?.name ?? 'Unknown exercise'}</span>
                  <span className="num text-muted">{formatNumber(sets, 0)} sets</span>
                </li>
              ))}
            </ol>
          </Section>

          {cur.prs.length > 0 && (
            <Section title={`Personal records (${cur.prs.length})`}>
              <PrList prs={cur.prs} exMap={exMap} settings={settings} />
            </Section>
          )}
        </>
      )}
    </Page>
  );
}

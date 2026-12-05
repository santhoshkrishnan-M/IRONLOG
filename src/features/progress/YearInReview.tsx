import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Page, Section } from '@/components/layout/Page';
import { IconButton } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { MuscleMap } from '@/components/MuscleMap';
import { Bars, ChartCard } from '@/components/charts/Charts';
import { useExerciseMap, usePrTimeline, useSettings, useWorkouts } from '@/hooks/data';
import { formatDuration, formatNumber, formatVolume } from '@/lib/units';
import { WEEKDAY_LONG } from '@/lib/labels';
import { startOfWeek } from '@/lib/dates';
import { buildReport, normalize } from './reportData';
import { Delta } from './MonthlyReport';

function longestWeekStreak(starts: number[], weekStartsOn: 0 | 1): number {
  const weeks = [...new Set(starts.map((t) => startOfWeek(t, weekStartsOn).getTime()))].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = 0;
  for (const w of weeks) {
    run = prev && Math.round((w - prev) / (7 * 86_400_000)) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = w;
  }
  return best;
}

export default function YearInReview() {
  const { year: param } = useParams();
  const navigate = useNavigate();
  const year = param && /^\d{4}$/.test(param) ? Number(param) : new Date().getFullYear();
  const workouts = useWorkouts();
  const exMap = useExerciseMap();
  const settings = useSettings();
  const { events } = usePrTimeline(workouts, exMap);

  const { cur, prev, months, streak } = useMemo(() => {
    const ws = workouts ?? [];
    const s = new Date(year, 0, 1).getTime();
    const e = new Date(year + 1, 0, 1).getTime();
    const c = buildReport(ws, s, e, exMap, events, settings.countWarmups);
    const p = buildReport(ws, new Date(year - 1, 0, 1).getTime(), s, exMap, events, settings.countWarmups);
    const m = Array.from({ length: 12 }, (_, i) => ({
      label: new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(year, i, 1)),
      value: c.workouts.filter((w) => new Date(w.startedAt).getMonth() === i).length,
    }));
    return { cur: c, prev: p, months: m, streak: longestWeekStreak(c.workouts.map((w) => w.startedAt), settings.weekStartsOn) };
  }, [workouts, exMap, events, settings.countWarmups, settings.weekStartsOn, year]);

  if (!workouts) return <Spinner />;
  const top = cur.topExercises[0];

  return (
    <Page
      title="Year in review"
      back="/progress"
      subtitle={
        <div className="flex items-center gap-2">
          <IconButton label="Previous year" onClick={() => navigate(`/progress/year/${year - 1}`)}>
            <ChevronLeft size={20} />
          </IconButton>
          <span className="num min-w-[80px] text-center text-2xl font-semibold text-ink">{year}</span>
          <IconButton label="Next year" disabled={year >= new Date().getFullYear()} onClick={() => navigate(`/progress/year/${year + 1}`)}>
            <ChevronRight size={20} />
          </IconButton>
        </div>
      }
    >
      {cur.count === 0 ? (
        <EmptyState title={`No workouts in ${year}`} body="Use the arrows to view another year." />
      ) : (
        <>
          <div className="mb-8 rounded-xl bg-accent p-6 text-on-accent">
            <p className="text-lg font-medium">You trained</p>
            <p className="num text-[72px] font-bold leading-none">{cur.count}</p>
            <p className="text-lg font-medium">times in {year}, for {formatDuration(cur.durationSec)} in total.</p>
          </div>
          <dl className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['Volume lifted', formatVolume(cur.volumeKg, settings.unit), <Delta key="v" now={cur.volumeKg} before={prev.volumeKg} fmt={(n) => formatVolume(n, settings.unit)} />],
              ['Sets', formatNumber(cur.sets, 0), <Delta key="s" now={cur.sets} before={prev.sets} fmt={(n) => formatNumber(n, 0)} />],
              ['Reps', formatNumber(cur.reps, 0), null],
              ['Personal records', String(cur.prs.length), null],
              ['Longest streak', `${streak} wk`, null],
              ['Favourite day', cur.favoriteWeekday != null ? WEEKDAY_LONG[cur.favoriteWeekday]! : '-', null],
            ].map(([k, v, d]) => (
              <div key={String(k)} className="card p-4">
                <dt className="text-sm text-muted">{k}</dt>
                <dd className="num text-[26px] font-semibold leading-tight">{v}</dd>
                {d && <dd>{d}</dd>}
              </div>
            ))}
          </dl>
          <div className="mb-8">
            <ChartCard title="Workouts by month">
              <Bars data={months} format={(v) => `${v} workouts`} ariaLabel={`Workouts per month in ${year}`} />
            </ChartCard>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Section title="Most trained">
              {top && (
                <p className="mb-3 text-lg">
                  <strong>{exMap.get(top[0])?.name}</strong> with {top[1]} sets.
                </p>
              )}
              <ol className="card divide-y divide-line">
                {cur.topExercises.map(([id, sets], i) => (
                  <li key={id} className="flex gap-3 px-4 py-2.5">
                    <span className="num w-5 text-faint">{i + 1}</span>
                    <span className="flex-1 truncate">{exMap.get(id)?.name ?? 'Unknown'}</span>
                    <span className="num text-muted">{sets} sets</span>
                  </li>
                ))}
              </ol>
            </Section>
            <Section title="Muscles">
              <div className="card p-4">
                <MuscleMap intensity={normalize(cur.muscles)} className="w-full" />
              </div>
            </Section>
          </div>
        </>
      )}
    </Page>
  );
}

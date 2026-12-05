import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarRange, ChevronRight, FileBarChart } from 'lucide-react';
import { Page, Section } from '@/components/layout/Page';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Segmented } from '@/components/ui/Form';
import { Bars, ChartCard, TrendLine } from '@/components/charts/Charts';
import { MuscleMap } from '@/components/MuscleMap';
import { useBodyEntries, useExerciseMap, useSettings, useWorkouts } from '@/hooks/data';
import { exerciseHistory, monthlyBuckets, setsPerMuscle, weeklyBuckets } from '@/lib/calc';
import { formatDate, parseIsoDate } from '@/lib/dates';
import { MUSCLE_LABEL } from '@/lib/labels';
import { formatNumber, formatVolume, formatWeight, toDisplayWeight } from '@/lib/units';
import type { Muscle } from '@/db/types';

type Range = '28' | '84' | '182' | '365' | 'all';
const RANGE_WEEKS: Record<Range, number> = { '28': 4, '84': 12, '182': 26, '365': 52, all: 0 };

export default function Progress() {
  const workouts = useWorkouts();
  const exMap = useExerciseMap();
  const settings = useSettings();
  const body = useBodyEntries();
  const [range, setRange] = useState<Range>('84');
  const [vol, setVol] = useState<'volume' | 'sets' | 'duration'>('volume');

  const data = useMemo(() => {
    const ws = workouts ?? [];
    const oldest = ws.length ? ws[ws.length - 1]!.startedAt : Date.now();
    const weeks = range === 'all' ? Math.max(4, Math.ceil((Date.now() - oldest) / (7 * 86_400_000)) + 1) : RANGE_WEEKS[range];
    const since = Date.now() - weeks * 7 * 86_400_000;
    const inRange = ws.filter((w) => w.startedAt >= since);
    const useMonths = weeks > 30;
    const buckets = useMonths ? monthlyBuckets(ws, Math.ceil(weeks / 4.35)) : weeklyBuckets(ws, weeks, settings.weekStartsOn);
    const muscles = setsPerMuscle(inRange, exMap, settings.countWarmups);
    const max = Math.max(1, ...muscles.values());
    const top = new Map<string, number>();
    for (const w of inRange) for (const e of w.exercises) top.set(e.exerciseId, (top.get(e.exerciseId) ?? 0) + 1);
    return {
      inRange,
      weeks,
      useMonths,
      buckets,
      muscles: [...muscles.entries()].filter(([m]) => m !== 'cardio' && m !== 'full_body').sort((a, b) => b[1] - a[1]),
      intensity: new Map([...muscles.entries()].map(([k, v]) => [k, v / max])) as Map<Muscle, number>,
      topExercises: [...top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
    };
  }, [workouts, range, exMap, settings.weekStartsOn, settings.countWarmups]);

  if (!workouts) return <Spinner />;

  if (workouts.length === 0)
    return (
      <Page title="Progress">
        <EmptyState icon={<FileBarChart />} title="Your charts will appear here" body="Finish a workout to start tracking volume, frequency, muscles and personal records." action={<ButtonLink to="/train" variant="primary">Start a workout</ButtonLink>} />
      </Page>
    );

  const unit = data.useMonths ? 'month' : 'week';
  const freq = data.buckets.map((b) => ({ label: b.label, detail: `${unit === 'week' ? 'Week of ' : ''}${b.label}`, value: b.workouts }));
  const volData = data.buckets.map((b) => ({
    label: b.label,
    detail: `${unit === 'week' ? 'Week of ' : ''}${b.label}`,
    value: vol === 'volume' ? toDisplayWeight(b.volumeKg, settings.unit) : vol === 'sets' ? b.sets : Math.round(b.durationSec / 60),
  }));
  const weightPoints = (body ?? []).filter((b) => b.weightKg != null).map((b) => ({ label: formatDate(parseIsoDate(b.date), { day: 'numeric', month: 'short' }), detail: formatDate(parseIsoDate(b.date)), value: toDisplayWeight(b.weightKg!, settings.unit) }));

  return (
    <Page title="Progress" wide>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented
          label="Range"
          value={range}
          onChange={setRange}
          options={[{ value: '28', label: '4W' }, { value: '84', label: '12W' }, { value: '182', label: '6M' }, { value: '365', label: '1Y' }, { value: 'all', label: 'All' }]}
        />
        <span className="text-sm text-muted">{data.inRange.length} workouts in range</span>
      </div>

      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <ChartCard title={`Workouts per ${unit}`}>
          <Bars data={freq} goal={unit === 'week' ? settings.weeklyGoal : undefined} format={(v) => `${v} workout${v === 1 ? '' : 's'}`} ariaLabel={`Workouts per ${unit}`} />
        </ChartCard>
        <ChartCard title={`Training per ${unit}`} action={<Segmented size="sm" label="Metric" value={vol} onChange={setVol} options={[{ value: 'volume', label: 'Volume' }, { value: 'sets', label: 'Sets' }, { value: 'duration', label: 'Minutes' }]} />}>
          <Bars data={volData} format={(v) => (vol === 'volume' ? `${formatNumber(v, 0)} ${settings.unit}` : vol === 'sets' ? `${v} sets` : `${v} min`)} ariaLabel={`${vol} per ${unit}`} />
        </ChartCard>
      </div>

      <Section title="Muscle distribution">
        {data.muscles.length === 0 ? (
          <p className="text-muted">No sets in this range.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
            <div className="card p-4">
              <MuscleMap intensity={data.intensity} className="w-full" />
            </div>
            <div className="card p-4">
              <div className="mb-2 flex justify-between text-sm text-muted">
                <span>Sets in range (secondary muscles count half)</span>
                <span>Per week</span>
              </div>
              <ul className="space-y-2.5">
                {data.muscles.map(([m, v]) => (
                  <li key={m}>
                    <div className="flex justify-between text-[15px]">
                      <span>{MUSCLE_LABEL[m]}</span>
                      <span className="num">
                        {formatNumber(v, 1)} <span className="ml-3 inline-block w-10 text-right text-muted">{formatNumber(v / data.weeks, 1)}</span>
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-raised">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${(v / (data.muscles[0]?.[1] ?? 1)) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-faint">{formatNumber(data.inRange.reduce((a, w) => a + w.summary.sets, 0), 0)} sets logged in this range.</p>
            </div>
          </div>
        )}
      </Section>

      <Section title="Main exercises">
        <div className="grid gap-3 sm:grid-cols-2">
          {data.topExercises.map(([id, n]) => {
            const ex = exMap.get(id);
            const hist = exerciseHistory(data.inRange, id, settings.countWarmups);
            const useE1rm = ex?.type === 'weight_reps';
            const pts = hist.map((s) => ({ label: formatDate(s.at, { day: 'numeric', month: 'short' }), value: useE1rm ? toDisplayWeight(s.bestE1rm, settings.unit) : s.maxReps || s.maxDuration || s.maxDistance }));
            const last = hist[hist.length - 1];
            return (
              <Link key={id} to={`/exercises/${id}`} className="card block p-4 hover:border-faint">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-lg">{ex?.name ?? 'Unknown exercise'}</h3>
                  <ChevronRight size={18} className="shrink-0 text-faint" />
                </div>
                <p className="text-sm text-muted">
                  {n} session{n > 1 ? 's' : ''}
                  {useE1rm && last ? `, est. 1RM ${formatWeight(last.bestE1rm, settings.unit)}` : ''}
                </p>
                {pts.length > 1 && <TrendLine data={pts} height={110} format={(v) => (useE1rm ? `${formatNumber(v, 1)} ${settings.unit}` : formatNumber(v, 0))} ariaLabel={`${ex?.name} trend`} />}
              </Link>
            );
          })}
        </div>
      </Section>

      {weightPoints.length > 1 && (
        <Section title="Body weight" action={<Link to="/body" className="text-sm font-semibold text-accent-ink hover:underline">Body measurements</Link>}>
          <div className="card p-4">
            <TrendLine data={weightPoints} format={(v) => `${formatNumber(v, 1)} ${settings.unit}`} ariaLabel="Body weight over time" />
          </div>
        </Section>
      )}

      <Section title="Reports">
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to="/progress/report" className="card flex items-center gap-3 p-4 hover:border-faint">
            <FileBarChart className="text-accent-ink" />
            <span className="flex-1">
              <span className="block font-semibold">Monthly report</span>
              <span className="block text-sm text-muted">Totals, records and muscles for any month</span>
            </span>
            <ChevronRight size={18} className="text-faint" />
          </Link>
          <Link to="/progress/year" className="card flex items-center gap-3 p-4 hover:border-faint">
            <CalendarRange className="text-accent-ink" />
            <span className="flex-1">
              <span className="block font-semibold">Year in review</span>
              <span className="block text-sm text-muted">Your training year at a glance, total volume {formatVolume(workouts.reduce((a, w) => a + w.summary.volumeKg, 0), settings.unit)}</span>
            </span>
            <ChevronRight size={18} className="text-faint" />
          </Link>
        </div>
      </Section>
    </Page>
  );
}

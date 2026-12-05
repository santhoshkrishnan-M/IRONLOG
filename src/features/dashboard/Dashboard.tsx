import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, Play, Plus, Trophy, Timer } from 'lucide-react';
import clsx from 'clsx';
import { Page, Section } from '@/components/layout/Page';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Feedback';
import { Segmented, TextInput } from '@/components/ui/Form';
import { Bars, ChartCard } from '@/components/charts/Charts';
import { useExerciseMap, usePrTimeline, useRoutines, useSettings, useWorkouts } from '@/hooks/data';
import { useActiveWorkout } from '@/stores/activeWorkout';
import { useStartWorkout } from '@/features/workout/useStartWorkout';
import { WorkoutCard } from '@/features/history/WorkoutCard';
import { PrList } from '@/features/history/WorkoutView';
import { monthlyBuckets, weekStreak, weeklyBuckets } from '@/lib/calc';
import { addDays, formatDate, isoDate, startOfWeek, isSameDay } from '@/lib/dates';
import { formatDuration, formatNumber, formatVolume, toDisplayWeight } from '@/lib/units';
import { WEEKDAY_SHORT } from '@/lib/labels';
import { updateSettings } from '@/db/repo';
import { toast } from '@/stores/ui';

function greeting(name: string) {
  const h = new Date().getHours();
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name}` : part;
}

function Tile({ label, value, hint, testId }: { label: string; value: string; hint?: string; testId?: string }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="num mt-0.5 text-[32px] font-semibold leading-none" data-testid={testId}>
        {value}
      </p>
      {hint && <p className="mt-1 text-[13px] text-faint">{hint}</p>}
    </div>
  );
}

function Change({ now, before, fmt }: { now: number; before: number; fmt: (n: number) => string }) {
  if (!before && !now) return <span className="text-faint">No change</span>;
  const pct = before ? Math.round(((now - before) / before) * 100) : 100;
  const up = now >= before;
  return (
    <span className={clsx('inline-flex items-center gap-1', up ? 'text-good' : 'text-danger')}>
      {up ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
      {fmt(Math.abs(now - before))} ({up ? '+' : '-'}
      {Math.abs(pct)}%)
    </span>
  );
}

function Welcome() {
  const settings = useSettings();
  const [name, setName] = useState(settings.displayName);
  return (
    <section className="card mb-8 p-5" aria-labelledby="welcome-title">
      <h2 id="welcome-title" className="text-2xl">
        Welcome to IRONLOG
      </h2>
      <p className="mt-1 text-muted">Everything stays on this device. There are no accounts, limits or subscriptions.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="welcome-name">
            What should we call you?
          </label>
          <div className="flex gap-2">
            <TextInput id="welcome-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Your name (optional)" />
            <Button onClick={() => void updateSettings({ displayName: name.trim() }).then(() => toast.success('Saved.'))}>Save</Button>
          </div>
        </div>
        <div>
          <span className="label">Weight unit</span>
          <Segmented label="Weight unit" value={settings.unit} onChange={(u) => void updateSettings({ unit: u, distanceUnit: u === 'lb' ? 'mi' : 'km' })} options={[{ value: 'kg', label: 'Kilograms' }, { value: 'lb', label: 'Pounds' }]} />
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <ButtonLink to="/programs" variant="primary">
          Pick a program
        </ButtonLink>
        <ButtonLink to="/routines/new">Build a routine</ButtonLink>
      </div>
    </section>
  );
}

export default function Dashboard() {
  const settings = useSettings();
  const workouts = useWorkouts();
  const routines = useRoutines();
  const exMap = useExerciseMap();
  const session = useActiveWorkout((s) => s.session);
  const navigate = useNavigate();
  const { startEmpty, startFromRoutine } = useStartWorkout();
  const { events } = usePrTimeline(workouts, exMap);
  const [chart, setChart] = useState<'volume' | 'workouts' | 'duration'>('volume');

  const stats = useMemo(() => {
    const ws = workouts ?? [];
    const weeks = weeklyBuckets(ws, 10, settings.weekStartsOn);
    const months = monthlyBuckets(ws, 2);
    return {
      total: ws.length,
      volume: ws.reduce((a, w) => a + w.summary.volumeKg, 0),
      streak: weekStreak(ws, settings.weekStartsOn),
      weeks,
      thisMonth: months[1]!,
      lastMonth: months[0]!,
    };
  }, [workouts, settings.weekStartsOn]);

  if (!workouts || !routines) return <Spinner />;

  const weekStart = startOfWeek(Date.now(), settings.weekStartsOn);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const trainedDays = new Set(workouts.map((w) => isoDate(w.startedAt)));
  const thisWeek = stats.weeks[stats.weeks.length - 1]?.workouts ?? 0;
  const today = new Date().getDay();
  const scheduled = routines.filter((r) => r.days.includes(today));
  const doneToday = workouts.filter((w) => isSameDay(w.startedAt, Date.now()));
  const recentPrs = [...events].reverse().slice(0, 5);
  const chartData = stats.weeks.map((b) => ({
    label: b.label,
    detail: `Week of ${b.label}`,
    value: chart === 'volume' ? toDisplayWeight(b.volumeKg, settings.unit) : chart === 'workouts' ? b.workouts : Math.round(b.durationSec / 60),
  }));

  return (
    <Page title={greeting(settings.displayName)} subtitle={formatDate(Date.now(), { weekday: 'long', day: 'numeric', month: 'long' })}>
      {workouts.length === 0 && <Welcome />}

      <section aria-labelledby="today-title" className="card mb-8 p-5">
        <h2 id="today-title" className="text-2xl">
          Today
        </h2>
        {session ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted">
              <strong className="text-ink">{session.workout.name}</strong> is in progress.
            </p>
            <Button variant="primary" icon={<Timer size={18} />} onClick={() => navigate('/workout')}>
              Resume workout
            </Button>
          </div>
        ) : (
          <>
            {doneToday.length > 0 && (
              <p className="mt-1 text-muted">
                You trained today: {doneToday.map((w) => w.name).join(', ')}.
              </p>
            )}
            {scheduled.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {scheduled.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 rounded-lg bg-raised px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{r.name}</p>
                      <p className="truncate text-sm text-muted">{r.exercises.length} exercises, scheduled for {WEEKDAY_SHORT[today]}</p>
                    </div>
                    <Button variant="primary" size="sm" icon={<Play size={16} />} onClick={() => void startFromRoutine(r)}>
                      Start
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              !doneToday.length && <p className="mt-1 text-muted">Nothing scheduled. Start a workout whenever you’re ready.</p>
            )}
            <Button variant={scheduled.length ? 'secondary' : 'primary'} size="lg" block className="mt-4" icon={<Plus size={20} />} onClick={() => void startEmpty()} data-testid="quick-start">
              Quick start empty workout
            </Button>
          </>
        )}
      </section>

      <Section title="This week" action={<span className="text-sm text-muted">{thisWeek} of {settings.weeklyGoal} workouts</span>}>
        <div className="card p-4">
          <ol className="grid grid-cols-7 gap-2" aria-label="Workouts this week">
            {weekDays.map((d) => {
              const k = isoDate(d);
              const done = trainedDays.has(k);
              const isToday = k === isoDate(Date.now());
              return (
                <li key={k} className="flex flex-col items-center gap-1.5">
                  <span className={clsx('text-[12px]', isToday ? 'font-semibold text-ink' : 'text-faint')}>{WEEKDAY_SHORT[d.getDay()]}</span>
                  <span
                    className={clsx('flex h-9 w-9 items-center justify-center rounded-full num text-[15px]', done ? 'bg-accent font-bold text-on-accent' : 'bg-raised text-muted', isToday && !done && 'ring-2 ring-faint')}
                    aria-label={`${formatDate(d, { weekday: 'long' })}${done ? ', trained' : ''}`}
                  >
                    {d.getDate()}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-label="Weekly goal" aria-valuemin={0} aria-valuemax={settings.weeklyGoal} aria-valuenow={Math.min(thisWeek, settings.weeklyGoal)}>
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.min(100, (thisWeek / settings.weeklyGoal) * 100)}%` }} />
          </div>
        </div>
      </Section>

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Workouts" value={formatNumber(stats.total, 0)} hint="All time" testId="total-workouts" />
        <Tile label="Volume lifted" value={formatVolume(stats.volume, settings.unit)} hint="All time" />
        <Tile label="Week streak" value={String(stats.streak)} hint={stats.streak === 1 ? 'week in a row' : 'weeks in a row'} testId="week-streak" />
        <Tile label="This month" value={String(stats.thisMonth.workouts)} hint={`${formatDuration(stats.thisMonth.durationSec)} trained`} />
      </div>

      {workouts.length > 0 && (
        <>
          <div className="mb-8">
            <ChartCard
              title="Last 10 weeks"
              action={<Segmented size="sm" label="Chart metric" value={chart} onChange={setChart} options={[{ value: 'volume', label: 'Volume' }, { value: 'workouts', label: 'Workouts' }, { value: 'duration', label: 'Minutes' }]} />}
            >
              <Bars
                data={chartData}
                goal={chart === 'workouts' ? settings.weeklyGoal : undefined}
                format={(v) => (chart === 'volume' ? `${formatNumber(v, 0)} ${settings.unit}` : chart === 'workouts' ? `${v} workouts` : `${v} min`)}
                ariaLabel={`Weekly ${chart} for the last 10 weeks`}
              />
            </ChartCard>
          </div>

          <Section title="Progress this month">
            <div className="card divide-y divide-line">
              {[
                ['Workouts', stats.thisMonth.workouts, stats.lastMonth.workouts, (n: number) => String(n)] as const,
                ['Volume', stats.thisMonth.volumeKg, stats.lastMonth.volumeKg, (n: number) => formatVolume(n, settings.unit)] as const,
                ['Time trained', stats.thisMonth.durationSec, stats.lastMonth.durationSec, formatDuration] as const,
              ].map(([label, now, before, fmt]) => (
                <div key={label} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span>{label}</span>
                  <span className="text-right text-sm">
                    <span className="num mr-3 text-lg font-semibold">{fmt(now)}</span>
                    <Change now={now} before={before} fmt={fmt} />
                  </span>
                </div>
              ))}
              <Link to="/progress/report" className="block px-4 py-3 text-sm font-semibold text-accent-ink hover:underline">
                See the monthly report
              </Link>
            </div>
          </Section>

          {recentPrs.length > 0 && (
            <Section title="Recent records" action={<Trophy size={18} className="text-accent-ink" />}>
              <PrList prs={recentPrs} exMap={exMap} settings={settings} />
            </Section>
          )}

          <Section title="Recent workouts" action={<Link to="/history" className="text-sm font-semibold text-accent-ink hover:underline">See all</Link>}>
            <div className="space-y-3">
              {workouts.slice(0, 3).map((w) => (
                <WorkoutCard key={w.id} w={w} exMap={exMap} settings={settings} prCount={events.filter((e) => e.workoutId === w.id).length} />
              ))}
            </div>
          </Section>
        </>
      )}
    </Page>
  );
}

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays, Search, X } from 'lucide-react';
import clsx from 'clsx';
import { Page } from '@/components/layout/Page';
import { ButtonLink, IconButton } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Segmented, Select } from '@/components/ui/Form';
import { useExerciseMap, usePrTimeline, useRoutines, useSettings, useWorkouts } from '@/hooks/data';
import { WorkoutCard } from './WorkoutCard';
import { addDays, addMonths, isoDate, startOfMonth, startOfWeek, formatDate } from '@/lib/dates';
import { WEEKDAY_SHORT } from '@/lib/labels';

type Period = 'all' | '30' | '90' | '365';

export default function History() {
  const workouts = useWorkouts();
  const exMap = useExerciseMap();
  const settings = useSettings();
  const routines = useRoutines();
  const { events } = usePrTimeline(workouts, exMap);
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [q, setQ] = useState('');
  const [routine, setRoutine] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [day, setDay] = useState<string | null>(null);
  const [month, setMonth] = useState(() => startOfMonth(Date.now()));

  const prCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of events) m.set(e.workoutId, (m.get(e.workoutId) ?? 0) + 1);
    return m;
  }, [events]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const since = period === 'all' ? 0 : Date.now() - Number(period) * 86_400_000;
    return (workouts ?? []).filter((w) => {
      if (w.startedAt < since) return false;
      if (routine && w.routineId !== routine) return false;
      if (day && isoDate(w.startedAt) !== day) return false;
      if (!term) return true;
      const hay = [w.name, w.notes, ...w.exercises.map((e) => exMap.get(e.exerciseId)?.name ?? ''), ...w.exercises.map((e) => e.notes)].join(' ').toLowerCase();
      return hay.includes(term);
    });
  }, [workouts, q, routine, period, day, exMap]);

  const byDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of workouts ?? []) {
      const k = isoDate(w.startedAt);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }, [workouts]);

  const groups = useMemo(() => {
    const g = new Map<string, typeof filtered>();
    for (const w of filtered) {
      const k = formatDate(w.startedAt, { month: 'long', year: 'numeric' });
      g.set(k, [...(g.get(k) ?? []), w]);
    }
    return [...g.entries()];
  }, [filtered]);

  if (!workouts) return <Spinner />;

  const gridStart = startOfWeek(month, settings.weekStartsOn);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const monthCount = workouts.filter((w) => startOfMonth(w.startedAt).getTime() === month.getTime()).length;

  return (
    <Page title="History" actions={<Segmented label="View" value={view} onChange={setView} size="sm" options={[{ value: 'list', label: 'List' }, { value: 'calendar', label: 'Calendar' }]} />}>
      {workouts.length === 0 ? (
        <EmptyState icon={<CalendarDays />} title="No workouts yet" body="Finished workouts appear here with their sets, PRs and notes." action={<ButtonLink to="/train" variant="primary">Start a workout</ButtonLink>} />
      ) : (
        <>
          {view === 'calendar' && (
            <section aria-label="Workout calendar" className="card mb-5 p-3 sm:p-4">
              <div className="mb-3 flex items-center justify-between">
                <IconButton label="Previous month" onClick={() => setMonth((m) => addMonths(m, -1))}>
                  <ChevronLeft size={20} />
                </IconButton>
                <div className="text-center">
                  <h2 className="text-xl">{formatDate(month, { month: 'long', year: 'numeric' })}</h2>
                  <p className="text-sm text-muted">{monthCount} workout{monthCount === 1 ? '' : 's'}</p>
                </div>
                <IconButton label="Next month" onClick={() => setMonth((m) => addMonths(m, 1))}>
                  <ChevronRight size={20} />
                </IconButton>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center" role="grid">
                {Array.from({ length: 7 }, (_, i) => (
                  <div key={i} className="pb-1 text-[12px] text-faint" role="columnheader">
                    {WEEKDAY_SHORT[(i + settings.weekStartsOn) % 7]}
                  </div>
                ))}
                {days.map((d) => {
                  const k = isoDate(d);
                  const n = byDay.get(k) ?? 0;
                  const inMonth = d.getMonth() === month.getMonth();
                  const selected = day === k;
                  const today = k === isoDate(Date.now());
                  return (
                    <button
                      key={k}
                      type="button"
                      role="gridcell"
                      aria-selected={selected}
                      aria-label={`${formatDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}${n ? `, ${n} workout${n > 1 ? 's' : ''}` : ''}`}
                      disabled={!n}
                      onClick={() => setDay(selected ? null : k)}
                      className={clsx(
                        'relative flex aspect-square items-center justify-center rounded text-[15px] num',
                        !inMonth && 'opacity-35',
                        n ? 'bg-accent font-bold text-on-accent' : 'text-muted',
                        selected && 'ring-2 ring-ink ring-offset-2 ring-offset-surface',
                        today && !n && 'ring-1 ring-line',
                      )}
                    >
                      {d.getDate()}
                      {n > 1 && <span className="absolute right-1 top-0.5 text-[10px]">{n}</span>}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <div className="mb-4 space-y-2">
            <div className="relative">
              <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input type="search" className="input pl-10" placeholder="Search by name, exercise or note" aria-label="Search workouts" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select aria-label="Filter by routine" value={routine} onChange={(e) => setRoutine(e.target.value)}>
                <option value="">All routines</option>
                {(routines ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
              <Select aria-label="Filter by period" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
                <option value="all">All time</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="365">Last 12 months</option>
              </Select>
            </div>
            {day && (
              <button type="button" className="chip" aria-pressed="true" onClick={() => setDay(null)}>
                {formatDate(new Date(day + 'T00:00:00'))} <X size={14} />
                <span className="sr-only">Clear day filter</span>
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <EmptyState title="No matching workouts" body="Try a different search or filter." />
          ) : (
            groups.map(([label, list]) => (
              <section key={label} className="mb-6">
                <h2 className="mb-2 text-lg text-muted">
                  {label} <span className="text-faint">({list.length})</span>
                </h2>
                <div className="space-y-3">
                  {list.map((w) => (
                    <WorkoutCard key={w.id} w={w} exMap={exMap} settings={settings} prCount={prCounts.get(w.id)} />
                  ))}
                </div>
              </section>
            ))
          )}
        </>
      )}
    </Page>
  );
}

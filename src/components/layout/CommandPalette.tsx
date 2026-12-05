import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import clsx from 'clsx';
import { Dialog } from '@/components/ui/Dialog';
import { usePalette } from '@/stores/ui';
import { useExercises, useRoutines, useWorkouts } from '@/hooks/data';
import { formatDate } from '@/lib/dates';

interface Item {
  group: string;
  label: string;
  hint?: string;
  to: string;
}

const PAGES: Item[] = [
  { group: 'Pages', label: 'Home', to: '/' },
  { group: 'Pages', label: 'Train', hint: 'Start a workout, routines', to: '/train' },
  { group: 'Pages', label: 'History', to: '/history' },
  { group: 'Pages', label: 'Exercises', to: '/exercises' },
  { group: 'Pages', label: 'Progress', to: '/progress' },
  { group: 'Pages', label: 'Body measurements', to: '/body' },
  { group: 'Pages', label: 'Progress photos', to: '/body?tab=photos' },
  { group: 'Pages', label: 'Monthly report', to: '/progress/report' },
  { group: 'Pages', label: 'Year in review', to: '/progress/year' },
  { group: 'Pages', label: 'Program library', to: '/programs' },
  { group: 'Pages', label: 'Plate and 1RM calculators', to: '/tools' },
  { group: 'Pages', label: 'Settings', to: '/settings' },
  { group: 'Pages', label: 'Backup and restore', to: '/settings/data' },
  { group: 'Pages', label: 'New routine', to: '/routines/new' },
  { group: 'Pages', label: 'New custom exercise', to: '/exercises/new' },
];

export function CommandPalette() {
  const { open, setOpen } = usePalette();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const exercises = useExercises();
  const routines = useRoutines();
  const workouts = useWorkouts();

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const match = (s: string) => !term || s.toLowerCase().includes(term);
    const out: Item[] = [];
    out.push(...PAGES.filter((p) => match(p.label)).slice(0, term ? 6 : 8));
    if (term) {
      out.push(...(routines ?? []).filter((r) => match(r.name)).slice(0, 5).map((r) => ({ group: 'Routines', label: r.name, hint: `${r.exercises.length} exercises`, to: `/routines/${r.id}/edit` })));
      out.push(...(exercises ?? []).filter((e) => !e.archived && match(e.name)).slice(0, 8).map((e) => ({ group: 'Exercises', label: e.name, to: `/exercises/${e.id}` })));
      out.push(...(workouts ?? []).filter((w) => match(w.name) || match(w.notes)).slice(0, 5).map((w) => ({ group: 'Workouts', label: w.name, hint: formatDate(w.startedAt), to: `/history/${w.id}` })));
    }
    return out;
  }, [q, exercises, routines, workouts]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    setOpen(false);
    setQ('');
    navigate(item.to);
  };

  let lastGroup = '';
  return (
    <Dialog open={open} onClose={() => setOpen(false)} title="Search" variant="full" size="md" initialFocus="#palette-input">
      <div className="sticky top-0 z-10 -mx-4 bg-surface px-4 pb-2">
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            id="palette-input"
            aria-label="Search pages, exercises, routines and workouts"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={results[active] ? `pal-${active}` : undefined}
            className="input pl-10"
            placeholder="Search pages, exercises, routines, workouts"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              if (e.key === 'Enter') { e.preventDefault(); go(results[active]); }
            }}
          />
        </div>
      </div>
      <ul id="palette-list" role="listbox" aria-label="Results" className="mt-1">
        {results.length === 0 && <li className="py-8 text-center text-muted">No matches for “{q}”.</li>}
        {results.map((r, i) => {
          const header = r.group !== lastGroup ? r.group : null;
          lastGroup = r.group;
          return (
            <li key={`${r.group}-${r.to}-${i}`} role="presentation">
              {header && <p className="px-2 pb-1 pt-3 text-sm text-faint">{header}</p>}
              <button
                id={`pal-${i}`}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(r)}
                className={clsx('flex w-full items-center justify-between gap-3 rounded px-3 py-2.5 text-left', i === active && 'bg-raised')}
              >
                <span className="truncate">{r.label}</span>
                {r.hint && <span className="shrink-0 text-sm text-faint">{r.hint}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

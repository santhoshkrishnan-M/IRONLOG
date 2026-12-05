import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Plus, Search } from 'lucide-react';
import clsx from 'clsx';
import { Dialog } from './ui/Dialog';
import { Button } from './ui/Button';
import { Select } from './ui/Form';
import { useExercises, useWorkouts } from '@/hooks/data';
import { EQUIPMENT, MUSCLES, type Equipment, type Exercise, type Muscle } from '@/db/types';
import { EQUIPMENT_LABEL, MUSCLE_LABEL } from '@/lib/labels';

export function filterExercises(list: Exercise[], q: string, muscle: Muscle | '', equipment: Equipment | ''): Exercise[] {
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((e) => {
    if (e.archived) return false;
    if (muscle && !e.primaryMuscles.includes(muscle) && !e.secondaryMuscles.includes(muscle)) return false;
    if (equipment && e.equipment !== equipment) return false;
    if (!terms.length) return true;
    const hay = `${e.name} ${EQUIPMENT_LABEL[e.equipment]} ${e.primaryMuscles.map((m) => MUSCLE_LABEL[m]).join(' ')}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

interface PickerProps {
  open: boolean;
  onClose: () => void;
  onPick: (ids: string[]) => void;
  multi?: boolean;
  title?: string;
}

export function ExercisePicker({ open, onClose, onPick, multi = true, title = 'Add exercises' }: PickerProps) {
  const all = useExercises();
  const workouts = useWorkouts();
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<Muscle | ''>('');
  const [equipment, setEquipment] = useState<Equipment | ''>('');
  const [selected, setSelected] = useState<string[]>([]);

  // Recently used exercises float to the top when no search is active.
  const recent = useMemo(() => {
    const seen = new Map<string, number>();
    for (const w of (workouts ?? []).slice(0, 30)) for (const e of w.exercises) if (!seen.has(e.exerciseId)) seen.set(e.exerciseId, w.startedAt);
    return seen;
  }, [workouts]);

  const list = useMemo(() => {
    const filtered = filterExercises(all ?? [], q, muscle, equipment);
    if (q || muscle || equipment) return filtered;
    return [...filtered].sort((a, b) => (recent.get(b.id) ?? 0) - (recent.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  }, [all, q, muscle, equipment, recent]);

  const close = () => {
    setSelected([]);
    setQ('');
    onClose();
  };

  const toggle = (id: string) => {
    if (!multi) {
      onPick([id]);
      close();
      return;
    }
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      variant="full"
      size="lg"
      initialFocus="#picker-search"
      footer={
        multi ? (
          <Button
            variant="primary"
            block
            size="lg"
            disabled={!selected.length}
            onClick={() => {
              onPick(selected);
              close();
            }}
          >
            {selected.length ? `Add ${selected.length} exercise${selected.length > 1 ? 's' : ''}` : 'Select exercises'}
          </Button>
        ) : undefined
      }
    >
      <div className="sticky top-0 z-10 -mx-4 space-y-2 bg-surface px-4 pb-3">
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input id="picker-search" type="search" className="input pl-10" placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search exercises" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select aria-label="Filter by muscle" value={muscle} onChange={(e) => setMuscle(e.target.value as Muscle | '')}>
            <option value="">All muscles</option>
            {MUSCLES.map((m) => (
              <option key={m} value={m}>
                {MUSCLE_LABEL[m]}
              </option>
            ))}
          </Select>
          <Select aria-label="Filter by equipment" value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment | '')}>
            <option value="">All equipment</option>
            {EQUIPMENT.map((m) => (
              <option key={m} value={m}>
                {EQUIPMENT_LABEL[m]}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {!q && !muscle && !equipment && recent.size > 0 && <p className="pb-1 text-sm text-faint">Recently used first</p>}
      <ul className="divide-y divide-line" aria-label="Exercises">
        {list.map((e) => {
          const on = selected.includes(e.id);
          return (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => toggle(e.id)}
                aria-pressed={multi ? on : undefined}
                className={clsx('flex w-full items-center gap-3 py-3 text-left', on && 'text-ink')}
              >
                <span
                  className={clsx(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-sm font-semibold',
                    on ? 'border-accent bg-accent text-on-accent' : 'border-line text-muted',
                  )}
                  aria-hidden="true"
                >
                  {on ? <Check size={18} /> : e.name.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {e.primaryMuscles.map((m) => MUSCLE_LABEL[m]).join(', ')}, {EQUIPMENT_LABEL[e.equipment].toLowerCase()}
                    {e.isCustom ? ', custom' : ''}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {all && list.length === 0 && (
        <div className="py-10 text-center">
          <p className="text-muted">No exercises match your search.</p>
          <Link to="/exercises/new" onClick={close} className="mt-3 inline-flex items-center gap-1 font-semibold text-accent-ink">
            <Plus size={16} /> Create a custom exercise
          </Link>
        </div>
      )}
    </Dialog>
  );
}

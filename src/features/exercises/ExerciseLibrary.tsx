import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Select, Segmented } from '@/components/ui/Form';
import { filterExercises } from '@/components/ExercisePicker';
import { useExercises, useWorkouts } from '@/hooks/data';
import { CATEGORIES, EQUIPMENT, MUSCLES, type Category, type Equipment, type Muscle } from '@/db/types';
import { CATEGORY_LABEL, EQUIPMENT_LABEL, MUSCLE_LABEL } from '@/lib/labels';

export default function ExerciseLibrary() {
  const all = useExercises();
  const workouts = useWorkouts();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const muscle = (params.get('muscle') ?? '') as Muscle | '';
  const equipment = (params.get('equipment') ?? '') as Equipment | '';
  const category = (params.get('category') ?? '') as Category | '';
  const [scope, setScope] = useState<'all' | 'custom' | 'used'>('all');

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of workouts ?? []) for (const e of w.exercises) m.set(e.exerciseId, (m.get(e.exerciseId) ?? 0) + 1);
    return m;
  }, [workouts]);

  const list = useMemo(() => {
    let l = filterExercises(all ?? [], q, muscle, equipment);
    if (category) l = l.filter((e) => e.category === category);
    if (scope === 'custom') l = l.filter((e) => e.isCustom);
    if (scope === 'used') l = l.filter((e) => counts.has(e.id)).sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
    return l;
  }, [all, q, muscle, equipment, category, scope, counts]);

  if (!all) return <Spinner />;

  return (
    <Page title="Exercises" wide actions={<ButtonLink to="/exercises/new" variant="primary" size="sm" icon={<Plus size={18} />}>Custom</ButtonLink>} subtitle={`${all.filter((e) => !e.archived).length} exercises, ${all.filter((e) => e.isCustom && !e.archived).length} custom`}>
      <div className="mb-4 space-y-2">
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input type="search" className="input pl-10" placeholder="Search exercises" aria-label="Search exercises" value={q} onChange={(e) => setParam('q', e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Select aria-label="Muscle" value={muscle} onChange={(e) => setParam('muscle', e.target.value)}>
            <option value="">All muscles</option>
            {MUSCLES.map((m) => <option key={m} value={m}>{MUSCLE_LABEL[m]}</option>)}
          </Select>
          <Select aria-label="Equipment" value={equipment} onChange={(e) => setParam('equipment', e.target.value)}>
            <option value="">All equipment</option>
            {EQUIPMENT.map((m) => <option key={m} value={m}>{EQUIPMENT_LABEL[m]}</option>)}
          </Select>
          <Select aria-label="Category" value={category} onChange={(e) => setParam('category', e.target.value)} className="col-span-2 sm:col-span-1">
            <option value="">All categories</option>
            {CATEGORIES.map((m) => <option key={m} value={m}>{CATEGORY_LABEL[m]}</option>)}
          </Select>
        </div>
        <Segmented label="Show" value={scope} onChange={setScope} options={[{ value: 'all', label: 'All' }, { value: 'used', label: 'Used by me' }, { value: 'custom', label: 'Custom' }]} />
      </div>

      {list.length === 0 ? (
        <EmptyState title="No exercises found" body={scope === 'custom' ? 'You haven’t created any custom exercises yet.' : 'Try another search or filter.'} action={<ButtonLink to="/exercises/new">Create custom exercise</ButtonLink>} />
      ) : (
        <ul className="grid gap-x-6 sm:grid-cols-2 divide-y divide-line sm:divide-y-0" aria-label="Exercise list">
          {list.map((e) => (
            <li key={e.id} className="sm:border-b sm:border-line">
              <Link to={`/exercises/${e.id}`} className="flex items-center gap-3 py-3 hover:bg-raised/40 rounded">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-raised font-display text-lg font-bold text-muted" aria-hidden="true">
                  {e.name.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {e.primaryMuscles.map((m) => MUSCLE_LABEL[m]).join(', ')}, {EQUIPMENT_LABEL[e.equipment].toLowerCase()}
                  </span>
                </span>
                {e.isCustom && <span className="rounded bg-raised px-2 py-0.5 text-xs text-muted">Custom</span>}
                {counts.has(e.id) && <span className="text-sm text-faint num">{counts.get(e.id)}×</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

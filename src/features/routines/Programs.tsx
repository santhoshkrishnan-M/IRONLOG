import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { useExerciseMap } from '@/hooks/data';
import { PROGRAMS, programToRoutines } from '@/db/seed/programs';
import { saveFolder, saveRoutines } from '@/db/repo';
import { WEEKDAY_SHORT } from '@/lib/labels';
import { toast } from '@/stores/ui';

export default function Programs() {
  const exMap = useExerciseMap();
  const navigate = useNavigate();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const add = async (id: string) => {
    const p = PROGRAMS.find((x) => x.id === id);
    if (!p) return;
    setBusy(id);
    try {
      const folder = await saveFolder(p.name);
      const routines = programToRoutines(p, (exId) => exMap.get(exId)?.type === 'duration').map((r) => ({ ...r, folderId: folder.id }));
      await saveRoutines(routines);
      toast.success(`Added ${routines.length} routine${routines.length > 1 ? 's' : ''} in the “${p.name}” folder.`);
      navigate('/train');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Page title="Programs" back="/train" subtitle="Copy a program into your routines, then adjust it however you like.">
      <div className="space-y-3">
        {PROGRAMS.map((p) => (
          <article key={p.id} className="card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-2xl">{p.name}</h2>
                <p className="text-sm text-muted">
                  {p.level}, {p.daysPerWeek} days a week
                </p>
              </div>
              <Button variant="primary" size="sm" disabled={busy === p.id} onClick={() => void add(p.id)}>
                Add to my routines
              </Button>
            </div>
            <p className="mt-2 text-[15px]">{p.description}</p>
            <button type="button" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent-ink" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
              {open === p.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />} {open === p.id ? 'Hide' : 'Show'} {p.routines.length} routine{p.routines.length > 1 ? 's' : ''}
            </button>
            {open === p.id && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {p.routines.map((r) => (
                  <div key={r.name} className="rounded-lg bg-raised p-3">
                    <h3 className="text-lg">
                      {r.name} <span className="text-sm font-normal text-muted">{r.days.map((d) => WEEKDAY_SHORT[d]).join(', ')}</span>
                    </h3>
                    <ul className="mt-1 space-y-0.5 text-sm">
                      {r.exercises.map((e) => (
                        <li key={e.id} className="flex justify-between gap-2">
                          <span className="truncate">{exMap.get(e.id)?.name ?? e.id}</span>
                          <span className="shrink-0 text-muted">
                            {e.sets} × {Array.isArray(e.reps) ? `${e.reps[0]}-${e.reps[1]}` : exMap.get(e.id)?.type === 'duration' ? '45s' : e.reps}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </Page>
  );
}

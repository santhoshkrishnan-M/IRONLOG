import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Link2, MoreVertical, Plus, Repeat, StickyNote, Timer, Trash2, Unlink } from 'lucide-react';
import clsx from 'clsx';
import { Page } from '@/components/layout/Page';
import { Button, IconButton } from '@/components/ui/Button';
import { Menu } from '@/components/ui/Menu';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Field, NumberInput, Select, TextArea, TextInput } from '@/components/ui/Form';
import { ExercisePicker } from '@/components/ExercisePicker';
import { RestPicker } from '@/features/workout/ExerciseBlock';
import { useExerciseMap, useFolders, useSettings } from '@/hooks/data';
import { db } from '@/db/db';
import { deleteRoutine, saveRoutine } from '@/db/repo';
import type { Routine, RoutineExercise, RoutineSet, SetType } from '@/db/types';
import { blankRoutineSet, cleanSupersets, moveItem } from '@/lib/workoutOps';
import { SET_TYPE_LABEL, SET_TYPE_SHORT, WEEKDAY_SHORT, fieldsFor, weightFieldLabel } from '@/lib/labels';
import { formatClock, formatDuration, fromDisplayDistance, fromDisplayWeight, parseClock, toDisplayDistance, toDisplayWeight } from '@/lib/units';
import { uid } from '@/lib/id';
import { confirm, toast } from '@/stores/ui';

function emptyRoutine(): Routine {
  const now = Date.now();
  return { id: uid(), name: '', notes: '', folderId: null, days: [], exercises: [], order: now, createdAt: now, updatedAt: now };
}

export default function RoutineEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const exMap = useExerciseMap();
  const settings = useSettings();
  const folders = useFolders();
  const [routine, setRoutine] = useState<Routine | null>(id ? null : emptyRoutine());
  const [original, setOriginal] = useState<string>('');
  const [missing, setMissing] = useState(false);
  const [picker, setPicker] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [restFor, setRestFor] = useState<RoutineExercise | null>(null);
  const [notesOpen, setNotesOpen] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setOriginal(JSON.stringify(routine));
      return;
    }
    void db.routines.get(id).then((r) => {
      if (!r) setMissing(true);
      else {
        setRoutine(r);
        setOriginal(JSON.stringify(r));
        setNotesOpen(new Set(r.exercises.filter((e) => e.notes).map((e) => e.id)));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (missing) return <Page title="Routine" back="/train"><EmptyState title="Routine not found" body="It may have been deleted." /></Page>;
  if (!routine) return <Spinner />;

  const set = (fn: (r: Routine) => Routine) => setRoutine((r) => (r ? fn(r) : r));
  const patchEx = (exId: string, fn: (e: RoutineExercise) => RoutineExercise) => set((r) => ({ ...r, exercises: r.exercises.map((e) => (e.id === exId ? fn(e) : e)) }));
  const patchSet = (exId: string, setId: string, patch: Partial<RoutineSet>) => patchEx(exId, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) }));
  const dirty = JSON.stringify(routine) !== original;

  const onSave = async () => {
    setError(null);
    if (!routine.name.trim()) return setError('Give the routine a name.');
    if (!routine.exercises.length) return setError('Add at least one exercise.');
    for (const e of routine.exercises) {
      for (const s of e.sets) if (s.repsMin != null && s.repsMax != null && s.repsMax < s.repsMin) return setError(`${exMap.get(e.exerciseId)?.name}: the rep range maximum is below the minimum.`);
    }
    try {
      await saveRoutine(routine);
      toast.success(id ? 'Routine saved.' : 'Routine created.');
      navigate('/train', { replace: true });
    } catch (e) {
      toast.error(e);
    }
  };

  const onCancel = async () => {
    if (dirty && !(await confirm({ title: 'Discard changes?', body: 'Your changes to this routine will be lost.', confirmLabel: 'Discard changes', danger: true }))) return;
    navigate(-1);
  };

  const toggleSuperset = (i: number) =>
    set((r) => {
      const list = [...r.exercises];
      const cur = list[i]!;
      const next = list[i + 1];
      if (cur.supersetId) list[i] = { ...cur, supersetId: null };
      else if (next) {
        const sid = next.supersetId ?? uid();
        list[i] = { ...cur, supersetId: sid };
        list[i + 1] = { ...next, supersetId: sid };
      }
      return { ...r, exercises: cleanSupersets(list) };
    });

  return (
    <Page
      title={id ? 'Edit routine' : 'New routine'}
      back
      actions={
        <Button variant="primary" size="sm" onClick={() => void onSave()}>
          Save
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Routine name" htmlFor="r-name">
          <TextInput id="r-name" value={routine.name} maxLength={120} placeholder="For example, Push day" onChange={(e) => set((r) => ({ ...r, name: e.target.value }))} />
        </Field>
        <Field label="Notes" htmlFor="r-notes" hint="Shown every time you start this routine.">
          <TextArea id="r-notes" value={routine.notes} maxLength={5000} onChange={(e) => set((r) => ({ ...r, notes: e.target.value }))} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <span className="label" id="days-label">
              Schedule
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="days-label">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                const on = routine.days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    className="chip min-w-[48px] justify-center"
                    onClick={() => set((r) => ({ ...r, days: on ? r.days.filter((x) => x !== d) : [...r.days, d] }))}
                  >
                    {WEEKDAY_SHORT[d]}
                  </button>
                );
              })}
            </div>
          </div>
          <Field label="Folder" htmlFor="r-folder">
            <Select id="r-folder" value={routine.folderId ?? ''} onChange={(e) => set((r) => ({ ...r, folderId: e.target.value || null }))}>
              <option value="">My routines</option>
              {(folders ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>

      <h2 className="mb-3 mt-8 text-2xl">Exercises</h2>
      <div className="space-y-3">
        {routine.exercises.map((re, i) => {
          const ex = exMap.get(re.exerciseId);
          const type = ex?.type ?? 'weight_reps';
          const fields = fieldsFor(type);
          let n = 0;
          return (
            <section key={re.id} className={clsx('card p-3 sm:p-4', re.supersetId && 'border-l-4 border-l-accent')} aria-label={ex?.name ?? 'Exercise'}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 pt-1">
                  {re.supersetId && <p className="text-sm font-semibold text-accent-ink">Superset</p>}
                  <h3 className="text-xl leading-tight">{ex?.name ?? 'Unknown exercise'}</h3>
                  <button type="button" className="mt-1 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink" onClick={() => setRestFor(re)}>
                    <Timer size={15} /> {re.restSec ? `Rest ${formatDuration(re.restSec)}` : 'Rest timer off'}
                  </button>
                </div>
                <Menu
                  label={`Options for ${ex?.name ?? 'exercise'}`}
                  trigger={(t) => (
                    <IconButton label={t['aria-label']} onClick={t.onClick} aria-expanded={t['aria-expanded']} aria-haspopup="menu" aria-controls={t['aria-controls']}>
                      <MoreVertical size={20} />
                    </IconButton>
                  )}
                  items={[
                    { label: notesOpen.has(re.id) ? 'Hide note' : 'Add note', icon: <StickyNote />, onSelect: () => setNotesOpen((s) => { const c = new Set(s); if (c.has(re.id)) c.delete(re.id); else c.add(re.id); return c; }) },
                    { label: 'Rest timer', icon: <Timer />, onSelect: () => setRestFor(re) },
                    { label: re.supersetId ? 'Remove from superset' : 'Superset with next', icon: re.supersetId ? <Unlink /> : <Link2 />, disabled: !re.supersetId && i === routine.exercises.length - 1, onSelect: () => toggleSuperset(i) },
                    { label: 'Move up', icon: <ArrowUp />, disabled: i === 0, onSelect: () => set((r) => ({ ...r, exercises: cleanSupersets(moveItem(r.exercises, i, i - 1)) })) },
                    { label: 'Move down', icon: <ArrowDown />, disabled: i === routine.exercises.length - 1, onSelect: () => set((r) => ({ ...r, exercises: cleanSupersets(moveItem(r.exercises, i, i + 1)) })) },
                    { label: 'Replace exercise', icon: <Repeat />, onSelect: () => setReplacing(re.id) },
                    { label: 'Remove exercise', icon: <Trash2 />, danger: true, onSelect: () => set((r) => ({ ...r, exercises: cleanSupersets(r.exercises.filter((e) => e.id !== re.id)) })) },
                  ]}
                />
              </div>
              {notesOpen.has(re.id) && (
                <TextArea className="mt-2 min-h-[64px]" aria-label="Exercise note" value={re.notes} maxLength={2000} onChange={(e) => patchEx(re.id, (x) => ({ ...x, notes: e.target.value }))} />
              )}
              <div className="mt-3 space-y-1">
                <div className="grid grid-cols-[36px_1fr_1fr_44px] gap-2 px-1 text-[13px] font-medium text-faint" aria-hidden="true">
                  <span className="text-center">Set</span>
                  <span className="text-center">{fields.includes('weight') ? weightFieldLabel(type, settings.unit) : fields.includes('distance') ? settings.distanceUnit : ''}</span>
                  <span className="text-center">{fields.includes('reps') ? 'Rep range' : 'Time'}</span>
                  <span />
                </div>
                {re.sets.map((s, idx) => {
                  const label = SET_TYPE_SHORT[s.type] || String(++n);
                  const cls = 'h-10 w-full min-w-0 rounded bg-raised text-center num text-lg outline-none focus:ring-2 focus:ring-accent placeholder:text-faint';
                  return (
                    <div key={s.id} className="grid grid-cols-[36px_1fr_1fr_44px] items-center gap-2 px-1">
                      <Menu
                        label={`Set type, set ${label}`}
                        align="left"
                        trigger={(t) => (
                          <button type="button" {...t} className={clsx('h-10 w-9 rounded font-display text-lg font-bold hover:bg-raised', s.type === 'warmup' && 'text-warmup', s.type === 'drop' && 'text-drop', s.type === 'failure' && 'text-failure')}>
                            {label}
                          </button>
                        )}
                        items={(['warmup', 'normal', 'drop', 'failure'] as SetType[]).map((t) => ({ label: SET_TYPE_LABEL[t], onSelect: () => patchSet(re.id, s.id, { type: t }) }))}
                      />
                      {fields.includes('weight') ? (
                        <NumberInput bare className={cls} aria-label="Target weight" placeholder="Any" value={s.weight == null ? null : toDisplayWeight(s.weight, settings.unit)} onValue={(v) => patchSet(re.id, s.id, { weight: v == null ? null : fromDisplayWeight(v, settings.unit) })} />
                      ) : fields.includes('distance') ? (
                        <NumberInput bare className={cls} aria-label="Target distance" placeholder="Any" value={s.distanceM == null ? null : toDisplayDistance(s.distanceM, settings.distanceUnit)} onValue={(v) => patchSet(re.id, s.id, { distanceM: v == null ? null : fromDisplayDistance(v, settings.distanceUnit) })} />
                      ) : (
                        <span />
                      )}
                      {fields.includes('reps') ? (
                        <div className="flex items-center gap-1">
                          <NumberInput bare decimals={false} className={cls} aria-label="Minimum reps" placeholder="8" value={s.repsMin} onValue={(v) => patchSet(re.id, s.id, { repsMin: v })} />
                          <span className="text-faint" aria-hidden="true">
                            to
                          </span>
                          <NumberInput bare decimals={false} className={cls} aria-label="Maximum reps (optional)" placeholder="-" value={s.repsMax} onValue={(v) => patchSet(re.id, s.id, { repsMax: v })} />
                        </div>
                      ) : (
                        <input
                          className={cls}
                          aria-label="Target time (minutes:seconds)"
                          placeholder="0:45"
                          defaultValue={s.durationSec != null ? formatClock(s.durationSec) : ''}
                          onBlur={(e) => patchSet(re.id, s.id, { durationSec: parseClock(e.target.value) })}
                        />
                      )}
                      <IconButton
                        label="Delete set"
                        tone="danger"
                        onClick={() => {
                          patchEx(re.id, (x) => ({ ...x, sets: x.sets.filter((y) => y.id !== s.id) }));
                          toast.success('Set deleted.', {
                            label: 'Undo',
                            run: () =>
                              patchEx(re.id, (x) => {
                                if (x.sets.some((y) => y.id === s.id)) return x;
                                const next = [...x.sets];
                                next.splice(Math.max(0, Math.min(idx, next.length)), 0, s);
                                return { ...x, sets: next };
                              }),
                          });
                        }}
                      >
                        <Trash2 size={18} />
                      </IconButton>
                    </div>
                  );
                })}
              </div>
              <Button
                block
                className="mt-2"
                icon={<Plus size={18} />}
                onClick={() => patchEx(re.id, (x) => {
                  const last = x.sets[x.sets.length - 1];
                  return { ...x, sets: [...x.sets, blankRoutineSet({ weight: last?.weight ?? null, repsMin: last?.repsMin ?? null, repsMax: last?.repsMax ?? null, durationSec: last?.durationSec ?? null, distanceM: last?.distanceM ?? null })] };
                })}
              >
                Add set
              </Button>
            </section>
          );
        })}
      </div>
      <Button variant="outline" size="lg" block className="mt-3" icon={<Plus size={20} />} onClick={() => setPicker(true)}>
        Add exercise
      </Button>

      {error && (
        <p role="alert" className="mt-4 text-danger">
          {error}
        </p>
      )}
      <div className="mt-6 flex gap-2">
        <Button variant="ghost" block onClick={() => void onCancel()}>
          Cancel
        </Button>
        <Button variant="primary" block onClick={() => void onSave()}>
          Save routine
        </Button>
      </div>
      {id && (
        <Button
          variant="danger"
          block
          className="mt-3"
          icon={<Trash2 size={18} />}
          onClick={async () => {
            if (await confirm({ title: 'Delete routine?', body: 'Workouts you logged from it stay in your history.', confirmLabel: 'Delete', danger: true })) {
              await deleteRoutine(routine.id);
              toast.success('Routine deleted.');
              navigate('/train', { replace: true });
            }
          }}
        >
          Delete routine
        </Button>
      )}

      <ExercisePicker
        open={picker}
        onClose={() => setPicker(false)}
        onPick={(ids) =>
          set((r) => ({
            ...r,
            exercises: [
              ...r.exercises,
              ...ids.map((exerciseId) => ({
                id: uid(),
                exerciseId,
                notes: '',
                restSec: settings.defaultRestSec || null,
                supersetId: null,
                sets: Array.from({ length: 3 }, () => blankRoutineSet(exMap.get(exerciseId)?.type === 'duration' ? { durationSec: 45 } : { repsMin: 8, repsMax: 12 })),
              })),
            ],
          }))
        }
      />
      <ExercisePicker open={!!replacing} multi={false} title="Replace exercise" onClose={() => setReplacing(null)} onPick={([eid]) => replacing && eid && patchEx(replacing, (x) => ({ ...x, exerciseId: eid }))} />
      <RestPicker open={!!restFor} onClose={() => setRestFor(null)} value={restFor?.restSec ?? null} onPick={(v) => restFor && patchEx(restFor.id, (x) => ({ ...x, restSec: v }))} />
    </Page>
  );
}

import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Page } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Field, Select, TextArea, TextInput } from '@/components/ui/Form';
import { MuscleMap } from '@/components/MuscleMap';
import { db } from '@/db/db';
import { saveCustomExercise, type ExerciseInput } from '@/db/repo';
import { CATEGORIES, EQUIPMENT, EXERCISE_TYPES, MUSCLES, type Muscle } from '@/db/types';
import { CATEGORY_LABEL, EQUIPMENT_LABEL, EXERCISE_TYPE_LABEL, MUSCLE_LABEL } from '@/lib/labels';
import { toUserMessage } from '@/lib/errors';
import { toast } from '@/stores/ui';

const EMPTY: ExerciseInput = { name: '', type: 'weight_reps', category: 'strength', equipment: 'barbell', primaryMuscles: [], secondaryMuscles: [], instructions: [], pinnedNote: '' };

function MuscleChips({ label, value, onChange, exclude = [] }: { label: string; value: Muscle[]; onChange: (v: Muscle[]) => void; exclude?: Muscle[] }) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {MUSCLES.filter((m) => !exclude.includes(m)).map((m) => {
          const on = value.includes(m);
          return (
            <button key={m} type="button" className="chip" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== m) : [...value, m])}>
              {MUSCLE_LABEL[m]}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function ExerciseForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState<ExerciseInput | null>(id ? null : EMPTY);
  const [steps, setSteps] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    void db.exercises.get(id).then((e) => {
      if (!e || !e.isCustom) return setNotFound(true);
      setForm({ name: e.name, type: e.type, category: e.category, equipment: e.equipment, primaryMuscles: e.primaryMuscles, secondaryMuscles: e.secondaryMuscles, instructions: e.instructions, pinnedNote: e.pinnedNote });
      setSteps(e.instructions.join('\n'));
    });
  }, [id]);

  if (notFound) return <Page title="Edit exercise" back="/exercises"><EmptyState title="This exercise can’t be edited" body="Only custom exercises can be edited." /></Page>;
  if (!form) return <Spinner />;
  const set = <K extends keyof ExerciseInput>(k: K, v: ExerciseInput[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const saved = await saveCustomExercise({ ...form, instructions: steps.split('\n') }, id);
      toast.success(id ? 'Exercise updated.' : 'Exercise created.');
      navigate(`/exercises/${saved.id}`, { replace: true });
    } catch (err) {
      setError(toUserMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page title={id ? 'Edit exercise' : 'New exercise'} back>
      <form onSubmit={(e) => void onSubmit(e)} className="space-y-5" noValidate>
        <Field label="Name" htmlFor="ex-name">
          <TextInput id="ex-name" required maxLength={80} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="For example, Zercher squat" invalid={!!error && !form.name.trim()} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="What you log" htmlFor="ex-type">
            <Select id="ex-type" value={form.type} onChange={(e) => set('type', e.target.value as ExerciseInput['type'])}>
              {EXERCISE_TYPES.map((t) => <option key={t} value={t}>{EXERCISE_TYPE_LABEL[t]}</option>)}
            </Select>
          </Field>
          <Field label="Equipment" htmlFor="ex-eq">
            <Select id="ex-eq" value={form.equipment} onChange={(e) => set('equipment', e.target.value as ExerciseInput['equipment'])}>
              {EQUIPMENT.map((t) => <option key={t} value={t}>{EQUIPMENT_LABEL[t]}</option>)}
            </Select>
          </Field>
          <Field label="Category" htmlFor="ex-cat">
            <Select id="ex-cat" value={form.category} onChange={(e) => set('category', e.target.value as ExerciseInput['category'])}>
              {CATEGORIES.map((t) => <option key={t} value={t}>{CATEGORY_LABEL[t]}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-[1fr_200px]">
          <div className="space-y-5">
            <MuscleChips label="Primary muscles" value={form.primaryMuscles} onChange={(v) => set('primaryMuscles', v)} />
            <MuscleChips label="Secondary muscles (optional)" value={form.secondaryMuscles} exclude={form.primaryMuscles} onChange={(v) => set('secondaryMuscles', v)} />
          </div>
          <div className="card h-fit p-3">
            <MuscleMap primary={form.primaryMuscles} secondary={form.secondaryMuscles} className="w-full" />
          </div>
        </div>
        <Field label="Instructions (optional)" htmlFor="ex-steps" hint="One step per line.">
          <TextArea id="ex-steps" value={steps} onChange={(e) => setSteps(e.target.value)} rows={4} maxLength={5000} />
        </Field>
        <Field label="Pinned note (optional)" htmlFor="ex-note" hint="Shown every time you add this exercise to a workout.">
          <TextInput id="ex-note" value={form.pinnedNote} maxLength={500} onChange={(e) => set('pinnedNote', e.target.value)} />
        </Field>
        {error && (
          <p role="alert" className="rounded bg-danger/10 px-3 py-2 text-danger">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button variant="ghost" block onClick={() => navigate(-1)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" block disabled={saving}>
            {id ? 'Save changes' : 'Create exercise'}
          </Button>
        </div>
      </form>
    </Page>
  );
}

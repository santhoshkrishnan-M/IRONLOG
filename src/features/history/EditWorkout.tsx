import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Page } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Field, TextArea, TextInput } from '@/components/ui/Form';
import { useWorkout } from '@/hooks/data';
import { WorkoutEditor } from '@/features/workout/WorkoutEditor';
import type { Workout } from '@/db/types';
import { saveWorkout } from '@/db/repo';
import { fromLocalInputValue, toLocalInputValue } from '@/lib/dates';
import { confirm, toast } from '@/stores/ui';

/** Edits a finished workout: sets, exercises, name, notes and times. */
export default function EditWorkout() {
  const { id } = useParams();
  const original = useWorkout(id);
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Workout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (original && !draft) setDraft(original);
  }, [original, draft]);

  const update = useCallback((fn: (w: Workout) => Workout) => setDraft((d) => (d ? fn(d) : d)), []);

  if (original === undefined || (original && !draft)) return <Spinner />;
  if (!original || !draft) return <Page title="Edit workout" back="/history"><EmptyState title="Workout not found" /></Page>;

  const dirty = JSON.stringify(draft) !== JSON.stringify(original);
  const durationMin = draft.endedAt ? Math.round((draft.endedAt - draft.startedAt) / 60000) : 0;

  const onSave = async () => {
    setError(null);
    if (!draft.name.trim()) return setError('Give the workout a name.');
    if (!draft.exercises.some((e) => e.sets.some((s) => s.completed))) return setError('A saved workout needs at least one completed set.');
    setSaving(true);
    try {
      await saveWorkout(draft);
      toast.success('Workout updated.');
      navigate(`/history/${draft.id}`, { replace: true });
    } catch (e) {
      toast.error(e);
    } finally {
      setSaving(false);
    }
  };

  const onCancel = async () => {
    if (dirty && !(await confirm({ title: 'Discard changes?', body: 'Your edits to this workout will be lost.', confirmLabel: 'Discard changes', danger: true }))) return;
    navigate(-1);
  };

  return (
    <Page
      title="Edit workout"
      back
      actions={
        <Button variant="primary" size="sm" onClick={() => void onSave()} disabled={saving || !dirty}>
          Save
        </Button>
      }
    >
      <div className="mb-5 space-y-4">
        <Field label="Name" htmlFor="ew-name">
          <TextInput id="ew-name" value={draft.name} maxLength={120} onChange={(e) => update((w) => ({ ...w, name: e.target.value }))} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Started" htmlFor="ew-start">
            <TextInput
              id="ew-start"
              type="datetime-local"
              value={toLocalInputValue(draft.startedAt)}
              onChange={(e) => {
                const t = fromLocalInputValue(e.target.value);
                if (t != null) update((w) => ({ ...w, startedAt: t, endedAt: w.endedAt != null ? t + (w.endedAt - w.startedAt) : null }));
              }}
            />
          </Field>
          <Field label="Duration (minutes)" htmlFor="ew-dur">
            <TextInput
              id="ew-dur"
              type="number"
              inputMode="numeric"
              min={1}
              max={1440}
              value={durationMin}
              onChange={(e) => {
                const m = Math.max(1, Math.min(1440, Number(e.target.value) || 1));
                update((w) => ({ ...w, endedAt: w.startedAt + m * 60000 }));
              }}
            />
          </Field>
        </div>
        <Field label="Notes" htmlFor="ew-notes">
          <TextArea id="ew-notes" value={draft.notes} maxLength={5000} onChange={(e) => update((w) => ({ ...w, notes: e.target.value }))} />
        </Field>
      </div>
      <WorkoutEditor workout={draft} update={update} live={false} />
      {error && (
        <p role="alert" className="mt-4 text-danger">
          {error}
        </p>
      )}
      <div className="mt-6 flex gap-2">
        <Button variant="ghost" block onClick={() => void onCancel()}>
          Cancel
        </Button>
        <Button variant="primary" block onClick={() => void onSave()} disabled={saving || !dirty}>
          Save changes
        </Button>
      </div>
    </Page>
  );
}

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/Feedback';
import { useExerciseMap } from '@/hooks/data';
import { parseRoutinePayload, payloadToRoutine, type RoutinePayload } from '@/lib/routineShare';
import { db } from '@/db/db';
import { saveRoutine } from '@/db/repo';
import { toUserMessage } from '@/lib/errors';
import { toast } from '@/stores/ui';

export function RoutineImport({ open, text, encoded, onClose }: { open: boolean; text: string | null; encoded: string | null; onClose: () => void }) {
  const exMap = useExerciseMap();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const parsed = useMemo((): { ok: RoutinePayload } | { error: string } | null => {
    if (!open) return null;
    try {
      if (encoded) return { ok: parseRoutinePayload(encoded, true) };
      if (text) return { ok: parseRoutinePayload(text) };
    } catch (e) {
      return { error: toUserMessage(e) };
    }
    return null;
  }, [open, text, encoded]);

  const payload = parsed && 'ok' in parsed ? parsed.ok : null;
  const nameOf = (id: string) => exMap.get(id)?.name ?? payload?.customExercises.find((c) => c.id === id)?.name ?? 'Unknown exercise';

  const save = async () => {
    if (!payload) return;
    setSaving(true);
    try {
      const { routine, newExercises } = payloadToRoutine(payload, exMap);
      if (newExercises.length) await db.exercises.bulkAdd(newExercises);
      await saveRoutine(routine);
      toast.success(`Added “${routine.name}” to your routines.`);
      onClose();
      navigate(`/routines/${routine.id}/edit`);
    } catch (e) {
      toast.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Import routine"
      footer={
        payload ? (
          <Button variant="primary" onClick={() => void save()} disabled={saving}>
            Save to my routines
          </Button>
        ) : undefined
      }
    >
      {parsed && 'error' in parsed && <ErrorState title="Can’t import this routine" message={parsed.error} />}
      {payload && (
        <div>
          <h3 className="text-2xl">{payload.routine.name}</h3>
          {payload.routine.notes && <p className="mt-1 whitespace-pre-wrap text-muted">{payload.routine.notes}</p>}
          <ul className="mt-4 space-y-2">
            {payload.routine.exercises.map((e, i) => (
              <li key={i} className="flex justify-between gap-3 rounded bg-raised px-3 py-2">
                <span className="truncate">{nameOf(e.exerciseId)}</span>
                <span className="shrink-0 text-muted">{e.sets.length} sets</span>
              </li>
            ))}
          </ul>
          {payload.customExercises.length > 0 && <p className="mt-3 text-sm text-muted">Includes {payload.customExercises.length} custom exercise(s), which will be added to your library if you don’t have them.</p>}
        </div>
      )}
    </Dialog>
  );
}

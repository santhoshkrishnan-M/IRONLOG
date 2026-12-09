import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Calculator, Link2, MoreVertical, Pin, Plus, Repeat, StickyNote, Timer, Trash2, Flame, Unlink } from 'lucide-react';
import clsx from 'clsx';
import type { Exercise, Settings, WorkoutExercise, WorkoutSet } from '@/db/types';
import { Menu } from '@/components/ui/Menu';
import { IconButton, Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { TextArea } from '@/components/ui/Form';
import { SetRow, setGridColumns } from './SetRow';
import { fieldsFor, weightFieldLabel } from '@/lib/labels';
import { formatDuration } from '@/lib/units';
import { PlateCalculator } from '@/features/tools/PlateCalculator';
import { setPinnedNote } from '@/db/repo';
import { toast } from '@/stores/ui';

export const REST_OPTIONS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];

export function RestPicker({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: number | null; onPick: (v: number | null) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Rest timer" size="sm">
      <p className="mb-3 text-muted">Starts after each completed set of this exercise.</p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Rest duration">
        {REST_OPTIONS.map((s) => {
          const v = s === 0 ? null : s;
          const on = (value ?? null) === v;
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                onPick(v);
                onClose();
              }}
              className={clsx('h-12 rounded border font-semibold', on ? 'border-accent bg-accent/15' : 'border-line hover:bg-raised')}
            >
              {s === 0 ? 'Off' : formatDuration(s)}
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}

const BARBELL_LIKE = new Set(['barbell', 'ez_bar', 'trap_bar', 'smith_machine']);

interface Props {
  we: WorkoutExercise;
  index: number;
  total: number;
  exercise: Exercise | undefined;
  settings: Settings;
  previous: WorkoutSet[];
  prSetIds: Set<string>;
  supersetLabel: string | null;
  live: boolean;
  openSwipeId: string | null;
  onSetChange: (weId: string, setId: string, patch: Partial<WorkoutSet>) => void;
  onToggle: (weId: string, setId: string) => void;
  onRemoveSet: (weId: string, setId: string) => void;
  onSwipeOpen: (setId: string) => void;
  onAddSet: (weId: string) => void;
  onPatch: (weId: string, patch: Partial<WorkoutExercise>) => void;
  onMove: (weId: string, delta: -1 | 1) => void;
  onRemove: (weId: string) => void;
  onReplace: (weId: string) => void;
  onSuperset: (weId: string) => void;
  onWarmup: (weId: string) => void;
}

export const ExerciseBlock = memo(function ExerciseBlock(p: Props) {
  const { we, exercise, settings } = p;
  const [restOpen, setRestOpen] = useState(false);
  const [plateOpen, setPlateOpen] = useState(false);
  const [showNotes, setShowNotes] = useState(!!we.notes);
  const type = exercise?.type ?? 'weight_reps';
  const fields = fieldsFor(type);
  const showRpe = settings.rpeEnabled && fields.includes('reps');
  const showDelete = settings.showSetDelete ?? true;
  const name = exercise?.name ?? 'Unknown exercise';
  const working = we.sets.find((s) => s.type !== 'warmup' && s.weight);
  let n = 0;
  const numbers = we.sets.map((s) => (s.type === 'warmup' ? 0 : ++n));
  const header = (f: string) => {
    if (f === 'weight') return weightFieldLabel(type, settings.unit);
    if (f === 'reps') return 'Reps';
    if (f === 'distance') return settings.distanceUnit;
    return 'Time';
  };

  return (
    <section
      aria-label={name}
      data-exercise-block={we.id}
      className={clsx('card scroll-mt-28 p-3 sm:p-4', we.supersetId && 'border-l-4 border-l-accent')}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 pt-1">
          {p.supersetLabel && <p className="mb-0.5 text-sm font-semibold text-accent-ink">{p.supersetLabel}</p>}
          <h3 className="text-[22px] leading-tight">
            {exercise ? (
              <Link to={`/exercises/${exercise.id}`} className="hover:underline underline-offset-2">
                {name}
              </Link>
            ) : (
              name
            )}
          </h3>
          <button type="button" onClick={() => setRestOpen(true)} className="mt-1 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <Timer size={15} />
            {we.restSec ? `Rest ${formatDuration(we.restSec)}` : 'Rest timer off'}
          </button>
        </div>
        <Menu
          label={`Options for ${name}`}
          trigger={(t) => (
            <IconButton label={t['aria-label']} onClick={t.onClick} aria-expanded={t['aria-expanded']} aria-haspopup="menu" aria-controls={t['aria-controls']}>
              <MoreVertical size={20} />
            </IconButton>
          )}
          items={[
            { label: showNotes ? 'Hide note' : 'Add note', icon: <StickyNote />, onSelect: () => setShowNotes((s) => !s) },
            ...(exercise && we.notes
              ? [{ label: 'Pin note to exercise', icon: <Pin />, onSelect: () => void setPinnedNote(exercise.id, we.notes).then(() => toast.success('Note pinned. It will appear next time.')) }]
              : []),
            { label: 'Rest timer', icon: <Timer />, onSelect: () => setRestOpen(true) },
            ...(fields.includes('weight') && type === 'weight_reps' ? [{ label: 'Add warm-up sets', icon: <Flame />, onSelect: () => p.onWarmup(we.id) }] : []),
            ...(exercise && BARBELL_LIKE.has(exercise.equipment) ? [{ label: 'Plate calculator', icon: <Calculator />, onSelect: () => setPlateOpen(true) }] : []),
            {
              label: we.supersetId ? 'Remove from superset' : 'Superset with next',
              icon: we.supersetId ? <Unlink /> : <Link2 />,
              disabled: !we.supersetId && p.index === p.total - 1,
              onSelect: () => p.onSuperset(we.id),
            },
            { label: 'Move up', icon: <ArrowUp />, disabled: p.index === 0, onSelect: () => p.onMove(we.id, -1) },
            { label: 'Move down', icon: <ArrowDown />, disabled: p.index === p.total - 1, onSelect: () => p.onMove(we.id, 1) },
            { label: 'Replace exercise', icon: <Repeat />, onSelect: () => p.onReplace(we.id) },
            { label: 'Remove exercise', icon: <Trash2 />, danger: true, onSelect: () => p.onRemove(we.id) },
          ]}
        />
      </div>

      {showNotes && (
        <TextArea
          aria-label={`Notes for ${name}`}
          className="mt-2 min-h-[64px] text-[15px]"
          placeholder="Notes for this exercise"
          value={we.notes}
          maxLength={2000}
          onChange={(e) => p.onPatch(we.id, { notes: e.target.value })}
        />
      )}

      <div className="mt-3">
        <div
          className="grid gap-1 sm:gap-2 px-1 pb-1 text-[13px] font-medium text-faint"
          style={{ gridTemplateColumns: setGridColumns(fields.length, showRpe, showDelete) }}
          aria-hidden="true"
        >
          <span className="text-center">Set</span>
          <span>Previous</span>
          {fields.map((f) => (
            <span key={f} className="text-center">
              {header(f)}
            </span>
          ))}
          {showRpe && <span className="text-center">RPE</span>}
          <span className="text-center">Done</span>
          {showDelete && <span />}
        </div>
        <div className="space-y-1">
          {we.sets.map((s, i) => (
            <SetRow
              key={s.id}
              set={s}
              index={i}
              number={numbers[i] ?? i + 1}
              type={type}
              unit={settings.unit}
              dUnit={settings.distanceUnit}
              previous={p.previous[i]}
              rpeEnabled={settings.rpeEnabled}
              showDelete={showDelete}
              swipeOpen={p.openSwipeId === s.id}
              isPr={p.prSetIds.has(s.id)}
              live={p.live}
              exerciseName={name}
              onChange={(setId, patch) => p.onSetChange(we.id, setId, patch)}
              onToggle={(setId) => p.onToggle(we.id, setId)}
              onRemove={(setId) => p.onRemoveSet(we.id, setId)}
              onSwipeOpen={p.onSwipeOpen}
            />
          ))}
        </div>
        <Button variant="secondary" block className="mt-2" icon={<Plus size={18} />} onClick={() => p.onAddSet(we.id)}>
          Add set
        </Button>
      </div>

      <RestPicker open={restOpen} onClose={() => setRestOpen(false)} value={we.restSec} onPick={(v) => p.onPatch(we.id, { restSec: v })} />
      <Dialog open={plateOpen} onClose={() => setPlateOpen(false)} title="Plate calculator">
        <PlateCalculator unit={settings.unit} initialKg={working?.weight ?? null} barKg={settings.barWeightKg} platesKg={settings.plateInventoryKg} />
      </Dialog>
    </section>
  );
});

import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, Pause, Play, Trash2, Trophy } from 'lucide-react';
import clsx from 'clsx';
import type { DistanceUnit, ExerciseType, SetType, Unit, WorkoutSet } from '@/db/types';
import { IconButton } from '@/components/ui/Button';
import { Menu } from '@/components/ui/Menu';
import { NumberInput } from '@/components/ui/Form';
import { SET_TYPE_LABEL, SET_TYPE_SHORT, fieldsFor } from '@/lib/labels';
import { formatClock, fromDisplayDistance, fromDisplayWeight, parseClock, toDisplayDistance, toDisplayWeight, formatNumber } from '@/lib/units';

/** Shared grid template for ExerciseBlock headers and SetRow cells so columns align across viewports. */
export function setGridColumns(fieldCount: number, showRpe: boolean, showDelete: boolean): string {
  const inputs = Array.from({ length: fieldCount }, () => 'minmax(46px,76px)').join(' ');
  return `32px minmax(0,1fr) ${inputs}${showRpe ? ' 38px' : ''} 44px${showDelete ? ' 44px' : ''}`;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const TYPE_COLOR: Record<SetType, string> = {
  warmup: 'text-warmup',
  normal: 'text-ink',
  drop: 'text-drop',
  failure: 'text-failure',
};

export function previousLabel(p: WorkoutSet | undefined, type: ExerciseType, unit: Unit, dUnit: DistanceUnit): string {
  if (!p) return '';
  const f = fieldsFor(type);
  const parts: string[] = [];
  if (f.includes('weight') && p.weight != null) parts.push(`${formatNumber(toDisplayWeight(p.weight, unit), 2)}${unit}`);
  if (f.includes('reps') && p.reps != null) parts.push(`${parts.length ? '× ' : ''}${p.reps}`);
  if (f.includes('distance') && p.distanceM != null) parts.push(`${formatNumber(toDisplayDistance(p.distanceM, dUnit), 2)}${dUnit}`);
  if (f.includes('duration') && p.durationSec != null) parts.push(formatClock(p.durationSec));
  if (type === 'reps_only' && p.reps != null && !parts.length) parts.push(String(p.reps));
  return parts.join(' ');
}

/** Text field for mm:ss durations. */
function DurationInput({ value, onValue, placeholder, label, live }: { value: number | null; onValue: (v: number | null) => void; placeholder?: string; label: string; live: boolean }) {
  const [draft, setDraft] = useState(value == null ? '' : formatClock(value));
  const [running, setRunning] = useState(false);
  const startRef = useRef(0);
  useEffect(() => {
    if (!running) setDraft(value == null ? '' : formatClock(value));
  }, [value, running]);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setDraft(formatClock((Date.now() - startRef.current) / 1000)), 250);
    return () => clearInterval(t);
  }, [running]);
  return (
    <div className="flex items-center gap-1">
      <input
        aria-label={label}
        inputMode="numeric"
        className="h-10 w-full min-w-0 rounded bg-raised text-center num text-lg font-semibold outline-none focus:ring-2 focus:ring-accent placeholder:text-faint placeholder:font-normal"
        placeholder={placeholder || '0:00'}
        value={draft}
        readOnly={running}
        onChange={(e) => {
          const v = e.target.value.replace(/[^\d:]/g, '');
          setDraft(v);
          if (v === '') onValue(null);
          else {
            const parsed = parseClock(v);
            if (parsed != null) onValue(parsed);
          }
        }}
      />
      {live && (
        <button
          type="button"
          aria-label={running ? 'Stop timer' : 'Start timer'}
          className="flex h-10 w-8 shrink-0 items-center justify-center rounded text-muted hover:text-ink"
          onClick={() => {
            if (running) {
              setRunning(false);
              onValue(Math.round((Date.now() - startRef.current) / 1000));
            } else {
              startRef.current = Date.now() - (value ?? 0) * 1000;
              setRunning(true);
            }
          }}
        >
          {running ? <Pause size={16} /> : <Play size={16} />}
        </button>
      )}
    </div>
  );
}

interface SetRowProps {
  set: WorkoutSet;
  index: number;
  number: number;
  type: ExerciseType;
  unit: Unit;
  dUnit: DistanceUnit;
  previous: WorkoutSet | undefined;
  rpeEnabled: boolean;
  showDelete: boolean;
  swipeOpen: boolean;
  isPr: boolean;
  live: boolean;
  exerciseName: string;
  onChange: (setId: string, patch: Partial<WorkoutSet>) => void;
  onToggle: (setId: string) => void;
  onRemove: (setId: string) => void;
  onSwipeOpen: (setId: string) => void;
}

export const SetRow = memo(function SetRow({
  set,
  index,
  number,
  type,
  unit,
  dUnit,
  previous,
  rpeEnabled,
  showDelete,
  swipeOpen,
  isPr,
  live,
  exerciseName,
  onChange,
  onToggle,
  onRemove,
  onSwipeOpen,
}: SetRowProps) {
  const fields = fieldsFor(type);
  const prevText = previousLabel(previous, type, unit, dUnit);
  const tag = SET_TYPE_SHORT[set.type] || String(number);
  const rowLabel = `${exerciseName}, set ${index + 1}`;
  const showRpe = rpeEnabled && fields.includes('reps');

  const rowRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: number; startX: number; startY: number; startTime: number; active: boolean } | null>(null);
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!swipeOpen && !dragRef.current?.active && offsetX !== 0) {
      setOffsetX(0);
    }
  }, [swipeOpen, offsetX]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('input, select, textarea')) return;
    dragRef.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, startTime: performance.now(), active: false };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const width = rowRef.current?.offsetWidth || 300;
    if (!d.active) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        dragRef.current = null;
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        if (dx > 0) {
          dragRef.current = null;
          return;
        }
        d.active = true;
        onSwipeOpen(set.id);
        setDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* ignore synthetic events without active pointer */
        }
      } else {
        return;
      }
    }
    if (prefersReducedMotion()) {
      if (-dx > width * 0.4) {
        dragRef.current = null;
        setDragging(false);
        onRemove(set.id);
      }
      return;
    }
    setOffsetX(Math.min(0, Math.max(-width, dx)));
  };

  const finishSwipe = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const wasActive = d.active;
    const dx = e.clientX - d.startX;
    const elapsed = Math.max(1, performance.now() - d.startTime);
    dragRef.current = null;
    setDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore synthetic events */
    }
    if (!wasActive) return;
    const width = rowRef.current?.offsetWidth || 300;
    const velocity = -dx / elapsed;
    const isFlick = elapsed >= 16 && elapsed <= 220 && -dx > width * 0.25 && velocity > 0.65;
    const pastThreshold = !cancelled && (-dx > width * 0.4 || isFlick);
    setOffsetX(0);
    if (pastThreshold) onRemove(set.id);
  };

  const activeSwipe = dragging || offsetX < 0;

  return (
    <div
      ref={rowRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finishSwipe(e, false)}
      onPointerCancel={(e) => finishSwipe(e, true)}
      className={clsx('relative rounded touch-pan-y', activeSwipe && 'overflow-hidden')}
      data-testid="set-row"
    >
      {offsetX < 0 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-end gap-1.5 rounded bg-danger px-4 text-sm font-semibold text-white"
          data-testid="swipe-delete-bg"
        >
          <Trash2 size={16} />
          <span>Delete</span>
        </div>
      )}
      <div
        className={clsx(activeSwipe && 'relative rounded bg-surface')}
        style={{
          transform: offsetX ? `translate3d(${offsetX}px, 0, 0)` : undefined,
          transition: dragging || prefersReducedMotion() ? 'none' : 'transform 150ms ease-out',
        }}
      >
        <div
          className={clsx('grid items-center gap-1 sm:gap-2 rounded px-1 py-1 transition-colors', set.completed && 'bg-accent/[0.12]')}
          style={{ gridTemplateColumns: setGridColumns(fields.length, showRpe, showDelete) }}
        >
          <Menu
            label={`Set type for ${rowLabel}`}
            align="left"
            trigger={(p) => (
              <button type="button" {...p} className={clsx('h-10 w-8 rounded font-display text-lg font-bold hover:bg-raised', TYPE_COLOR[set.type])}>
                {tag}
              </button>
            )}
            items={[
              ...(['warmup', 'normal', 'drop', 'failure'] as SetType[]).map((t) => ({
                label: `${SET_TYPE_LABEL[t]}${set.type === t ? ' (current)' : ''}`,
                onSelect: () => onChange(set.id, { type: t }),
              })),
              { label: 'Delete set', icon: <Trash2 />, danger: true, onSelect: () => onRemove(set.id) },
            ]}
          />
      <button
        type="button"
        className="flex min-w-0 items-center gap-1 truncate text-left text-sm text-faint hover:text-ink disabled:hover:text-faint"
        disabled={!previous}
        aria-label={previous ? `Use previous: ${prevText}` : 'No previous value'}
        onClick={() =>
          previous &&
          onChange(set.id, {
            weight: previous.weight,
            reps: previous.reps,
            durationSec: previous.durationSec,
            distanceM: previous.distanceM,
          })
        }
      >
        {isPr && <Trophy size={14} className="shrink-0 text-accent-ink" aria-label="Personal record" />}
        <span className="truncate">{prevText || '-'}</span>
      </button>
      {fields.map((f) => {
        const cls = 'h-10 w-full min-w-0 rounded bg-raised text-center num text-lg font-semibold outline-none focus:ring-2 focus:ring-accent placeholder:text-faint placeholder:font-normal';
        if (f === 'weight')
          return (
            <NumberInput
              key={f}
              bare
              className={cls}
              aria-label={`Weight in ${unit}, ${rowLabel}`}
              placeholder={previous?.weight != null ? formatNumber(toDisplayWeight(previous.weight, unit), 2) : '0'}
              value={set.weight == null ? null : toDisplayWeight(set.weight, unit)}
              onValue={(v) => onChange(set.id, { weight: v == null ? null : Math.min(5000, fromDisplayWeight(v, unit)) })}
            />
          );
        if (f === 'reps')
          return (
            <NumberInput
              key={f}
              bare
              decimals={false}
              className={cls}
              aria-label={`Reps, ${rowLabel}`}
              placeholder={previous?.reps != null ? String(previous.reps) : '0'}
              value={set.reps}
              onValue={(v) => onChange(set.id, { reps: v == null ? null : Math.min(10000, v) })}
            />
          );
        if (f === 'distance')
          return (
            <NumberInput
              key={f}
              bare
              className={cls}
              aria-label={`Distance in ${dUnit}, ${rowLabel}`}
              placeholder={previous?.distanceM != null ? formatNumber(toDisplayDistance(previous.distanceM, dUnit), 2) : '0'}
              value={set.distanceM == null ? null : toDisplayDistance(set.distanceM, dUnit)}
              onValue={(v) => onChange(set.id, { distanceM: v == null ? null : fromDisplayDistance(v, dUnit) })}
            />
          );
        return (
          <DurationInput
            key={f}
            live={live}
            label={`Duration, ${rowLabel}`}
            placeholder={previous?.durationSec != null ? formatClock(previous.durationSec) : undefined}
            value={set.durationSec}
            onValue={(v) => onChange(set.id, { durationSec: v == null ? null : Math.min(864000, v) })}
          />
        );
      })}
      {rpeEnabled && fields.includes('reps') && (
        <select
          aria-label={`RPE, ${rowLabel}`}
          className="h-10 w-full appearance-none rounded bg-raised text-center num text-base outline-none focus:ring-2 focus:ring-accent"
          value={set.rpe ?? ''}
          onChange={(e) => onChange(set.id, { rpe: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">-</option>
          {[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      )}
          <button
            type="button"
            aria-pressed={set.completed}
            aria-label={`${set.completed ? 'Completed' : 'Complete'} ${rowLabel}`}
            onClick={() => onToggle(set.id)}
            className={clsx(
              'flex h-10 w-11 items-center justify-center rounded transition-colors',
              set.completed ? 'bg-accent text-on-accent animate-pop' : 'bg-raised text-faint hover:text-ink',
            )}
          >
            <Check size={20} strokeWidth={3} />
          </button>
          {showDelete && (
            <IconButton label={`Delete ${rowLabel}`} tone="danger" onClick={() => onRemove(set.id)}>
              <Trash2 size={18} />
            </IconButton>
          )}
        </div>
      </div>
    </div>
  );
});

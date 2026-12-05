// The in-progress workout. Every change is written to IndexedDB (debounced) so a refresh,
// crash or closed tab never loses a session.
import { create } from 'zustand';
import type { ActiveSession, RestTimerState, Workout } from '@/db/types';
import { loadActive, saveWorkout, storeActive } from '@/db/repo';
import { finalizeWorkout } from '@/lib/workoutOps';
import { releaseWakeLock } from '@/lib/alerts';
import { reportError } from '@/lib/errors';

interface ActiveState {
  loaded: boolean;
  session: ActiveSession | null;
  saveError: string | null;
  load: () => Promise<void>;
  start: (w: Workout) => Promise<void>;
  update: (fn: (w: Workout) => Workout) => void;
  startRest: (workoutExerciseId: string, durationSec: number) => void;
  adjustRest: (deltaSec: number) => void;
  togglePauseRest: () => void;
  stopRest: () => void;
  discard: () => Promise<void>;
  finish: (incomplete: 'discard' | 'complete', endedAt?: number) => Promise<Workout>;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let pending: ActiveSession | null | undefined;

async function writeNow() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (pending === undefined) return;
  const value = pending;
  pending = undefined;
  try {
    await storeActive(value);
    if (useActiveWorkout.getState().saveError) useActiveWorkout.setState({ saveError: null });
  } catch (e) {
    reportError(e, 'saving active workout');
    useActiveWorkout.setState({ saveError: 'Changes couldn’t be saved to this device. Free up storage or export a backup.' });
  }
}

function schedule(session: ActiveSession | null) {
  pending = session;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void writeNow(), 200);
}

/** Writes any pending change immediately (used before unload and in tests). */
export function flushActiveWorkout() {
  return writeNow();
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void writeNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void writeNow();
  });
}

export const useActiveWorkout = create<ActiveState>((set, get) => ({
  loaded: false,
  session: null,
  saveError: null,

  load: async () => {
    try {
      const session = (await loadActive()) ?? null;
      set({ session, loaded: true });
    } catch (e) {
      reportError(e, 'loading active workout');
      set({ loaded: true });
    }
  },

  start: async (w) => {
    const session: ActiveSession = { id: 'current', workout: w, restTimer: null };
    set({ session });
    pending = session;
    await writeNow();
  },

  update: (fn) => {
    const s = get().session;
    if (!s) return;
    const next = { ...s, workout: fn(s.workout) };
    set({ session: next });
    schedule(next);
  },

  startRest: (workoutExerciseId, durationSec) => {
    const s = get().session;
    if (!s || durationSec <= 0) return;
    const restTimer: RestTimerState = { workoutExerciseId, durationSec, endsAt: Date.now() + durationSec * 1000, pausedRemainingMs: null };
    const next = { ...s, restTimer };
    set({ session: next });
    schedule(next);
  },

  adjustRest: (deltaSec) => {
    const s = get().session;
    const r = s?.restTimer;
    if (!s || !r) return;
    let restTimer: RestTimerState | null;
    if (r.pausedRemainingMs != null) {
      const rem = r.pausedRemainingMs + deltaSec * 1000;
      restTimer = rem > 0 ? { ...r, pausedRemainingMs: rem, durationSec: Math.max(1, r.durationSec + deltaSec) } : null;
    } else {
      const endsAt = r.endsAt + deltaSec * 1000;
      restTimer = endsAt > Date.now() ? { ...r, endsAt, durationSec: Math.max(1, r.durationSec + deltaSec) } : null;
    }
    const next = { ...s, restTimer };
    set({ session: next });
    schedule(next);
  },

  togglePauseRest: () => {
    const s = get().session;
    const r = s?.restTimer;
    if (!s || !r) return;
    const restTimer: RestTimerState =
      r.pausedRemainingMs != null
        ? { ...r, endsAt: Date.now() + r.pausedRemainingMs, pausedRemainingMs: null }
        : { ...r, pausedRemainingMs: Math.max(0, r.endsAt - Date.now()) };
    const next = { ...s, restTimer };
    set({ session: next });
    schedule(next);
  },

  stopRest: () => {
    const s = get().session;
    if (!s?.restTimer) return;
    const next = { ...s, restTimer: null };
    set({ session: next });
    schedule(next);
  },

  discard: async () => {
    set({ session: null });
    pending = null;
    await writeNow();
    void releaseWakeLock();
  },

  finish: async (incomplete, endedAt = Date.now()) => {
    const s = get().session;
    if (!s) throw new Error('No workout in progress.');
    const finalized = finalizeWorkout(s.workout, incomplete, endedAt);
    const saved = await saveWorkout(finalized);
    set({ session: null });
    pending = null;
    await writeNow();
    void releaseWakeLock();
    return saved;
  },
}));

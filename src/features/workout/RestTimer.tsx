import { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipForward } from 'lucide-react';
import { useActiveWorkout } from '@/stores/activeWorkout';
import { useSettings } from '@/hooks/data';
import { beep, notify, vibrate } from '@/lib/alerts';
import { formatClock } from '@/lib/units';

function remainingMs(r: { endsAt: number; pausedRemainingMs: number | null }, now: number) {
  return r.pausedRemainingMs ?? Math.max(0, r.endsAt - now);
}

/**
 * Mounted once for the whole app so the rest timer fires even when the user browses other pages.
 * A timer that expired long ago (e.g. the app was closed) is cleared silently.
 */
export function RestTimerWatcher() {
  const restTimer = useActiveWorkout((s) => s.session?.restTimer ?? null);
  const stopRest = useActiveWorkout((s) => s.stopRest);
  const settings = useSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    if (!restTimer || restTimer.pausedRemainingMs != null) return;
    const fire = () => {
      const late = Date.now() - restTimer.endsAt;
      const s = settingsRef.current;
      if (late < 5000) {
        if (s.restSound) beep(s.timerVolume);
        if (s.restVibrate) vibrate();
        if (s.restNotifications && document.visibilityState === 'hidden') void notify('Rest is over', 'Time for your next set.');
      }
      stopRest();
    };
    const ms = restTimer.endsAt - Date.now();
    if (ms <= 0) {
      fire();
      return;
    }
    const t = setTimeout(fire, ms);
    return () => clearTimeout(t);
  }, [restTimer, stopRest]);

  return null;
}

/** Docked control for the running rest timer. */
export function RestTimerBar() {
  const restTimer = useActiveWorkout((s) => s.session?.restTimer ?? null);
  const { adjustRest, togglePauseRest, stopRest } = useActiveWorkout.getState();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!restTimer) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [restTimer]);

  if (!restTimer) return null;
  const rem = remainingMs(restTimer, now);
  const pct = Math.max(0, Math.min(1, rem / (restTimer.durationSec * 1000)));
  const paused = restTimer.pausedRemainingMs != null;

  return (
    <div role="timer" aria-label="Rest timer" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur safe-bottom lg:left-64" data-testid="rest-timer">
      <div className="h-1 bg-raised">
        <div className="h-full bg-accent transition-[width] duration-200 ease-linear" style={{ width: `${pct * 100}%` }} />
      </div>
      <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-2.5">
        <button type="button" onClick={() => adjustRest(-15)} className="h-11 rounded bg-raised px-3 font-semibold" aria-label="Subtract 15 seconds">
          -15
        </button>
        <div className="flex-1 text-center">
          <p className="text-[13px] text-muted">{paused ? 'Rest paused' : 'Rest'}</p>
          <p className="num text-[34px] font-bold leading-none" aria-live="off">
            {formatClock(Math.ceil(rem / 1000))}
          </p>
        </div>
        <button type="button" onClick={() => adjustRest(15)} className="h-11 rounded bg-raised px-3 font-semibold" aria-label="Add 15 seconds">
          +15
        </button>
        <button type="button" onClick={togglePauseRest} className="flex h-11 w-11 items-center justify-center rounded bg-raised" aria-label={paused ? 'Resume rest timer' : 'Pause rest timer'}>
          {paused ? <Play size={18} /> : <Pause size={18} />}
        </button>
        <button type="button" onClick={stopRest} className="flex h-11 items-center gap-1 rounded bg-accent px-3 font-semibold text-on-accent" aria-label="Skip rest">
          <SkipForward size={18} /> Skip
        </button>
      </div>
    </div>
  );
}

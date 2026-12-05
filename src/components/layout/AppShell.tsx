import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Activity, BarChart3, Lock, LogOut, CalendarDays, Dumbbell, Home, LayoutGrid, Ruler, Search, Settings, Timer, ListChecks } from 'lucide-react';
import clsx from 'clsx';
import { useActiveWorkout } from '@/stores/activeWorkout';
import { usePalette } from '@/stores/ui';
import { formatClock } from '@/lib/units';
import { Logo } from './Logo';
import { CommandPalette } from './CommandPalette';
import { RestTimerWatcher } from '@/features/workout/RestTimer';
import { useSession } from '@/stores/session';
import { Avatar } from '@/features/profiles/ProfileGate';
import { IconButton } from '@/components/ui/Button';

const SIDEBAR = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/train', label: 'Train', icon: Dumbbell },
  { to: '/history', label: 'History', icon: CalendarDays },
  { to: '/exercises', label: 'Exercises', icon: ListChecks },
  { to: '/progress', label: 'Progress', icon: BarChart3 },
  { to: '/body', label: 'Body', icon: Ruler },
  { to: '/tools', label: 'Tools', icon: Activity },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const TABS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/train', label: 'Train', icon: Dumbbell },
  { to: '/history', label: 'History', icon: CalendarDays },
  { to: '/progress', label: 'Progress', icon: BarChart3 },
  { to: '/more', label: 'More', icon: LayoutGrid },
];

function useElapsed(startedAt: number | undefined) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  return startedAt ? Math.max(0, (now - startedAt) / 1000) : 0;
}

function ActiveWorkoutBar({ compact }: { compact?: boolean }) {
  const session = useActiveWorkout((s) => s.session);
  const navigate = useNavigate();
  const elapsed = useElapsed(session?.workout.startedAt);
  if (!session) return null;
  return (
    <button
      type="button"
      onClick={() => navigate('/workout')}
      className={clsx(
        'flex w-full items-center gap-3 rounded-lg bg-accent px-4 text-left text-on-accent transition active:scale-[0.99]',
        compact ? 'py-3' : 'py-2.5',
      )}
      aria-label={`Resume ${session.workout.name}, ${formatClock(elapsed)} elapsed`}
    >
      <Timer size={20} className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold leading-tight">{session.workout.name}</span>
        <span className="block text-sm opacity-80">Workout in progress</span>
      </span>
      <span className="num text-xl font-semibold">{formatClock(elapsed)}</span>
    </button>
  );
}

function SideLink({ to, label, icon: Icon, end }: { to: string; label: string; icon: typeof Home; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        clsx(
          'flex items-center gap-3 rounded px-3 py-2.5 font-medium transition-colors',
          isActive ? 'bg-raised text-ink' : 'text-muted hover:text-ink hover:bg-raised/60',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon size={20} className={isActive ? 'text-accent-ink' : ''} />
          {label}
        </>
      )}
    </NavLink>
  );
}

function ProfileChip() {
  const profile = useSession((s) => s.profile);
  const lock = useSession((s) => s.lock);
  if (!profile) return null;
  return (
    <div className="flex items-center gap-3 rounded border border-line px-3 py-2">
      <Avatar p={profile} size={32} />
      <NavLink to="/settings/security" className="min-w-0 flex-1 truncate font-medium hover:underline">
        {profile.name}
      </NavLink>
      <IconButton size="sm" label={profile.hasPassword ? 'Lock' : 'Switch profile'} onClick={() => void lock()}>
        {profile.hasPassword ? <Lock size={18} /> : <LogOut size={18} />}
      </IconButton>
    </div>
  );
}

export function AppShell({ children }: { children?: ReactNode }) {
  const location = useLocation();
  const setPalette = usePalette((s) => s.setOpen);
  const inLogger = location.pathname.startsWith('/workout') && !location.pathname.startsWith('/workout/summary');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPalette]);

  // Move focus to the main region on navigation so screen-reader and keyboard users start at the new page.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      // Leave initial focus alone so the skip link is the first Tab stop.
      firstRender.current = false;
      return;
    }
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [location.pathname]);

  return (
    <div className="min-h-dvh lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-on-accent">
        Skip to content
      </a>
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-line lg:px-4 lg:py-5 sticky top-0 h-dvh">
        <div className="mb-6 px-2">
          <Logo />
        </div>
        <button
          type="button"
          onClick={() => setPalette(true)}
          className="mb-4 flex items-center gap-3 rounded border border-line px-3 py-2 text-muted hover:text-ink"
        >
          <Search size={18} />
          <span className="flex-1 text-left">Search</span>
          <kbd className="rounded bg-raised px-1.5 text-xs">Ctrl K</kbd>
        </button>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {SIDEBAR.map((l) => (
            <SideLink key={l.to} {...l} />
          ))}
        </nav>
        <div className="mt-auto space-y-3">
          {!inLogger && <ActiveWorkoutBar />}
          <ProfileChip />
        </div>
      </aside>

      <main id="main" tabIndex={-1} className={clsx('min-w-0 flex-1 outline-none', !inLogger && 'pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-0')}>
        {children ?? <Outlet />}
      </main>

      {!inLogger && (
        <div className="fixed inset-x-0 bottom-0 z-30 lg:hidden">
          <div className="px-3 pb-2">
            <ActiveWorkoutBar compact />
          </div>
          <nav aria-label="Main" className="flex border-t border-line bg-bg/95 backdrop-blur safe-bottom">
            {TABS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  clsx('flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-medium', isActive ? 'text-ink' : 'text-faint')
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon size={22} className={isActive ? 'text-accent-ink' : ''} strokeWidth={isActive ? 2.4 : 2} />
                    {label}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      )}
      <CommandPalette />
      <RestTimerWatcher />
    </div>
  );
}

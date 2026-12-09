import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { createHashRouter, RouterProvider, useRouteError, Link } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ConfirmHost, ErrorState, Spinner, ToastHost } from '@/components/ui/Feedback';
import { requestPersistentStorage } from '@/db/db';
import { listProfiles, removeEmptyDefaultProfile, unlockProfile } from '@/db/profiles';
import { migrateLegacyIronlogData } from '@/db/migration';
import { useSession } from '@/stores/session';
import { ProfileGate } from '@/features/profiles/ProfileGate';
import { useSettings } from '@/hooks/data';
import { toUserMessage, reportError } from '@/lib/errors';
import { toast } from '@/stores/ui';

const Dashboard = lazy(() => import('@/features/dashboard/Dashboard'));
const Train = lazy(() => import('@/features/routines/Train'));
const RoutineEditor = lazy(() => import('@/features/routines/RoutineEditor'));
const Programs = lazy(() => import('@/features/routines/Programs'));
const ActiveWorkout = lazy(() => import('@/features/workout/ActiveWorkout'));
const WorkoutSummaryPage = lazy(() => import('@/features/workout/WorkoutSummaryPage'));
const History = lazy(() => import('@/features/history/History'));
const WorkoutDetail = lazy(() => import('@/features/history/WorkoutDetail'));
const EditWorkout = lazy(() => import('@/features/history/EditWorkout'));
const CompareWorkout = lazy(() => import('@/features/history/CompareWorkout'));
const ExerciseLibrary = lazy(() => import('@/features/exercises/ExerciseLibrary'));
const ExerciseDetail = lazy(() => import('@/features/exercises/ExerciseDetail'));
const ExerciseForm = lazy(() => import('@/features/exercises/ExerciseForm'));
const Progress = lazy(() => import('@/features/progress/Progress'));
const MonthlyReport = lazy(() => import('@/features/progress/MonthlyReport'));
const YearInReview = lazy(() => import('@/features/progress/YearInReview'));
const Body = lazy(() => import('@/features/body/Body'));
const Tools = lazy(() => import('@/features/tools/Tools'));
const More = lazy(() => import('@/features/settings/More'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const DataPage = lazy(() => import('@/features/settings/DataPage'));
const AboutPage = lazy(() => import('@/features/settings/AboutPage'));
const SecurityPage = lazy(() => import('@/features/profiles/SecurityPage'));

function RouteError() {
  const err = useRouteError();
  useEffect(() => reportError(err, 'route'), [err]);
  return (
    <AppShell>
      <ErrorState message={toUserMessage(err)} onRetry={() => window.location.reload()} />
    </AppShell>
  );
}

function NotFound() {
  return (
    <div className="px-6 py-16 text-center">
      <h1 className="text-3xl">Page not found</h1>
      <p className="mt-2 text-muted">That page doesn’t exist in ATLYS.</p>
      <Link to="/" className="mt-6 inline-block font-semibold text-accent-ink underline">
        Go to Home
      </Link>
    </div>
  );
}

const S = (el: ReactNode) => <Suspense fallback={<Spinner />}>{el}</Suspense>;

const router = createHashRouter([
  {
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: S(<Dashboard />) },
      { path: '/train', element: S(<Train />) },
      { path: '/routines/new', element: S(<RoutineEditor />) },
      { path: '/routines/:id/edit', element: S(<RoutineEditor />) },
      { path: '/programs', element: S(<Programs />) },
      { path: '/workout', element: S(<ActiveWorkout />) },
      { path: '/workout/summary/:id', element: S(<WorkoutSummaryPage />) },
      { path: '/history', element: S(<History />) },
      { path: '/history/:id', element: S(<WorkoutDetail />) },
      { path: '/history/:id/edit', element: S(<EditWorkout />) },
      { path: '/history/:id/compare', element: S(<CompareWorkout />) },
      { path: '/exercises', element: S(<ExerciseLibrary />) },
      { path: '/exercises/new', element: S(<ExerciseForm />) },
      { path: '/exercises/:id', element: S(<ExerciseDetail />) },
      { path: '/exercises/:id/edit', element: S(<ExerciseForm />) },
      { path: '/progress', element: S(<Progress />) },
      { path: '/progress/report', element: S(<MonthlyReport />) },
      { path: '/progress/report/:month', element: S(<MonthlyReport />) },
      { path: '/progress/year', element: S(<YearInReview />) },
      { path: '/progress/year/:year', element: S(<YearInReview />) },
      { path: '/body', element: S(<Body />) },
      { path: '/tools', element: S(<Tools />) },
      { path: '/more', element: S(<More />) },
      { path: '/settings', element: S(<SettingsPage />) },
      { path: '/settings/data', element: S(<DataPage />) },
      { path: '/about', element: S(<AboutPage />) },
      { path: '/settings/security', element: S(<SecurityPage />) },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

/** Keeps the <html> class and browser chrome color in sync with the theme setting. */
function ThemeSync() {
  const { theme } = useSettings();
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#f2f3f5');
    };
    apply();
    try {
      localStorage.setItem('atlys-theme', theme);
    } catch {
      /* ignore */
    }
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  return null;
}

class RootBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  componentDidCatch(error: unknown) {
    reportError(error, 'root');
  }
  render() {
    if (this.state.error) return <ErrorState title="ATLYS hit an error" message={toUserMessage(this.state.error)} onRetry={() => window.location.reload()} />;
    return this.props.children;
  }
}

/** Locks a password-protected profile after inactivity, including time spent in the background. */
function AutoLock() {
  const profile = useSession((s) => s.profile);
  const lock = useSession((s) => s.lock);
  useEffect(() => {
    if (!profile?.hasPassword || !profile.autoLockMinutes) return;
    const limit = profile.autoLockMinutes * 60_000;
    let last = Date.now();
    const bump = () => {
      last = Date.now();
    };
    const check = () => {
      if (Date.now() - last >= limit) void lock();
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const onVis = () => (document.visibilityState === 'visible' ? check() : undefined);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    const t = setInterval(check, 10_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
      clearInterval(t);
    };
  }, [profile, lock]);
  return null;
}

export default function App() {
  const [boot, setBoot] = useState<'loading' | 'ready' | { error: string }>('loading');
  const profile = useSession((s) => s.profile);
  const openProfile = useSession((s) => s.open);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await migrateLegacyIronlogData();
        await removeEmptyDefaultProfile();
        const profiles = await listProfiles();
        // A single profile without a password opens straight away.
        const only = profiles.length === 1 ? profiles[0] : undefined;
        if (only && !only.hasPassword) {
          const r = await unlockProfile(only.id, null);
          if (r.ok) await openProfile(r.profile);
        }
        void requestPersistentStorage();
        if (!cancelled) setBoot('ready');
      } catch (e) {
        reportError(e, 'boot');
        if (!cancelled) setBoot({ error: toUserMessage(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [openProfile]);

  useEffect(() => {
    const onRejection = (e: PromiseRejectionEvent) => toast.error(e.reason, 'unhandled');
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, []);

  if (boot === 'loading') return <Spinner label="Opening ATLYS" />;
  if (typeof boot === 'object') return <ErrorState title="ATLYS couldn’t open its database" message={boot.error} onRetry={() => window.location.reload()} />;

  return (
    <RootBoundary>
      {profile ? (
        <div key={profile.id} className="contents">
          <ThemeSync />
          <AutoLock />
          <RouterProvider router={router} />
          <ConfirmHost />
        </div>
      ) : (
        <ProfileGate />
      )}
      <ToastHost />
    </RootBoundary>
  );
}

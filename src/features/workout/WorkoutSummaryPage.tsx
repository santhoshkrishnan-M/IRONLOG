import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { BookmarkPlus, Pencil } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { useExerciseMap, usePrTimeline, useSettings, useWorkout, useWorkouts } from '@/hooks/data';
import { ShareButtons, WorkoutBody } from '@/features/history/WorkoutView';
import { routineFromWorkout } from '@/lib/workoutOps';
import { saveRoutine } from '@/db/repo';
import { toast } from '@/stores/ui';

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

export default function WorkoutSummaryPage() {
  const { id } = useParams();
  const workout = useWorkout(id);
  const workouts = useWorkouts();
  const exMap = useExerciseMap();
  const settings = useSettings();
  const navigate = useNavigate();
  const { events } = usePrTimeline(workouts, exMap);
  const prs = useMemo(() => events.filter((e) => e.workoutId === id), [events, id]);
  const count = useMemo(() => (workouts && workout ? workouts.filter((w) => w.startedAt <= workout.startedAt).length : 0), [workouts, workout]);

  if (workout === undefined || !workouts) return <Spinner />;
  if (!workout) return <EmptyState title="Workout not found" body="It may have been deleted." />;

  return (
    <Page title="Workout saved" subtitle={<span>Your {ordinal(count)} workout. {prs.length ? `You set ${prs.length} personal record${prs.length > 1 ? 's' : ''}.` : 'Nice work.'}</span>}>
      <h2 className="mb-1 text-2xl">{workout.name}</h2>
      <WorkoutBody workout={workout} exMap={exMap} settings={settings} prs={prs} />
      <div className="mt-6 flex flex-wrap gap-2">
        <ShareButtons workout={workout} exMap={exMap} settings={settings} prs={prs} />
        {!workout.routineId && (
          <Button
            icon={<BookmarkPlus size={18} />}
            onClick={async () => {
              try {
                const r = await saveRoutine(routineFromWorkout(workout));
                toast.success('Saved as a routine.', { label: 'Open', run: () => navigate(`/routines/${r.id}/edit`) });
              } catch (e) {
                toast.error(e);
              }
            }}
          >
            Save as routine
          </Button>
        )}
        <Button icon={<Pencil size={18} />} onClick={() => navigate(`/history/${workout.id}/edit`)}>
          Edit
        </Button>
      </div>
      <Button variant="primary" size="lg" block className="mt-6" onClick={() => navigate('/', { replace: true })}>
        Done
      </Button>
    </Page>
  );
}

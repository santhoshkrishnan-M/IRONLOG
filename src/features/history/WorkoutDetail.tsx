import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { BookmarkPlus, GitCompare, MoreVertical, Pencil, Repeat, Trash2 } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { IconButton } from '@/components/ui/Button';
import { Menu } from '@/components/ui/Menu';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { useExerciseMap, usePrTimeline, useSettings, useWorkout, useWorkouts } from '@/hooks/data';
import { ShareButtons, WorkoutBody } from './WorkoutView';
import { useStartWorkout } from '@/features/workout/useStartWorkout';
import { deleteWorkout, saveRoutine } from '@/db/repo';
import { routineFromWorkout } from '@/lib/workoutOps';
import { confirm, toast } from '@/stores/ui';

export default function WorkoutDetail() {
  const { id } = useParams();
  const workout = useWorkout(id);
  const workouts = useWorkouts();
  const exMap = useExerciseMap();
  const settings = useSettings();
  const navigate = useNavigate();
  const { repeatWorkout } = useStartWorkout();
  const { events } = usePrTimeline(workouts, exMap);
  const prs = useMemo(() => events.filter((e) => e.workoutId === id), [events, id]);

  if (workout === undefined) return <Spinner />;
  if (!workout) return <Page title="Workout" back="/history"><EmptyState title="Workout not found" body="It may have been deleted." /></Page>;

  const onDelete = async () => {
    const ok = await confirm({ title: 'Delete workout?', body: `“${workout.name}” and its sets will be removed from your history and stats.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try {
      await deleteWorkout(workout.id);
      toast.success('Workout deleted.');
      navigate('/history', { replace: true });
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <Page
      title={workout.name}
      back="/history"
      actions={
        <Menu
          label="Workout options"
          trigger={(t) => (
            <IconButton label={t['aria-label']} onClick={t.onClick} aria-expanded={t['aria-expanded']} aria-haspopup="menu" aria-controls={t['aria-controls']}>
              <MoreVertical size={20} />
            </IconButton>
          )}
          items={[
            { label: 'Edit workout', icon: <Pencil />, onSelect: () => navigate(`/history/${workout.id}/edit`) },
            { label: 'Repeat workout', icon: <Repeat />, onSelect: () => void repeatWorkout(workout) },
            { label: 'Compare with previous', icon: <GitCompare />, onSelect: () => navigate(`/history/${workout.id}/compare`) },
            {
              label: 'Save as routine',
              icon: <BookmarkPlus />,
              onSelect: () =>
                void saveRoutine(routineFromWorkout(workout))
                  .then((r) => toast.success('Saved as a routine.', { label: 'Open', run: () => navigate(`/routines/${r.id}/edit`) }))
                  .catch((e) => toast.error(e)),
            },
            { label: 'Delete workout', icon: <Trash2 />, danger: true, onSelect: () => void onDelete() },
          ]}
        />
      }
    >
      <WorkoutBody workout={workout} exMap={exMap} settings={settings} prs={prs} />
      <div className="mt-6 flex flex-wrap gap-2">
        <ShareButtons workout={workout} exMap={exMap} settings={settings} prs={prs} />
      </div>
    </Page>
  );
}

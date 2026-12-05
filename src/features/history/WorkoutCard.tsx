import { Link } from 'react-router-dom';
import { Clock, Trophy } from 'lucide-react';
import type { Settings, Workout } from '@/db/types';
import type { ExerciseMap } from '@/lib/calc';
import { relativeDay } from '@/lib/dates';
import { formatDuration, formatVolume } from '@/lib/units';
import { bestSetText } from '@/lib/share';

export function WorkoutCard({ w, exMap, settings, prCount = 0 }: { w: Workout; exMap: ExerciseMap; settings: Settings; prCount?: number }) {
  return (
    <Link to={`/history/${w.id}`} className="card block p-4 transition-colors hover:border-faint" data-testid="workout-card">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="truncate text-xl">{w.name}</h3>
        <span className="shrink-0 text-sm text-muted">{relativeDay(w.startedAt)}</span>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1">
          <Clock size={14} /> {formatDuration(w.summary.durationSec)}
        </span>
        <span>{formatVolume(w.summary.volumeKg, settings.unit)}</span>
        <span>{w.summary.sets} sets</span>
        {prCount > 0 && (
          <span className="inline-flex items-center gap-1 font-medium text-accent-ink">
            <Trophy size={14} /> {prCount} PR{prCount > 1 ? 's' : ''}
          </span>
        )}
      </p>
      <ul className="mt-3 space-y-1 text-[15px]">
        {w.exercises.slice(0, 4).map((we) => (
          <li key={we.id} className="flex justify-between gap-3">
            <span className="truncate">
              <span className="text-muted">{we.sets.filter((s) => s.completed).length} ×</span> {exMap.get(we.exerciseId)?.name ?? 'Unknown exercise'}
            </span>
            <span className="shrink-0 text-muted num">{bestSetText(we, exMap, settings)}</span>
          </li>
        ))}
        {w.exercises.length > 4 && <li className="text-sm text-faint">and {w.exercises.length - 4} more</li>}
      </ul>
    </Link>
  );
}

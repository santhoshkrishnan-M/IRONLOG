// Local sharing: plain text or a generated image, through the system share sheet when available.
import type { Settings, Workout } from '@/db/types';
import type { ExerciseMap, PrEvent } from './calc';
import { RECORD_LABEL } from './calc';
import { formatDuration, formatVolume, formatWeight, formatClock, formatDistance } from './units';
import { formatDate } from './dates';
import { fieldsFor } from './labels';

export function bestSetText(w: Workout['exercises'][number], exMap: ExerciseMap, s: Settings): string {
  const ex = exMap.get(w.exerciseId);
  const type = ex?.type ?? 'weight_reps';
  const done = w.sets.filter((x) => x.completed && x.type !== 'warmup');
  const sets = done.length ? done : w.sets.filter((x) => x.completed);
  if (!sets.length) return '';
  const f = fieldsFor(type);
  const best = [...sets].sort((a, b) => (b.weight ?? 0) * 1000 + (b.reps ?? 0) - ((a.weight ?? 0) * 1000 + (a.reps ?? 0)) || (b.distanceM ?? 0) - (a.distanceM ?? 0) || (b.durationSec ?? 0) - (a.durationSec ?? 0))[0]!;
  const parts: string[] = [];
  if (f.includes('weight') && best.weight != null) parts.push(formatWeight(best.weight, s.unit));
  if (f.includes('reps') && best.reps != null) parts.push(`${parts.length ? '× ' : ''}${best.reps}${parts.length ? '' : ' reps'}`);
  if (f.includes('distance') && best.distanceM != null) parts.push(formatDistance(best.distanceM, s.distanceUnit));
  if (f.includes('duration') && best.durationSec != null) parts.push(formatClock(best.durationSec));
  return parts.join(' ');
}

export function workoutShareText(w: Workout, exMap: ExerciseMap, s: Settings, prs: PrEvent[]): string {
  const lines = [
    `${w.name}`,
    `${formatDate(w.startedAt, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`,
    `${formatDuration(w.summary.durationSec)}, ${formatVolume(w.summary.volumeKg, s.unit)}, ${w.summary.sets} sets`,
    '',
  ];
  for (const we of w.exercises) {
    const n = we.sets.filter((x) => x.completed).length;
    lines.push(`${exMap.get(we.exerciseId)?.name ?? 'Exercise'}: ${n} set${n === 1 ? '' : 's'}, best ${bestSetText(we, exMap, s)}`);
  }
  if (prs.length) lines.push('', `${prs.length} personal record${prs.length > 1 ? 's' : ''}`);
  lines.push('', 'Logged with IRONLOG');
  return lines.join('\n');
}

export async function renderShareImage(w: Workout, exMap: ExerciseMap, s: Settings, prs: PrEvent[]): Promise<Blob> {
  const W = 1080;
  const rows = w.exercises.slice(0, 8);
  const H = 640 + rows.length * 84 + (prs.length ? 70 : 0);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) throw new Error('Image sharing isn’t supported in this browser.');
  try {
    await document.fonts?.ready;
  } catch {
    /* fonts optional */
  }
  const display = '"Barlow Condensed", Barlow, sans-serif';
  const body = 'Barlow, sans-serif';
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#F2C230';
  g.fillRect(0, 0, W, 14);
  g.fillStyle = '#F5F5F4';
  g.font = `700 40px ${display}`;
  g.fillText('IRONLOG', 72, 110);
  g.font = `600 84px ${display}`;
  g.fillText(w.name.slice(0, 28), 72, 220);
  g.fillStyle = '#A0A1A8';
  g.font = `500 34px ${body}`;
  g.fillText(formatDate(w.startedAt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), 72, 275);

  const stats: Array<[string, string]> = [
    ['Duration', formatDuration(w.summary.durationSec)],
    ['Volume', formatVolume(w.summary.volumeKg, s.unit)],
    ['Sets', String(w.summary.sets)],
  ];
  stats.forEach(([label, value], i) => {
    const x = 72 + i * 320;
    g.fillStyle = '#A0A1A8';
    g.font = `500 30px ${body}`;
    g.fillText(label, x, 370);
    g.fillStyle = '#F5F5F4';
    g.font = `700 64px ${display}`;
    g.fillText(value, x, 440);
  });

  let y = 540;
  g.fillStyle = '#2E2F33';
  g.fillRect(72, y - 40, W - 144, 2);
  for (const we of rows) {
    const n = we.sets.filter((x) => x.completed).length;
    g.fillStyle = '#F5F5F4';
    g.font = `600 38px ${body}`;
    g.fillText(`${n} × ${(exMap.get(we.exerciseId)?.name ?? 'Exercise').slice(0, 30)}`, 72, y + 10);
    g.fillStyle = '#A0A1A8';
    g.font = `500 30px ${body}`;
    g.fillText(bestSetText(we, exMap, s), 72, y + 50);
    y += 84;
  }
  if (prs.length) {
    g.fillStyle = '#F2C230';
    g.font = `700 40px ${display}`;
    g.fillText(`${prs.length} personal record${prs.length > 1 ? 's' : ''}: ${[...new Set(prs.map((p) => RECORD_LABEL[p.kind].toLowerCase()))].slice(0, 2).join(', ')}`, 72, y + 30);
  }
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Image could not be created.'))), 'image/png'));
}

/** Shares through the OS share sheet; falls back to download (image) or clipboard (text). */
export async function shareWorkout(text: string, image: Blob | null, filename: string): Promise<'shared' | 'downloaded' | 'copied' | 'cancelled'> {
  const file = image ? new File([image], filename, { type: 'image/png' }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text });
      return 'shared';
    }
    if (!file && navigator.share) {
      await navigator.share({ text });
      return 'shared';
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'cancelled';
  }
  if (file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'downloaded';
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}

// Share routines without a server: a self-contained JSON payload, as a file or a link.
import { z } from 'zod';
import type { Exercise, Routine } from '@/db/types';
import { exerciseSchema, routineSetSchema } from '@/db/schemas';
import { uid } from './id';
import { AppError } from './errors';

export const ROUTINE_FORMAT = 'atlys-routine';
export const LEGACY_ROUTINE_FORMAT = 'ironlog-routine';

const payloadSchema = z.object({
  format: z.enum([ROUTINE_FORMAT, LEGACY_ROUTINE_FORMAT]),
  v: z.literal(1),
  routine: z.object({
    name: z.string().trim().min(1).max(120),
    notes: z.string().max(5000),
    exercises: z
      .array(
        z.object({
          exerciseId: z.string().min(1).max(100),
          notes: z.string().max(2000),
          restSec: z.number().int().min(0).max(3600).nullable(),
          supersetId: z.string().max(100).nullable(),
          sets: z.array(routineSetSchema).max(100),
        }),
      )
      .max(100),
  }),
  customExercises: z.array(exerciseSchema).max(100),
});
export type RoutinePayload = z.infer<typeof payloadSchema>;

export function routineToPayload(r: Routine, exMap: Map<string, Exercise>): RoutinePayload {
  const customIds = new Set(r.exercises.map((e) => e.exerciseId).filter((id) => exMap.get(id)?.isCustom));
  return {
    format: ROUTINE_FORMAT,
    v: 1,
    routine: {
      name: r.name,
      notes: r.notes,
      exercises: r.exercises.map(({ exerciseId, notes, restSec, supersetId, sets }) => ({ exerciseId, notes, restSec, supersetId, sets })),
    },
    customExercises: [...customIds].map((id) => ({ ...exMap.get(id)!, pinnedNote: '', archived: false })),
  };
}

function toBase64Url(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function routineShareLink(p: RoutinePayload): string {
  const base = `${location.origin}${location.pathname}`;
  return `${base}#/train?import=${toBase64Url(JSON.stringify(p))}`;
}

export function parseRoutinePayload(input: string, encoded = false): RoutinePayload {
  let raw: unknown;
  try {
    raw = JSON.parse(encoded ? fromBase64Url(input) : input);
  } catch {
    throw new AppError('This routine link or file is damaged.', 'import');
  }
  const r = payloadSchema.safeParse(raw);
  if (!r.success) throw new AppError('This isn’t a valid ATLYS routine.', 'import');
  return r.data;
}

/**
 * Turns a payload into a new routine. Custom exercises are matched by name to the user's
 * existing ones, otherwise created. Unknown built-in ids are dropped.
 */
export function payloadToRoutine(p: RoutinePayload, existing: Map<string, Exercise>, now = Date.now()): { routine: Routine; newExercises: Exercise[] } {
  const byName = new Map([...existing.values()].map((e) => [e.name.toLowerCase(), e]));
  const remap = new Map<string, string>();
  const newExercises: Exercise[] = [];
  for (const ce of p.customExercises) {
    const match = existing.get(ce.id)?.isCustom ? existing.get(ce.id) : byName.get(ce.name.toLowerCase());
    if (match) remap.set(ce.id, match.id);
    else {
      const id = `custom-${uid()}`;
      newExercises.push({ ...ce, id, isCustom: true, archived: false, createdAt: now, updatedAt: now } as Exercise);
      remap.set(ce.id, id);
    }
  }
  const superMap = new Map<string, string>();
  const exercises = p.routine.exercises
    .map((e) => ({ ...e, exerciseId: remap.get(e.exerciseId) ?? e.exerciseId }))
    .filter((e) => existing.has(e.exerciseId) || newExercises.some((n) => n.id === e.exerciseId))
    .map((e) => ({
      ...e,
      id: uid(),
      supersetId: e.supersetId ? (superMap.get(e.supersetId) ?? superMap.set(e.supersetId, uid()).get(e.supersetId)!) : null,
      sets: e.sets.map((s) => ({ ...s, id: uid() })),
    }));
  return {
    routine: { id: uid(), name: p.routine.name, notes: p.routine.notes, folderId: null, days: [], exercises, order: now, createdAt: now, updatedAt: now },
    newExercises,
  };
}

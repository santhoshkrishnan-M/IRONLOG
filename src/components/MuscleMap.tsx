import type { Muscle } from '@/db/types';
import { MUSCLE_LABEL } from '@/lib/labels';

// A stylised, original two-view body diagram. Each muscle group is a simple shape so the
// figure stays legible at small sizes.

type Shape = { m: Muscle | null; d?: string; e?: [number, number, number, number]; r?: [number, number, number, number, number] };

const mirror = (cx: number) => 100 - cx;

function ell(m: Muscle | null, cx: number, cy: number, rx: number, ry: number, both = true): Shape[] {
  return both ? [{ m, e: [cx, cy, rx, ry] }, { m, e: [mirror(cx), cy, rx, ry] }] : [{ m, e: [cx, cy, rx, ry] }];
}
function path(m: Muscle | null, d: string, dMirror?: string): Shape[] {
  return dMirror ? [{ m, d }, { m, d: dMirror }] : [{ m, d }];
}

const FRONT: Shape[] = [
  { m: null, e: [50, 15, 9, 10] },
  { m: 'neck', r: [45, 24, 10, 8, 2] },
  ...path('traps', 'M44,27 L44,33 L35,35 Z', 'M56,27 L56,33 L65,35 Z'),
  ...ell('shoulders', 29, 40, 8, 8),
  ...path('chest', 'M37,35 Q49,33 49,36 L49,52 Q41,56 33,49 Q32,40 37,35 Z', 'M63,35 Q51,33 51,36 L51,52 Q59,56 67,49 Q68,40 63,35 Z'),
  ...ell('biceps', 25, 58, 5.5, 11),
  ...ell('forearms', 21, 82, 5, 12),
  ...ell(null, 19, 99, 4, 5),
  { m: 'abs', r: [43, 55, 14, 32, 4] },
  ...path('obliques', 'M34,55 L41.5,57 L41.5,87 L37,85 Q33,70 34,55 Z', 'M66,55 L58.5,57 L58.5,87 L63,85 Q67,70 66,55 Z'),
  ...ell('abductors', 33, 98, 3.2, 9),
  ...path('adductors', 'M48,94 L50,94 L50,122 L45,112 Z', 'M52,94 L50,94 L50,122 L55,112 Z'),
  ...ell('quads', 41, 120, 7.5, 21),
  ...ell(null, 41, 145, 5, 4),
  ...ell('calves', 41, 163, 5, 14),
  ...ell(null, 41, 184, 5, 3.5),
];

const BACK: Shape[] = [
  { m: null, e: [50, 15, 9, 10] },
  { m: 'neck', r: [45, 24, 10, 6, 2] },
  { m: 'traps', d: 'M50,27 L63,35 L50,58 L37,35 Z' },
  ...ell('shoulders', 29, 40, 8, 8),
  ...ell('upper_back', 41, 46, 4.5, 7),
  ...path('lats', 'M34,48 L46,60 L46,78 L39,75 Q33,62 34,48 Z', 'M66,48 L54,60 L54,78 L61,75 Q67,62 66,48 Z'),
  ...ell('triceps', 25, 58, 5.5, 11),
  ...ell('forearms', 21, 82, 5, 12),
  ...ell(null, 19, 99, 4, 5),
  { m: 'lower_back', r: [44, 72, 12, 16, 3] },
  ...ell('glutes', 42, 100, 9, 9.5),
  ...ell('hamstrings', 41, 127, 7.5, 17),
  ...ell(null, 41, 147, 5, 3.5),
  ...ell('calves', 41, 162, 6, 13),
  ...ell(null, 41, 184, 5, 3.5),
];

function fillFor(m: Muscle | null, level: (m: Muscle) => number): { fill: string; opacity: number } {
  if (!m) return { fill: 'rgb(var(--line))', opacity: 1 };
  const v = level(m);
  if (v <= 0) return { fill: 'rgb(var(--line))', opacity: 1 };
  return { fill: 'rgb(var(--accent))', opacity: 0.3 + 0.7 * Math.min(1, v) };
}

function View({ shapes, level, title }: { shapes: Shape[]; level: (m: Muscle) => number; title: string }) {
  return (
    <g>
      <title>{title}</title>
      {shapes.map((s, i) => {
        const { fill, opacity } = fillFor(s.m, level);
        const common = { fill, fillOpacity: opacity, stroke: 'rgb(var(--bg))', strokeWidth: 0.8 } as const;
        const t = s.m ? <title>{MUSCLE_LABEL[s.m]}</title> : null;
        if (s.e) return <ellipse key={i} cx={s.e[0]} cy={s.e[1]} rx={s.e[2]} ry={s.e[3]} {...common}>{t}</ellipse>;
        if (s.r) return <rect key={i} x={s.r[0]} y={s.r[1]} width={s.r[2]} height={s.r[3]} rx={s.r[4]} {...common}>{t}</rect>;
        return <path key={i} d={s.d} {...common}>{t}</path>;
      })}
    </g>
  );
}

export interface MuscleMapProps {
  primary?: Muscle[];
  secondary?: Muscle[];
  /** 0..1 per muscle; overrides primary/secondary when given. */
  intensity?: Map<Muscle, number>;
  className?: string;
  label?: string;
}

export function MuscleMap({ primary = [], secondary = [], intensity, className, label }: MuscleMapProps) {
  const fullBody = primary.includes('full_body');
  const level = (m: Muscle): number => {
    if (intensity) return intensity.get(m) ?? 0;
    if (primary.includes(m)) return 1;
    if (secondary.includes(m)) return 0.35;
    return fullBody ? 0.5 : 0;
  };
  const described = intensity
    ? [...intensity.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([m]) => MUSCLE_LABEL[m])
    : [...primary, ...secondary].map((m) => MUSCLE_LABEL[m]);
  return (
    <svg viewBox="0 0 210 196" className={className} role="img" aria-label={label ?? (described.length ? `Muscles worked: ${described.join(', ')}` : 'No muscles highlighted')}>
      <g transform="translate(0,2)">
        <View shapes={FRONT} level={level} title="Front" />
      </g>
      <g transform="translate(110,2)">
        <View shapes={BACK} level={level} title="Back" />
      </g>
    </svg>
  );
}

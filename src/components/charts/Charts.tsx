import { useEffect, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';

/** Resolves theme CSS variables to concrete colours; SVG attributes can’t use var(). */
export function useThemeColors() {
  const read = () => {
    const cs = getComputedStyle(document.documentElement);
    const c = (n: string) => `rgb(${cs.getPropertyValue(`--${n}`).trim().split(/\s+/).join(',')})`;
    return { accent: c('accent'), ink: c('ink'), muted: c('muted'), faint: c('faint'), line: c('line'), surface: c('surface'), raised: c('raised') };
  };
  const [colors, setColors] = useState(read);
  useEffect(() => {
    const obs = new MutationObserver(() => setColors(read()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return colors;
}

export interface Point {
  label: string;
  value: number;
  /** Optional full label for the tooltip. */
  detail?: string;
}

interface ChartProps {
  data: Point[];
  format: (v: number) => string;
  height?: number;
  ariaLabel: string;
  goal?: number;
}

function ChartTooltip({ active, payload, format }: { active?: boolean; payload?: Array<{ payload: Point }>; format: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  const p = payload[0]!.payload;
  return (
    <div className="rounded border border-line bg-surface px-3 py-2 text-sm shadow-lg">
      <p className="text-muted">{p.detail ?? p.label}</p>
      <p className="num text-lg font-semibold">{format(p.value)}</p>
    </div>
  );
}

/** Data table alternative for screen readers. */
function SrTable({ data, format, label }: { data: Point[]; format: (v: number) => string; label: string }) {
  return (
    <table className="sr-only">
      <caption>{label}</caption>
      <tbody>
        {data.map((d, i) => (
          <tr key={i}>
            <th>{d.detail ?? d.label}</th>
            <td>{format(d.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function TrendLine({ data, format, height = 220, ariaLabel }: ChartProps) {
  const c = useThemeColors();
  return (
    <figure>
      <div role="img" aria-label={ariaLabel} style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid stroke={c.line} strokeDasharray="0" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: c.faint, fontSize: 12 }} tickLine={false} axisLine={{ stroke: c.line }} minTickGap={24} />
            <YAxis tick={{ fill: c.faint, fontSize: 12 }} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => format(v).replace(/ \w+$/, '')} domain={['auto', 'auto']} />
            <Tooltip content={<ChartTooltip format={format} />} cursor={{ stroke: c.faint, strokeDasharray: '3 3' }} />
            <Line type="monotone" dataKey="value" stroke={c.accent} strokeWidth={2.5} dot={{ r: 3, fill: c.accent, strokeWidth: 0 }} activeDot={{ r: 6, fill: c.accent, stroke: c.surface, strokeWidth: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <SrTable data={data} format={format} label={ariaLabel} />
    </figure>
  );
}

export function Bars({ data, format, height = 200, ariaLabel, goal }: ChartProps) {
  const c = useThemeColors();
  return (
    <figure>
      <div role="img" aria-label={ariaLabel} style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid stroke={c.line} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: c.faint, fontSize: 12 }} tickLine={false} axisLine={{ stroke: c.line }} minTickGap={12} />
            <YAxis tick={{ fill: c.faint, fontSize: 12 }} tickLine={false} axisLine={false} width={48} allowDecimals={false} tickFormatter={(v: number) => format(v).replace(/ \w+$/, '')} />
            <Tooltip content={<ChartTooltip format={format} />} cursor={{ fill: c.raised }} />
            {goal != null && <ReferenceLine y={goal} stroke={c.muted} strokeDasharray="4 4" label={{ value: 'Goal', fill: c.muted, fontSize: 12, position: 'insideTopRight' }} />}
            <Bar dataKey="value" fill={c.accent} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <SrTable data={data} format={format} label={ariaLabel} />
    </figure>
  );
}

export function ChartCard({ title, action, children, empty }: { title: string; action?: ReactNode; children: ReactNode; empty?: string | null }) {
  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl">{title}</h2>
        {action}
      </div>
      {empty ? <p className="py-10 text-center text-muted">{empty}</p> : children}
    </section>
  );
}

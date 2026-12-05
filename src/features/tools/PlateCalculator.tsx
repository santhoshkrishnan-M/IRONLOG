import { useState } from 'react';
import type { Unit } from '@/db/types';
import { NumberInput, Segmented } from '@/components/ui/Form';
import { plateBreakdown } from '@/lib/calc';
import { formatNumber, toDisplayWeight } from '@/lib/units';

// Competition plate colours by kilogram value; the bar graphic is purely informational.
const PLATE_COLOR: Record<string, string> = {
  '25': '#d23b2f',
  '20': '#2f62c8',
  '15': '#e2b52b',
  '10': '#2f9a57',
  '5': '#f2f2f2',
  '2.5': '#1e1e1e',
  '1.25': '#a8a8a8',
};

const LB_PLATES = [45, 35, 25, 10, 5, 2.5];

export function PlateCalculator({ unit, initialKg, barKg, platesKg }: { unit: Unit; initialKg?: number | null; barKg: number; platesKg: number[] }) {
  const [target, setTarget] = useState<number | null>(initialKg != null ? toDisplayWeight(initialKg, unit) : unit === 'kg' ? 100 : 225);
  const [bar, setBar] = useState<number>(unit === 'kg' ? barKg : 45);
  const plates = unit === 'kg' ? platesKg : LB_PLATES;
  const result = target != null ? plateBreakdown(target, bar, plates) : null;
  const barOptions = unit === 'kg' ? [20, 15, 10] : [45, 35, 25];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="plate-target">
            Target weight ({unit})
          </label>
          <NumberInput id="plate-target" value={target} onValue={setTarget} className="num text-2xl font-semibold" />
        </div>
        <div>
          <span className="label" id="bar-label">
            Bar ({unit})
          </span>
          <Segmented label="Bar weight" value={bar} onChange={setBar} options={barOptions.map((b) => ({ value: b, label: String(b) }))} />
        </div>
      </div>

      {result && target != null && (
        <div className="card p-4">
          {target < bar ? (
            <p className="text-muted">The target is lighter than the bar.</p>
          ) : (
            <>
              <div className="flex h-28 items-center justify-center" aria-hidden="true">
                <div className="h-3 w-10 rounded-l bg-faint" />
                <div className="flex items-center">
                  {[...result.perSide].reverse().map((p, i) => {
                    const h = 40 + Math.min(1, p / (unit === 'kg' ? 25 : 45)) * 60;
                    const color = unit === 'kg' ? (PLATE_COLOR[String(p)] ?? '#888') : '#3a3a3a';
                    return <div key={i} className="mx-[1px] w-3 rounded-sm border border-black/30" style={{ height: h, background: color }} />;
                  })}
                </div>
                <div className="h-3 w-24 bg-faint" />
                <div className="flex items-center">
                  {result.perSide.map((p, i) => {
                    const h = 40 + Math.min(1, p / (unit === 'kg' ? 25 : 45)) * 60;
                    const color = unit === 'kg' ? (PLATE_COLOR[String(p)] ?? '#888') : '#3a3a3a';
                    return <div key={i} className="mx-[1px] w-3 rounded-sm border border-black/30" style={{ height: h, background: color }} />;
                  })}
                </div>
                <div className="h-3 w-10 rounded-r bg-faint" />
              </div>
              <p className="mt-3 text-center text-lg">
                {result.perSide.length ? (
                  <>
                    Each side: <strong className="num text-xl">{result.perSide.map((p) => formatNumber(p, 2)).join(' + ')}</strong> {unit}
                  </>
                ) : (
                  'Just the bar.'
                )}
              </p>
              {result.remainderKg > 0.001 && (
                <p className="mt-1 text-center text-sm text-muted">
                  Closest you can load is {formatNumber(result.achievedKg, 2)} {unit}, {formatNumber(result.remainderKg, 2)} {unit} short.
                </p>
              )}
            </>
          )}
        </div>
      )}
      {unit === 'lb' && <p className="text-sm text-faint">Uses standard pound plates: {LB_PLATES.join(', ')} lb.</p>}
    </div>
  );
}


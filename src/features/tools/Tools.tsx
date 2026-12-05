import { useState } from 'react';
import { Page, Section } from '@/components/layout/Page';
import { NumberInput } from '@/components/ui/Form';
import { useSettings } from '@/hooks/data';
import { e1rm, warmupSets } from '@/lib/calc';
import { formatNumber, fromDisplayWeight, toDisplayWeight } from '@/lib/units';
import { PlateCalculator } from './PlateCalculator';

const PCTS = [100, 95, 90, 85, 80, 75, 70, 65, 60];
// Approximate reps achievable at each percentage, from the inverse of the Epley formula.
const repsAt = (pct: number) => (pct >= 100 ? 1 : Math.max(1, Math.round(30 * (100 / pct - 1))));

export default function Tools() {
  const s = useSettings();
  const [w, setW] = useState<number | null>(s.unit === 'kg' ? 100 : 225);
  const [r, setR] = useState<number | null>(5);
  const [work, setWork] = useState<number | null>(s.unit === 'kg' ? 100 : 225);
  const est = w && r ? e1rm(w, r) : null;
  const ramp = work ? warmupSets(fromDisplayWeight(work, s.unit), s.warmupScheme, s.barWeightKg, s.unit === 'kg' ? 2.5 : 2.26796) : [];

  return (
    <Page title="Tools">
      <Section title="One-rep max">
        <div className="card p-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="orm-w">Weight ({s.unit})</label>
              <NumberInput id="orm-w" value={w} onValue={setW} className="num text-xl" />
            </div>
            <div>
              <label className="label" htmlFor="orm-r">Reps</label>
              <NumberInput id="orm-r" decimals={false} value={r} onValue={(v) => setR(v == null ? null : Math.min(30, v))} className="num text-xl" />
            </div>
          </div>
          {est ? (
            <>
              <p className="mt-4 text-muted">Estimated one-rep max</p>
              <p className="num text-[48px] font-bold leading-none" data-testid="orm-result">
                {formatNumber(est, 1)} <span className="text-2xl">{s.unit}</span>
              </p>
              <table className="mt-4 w-full text-left">
                <thead>
                  <tr className="text-sm text-muted">
                    <th className="py-1 font-medium">% of 1RM</th>
                    <th className="py-1 font-medium">Weight</th>
                    <th className="py-1 font-medium">About</th>
                  </tr>
                </thead>
                <tbody className="num text-lg">
                  {PCTS.map((p) => (
                    <tr key={p} className="border-t border-line">
                      <td className="py-1.5">{p}%</td>
                      <td className="py-1.5 font-semibold">{formatNumber((est * p) / 100, 1)} {s.unit}</td>
                      <td className="py-1.5 text-muted">{repsAt(p)} reps</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-sm text-faint">Uses the Epley formula. Estimates are less reliable above 10 reps.</p>
            </>
          ) : (
            <p className="mt-4 text-muted">Enter a weight and reps.</p>
          )}
        </div>
      </Section>

      <Section title="Plate calculator">
        <div className="card p-4">
          <PlateCalculator unit={s.unit} barKg={s.barWeightKg} platesKg={s.plateInventoryKg} />
        </div>
      </Section>

      <Section title="Warm-up calculator">
        <div className="card p-4">
          <label className="label" htmlFor="wu-w">Working weight ({s.unit})</label>
          <NumberInput id="wu-w" value={work} onValue={setWork} className="num text-xl" />
          {ramp.length ? (
            <ol className="mt-4 divide-y divide-line">
              {ramp.map((x, i) => (
                <li key={i} className="flex justify-between py-2 num text-lg">
                  <span className="text-warmup font-bold">W{i + 1}</span>
                  <span>
                    {formatNumber(toDisplayWeight(x.weight, s.unit), 1)} {s.unit} × {x.reps}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-muted">That weight is too light for warm-up sets.</p>
          )}
          <p className="mt-2 text-sm text-faint">Change the percentages in Settings.</p>
        </div>
      </Section>
    </Page>
  );
}

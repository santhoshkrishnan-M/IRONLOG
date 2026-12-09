import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Page, Section } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { Field, NumberInput, Segmented, Select, Switch, TextInput } from '@/components/ui/Form';
import { useSettings } from '@/hooks/data';
import { updateSettings } from '@/db/repo';
import type { Settings } from '@/db/types';
import { REST_OPTIONS } from '@/features/workout/ExerciseBlock';
import { formatDuration } from '@/lib/units';
import { beep, notificationsSupported, requestNotificationPermission, unlockAudio } from '@/lib/alerts';
import { toast } from '@/stores/ui';

export default function SettingsPage() {
  const s = useSettings();
  const [name, setName] = useState<string | null>(null);
  const save = async (patch: Partial<Settings>) => {
    try {
      await updateSettings(patch);
    } catch (e) {
      toast.error(e);
    }
  };
  const [scheme, setScheme] = useState<string | null>(null);
  const schemeText = scheme ?? s.warmupScheme.map((x) => `${x.pct}% x ${x.reps}`).join(', ');

  return (
    <Page title="Settings">
      <Section title="Profile">
        <div className="card space-y-4 p-4">
          <Field label="Name" htmlFor="s-name" hint="Used for greetings. Stays on this device.">
            <div className="flex gap-2">
              <TextInput id="s-name" maxLength={60} value={name ?? s.displayName} onChange={(e) => setName(e.target.value)} />
              <Button disabled={name == null || name === s.displayName} onClick={() => void save({ displayName: (name ?? '').trim() }).then(() => { setName(null); toast.success('Name saved.'); })}>
                Save
              </Button>
            </div>
          </Field>
          <Link to="/body" className="flex items-center justify-between text-[15px]">
            <span>Height and body measurements</span>
            <ChevronRight size={18} className="text-faint" />
          </Link>
        </div>
      </Section>

      <Section title="Appearance">
        <div className="card p-4">
          <span className="label">Theme</span>
          <Segmented label="Theme" value={s.theme} onChange={(theme) => void save({ theme })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' }]} />
        </div>
      </Section>

      <Section title="Units">
        <div className="card space-y-4 p-4">
          <div>
            <span className="label">Weight</span>
            <Segmented label="Weight unit" value={s.unit} onChange={(unit) => void save({ unit })} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
          </div>
          <div>
            <span className="label">Distance</span>
            <Segmented label="Distance unit" value={s.distanceUnit} onChange={(distanceUnit) => void save({ distanceUnit })} options={[{ value: 'km', label: 'km' }, { value: 'mi', label: 'mi' }]} />
          </div>
          <div>
            <span className="label">Week starts on</span>
            <Segmented label="First day of the week" value={s.weekStartsOn} onChange={(weekStartsOn) => void save({ weekStartsOn })} options={[{ value: 1, label: 'Monday' }, { value: 0, label: 'Sunday' }]} />
          </div>
          <Field label="Weekly goal (workouts)" htmlFor="s-goal">
            <Select id="s-goal" value={s.weeklyGoal} onChange={(e) => void save({ weeklyGoal: Number(e.target.value) })}>
              {Array.from({ length: 7 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          </Field>
        </div>
      </Section>

      <Section title="Workout">
        <div className="card divide-y divide-line px-4">
          <div className="py-3">
            <Field label="Default rest timer" htmlFor="s-rest" hint="Used for exercises you add to a workout or routine.">
              <Select id="s-rest" value={s.defaultRestSec} onChange={(e) => void save({ defaultRestSec: Number(e.target.value) })}>
                {REST_OPTIONS.map((r) => <option key={r} value={r}>{r === 0 ? 'Off' : formatDuration(r)}</option>)}
              </Select>
            </Field>
          </div>
          <Switch label="Timer sound" checked={s.restSound} onChange={(restSound) => void save({ restSound })} />
          <div className="py-3">
            <label htmlFor="s-vol" className="font-medium">Timer volume</label>
            <div className="mt-2 flex items-center gap-3">
              <input id="s-vol" type="range" min={0} max={1} step={0.1} value={s.timerVolume} onChange={(e) => void save({ timerVolume: Number(e.target.value) })} className="flex-1 accent-[rgb(var(--accent))]" />
              <Button size="sm" onClick={() => { unlockAudio(); beep(s.timerVolume); }}>Test</Button>
            </div>
          </div>
          <Switch label="Vibrate when rest ends" description="On phones that support it." checked={s.restVibrate} onChange={(restVibrate) => void save({ restVibrate })} />
          <Switch
            label="Notify when rest ends"
            description={notificationsSupported() ? 'Shows a notification if ATLYS is in the background.' : 'This browser doesn’t support notifications.'}
            disabled={!notificationsSupported()}
            checked={s.restNotifications}
            onChange={async (on) => {
              if (on) {
                const p = await requestNotificationPermission();
                if (p !== 'granted') {
                  toast.info('Notifications are blocked. Allow them in your browser’s site settings.');
                  return;
                }
              }
              void save({ restNotifications: on });
            }}
          />
          <Switch label="Live personal record alerts" description="Tells you as soon as a set beats a record." checked={s.prAlerts} onChange={(prAlerts) => void save({ prAlerts })} />
          <Switch label="Keep screen awake" description="During a workout, where supported." checked={s.keepAwake} onChange={(keepAwake) => void save({ keepAwake })} />
          <Switch label="RPE column" description="Log rate of perceived exertion for each set." checked={s.rpeEnabled} onChange={(rpeEnabled) => void save({ rpeEnabled })} />
          <Switch label="Show delete button on each set" checked={s.showSetDelete ?? true} onChange={(showSetDelete) => void save({ showSetDelete })} />
          <Switch label="Count warm-up sets in stats" description="Affects volume and set counts. Records never use warm-ups." checked={s.countWarmups} onChange={(countWarmups) => void save({ countWarmups })} />
          <div className="py-3">
            <span className="mb-1 block font-medium">Previous values</span>
            <Segmented label="Previous values come from" value={s.previousValues} onChange={(previousValues) => void save({ previousValues })} options={[{ value: 'any', label: 'Any workout' }, { value: 'routine', label: 'Same routine' }]} />
          </div>
        </div>
      </Section>

      <Section title="Equipment">
        <div className="card space-y-4 p-4">
          <Field label="Barbell weight (kg)" htmlFor="s-bar">
            <NumberInput id="s-bar" value={s.barWeightKg} onValue={(v) => v != null && v <= 100 && void save({ barWeightKg: v })} />
          </Field>
          <Field label="Warm-up scheme" htmlFor="s-warm" hint="Percent of working weight and reps, for example 40% x 8, 60% x 5, 80% x 3">
            <div className="flex gap-2">
              <TextInput id="s-warm" value={schemeText} onChange={(e) => setScheme(e.target.value)} />
              <Button
                disabled={scheme == null}
                onClick={() => {
                  const parts = (scheme ?? '').split(',').map((p) => /^\s*(\d{1,3})\s*%?\s*[x×]\s*(\d{1,2})\s*$/i.exec(p));
                  if (!parts.length || parts.some((p) => !p)) return toast.error(new Error('Use the format 40% x 8, 60% x 5.'));
                  void save({ warmupScheme: parts.map((p) => ({ pct: Number(p![1]), reps: Number(p![2]) })) }).then(() => { setScheme(null); toast.success('Warm-up scheme saved.'); });
                }}
              >
                Save
              </Button>
            </div>
          </Field>
        </div>
      </Section>

      <Section title="Security">
        <Link to="/settings/security" className="card flex items-center justify-between p-4">
          <span>
            <span className="block font-medium">Profiles and security</span>
            <span className="block text-sm text-muted">Password, auto-lock, profiles on this device</span>
          </span>
          <ChevronRight size={18} className="text-faint" />
        </Link>
      </Section>

      <Section title="Data">
        <Link to="/settings/data" className="card flex items-center justify-between p-4">
          <span>
            <span className="block font-medium">Backup and restore</span>
            <span className="block text-sm text-muted">Export JSON or CSV, import a backup, reset data</span>
          </span>
          <ChevronRight size={18} className="text-faint" />
        </Link>
      </Section>
    </Page>
  );
}

import { Link } from 'react-router-dom';
import { Activity, Camera, Shield, LogOut, ChevronRight, Database, FileBarChart, Info, Library, ListChecks, Ruler, Search, Settings } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { usePalette } from '@/stores/ui';
import { useSettings, useWorkouts } from '@/hooks/data';
import { useSession } from '@/stores/session';
import { Button } from '@/components/ui/Button';

const LINKS = [
  { to: '/exercises', label: 'Exercises', hint: 'Library and custom exercises', icon: ListChecks },
  { to: '/body', label: 'Body measurements', hint: 'Weight, BMI and measurements', icon: Ruler },
  { to: '/body?tab=photos', label: 'Progress photos', hint: 'Stored only on this device', icon: Camera },
  { to: '/progress/report', label: 'Monthly report', hint: 'Totals and records by month', icon: FileBarChart },
  { to: '/programs', label: 'Program library', hint: 'Ready-made routines', icon: Library },
  { to: '/tools', label: 'Tools', hint: 'One-rep max, plates and warm-ups', icon: Activity },
  { to: '/settings', label: 'Settings', hint: 'Units, timer, theme', icon: Settings },
  { to: '/settings/security', label: 'Profiles and security', hint: 'Password, auto-lock, other profiles', icon: Shield },
  { to: '/settings/data', label: 'Backup and restore', hint: 'Export and import your data', icon: Database },
  { to: '/about', label: 'About and privacy', hint: 'How your data is stored', icon: Info },
];

export default function More() {
  const setPalette = usePalette((s) => s.setOpen);
  const settings = useSettings();
  const workouts = useWorkouts();
  const profile = useSession((s) => s.profile);
  const lock = useSession((s) => s.lock);
  return (
    <Page title={settings.displayName || profile?.name || 'Profile'} subtitle={`${workouts?.length ?? 0} workouts logged`}>
      <button type="button" onClick={() => setPalette(true)} className="input mb-5 flex items-center gap-3 text-left text-faint">
        <Search size={18} /> Search everything
      </button>
      <ul className="card divide-y divide-line">
        {LINKS.map(({ to, label, hint, icon: Icon }) => (
          <li key={to}>
            <Link to={to} className="flex items-center gap-4 px-4 py-3.5 hover:bg-raised/50">
              <Icon size={22} className="text-accent-ink" />
              <span className="flex-1">
                <span className="block font-medium">{label}</span>
                <span className="block text-sm text-muted">{hint}</span>
              </span>
              <ChevronRight size={18} className="text-faint" />
            </Link>
          </li>
        ))}
      </ul>
      <Button block className="mt-5" icon={<LogOut size={18} />} onClick={() => void lock()}>
        {profile?.hasPassword ? 'Lock' : 'Switch profile'}
      </Button>
    </Page>
  );
}

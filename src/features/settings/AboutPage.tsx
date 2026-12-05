import { Link } from 'react-router-dom';
import { Page, Section } from '@/components/layout/Page';
import { Logo } from '@/components/layout/Logo';

export default function AboutPage() {
  return (
    <Page title="About and privacy" back="/more">
      <div className="mb-6">
        <Logo />
        <p className="mt-1 text-sm text-muted">Version {__APP_VERSION__}</p>
      </div>
      <div className="space-y-6 text-[16px] leading-relaxed">
        <Section title="Free, with nothing locked">
          <p>Every feature is available to everyone. There are no subscriptions, trials, ads, purchases or limits on routines, exercises or history.</p>
        </Section>
        <Section title="Your data stays on this device">
          <p>Workouts, routines, measurements and photos are stored in this browser’s IndexedDB database. IRONLOG has no server and no accounts, and it doesn’t use analytics or trackers. Nothing you log is sent anywhere.</p>
        </Section>
        <Section title="Things to know about browser storage">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Data belongs to this browser on this device. It doesn’t sync to your other devices.</li>
            <li>Clearing site data, uninstalling the browser or using a private window removes it.</li>
            <li>Some browsers clear storage for sites you haven’t visited in a while, unless storage is persistent or the app is installed to your home screen.</li>
            <li>Rest-timer notifications only fire while IRONLOG is open or in the background; browsers stop timers when an app is fully closed.</li>
          </ul>
        </Section>
        <Section title="Keep a backup">
          <p>
            Download a backup from <Link className="font-semibold text-accent-ink underline" to="/settings/data">Backup and restore</Link> every week or two and keep it in cloud storage or email it to yourself. A backup restores everything on any device.
          </p>
        </Section>
        <Section title="Install as an app">
          <p>In Chrome or Edge, use “Install app” in the address bar menu. On iPhone, open the share menu in Safari and choose “Add to Home Screen”. Installed, IRONLOG opens full screen and works offline.</p>
        </Section>
      </div>
    </Page>
  );
}

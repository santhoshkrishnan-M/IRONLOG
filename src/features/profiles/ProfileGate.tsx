import { useEffect, useState } from 'react';
import { Lock, Plus, UserRound } from 'lucide-react';
import clsx from 'clsx';
import { Logo } from '@/components/layout/Logo';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Feedback';
import { Field, TextInput, Switch } from '@/components/ui/Form';
import { createProfile, listProfiles, unlockProfile, PROFILE_COLORS, type PublicProfile } from '@/db/profiles';
import { useSession } from '@/stores/session';
import { toUserMessage } from '@/lib/errors';
import { passwordProblem } from '@/security/crypto';

export function Avatar({ p, size = 56 }: { p: Pick<PublicProfile, 'name' | 'color'>; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full font-display font-bold text-black"
      style={{ width: size, height: size, background: PROFILE_COLORS[p.color % PROFILE_COLORS.length], fontSize: size * 0.42 }}
    >
      {p.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function useCountdown(until: number | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [until]);
  return until && until > now ? Math.ceil((until - now) / 1000) : 0;
}

export function NewProfileForm({ onCreated, onCancel }: { onCreated: (p: PublicProfile, password: string | null) => void; onCancel?: () => void }) {
  const [name, setName] = useState('');
  const [protect, setProtect] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        if (protect) {
          const problem = passwordProblem(pw);
          if (problem) return setError(problem);
          if (pw !== pw2) return setError('The passwords don’t match.');
        }
        setBusy(true);
        try {
          const secret = protect ? pw : null;
          onCreated(await createProfile(name, secret), secret);
        } catch (err) {
          setError(toUserMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Profile name" htmlFor="np-name">
        <TextInput id="np-name" value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      <Switch label="Protect with a password" description="Others using this device will need it to open this profile." checked={protect} onChange={setProtect} />
      {protect && (
        <>
          <Field label="Password" htmlFor="np-pw" hint="At least 8 characters.">
            <TextInput id="np-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          <Field label="Confirm password" htmlFor="np-pw2">
            <TextInput id="np-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </Field>
          <p className="text-sm text-muted">There’s no way to recover a forgotten password. Keep a backup of your data.</p>
        </>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        {onCancel && (
          <Button variant="ghost" block onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" block disabled={busy}>
          Create profile
        </Button>
      </div>
    </form>
  );
}

/** Profile picker and lock screen. Shown on launch when unlocking is needed, and after locking. */
export function ProfileGate() {
  const open = useSession((s) => s.open);
  const [profiles, setProfiles] = useState<PublicProfile[] | null>(null);
  const [selected, setSelected] = useState<PublicProfile | null>(null);
  const [adding, setAdding] = useState(false);
  const [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const wait = useCountdown(retryAt);

  const refresh = () => listProfiles().then(setProfiles);
  useEffect(() => {
    document.title = 'IRONLOG';
    void refresh();
  }, []);

  const tryOpen = async (p: PublicProfile, password: string | null) => {
    setBusy(true);
    setError(null);
    try {
      const r = await unlockProfile(p.id, password);
      if (r.ok) {
        await open(r.profile);
        return;
      }
      setPw('');
      if (r.reason === 'locked') {
        setRetryAt(r.retryAt ?? null);
        setError('Too many wrong attempts. Wait before trying again.');
      } else setError(`Wrong password. ${r.attemptsLeft} attempt${r.attemptsLeft === 1 ? '' : 's'} left before a short lockout.`);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const pick = (p: PublicProfile) => {
    setError(null);
    setRetryAt(p.lockedUntil > Date.now() ? p.lockedUntil : null);
    setPw('');
    if (p.hasPassword) setSelected(p);
    else void tryOpen(p, null);
  };

  if (profiles === null) return <Spinner label="Opening IRONLOG" />;

  const noProfiles = profiles.length === 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 py-10 safe-top">
      <Logo />
      {noProfiles || adding ? (
        <>
          <h1 className={clsx('mt-10 text-[34px]', noProfiles ? 'mb-1' : 'mb-5')}>{noProfiles ? 'Create user' : 'New profile'}</h1>
          {noProfiles && <p className="mb-6 text-muted">Create a local profile to store your workouts, routines and settings on this device.</p>}
          <NewProfileForm
            onCancel={noProfiles ? undefined : () => setAdding(false)}
            onCreated={(p, createdPw) => {
              setAdding(false);
              void refresh();
              void tryOpen(p, createdPw);
            }}
          />
          {noProfiles && <p className="mt-auto pt-10 text-center text-sm text-faint">Data stays in this browser. Nothing is uploaded.</p>}
        </>
      ) : selected ? (
        <>
          <div className="mt-12 flex flex-col items-center text-center">
            <Avatar p={selected} size={80} />
            <h1 className="mt-4 text-[30px]">{selected.name}</h1>
            <p className="text-muted">Enter your password to open this profile.</p>
          </div>
          <form
            className="mt-8 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (pw) void tryOpen(selected, pw);
            }}
          >
            <label htmlFor="unlock-pw" className="sr-only">
              Password
            </label>
            <TextInput id="unlock-pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoFocus disabled={wait > 0} />
            {error && (
              <p role="alert" className="text-danger">
                {error}
                {wait > 0 && ` Try again in ${wait}s.`}
              </p>
            )}
            <Button type="submit" variant="primary" size="lg" block disabled={busy || !pw || wait > 0} icon={<Lock size={18} />}>
              Unlock
            </Button>
            <Button variant="ghost" block onClick={() => setSelected(null)}>
              Choose another profile
            </Button>
          </form>
        </>
      ) : (
        <>
          <h1 className="mb-1 mt-10 text-[34px]">Who’s training?</h1>
          <p className="mb-6 text-muted">Each profile keeps its own workouts, routines and settings on this device.</p>
          <ul className="space-y-2" aria-label="Profiles">
            {(profiles ?? []).map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => pick(p)} disabled={busy} className={clsx('card flex w-full items-center gap-4 p-4 text-left hover:border-faint')}>
                  <Avatar p={p} />
                  <span className="flex-1">
                    <span className="block text-lg font-semibold">{p.name}</span>
                    <span className="block text-sm text-muted">{p.hasPassword ? 'Password protected' : 'No password'}</span>
                  </span>
                  {p.hasPassword ? <Lock size={18} className="text-faint" aria-label="Locked" /> : <UserRound size={18} className="text-faint" />}
                </button>
              </li>
            ))}
          </ul>
          {error && (
            <p role="alert" className="mt-3 text-danger">
              {error}
            </p>
          )}
          <Button className="mt-4" block icon={<Plus size={18} />} onClick={() => setAdding(true)}>
            Add profile
          </Button>
          <p className="mt-auto pt-10 text-center text-sm text-faint">Data stays in this browser. Nothing is uploaded.</p>
        </>
      )}
    </main>
  );
}

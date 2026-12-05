import { useEffect, useState } from 'react';
import { Check, Copy, Download, KeyRound, Lock, Plus, UserRound } from 'lucide-react';
import clsx from 'clsx';
import { Logo } from '@/components/layout/Logo';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Feedback';
import { Field, PasswordInput, TextInput, Switch } from '@/components/ui/Form';
import { createProfile, eraseLockedProfile, listProfiles, resetPasswordWithRecoveryKey, unlockProfile, PROFILE_COLORS, type PublicProfile } from '@/db/profiles';
import { downloadText } from '@/db/backup';
import { useSession } from '@/stores/session';
import { toUserMessage } from '@/lib/errors';
import { generateRecoveryKey, passwordProblem } from '@/security/crypto';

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

/** One-time display for a generated recovery key with copy and download actions. */
export function RecoveryKeyCard({ profileName, recoveryKey, onDone, doneLabel = 'Continue' }: { profileName: string; recoveryKey: string; onDone: () => void; doneLabel?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard may be blocked in insecure contexts */
    }
  };
  const download = () => {
    const safe = profileName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'profile';
    downloadText(`ironlog-recovery-${safe}.txt`, `IRONLOG Recovery Key (${profileName})\n\n${recoveryKey}\n\nKeep this key private. Anyone with it can reset the profile password on this device.\n`, 'text/plain');
  };
  return (
    <div className="space-y-4">
      <div className="card space-y-3 p-4">
        <div className="flex items-center gap-2 text-sm font-medium text-muted">
          <KeyRound size={16} aria-hidden="true" /> Recovery key
        </div>
        <p className="select-all break-all rounded bg-raised px-3 py-2.5 font-mono text-sm tracking-wider text-ink" data-testid="recovery-key-value">
          {recoveryKey}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" icon={copied ? <Check size={16} /> : <Copy size={16} />} onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy key'}
          </Button>
          <Button size="sm" icon={<Download size={16} />} onClick={download}>
            Save .txt
          </Button>
        </div>
      </div>
      <p className="text-sm text-muted">
        Save this recovery key somewhere safe. It’s shown once and is the only way to reset a forgotten password without losing your data.
      </p>
      <Button variant="primary" block onClick={onDone}>
        {doneLabel}
      </Button>
    </div>
  );
}

export function NewProfileForm({ onCreated, onCancel }: { onCreated: (p: PublicProfile, password: string | null, recoveryKey: string | null) => void; onCancel?: () => void }) {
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
          const problem = passwordProblem(pw, name);
          if (problem) return setError(problem);
          if (pw !== pw2) return setError('The passwords don’t match.');
        }
        setBusy(true);
        try {
          const secret = protect ? pw : null;
          const recoveryKey = protect ? generateRecoveryKey() : null;
          const created = await createProfile(name, secret, recoveryKey ? { recoveryKey } : undefined);
          onCreated(created, secret, recoveryKey);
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
            <PasswordInput id="np-pw" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          <Field label="Confirm password" htmlFor="np-pw2">
            <PasswordInput id="np-pw2" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </Field>
          <p className="text-sm text-muted">A one-time recovery key will be generated so you can reset your password if you forget it.</p>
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
  const [recovering, setRecovering] = useState(false);
  const [recKey, setRecKey] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [eraseOpen, setEraseOpen] = useState(false);
  const [eraseName, setEraseName] = useState('');
  const [recoveryPrompt, setRecoveryPrompt] = useState<{ profile: PublicProfile; password: string; key: string } | null>(null);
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
    setRecovering(false);
    setRecKey('');
    setNewPw('');
    setNewPw2('');
    setEraseOpen(false);
    setEraseName('');
    if (p.hasPassword) setSelected(p);
    else void tryOpen(p, null);
  };

  const resetWithKey = async () => {
    if (!selected) return;
    setError(null);
    const problem = passwordProblem(newPw, selected.name);
    if (problem) return setError(problem);
    if (newPw !== newPw2) return setError('The passwords don’t match.');
    setBusy(true);
    try {
      const r = await resetPasswordWithRecoveryKey(selected.id, recKey, newPw);
      if (r.ok) {
        setRecovering(false);
        setRecKey('');
        setNewPw('');
        setNewPw2('');
        setRecoveryPrompt({ profile: r.profile, password: newPw, key: r.recoveryKey });
        return;
      }
      if (r.reason === 'locked') {
        setRetryAt(r.retryAt ?? null);
        setError('Too many wrong attempts. Wait before trying again.');
      } else if (r.reason === 'unavailable') {
        setError('No recovery key was set for this profile.');
      } else {
        setError(`Invalid recovery key. ${r.attemptsLeft} attempt${r.attemptsLeft === 1 ? '' : 's'} left before a short lockout.`);
      }
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (profiles === null) return <Spinner label="Opening IRONLOG" />;

  const noProfiles = profiles.length === 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 py-10 safe-top">
      <Logo />
      {recoveryPrompt ? (
        <>
          <h1 className="mb-1 mt-10 text-[34px]">Save your recovery key</h1>
          <p className="mb-6 text-muted">Profile: {recoveryPrompt.profile.name}</p>
          <RecoveryKeyCard
            profileName={recoveryPrompt.profile.name}
            recoveryKey={recoveryPrompt.key}
            onDone={() => {
              const target = recoveryPrompt;
              setRecoveryPrompt(null);
              void refresh();
              void tryOpen(target.profile, target.password);
            }}
          />
        </>
      ) : noProfiles || adding ? (
        <>
          <h1 className={clsx('mt-10 text-[34px]', noProfiles ? 'mb-1' : 'mb-5')}>{noProfiles ? 'Create user' : 'New profile'}</h1>
          {noProfiles && <p className="mb-6 text-muted">Create a local profile to store your workouts, routines and settings on this device.</p>}
          <NewProfileForm
            onCancel={noProfiles ? undefined : () => setAdding(false)}
            onCreated={(p, createdPw, recoveryKey) => {
              setAdding(false);
              void refresh();
              if (createdPw && recoveryKey) setRecoveryPrompt({ profile: p, password: createdPw, key: recoveryKey });
              else void tryOpen(p, createdPw);
            }}
          />
          {noProfiles && <p className="mt-auto pt-10 text-center text-sm text-faint">Data stays in this browser. Nothing is uploaded.</p>}
        </>
      ) : selected && recovering ? (
        <>
          <div className="mt-10 flex flex-col items-center text-center">
            <Avatar p={selected} size={72} />
            <h1 className="mt-4 text-[30px]">Reset password</h1>
            <p className="text-muted">{selected.name}</p>
          </div>
          {selected.hasRecoveryKey ? (
            <form
              noValidate
              className="mt-6 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void resetWithKey();
              }}
            >
              <Field label="Recovery key" htmlFor="rec-key" hint="24-character key shown when you set your password.">
                <TextInput id="rec-key" autoComplete="off" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" value={recKey} onChange={(e) => setRecKey(e.target.value)} disabled={wait > 0} autoFocus />
              </Field>
              <Field label="New password" htmlFor="rec-pw" hint="At least 8 characters.">
                <PasswordInput id="rec-pw" autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} disabled={wait > 0} />
              </Field>
              <Field label="Confirm new password" htmlFor="rec-pw2">
                <PasswordInput id="rec-pw2" autoComplete="new-password" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} disabled={wait > 0} />
              </Field>
              {error && (
                <p role="alert" className="text-danger">
                  {error}
                  {wait > 0 && ` Try again in ${wait}s.`}
                </p>
              )}
              <Button type="submit" variant="primary" size="lg" block disabled={busy || !recKey.trim() || wait > 0}>
                Reset password
              </Button>
            </form>
          ) : (
            <p className="mt-6 rounded-lg border border-line bg-surface p-4 text-sm text-muted">
              No recovery key was set for this profile. Locked data cannot be accessed without the password.
            </p>
          )}
          <Button variant="ghost" block className="mt-3" onClick={() => { setRecovering(false); setError(null); }}>
            Back to password unlock
          </Button>
          <div className="mt-8 border-t border-line pt-5">
            {!eraseOpen ? (
              <button type="button" className="text-sm text-muted underline hover:text-ink" onClick={() => { setEraseOpen(true); setEraseName(''); setError(null); }}>
                Lost both password and recovery key?
              </button>
            ) : (
              <div className="space-y-3 rounded-lg border border-danger/40 bg-surface p-4">
                <p className="text-sm text-muted">
                  Locked data is never exposed without your password or recovery key. To start fresh, you can permanently erase this profile and all its workouts.
                </p>
                <Field label={`Type ${selected.name} to confirm`} htmlFor="erase-name">
                  <TextInput id="erase-name" autoComplete="off" value={eraseName} onChange={(e) => setEraseName(e.target.value)} />
                </Field>
                <Button
                  variant="danger"
                  block
                  disabled={busy || eraseName.trim().toLowerCase() !== selected.name.toLowerCase()}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await eraseLockedProfile(selected.id, eraseName);
                      setSelected(null);
                      setRecovering(false);
                      setEraseOpen(false);
                      await refresh();
                    } catch (e) {
                      setError(toUserMessage(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Erase profile &amp; start over
                </Button>
              </div>
            )}
          </div>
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
            <PasswordInput id="unlock-pw" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoFocus disabled={wait > 0} />
            {error && (
              <p role="alert" className="text-danger">
                {error}
                {wait > 0 && ` Try again in ${wait}s.`}
              </p>
            )}
            <Button type="submit" variant="primary" size="lg" block disabled={busy || !pw || wait > 0} icon={<Lock size={18} />}>
              Unlock
            </Button>
            <Button variant="ghost" block onClick={() => { setRecovering(true); setError(null); }}>
              Forgot password?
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

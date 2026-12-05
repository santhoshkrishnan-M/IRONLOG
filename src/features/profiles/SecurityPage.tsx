import { useEffect, useState } from 'react';
import { KeyRound, Lock, LogOut, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { Page, Section } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, PasswordInput, Select, TextInput } from '@/components/ui/Form';
import { deleteProfile, getProfile, listProfiles, regenerateRecoveryKey, setProfilePassword, updateProfile, PROFILE_COLORS, type PublicProfile } from '@/db/profiles';
import { useSession } from '@/stores/session';
import { generateRecoveryKey, passwordProblem } from '@/security/crypto';
import { toUserMessage } from '@/lib/errors';
import { toast } from '@/stores/ui';
import { Avatar, NewProfileForm, RecoveryKeyCard } from './ProfileGate';
import { relativeDay } from '@/lib/dates';

function PasswordDialog({ open, onClose, profile, onDone }: { open: boolean; onClose: () => void; profile: PublicProfile; onDone: (recoveryKey?: string | null) => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setCurrent('');
      setNext('');
      setConfirmPw('');
      setError(null);
    }
  }, [open]);

  const submit = async (remove: boolean) => {
    setError(null);
    if (!remove) {
      const p = passwordProblem(next, profile.name);
      if (p) return setError(p);
      if (next !== confirmPw) return setError('The new passwords don’t match.');
    }
    setBusy(true);
    try {
      const newRecovery = !remove && !profile.hasRecoveryKey ? generateRecoveryKey() : null;
      await setProfilePassword(profile.id, profile.hasPassword ? current : null, remove ? null : next, newRecovery ? { recoveryKey: newRecovery } : undefined);
      toast.success(remove ? 'Password removed.' : 'Password saved.');
      onDone(newRecovery);
      onClose();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={profile.hasPassword ? 'Change password' : 'Set a password'} size="sm">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(false); }} noValidate>
        {profile.hasPassword && (
          <Field label="Current password" htmlFor="pw-cur">
            <PasswordInput id="pw-cur" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
        )}
        <Field label="New password" htmlFor="pw-new" hint="At least 8 characters. It can’t be recovered if you forget it.">
          <PasswordInput id="pw-new" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="Confirm new password" htmlFor="pw-new2">
          <PasswordInput id="pw-new2" autoComplete="new-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-danger">{error}</p>}
        <Button type="submit" variant="primary" block disabled={busy}>Save password</Button>
        {profile.hasPassword && (
          <Button variant="danger" block disabled={busy || !current} onClick={() => void submit(true)}>
            Remove password
          </Button>
        )}
      </form>
    </Dialog>
  );
}

export default function SecurityPage() {
  const profile = useSession((s) => s.profile);
  const setProfile = useSession((s) => s.setProfile);
  const lock = useSession((s) => s.lock);
  const openProfile = useSession((s) => s.open);
  const [others, setOthers] = useState<PublicProfile[]>([]);
  const [name, setName] = useState<string | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [delPw, setDelPw] = useState('');
  const [delName, setDelName] = useState('');
  const [delError, setDelError] = useState<string | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenPw, setRegenPw] = useState('');
  const [regenError, setRegenError] = useState<string | null>(null);
  const [regenBusy, setRegenBusy] = useState(false);
  const [recoveryModal, setRecoveryModal] = useState<{ name: string; key: string } | null>(null);

  const refresh = async () => {
    if (!profile) return;
    const fresh = await getProfile(profile.id);
    if (fresh) setProfile(fresh);
    setOthers((await listProfiles()).filter((p) => p.id !== profile.id));
  };
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!profile) return null;

  const save = async (patch: Parameters<typeof updateProfile>[1]) => {
    try {
      await updateProfile(profile.id, patch);
      await refresh();
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <Page title="Profiles and security" back="/settings">
      <Section title="This profile">
        <div className="card space-y-4 p-4">
          <div className="flex items-center gap-4">
            <Avatar p={profile} size={64} />
            <div>
              <p className="text-xl font-semibold">{profile.name}</p>
              <p className="text-sm text-muted">{profile.hasPassword ? 'Password protected' : 'Not password protected'}</p>
            </div>
          </div>
          <Field label="Profile name" htmlFor="pf-name">
            <div className="flex gap-2">
              <TextInput id="pf-name" maxLength={40} value={name ?? profile.name} onChange={(e) => setName(e.target.value)} />
              <Button disabled={name == null || name === profile.name} onClick={() => void save({ name: name ?? '' }).then(() => setName(null))}>
                Save
              </Button>
            </div>
          </Field>
          <fieldset>
            <legend className="label">Colour</legend>
            <div className="flex gap-2">
              {PROFILE_COLORS.map((c, i) => (
                <button key={c} type="button" aria-label={`Colour ${i + 1}`} aria-pressed={profile.color === i} onClick={() => void save({ color: i })} className="h-9 w-9 rounded-full ring-offset-2 ring-offset-surface aria-pressed:ring-2 aria-pressed:ring-ink" style={{ background: c }} />
              ))}
            </div>
          </fieldset>
        </div>
      </Section>

      <Section title="Password and lock">
        <div className="card space-y-4 p-4">
          <p className="text-muted">A password stops other people using this device from opening your profile. It’s stored only as a salted PBKDF2 hash.</p>
          <Button icon={<KeyRound size={18} />} onClick={() => setPwOpen(true)}>
            {profile.hasPassword ? 'Change or remove password' : 'Set a password'}
          </Button>
          {profile.hasPassword && (
            <>
              <Field label="Lock automatically after" htmlFor="pf-lock" hint="Counts time with the app in the background too.">
                <Select id="pf-lock" value={profile.autoLockMinutes} onChange={(e) => void save({ autoLockMinutes: Number(e.target.value) })}>
                  <option value={1}>1 minute of inactivity</option>
                  <option value={5}>5 minutes</option>
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                  <option value={60}>1 hour</option>
                  <option value={0}>Never</option>
                </Select>
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" icon={<Lock size={18} />} onClick={() => void lock()}>
                  Lock now
                </Button>
                <Button
                  icon={<KeyRound size={18} />}
                  onClick={() => {
                    setRegenPw('');
                    setRegenError(null);
                    setRegenOpen(true);
                  }}
                >
                  {profile.hasRecoveryKey ? 'Rotate recovery key' : 'Generate recovery key'}
                </Button>
              </div>
            </>
          )}
        </div>
      </Section>

      <Section title="Profiles on this device">
        <div className="card divide-y divide-line">
          {others.map((p) => (
            <div key={p.id} className="flex items-center gap-3 p-4">
              <Avatar p={p} size={40} />
              <div className="flex-1">
                <p className="font-medium">{p.name}</p>
                <p className="text-sm text-muted">Last opened {relativeDay(p.lastUsedAt).toLowerCase()}</p>
              </div>
              <Button size="sm" onClick={() => void lock()}>
                Switch
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2 p-4">
            <Button icon={<UserPlus size={18} />} onClick={() => setAdding(true)}>
              Add profile
            </Button>
            <Button icon={<LogOut size={18} />} onClick={() => void lock()}>
              Switch profile
            </Button>
          </div>
        </div>
      </Section>

      <Section title="How your data is protected">
        <ul className="card space-y-2 p-4 text-[15px]">
          {[
            'Each profile has its own separate database, so data never mixes.',
            'Passwords and 120-bit recovery keys are hashed with PBKDF2-SHA256 (310,000 rounds, random salt) and never stored in plain text.',
            'Five wrong password or recovery-key attempts trigger an exponential lockout up to 15 minutes.',
            'Backups can be encrypted with AES-256-GCM using a password you choose.',
            'A strict Content Security Policy blocks scripts from other sites, and nothing is sent over the network.',
            'Everything you type is shown as plain text, never run as code, and every import is validated first.',
          ].map((t) => (
            <li key={t} className="flex gap-2">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-good" /> {t}
            </li>
          ))}
          <li className="pt-2 text-sm text-muted">
            A profile password is a lock for a shared device, not encryption of the data inside the browser. Someone with full access to your device account and developer tools can still read browser storage, so also use your device’s own lock screen.
          </li>
        </ul>
      </Section>

      <Section title="Delete this profile">
        <div className="card p-4">
          <p className="mb-3 text-muted">Removes this profile and all of its workouts, routines, measurements and photos from this device.</p>
          <Button variant="danger" icon={<Trash2 size={18} />} onClick={() => { setDelPw(''); setDelName(''); setDelError(null); setDelBusy(false); setDeleting(true); }}>
            Delete profile
          </Button>
        </div>
      </Section>

      <PasswordDialog
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        profile={profile}
        onDone={(recoveryKey) => {
          void refresh();
          if (recoveryKey) setRecoveryModal({ name: profile.name, key: recoveryKey });
        }}
      />
      <Dialog open={regenOpen} onClose={() => setRegenOpen(false)} title="Generate new recovery key" size="sm">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setRegenError(null);
            setRegenBusy(true);
            try {
              const key = await regenerateRecoveryKey(profile.id, regenPw);
              setRegenOpen(false);
              await refresh();
              setRecoveryModal({ name: profile.name, key });
            } catch (err) {
              setRegenError(toUserMessage(err));
            } finally {
              setRegenBusy(false);
            }
          }}
        >
          <p className="text-sm text-muted">This replaces any previous recovery key for {profile.name}.</p>
          <Field label="Current password" htmlFor="regen-pw">
            <PasswordInput id="regen-pw" autoComplete="current-password" value={regenPw} onChange={(e) => setRegenPw(e.target.value)} />
          </Field>
          {regenError && <p role="alert" className="text-danger">{regenError}</p>}
          <Button type="submit" variant="primary" block disabled={regenBusy || !regenPw}>
            Generate recovery key
          </Button>
        </form>
      </Dialog>
      <Dialog open={!!recoveryModal} onClose={() => setRecoveryModal(null)} title={`Save recovery key (${recoveryModal?.name ?? ''})`} size="sm">
        {recoveryModal && <RecoveryKeyCard profileName={recoveryModal.name} recoveryKey={recoveryModal.key} doneLabel="Done" onDone={() => setRecoveryModal(null)} />}
      </Dialog>
      <Dialog open={adding} onClose={() => setAdding(false)} title="Add profile" size="sm">
        <NewProfileForm
          onCancel={() => setAdding(false)}
          onCreated={(p, _pw, recoveryKey) => {
            setAdding(false);
            void refresh();
            toast.success(`Profile “${p.name}” created.`, { label: 'Switch', run: () => void lock() });
            if (recoveryKey) setRecoveryModal({ name: p.name, key: recoveryKey });
          }}
        />
      </Dialog>
      <Dialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Delete profile?"
        size="sm"
        footer={
          <Button
            variant="danger"
            disabled={delBusy || delName.trim().toLowerCase() !== profile.name.toLowerCase() || (profile.hasPassword && !delPw)}
            onClick={async () => {
              setDelBusy(true);
              setDelError(null);
              try {
                const next = others[0];
                await deleteProfile(profile.id, profile.hasPassword ? delPw : null, async () => {
                  setDeleting(false);
                  toast.success('Profile deleted.');
                  if (next && !next.hasPassword) await openProfile(next);
                  else await lock({ skipFlush: true });
                });
              } catch (e) {
                setDelError(toUserMessage(e));
              } finally {
                setDelBusy(false);
              }
            }}
          >
            Delete forever
          </Button>
        }
      >
        <div className="space-y-4">
          <p className="text-muted">This can’t be undone. Download a backup first if you might want this data.</p>
          <Field label={`Type the profile name (${profile.name}) to confirm`} htmlFor="del-name">
            <TextInput id="del-name" value={delName} autoComplete="off" onChange={(e) => setDelName(e.target.value)} />
          </Field>
          {profile.hasPassword && (
            <Field label="Password" htmlFor="del-pw">
              <PasswordInput id="del-pw" autoComplete="current-password" value={delPw} onChange={(e) => setDelPw(e.target.value)} />
            </Field>
          )}
          {delError && <p role="alert" className="text-danger">{delError}</p>}
        </div>
      </Dialog>
    </Page>
  );
}

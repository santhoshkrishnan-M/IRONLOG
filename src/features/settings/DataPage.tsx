import { useEffect, useRef, useState } from 'react';
import { Download, FileJson, FileSpreadsheet, HardDrive, Trash2, Upload } from 'lucide-react';
import { Page, Section } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Segmented, Switch, TextInput } from '@/components/ui/Form';
import { decryptText, encryptText, isEncryptedFile, passwordProblem, type EncryptedFile } from '@/security/crypto';
import { applyBackup, bodyToCsv, createBackup, downloadText, importWorkoutsCsv, parseBackup, type ParsedBackup } from '@/db/backup';
import { requestPersistentStorage } from '@/db/db';
import { resetAllData } from '@/db/repo';
import { isoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { confirm, toast } from '@/stores/ui';
import { workoutsToCsv } from '@/db/backup';
import { useActiveWorkout } from '@/stores/activeWorkout';

function bytes(n: number) {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

export default function DataPage() {
  const [includePhotos, setIncludePhotos] = useState(false);
  const [encrypt, setEncrypt] = useState(false);
  const [encPw, setEncPw] = useState('');
  const [encPw2, setEncPw2] = useState('');
  const [locked, setLocked] = useState<EncryptedFile | null>(null);
  const [unlockPw, setUnlockPw] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ParsedBackup | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [importError, setImportError] = useState<string | null>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);

  const refreshStorage = async () => {
    try {
      const est = await navigator.storage?.estimate?.();
      const persisted = (await navigator.storage?.persisted?.()) ?? false;
      if (est) setStorage({ usage: est.usage ?? 0, quota: est.quota ?? 0, persisted });
    } catch {
      setStorage(null);
    }
  };
  useEffect(() => {
    void refreshStorage();
  }, []);

  const exportJson = async () => {
    setBusy(true);
    try {
      if (encrypt) {
        const problem = passwordProblem(encPw);
        if (problem) return toast.error(new Error(`Backup password: ${problem}`));
        if (encPw !== encPw2) return toast.error(new Error('The backup passwords don’t match.'));
      }
      const file = JSON.stringify(await createBackup({ includePhotos }));
      if (encrypt) {
        downloadText(`ironlog-backup-${isoDate(Date.now())}.encrypted.json`, JSON.stringify(await encryptText(file, encPw)), 'application/json');
        toast.success('Encrypted backup downloaded. You’ll need the password to restore it.');
      } else {
        downloadText(`ironlog-backup-${isoDate(Date.now())}.json`, file, 'application/json');
        toast.success('Backup downloaded.');
      }
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async (kind: 'workouts' | 'body') => {
    try {
      const csv = kind === 'workouts' ? await workoutsToCsv() : await bodyToCsv();
      downloadText(`ironlog-${kind}-${isoDate(Date.now())}.csv`, csv, 'text/csv');
      toast.success('CSV downloaded.');
    } catch (e) {
      toast.error(e);
    }
  };

  const onJsonFile = async (f: File | undefined) => {
    if (!f) return;
    setImportError(null);
    try {
      const text = await f.text();
      let raw: unknown = null;
      try {
        raw = JSON.parse(text);
      } catch {
        /* parseBackup reports invalid JSON */
      }
      if (isEncryptedFile(raw)) {
        setUnlockPw('');
        setUnlockError(null);
        setLocked(raw);
        return;
      }
      setPending(parseBackup(text));
      setMode('merge');
    } catch (e) {
      setImportError(toUserMessage(e));
    }
  };

  const onCsvFile = async (f: File | undefined) => {
    if (!f) return;
    setImportError(null);
    try {
      const r = await importWorkoutsCsv(await f.text());
      toast.success(`Imported ${r.workouts} workout${r.workouts === 1 ? '' : 's'} with ${r.sets} sets${r.newExercises ? ` and ${r.newExercises} new exercise${r.newExercises > 1 ? 's' : ''}` : ''}.`);
    } catch (e) {
      setImportError(toUserMessage(e));
    }
  };

  const restore = async () => {
    if (!pending) return;
    if (mode === 'replace' && !(await confirm({ title: 'Replace all data?', body: 'Your current workouts, routines, measurements and photos will be deleted and replaced by the backup.', confirmLabel: 'Replace data', danger: true }))) return;
    setBusy(true);
    try {
      const r = await applyBackup(pending, mode);
      setPending(null);
      toast.success(`Restored ${r.workouts} workouts, ${r.routines} routines and ${r.bodyEntries} body entries.`);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title="Backup and restore" back="/settings">
      <p className="mb-6 text-muted">
        IRONLOG keeps your data in this browser only. Browsers can clear site data, and clearing it here deletes your history, so download a backup regularly and keep it somewhere safe.
      </p>

      <Section title="Export">
        <div className="card space-y-4 p-4">
          <Switch label="Include progress photos" description="Makes the backup larger." checked={includePhotos} onChange={setIncludePhotos} />
          <Switch label="Encrypt the backup" description="AES-256-GCM with a password you choose. Recommended if you store backups in the cloud." checked={encrypt} onChange={setEncrypt} />
          {encrypt && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Backup password" htmlFor="enc-pw" hint="At least 8 characters. It can’t be recovered.">
                <TextInput id="enc-pw" type="password" autoComplete="new-password" value={encPw} onChange={(e) => setEncPw(e.target.value)} />
              </Field>
              <Field label="Confirm password" htmlFor="enc-pw2">
                <TextInput id="enc-pw2" type="password" autoComplete="new-password" value={encPw2} onChange={(e) => setEncPw2(e.target.value)} />
              </Field>
            </div>
          )}
          <Button variant="primary" block icon={<FileJson size={18} />} disabled={busy} onClick={() => void exportJson()}>
            Download full backup (JSON)
          </Button>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button icon={<FileSpreadsheet size={18} />} onClick={() => void exportCsv('workouts')}>
              Workouts as CSV
            </Button>
            <Button icon={<FileSpreadsheet size={18} />} onClick={() => void exportCsv('body')}>
              Measurements as CSV
            </Button>
          </div>
          <p className="text-sm text-faint">CSV files open in any spreadsheet app. Use the JSON backup to restore everything.</p>
        </div>
      </Section>

      <Section title="Import">
        <div className="card space-y-3 p-4">
          <Button block icon={<Upload size={18} />} onClick={() => jsonRef.current?.click()}>
            Restore from backup (JSON)
          </Button>
          <Button block icon={<Upload size={18} />} onClick={() => csvRef.current?.click()}>
            Import workouts from CSV
          </Button>
          <input ref={jsonRef} type="file" accept=".json,application/json" className="hidden" data-testid="import-json" onChange={(e) => { void onJsonFile(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" data-testid="import-csv" onChange={(e) => { void onCsvFile(e.target.files?.[0]); e.target.value = ''; }} />
          {importError && (
            <p role="alert" className="rounded bg-danger/10 px-3 py-2 text-danger">
              {importError}
            </p>
          )}
          <p className="text-sm text-faint">Files are checked before anything is written. A damaged or unrecognised file changes nothing.</p>
        </div>
      </Section>

      <Section title="Storage">
        <div className="card space-y-3 p-4">
          <p className="flex items-center gap-2">
            <HardDrive size={18} className="text-muted" />
            {storage ? `${bytes(storage.usage)} used of about ${bytes(storage.quota)} available` : 'Storage details aren’t available in this browser.'}
          </p>
          {storage && (
            <p className="text-sm text-muted">
              {storage.persisted ? 'Persistent storage is on: the browser won’t clear IRONLOG data to free space.' : 'Persistent storage is off: the browser may clear data when the device is low on space.'}
            </p>
          )}
          {storage && !storage.persisted && (
            <Button
              size="sm"
              onClick={async () => {
                const ok = await requestPersistentStorage();
                await refreshStorage();
                toast.info(ok ? 'Persistent storage turned on.' : 'The browser declined. Installing IRONLOG to your home screen usually allows it.');
              }}
            >
              Ask to keep data permanently
            </Button>
          )}
        </div>
      </Section>

      <Section title="Danger zone">
        <div className="card p-4">
          <p className="mb-3 text-muted">Deletes every workout, routine, measurement, photo and setting on this device.</p>
          <Button
            variant="danger"
            icon={<Trash2 size={18} />}
            onClick={async () => {
              const ok = await confirm({ title: 'Delete all data?', body: 'This can’t be undone. Download a backup first if you might want your data later.', confirmLabel: 'Delete everything', danger: true, typeToConfirm: 'delete' });
              if (!ok) return;
              await useActiveWorkout.getState().discard();
              await resetAllData();
              toast.success('All data deleted.');
              window.location.hash = '#/';
              window.location.reload();
            }}
          >
            Delete all data
          </Button>
        </div>
      </Section>

      <Dialog
        open={!!locked}
        onClose={() => setLocked(null)}
        title="Encrypted backup"
        size="sm"
        footer={
          <Button
            variant="primary"
            disabled={!unlockPw || busy}
            onClick={async () => {
              if (!locked) return;
              setBusy(true);
              setUnlockError(null);
              try {
                const plain = await decryptText(locked, unlockPw);
                setLocked(null);
                setPending(parseBackup(plain));
                setMode('merge');
              } catch (e) {
                setUnlockError(toUserMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Decrypt
          </Button>
        }
      >
        <Field label="Backup password" htmlFor="dec-pw">
          <TextInput id="dec-pw" type="password" autoComplete="off" value={unlockPw} onChange={(e) => setUnlockPw(e.target.value)} />
        </Field>
        {unlockError && <p role="alert" className="mt-2 text-danger">{unlockError}</p>}
      </Dialog>

      <Dialog
        open={!!pending}
        onClose={() => setPending(null)}
        title="Restore backup"
        footer={
          <Button variant="primary" icon={<Download size={18} />} disabled={busy} onClick={() => void restore()}>
            {mode === 'merge' ? 'Merge into my data' : 'Replace my data'}
          </Button>
        }
      >
        {pending && (
          <div className="space-y-4">
            <ul className="grid grid-cols-2 gap-2 text-[15px]">
              {[
                ['Workouts', pending.workouts.length],
                ['Routines', pending.routines.length],
                ['Custom exercises', pending.exercises.length],
                ['Body entries', pending.bodyEntries.length],
                ['Photos', pending.photos.length],
                ['Settings', pending.settings ? 'Included' : 'Not included'],
              ].map(([k, v]) => (
                <li key={String(k)} className="rounded bg-raised px-3 py-2">
                  <span className="block text-sm text-muted">{k}</span>
                  <span className="num text-lg font-semibold">{v}</span>
                </li>
              ))}
            </ul>
            <div>
              <span className="label">How to restore</span>
              <Segmented label="Restore mode" value={mode} onChange={setMode} options={[{ value: 'merge', label: 'Merge' }, { value: 'replace', label: 'Replace' }]} />
              <p className="mt-2 text-sm text-muted">
                {mode === 'merge' ? 'Adds the backup to your data. Items that exist in both are updated from the backup.' : 'Deletes your current data first, then restores the backup.'}
              </p>
            </div>
          </div>
        )}
      </Dialog>
    </Page>
  );
}

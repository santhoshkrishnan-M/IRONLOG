import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Database, Download, FileJson, FileSpreadsheet, HardDrive, History, RotateCcw, Trash2, Upload } from 'lucide-react';
import { Page, Section } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, PasswordInput, Segmented, Switch } from '@/components/ui/Form';
import { decryptText, encryptText, isEncryptedFile, passwordProblem, type EncryptedFile } from '@/security/crypto';
import {
  applyBackup,
  bodyToCsv,
  createBackup,
  downloadText,
  getLastBackup,
  importWorkoutsCsv,
  inspectBackupDuplicates,
  parseBackup,
  recordLastBackup,
  type BackupDuplicateSummary,
  type ParsedBackup,
} from '@/db/backup';
import { db, requestPersistentStorage, SCHEMA_VERSION } from '@/db/db';
import { listExistingDbNames, listMigrationBackups, listMigrations, migrateLegacyIronlogData, rollbackMigration } from '@/db/migration';
import type { MigrationBackupRecord, MigrationRecord } from '@/db/profiles';
import { resetAllData } from '@/db/repo';
import { formatDate, isoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { confirm, toast } from '@/stores/ui';
import { workoutsToCsv } from '@/db/backup';
import { useActiveWorkout } from '@/stores/activeWorkout';
import { useSession } from '@/stores/session';

function bytes(n: number) {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

export default function DataPage() {
  const profile = useSession((s) => s.profile);
  const lock = useSession((s) => s.lock);
  const [includePhotos, setIncludePhotos] = useState(false);
  const [encrypt, setEncrypt] = useState(false);
  const [encPw, setEncPw] = useState('');
  const [encPw2, setEncPw2] = useState('');
  const [locked, setLocked] = useState<EncryptedFile | null>(null);
  const [unlockPw, setUnlockPw] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ParsedBackup | null>(null);
  const [duplicates, setDuplicates] = useState<BackupDuplicateSummary | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [importError, setImportError] = useState<string | null>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(null);
  const [migrations, setMigrations] = useState<MigrationRecord[]>([]);
  const [migrationBackups, setMigrationBackups] = useState<MigrationBackupRecord[]>([]);
  const [legacyDbs, setLegacyDbs] = useState<string[]>([]);
  const [migrating, setMigrating] = useState(false);
  const jsonRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);

  const workoutCount = useLiveQuery(() => db.workouts.count(), [], 0);
  const exerciseCount = useLiveQuery(() => db.exercises.count(), [], 0);
  const customExerciseCount = useLiveQuery(() => db.exercises.filter((e) => e.isCustom).count(), [], 0);
  const routineCount = useLiveQuery(() => db.routines.count(), [], 0);

  const refreshDataInfo = async () => {
    try {
      const [est, persisted, backupTs, migs, migBaks, dbNames] = await Promise.all([
        navigator.storage?.estimate?.(),
        navigator.storage?.persisted?.() ?? Promise.resolve(false),
        getLastBackup(),
        listMigrations(),
        listMigrationBackups(),
        listExistingDbNames(),
      ]);
      if (est) setStorage({ usage: est.usage ?? 0, quota: est.quota ?? 0, persisted: !!persisted });
      setLastBackupAt(backupTs);
      setMigrations(migs);
      setMigrationBackups(migBaks);
      setLegacyDbs([...dbNames].filter((n) => n === 'ironlog' || n === 'ironlog-registry' || n.startsWith('ironlog-p-')).sort());
    } catch {
      /* ignore browser storage estimation errors */
    }
  };
  useEffect(() => {
    void refreshDataInfo();
  }, [profile?.dbName]);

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
        downloadText(`atlys-backup-${isoDate(Date.now())}.encrypted.json`, JSON.stringify(await encryptText(file, encPw)), 'application/json');
        await recordLastBackup();
        await refreshDataInfo();
        toast.success('Encrypted backup downloaded. You’ll need the password to restore it.');
      } else {
        downloadText(`atlys-backup-${isoDate(Date.now())}.json`, file, 'application/json');
        await recordLastBackup();
        await refreshDataInfo();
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
      downloadText(`atlys-${kind}-${isoDate(Date.now())}.csv`, csv, 'text/csv');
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
      const parsed = parseBackup(text);
      setDuplicates(await inspectBackupDuplicates(parsed));
      setPending(parsed);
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
        ATLYS keeps your data in this browser only. Browsers can clear site data, and clearing it here deletes your history, so download a backup regularly and keep it somewhere safe.
      </p>

      <Section title="Export">
        <div className="card space-y-4 p-4">
          <Switch label="Include progress photos" description="Makes the backup larger." checked={includePhotos} onChange={setIncludePhotos} />
          <Switch label="Encrypt the backup" description="AES-256-GCM with a password you choose. Recommended if you store backups in the cloud." checked={encrypt} onChange={setEncrypt} />
          {encrypt && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Backup password" htmlFor="enc-pw" hint="At least 8 characters. It can’t be recovered.">
                <PasswordInput id="enc-pw" autoComplete="new-password" value={encPw} onChange={(e) => setEncPw(e.target.value)} />
              </Field>
              <Field label="Confirm password" htmlFor="enc-pw2">
                <PasswordInput id="enc-pw2" autoComplete="new-password" value={encPw2} onChange={(e) => setEncPw2(e.target.value)} />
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

      <Section title="Data Management & Storage">
        <div className="card space-y-4 p-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded bg-raised p-3">
              <span className="block text-xs text-muted">Database status</span>
              <span className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-good" data-testid="db-status">
                <Database size={15} /> {db.isOpen() ? `Connected (v${SCHEMA_VERSION})` : 'Connecting'}
              </span>
              <span className="block truncate text-xs text-faint">{profile?.dbName ?? db.name}</span>
            </div>
            <div className="rounded bg-raised p-3">
              <span className="block text-xs text-muted">Workout records</span>
              <span className="num text-xl font-semibold" data-testid="total-workout-records">{workoutCount}</span>
              <span className="block text-xs text-faint">{routineCount} routines</span>
            </div>
            <div className="rounded bg-raised p-3">
              <span className="block text-xs text-muted">Exercise records</span>
              <span className="num text-xl font-semibold" data-testid="total-exercise-records">{exerciseCount}</span>
              <span className="block text-xs text-faint">{customExerciseCount} custom</span>
            </div>
            <div className="rounded bg-raised p-3">
              <span className="block text-xs text-muted">Last backup</span>
              <span className="mt-0.5 block text-sm font-semibold" data-testid="last-backup-date">
                {lastBackupAt ? formatDate(lastBackupAt, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never'}
              </span>
              <span className="block text-xs text-faint">{storage ? (storage.persisted ? 'Persistent' : 'Standard') : 'Browser storage'}</span>
            </div>
          </div>

          <p className="flex items-center gap-2 text-sm">
            <HardDrive size={18} className="shrink-0 text-muted" />
            {storage ? `${bytes(storage.usage)} used of about ${bytes(storage.quota)} available` : 'Storage details aren’t available in this browser.'}
          </p>
          {storage && (
            <p className="text-sm text-muted">
              {storage.persisted ? 'Persistent storage is on: the browser won’t clear ATLYS data to free space.' : 'Persistent storage is off: the browser may clear data when the device is low on space.'}
            </p>
          )}
          {storage && !storage.persisted && (
            <Button
              size="sm"
              onClick={async () => {
                const ok = await requestPersistentStorage();
                await refreshDataInfo();
                toast.info(ok ? 'Persistent storage turned on.' : 'The browser declined. Installing ATLYS to your home screen usually allows it.');
              }}
            >
              Ask to keep data permanently
            </Button>
          )}
        </div>
      </Section>

      <Section title="IRONLOG Migration & Recovery">
        <div className="card space-y-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-medium" data-testid="migration-status">
                {migrations.some((m) => m.status === 'completed')
                  ? 'Migration status: Completed'
                  : legacyDbs.length > 0
                    ? `Migration status: ${migrations[0]?.status ?? 'Pending'} (${legacyDbs.length} legacy database${legacyDbs.length === 1 ? '' : 's'} detected)`
                    : 'Migration status: No legacy IRONLOG data found on this browser'}
              </p>
              <p className="mt-0.5 text-sm text-muted">
                {legacyDbs.length > 0
                  ? `Detected IRONLOG stores: ${legacyDbs.join(', ')}. Original IRONLOG databases are always preserved.`
                  : 'If your previous IRONLOG data was on another browser or device, import your JSON backup above.'}
              </p>
            </div>
            <CheckCircle2 size={20} className={migrations.some((m) => m.status === 'completed') ? 'shrink-0 text-good' : 'shrink-0 text-faint'} />
          </div>

          {migrations.length > 0 && (
            <ul className="space-y-2">
              {migrations.map((m) => {
                const snap = migrationBackups.find((b) => b.id === m.backupId);
                return (
                  <li key={m.id} className="rounded bg-raised p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {m.sourceDbName} → {m.profileName} ({m.status})
                      </span>
                      <span className="text-xs text-muted">
                        {m.counts.workouts} workouts · {m.counts.routines} routines · {m.counts.bodyEntries} body entries
                      </span>
                    </div>
                    {m.warnings.length > 0 && (
                      <p className="mt-1 text-xs text-warmup">{m.warnings.join(' ')}</p>
                    )}
                    {m.error && <p className="mt-1 text-xs text-danger">{m.error}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {snap && (
                        <Button
                          size="sm"
                          icon={<Download size={15} />}
                          onClick={() => downloadText(`pre-migration-${m.sourceDbName}-${isoDate(snap.createdAt)}.json`, snap.backupJson, 'application/json')}
                        >
                          Download pre-migration backup
                        </Button>
                      )}
                      {m.status === 'completed' && (
                        <Button
                          size="sm"
                          icon={<RotateCcw size={15} />}
                          onClick={async () => {
                            const ok = await confirm({
                              title: 'Roll back migration?',
                              body: `Reverts ${m.profileName} to its pre-migration state. Your original ${m.sourceDbName} database stays untouched.`,
                              confirmLabel: 'Roll back',
                              danger: true,
                            });
                            if (!ok) return;
                            await rollbackMigration(m.id, async () => {
                              if (profile?.id === m.profileId) await lock({ skipFlush: true });
                            });
                            await refreshDataInfo();
                            toast.info('Migration rolled back. Original IRONLOG data is still preserved.');
                          }}
                        >
                          Roll back
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <Button
            icon={<History size={18} />}
            disabled={migrating}
            onClick={async () => {
              setMigrating(true);
              try {
                const res = await migrateLegacyIronlogData({ force: true });
                await refreshDataInfo();
                if (res.migratedCount > 0) {
                  toast.success(`Restored ${res.records.reduce((n, r) => n + r.counts.workouts, 0)} workouts from IRONLOG.`);
                } else if (res.detectedDatabases.length === 0) {
                  toast.info('No legacy IRONLOG database was found on this browser.');
                } else {
                  toast.info('Legacy IRONLOG databases were already up to date.');
                }
              } catch (e) {
                toast.error(e);
              } finally {
                setMigrating(false);
              }
            }}
          >
            Restore Previous IRONLOG Data
          </Button>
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
                const parsed = parseBackup(plain);
                setDuplicates(await inspectBackupDuplicates(parsed));
                setPending(parsed);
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
          <PasswordInput id="dec-pw" autoComplete="off" value={unlockPw} onChange={(e) => setUnlockPw(e.target.value)} />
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
                ['Workouts', pending.workouts.length, duplicates?.workouts ?? 0],
                ['Routines', pending.routines.length, duplicates?.routines ?? 0],
                ['Custom exercises', pending.exercises.length, duplicates?.exercises ?? 0],
                ['Body entries', pending.bodyEntries.length, duplicates?.bodyEntries ?? 0],
                ['Photos', pending.photos.length, duplicates?.photos ?? 0],
                ['Settings', pending.settings ? 'Included' : 'Not included', 0],
              ].map(([k, v, dup]) => (
                <li key={String(k)} className="rounded bg-raised px-3 py-2">
                  <span className="block text-sm text-muted">{k}</span>
                  <span className="num text-lg font-semibold">{v}</span>
                  {Number(dup) > 0 && <span className="block text-xs text-muted">{dup} already in library</span>}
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

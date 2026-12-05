import { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Copy, Download, FolderInput, FolderPlus, Library, Link2, MoreVertical, Pencil, Play, Plus, Trash2, Upload, ClipboardList } from 'lucide-react';
import clsx from 'clsx';
import { Page, Section } from '@/components/layout/Page';
import { Button, ButtonLink, IconButton } from '@/components/ui/Button';
import { Menu } from '@/components/ui/Menu';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Field, Select, TextInput } from '@/components/ui/Form';
import { useExerciseMap, useFolders, useRoutines, useWorkouts } from '@/hooks/data';
import { useStartWorkout } from '@/features/workout/useStartWorkout';
import { deleteFolder, deleteRoutine, saveFolder, saveRoutine } from '@/db/repo';
import { duplicateRoutine } from '@/lib/workoutOps';
import { relativeDay } from '@/lib/dates';
import { WEEKDAY_SHORT } from '@/lib/labels';
import { confirm, toast } from '@/stores/ui';
import { routineShareLink, routineToPayload } from '@/lib/routineShare';
import { downloadText } from '@/db/backup';
import type { Folder, Routine } from '@/db/types';
import { RoutineImport } from './RoutineImport';

function RoutineCard({ r, folders, lastAt, onMove }: { r: Routine; folders: Folder[]; lastAt?: number; onMove: (r: Routine) => void }) {
  const navigate = useNavigate();
  const exMap = useExerciseMap();
  const { startFromRoutine } = useStartWorkout();
  const today = new Date().getDay();
  const names = r.exercises.map((e) => exMap.get(e.exerciseId)?.name ?? 'Unknown exercise');

  const share = async () => {
    const link = routineShareLink(routineToPayload(r, exMap));
    try {
      if (navigator.share) await navigator.share({ title: r.name, url: link });
      else {
        await navigator.clipboard.writeText(link);
        toast.success('Routine link copied.');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error(e);
    }
  };

  return (
    <article className="card p-4" data-testid="routine-card">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-xl">{r.name}</h3>
          <p className="mt-0.5 text-sm text-muted">
            {r.exercises.length} exercise{r.exercises.length === 1 ? '' : 's'}
            {lastAt ? `, last done ${relativeDay(lastAt).toLowerCase()}` : ''}
          </p>
        </div>
        <Menu
          label={`Options for ${r.name}`}
          trigger={(t) => (
            <IconButton label={t['aria-label']} onClick={t.onClick} aria-expanded={t['aria-expanded']} aria-haspopup="menu" aria-controls={t['aria-controls']}>
              <MoreVertical size={20} />
            </IconButton>
          )}
          items={[
            { label: 'Edit routine', icon: <Pencil />, onSelect: () => navigate(`/routines/${r.id}/edit`) },
            { label: 'Duplicate', icon: <Copy />, onSelect: () => void saveRoutine(duplicateRoutine(r)).then(() => toast.success('Routine duplicated.')).catch((e) => toast.error(e)) },
            ...(folders.length ? [{ label: 'Move to folder', icon: <FolderInput />, onSelect: () => onMove(r) }] : []),
            { label: 'Share link', icon: <Link2 />, onSelect: () => void share() },
            {
              label: 'Export file',
              icon: <Download />,
              onSelect: () => downloadText(`${r.name.replace(/[^\w-]+/g, '-').toLowerCase()}.ironlog-routine.json`, JSON.stringify(routineToPayload(r, exMap), null, 2), 'application/json'),
            },
            {
              label: 'Delete',
              icon: <Trash2 />,
              danger: true,
              onSelect: async () => {
                if (await confirm({ title: 'Delete routine?', body: `“${r.name}” will be deleted. Workouts you logged from it stay in your history.`, confirmLabel: 'Delete', danger: true })) {
                  await deleteRoutine(r.id);
                  toast.success('Routine deleted.');
                }
              },
            },
          ]}
        />
      </div>
      <p className="mt-2 line-clamp-2 text-[15px] text-muted">{names.join(', ') || 'No exercises yet'}</p>
      {r.days.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1" aria-label="Scheduled days">
          {[...r.days].sort().map((d) => (
            <span key={d} className={clsx('rounded px-2 py-0.5 text-[13px] font-medium', d === today ? 'bg-accent text-on-accent' : 'bg-raised text-muted')}>
              {WEEKDAY_SHORT[d]}
            </span>
          ))}
        </div>
      )}
      <Button variant="primary" block className="mt-4" icon={<Play size={18} />} disabled={!r.exercises.length} onClick={() => void startFromRoutine(r)}>
        Start routine
      </Button>
    </article>
  );
}

export default function Train() {
  const routines = useRoutines();
  const folders = useFolders();
  const workouts = useWorkouts();
  const { startEmpty } = useStartWorkout();
  const [params, setParams] = useSearchParams();
  const [folderDialog, setFolderDialog] = useState<{ folder?: Folder } | null>(null);
  const [folderName, setFolderName] = useState('');
  const [moving, setMoving] = useState<Routine | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [importText, setImportText] = useState<string | null>(null);

  const lastDone = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of workouts ?? []) if (w.routineId && !m.has(w.routineId)) m.set(w.routineId, w.startedAt);
    return m;
  }, [workouts]);

  if (!routines || !folders) return <Spinner />;
  const today = new Date().getDay();
  const todays = routines.filter((r) => r.days.includes(today));
  const sharedParam = params.get('import');

  const openFolderDialog = (folder?: Folder) => {
    setFolderName(folder?.name ?? '');
    setFolderDialog({ folder });
  };

  const sections: Array<{ folder: Folder | null; list: Routine[] }> = [
    { folder: null, list: routines.filter((r) => !r.folderId || !folders.some((f) => f.id === r.folderId)) },
    ...folders.map((f) => ({ folder: f, list: routines.filter((r) => r.folderId === f.id) })),
  ];

  return (
    <Page title="Train" actions={<ButtonLink to="/programs" variant="ghost" size="sm" icon={<Library size={18} />}>Programs</ButtonLink>}>
      <Button variant="primary" size="lg" block icon={<Plus size={20} />} onClick={() => void startEmpty()} data-testid="start-empty">
        Start empty workout
      </Button>

      {todays.length > 0 && (
        <Section title="Scheduled today" className="mt-8">
          <div className="grid gap-3 sm:grid-cols-2">
            {todays.map((r) => (
              <RoutineCard key={r.id} r={r} folders={folders} lastAt={lastDone.get(r.id)} onMove={setMoving} />
            ))}
          </div>
        </Section>
      )}

      <div className="mb-4 mt-8 flex flex-wrap gap-2">
        <ButtonLink to="/routines/new" icon={<ClipboardList size={18} />}>
          New routine
        </ButtonLink>
        <Button icon={<FolderPlus size={18} />} onClick={() => openFolderDialog()}>
          New folder
        </Button>
        <Button icon={<Upload size={18} />} onClick={() => fileRef.current?.click()}>
          Import routine
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            if (f.size > 2_000_000) return toast.error(new Error('That file is too large to be a routine.'));
            setImportText(await f.text());
            setImportOpen(true);
          }}
        />
      </div>

      {routines.length === 0 && folders.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title="No routines yet"
          body="Save the workouts you repeat, or copy a ready-made program."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink to="/routines/new" variant="primary">
                Create routine
              </ButtonLink>
              <ButtonLink to="/programs">Browse programs</ButtonLink>
            </div>
          }
        />
      ) : (
        sections.map(({ folder, list }) =>
          folder || list.length ? (
            <Section
              key={folder?.id ?? 'root'}
              title={folder?.name ?? 'My routines'}
              action={
                folder && (
                  <Menu
                    label={`Options for folder ${folder.name}`}
                    trigger={(t) => (
                      <IconButton size="sm" label={t['aria-label']} onClick={t.onClick} aria-expanded={t['aria-expanded']} aria-haspopup="menu" aria-controls={t['aria-controls']}>
                        <MoreVertical size={18} />
                      </IconButton>
                    )}
                    items={[
                      { label: 'Rename folder', icon: <Pencil />, onSelect: () => openFolderDialog(folder) },
                      {
                        label: 'Delete folder',
                        icon: <Trash2 />,
                        danger: true,
                        onSelect: async () => {
                          if (await confirm({ title: 'Delete folder?', body: 'Routines inside move to My routines. No routines are deleted.', confirmLabel: 'Delete folder', danger: true })) await deleteFolder(folder.id);
                        },
                      },
                    ]}
                  />
                )
              }
            >
              {list.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {list.map((r) => (
                    <RoutineCard key={r.id} r={r} folders={folders} lastAt={lastDone.get(r.id)} onMove={setMoving} />
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-line p-4 text-muted">This folder is empty. Use a routine’s menu to move it here.</p>
              )}
            </Section>
          ) : null,
        )
      )}

      <Dialog
        open={!!folderDialog}
        onClose={() => setFolderDialog(null)}
        title={folderDialog?.folder ? 'Rename folder' : 'New folder'}
        size="sm"
        footer={
          <Button
            variant="primary"
            onClick={async () => {
              try {
                await saveFolder(folderName, folderDialog?.folder);
                setFolderDialog(null);
              } catch (e) {
                toast.error(e);
              }
            }}
          >
            {folderDialog?.folder ? 'Rename' : 'Create folder'}
          </Button>
        }
      >
        <Field label="Folder name" htmlFor="folder-name">
          <TextInput id="folder-name" value={folderName} maxLength={60} onChange={(e) => setFolderName(e.target.value)} autoFocus />
        </Field>
      </Dialog>

      <Dialog open={!!moving} onClose={() => setMoving(null)} title="Move to folder" size="sm">
        <Select
          aria-label="Folder"
          value={moving?.folderId ?? ''}
          onChange={async (e) => {
            if (!moving) return;
            await saveRoutine({ ...moving, folderId: e.target.value || null });
            setMoving(null);
            toast.success('Routine moved.');
          }}
        >
          <option value="">My routines</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </Select>
      </Dialog>

      <RoutineImport
        open={importOpen || !!sharedParam}
        text={importText}
        encoded={sharedParam}
        onClose={() => {
          setImportOpen(false);
          setImportText(null);
          if (sharedParam) setParams({}, { replace: true });
        }}
      />
    </Page>
  );
}

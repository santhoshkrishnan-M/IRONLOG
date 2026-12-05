import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Camera, Pencil, Plus, Ruler, Trash2, Columns2 } from 'lucide-react';
import clsx from 'clsx';
import { Page } from '@/components/layout/Page';
import { Button, IconButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Field, NumberInput, Segmented, Select, TextInput } from '@/components/ui/Form';
import { ChartCard, TrendLine } from '@/components/charts/Charts';
import { useBodyEntries, usePhotos, useSettings } from '@/hooks/data';
import { addPhoto, deleteBodyEntry, deletePhoto, saveBodyEntry, updateSettings, MAX_PHOTO_BYTES, PHOTO_TYPES } from '@/db/repo';
import { MEASUREMENT_KEYS, type BodyEntry, type MeasurementKey, type PhotoPose, type ProgressPhoto } from '@/db/types';
import { MEASUREMENT_LABEL, POSE_LABEL } from '@/lib/labels';
import { bmi, bmiCategory } from '@/lib/calc';
import { formatDate, isoDate, parseIsoDate } from '@/lib/dates';
import { formatNumber, fromDisplayWeight, round, toDisplayWeight } from '@/lib/units';
import { uid } from '@/lib/id';
import { toUserMessage } from '@/lib/errors';
import { confirm, toast } from '@/stores/ui';

const CM_PER_IN = 2.54;

function EntryDialog({ entry, open, onClose }: { entry: BodyEntry | null; open: boolean; onClose: () => void }) {
  const settings = useSettings();
  const imperial = settings.unit === 'lb';
  const lenUnit = imperial ? 'in' : 'cm';
  const toLen = (cm: number) => round(imperial ? cm / CM_PER_IN : cm, 1);
  const fromLen = (v: number) => (imperial ? v * CM_PER_IN : v);
  const [date, setDate] = useState(isoDate(Date.now()));
  const [weight, setWeight] = useState<number | null>(null);
  const [fat, setFat] = useState<number | null>(null);
  const [m, setM] = useState<Partial<Record<MeasurementKey, number>>>({});
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDate(entry?.date ?? isoDate(Date.now()));
    setWeight(entry?.weightKg != null ? toDisplayWeight(entry.weightKg, settings.unit) : null);
    setFat(entry?.bodyFatPct ?? null);
    setM(Object.fromEntries(Object.entries(entry?.measurements ?? {}).map(([k, v]) => [k, toLen(v as number)])));
    setNote(entry?.note ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entry]);

  const save = async () => {
    setError(null);
    const now = Date.now();
    try {
      await saveBodyEntry({
        id: entry?.id ?? uid(),
        date,
        weightKg: weight == null ? null : fromDisplayWeight(weight, settings.unit),
        bodyFatPct: fat,
        measurements: Object.fromEntries(Object.entries(m).filter(([, v]) => v != null && v > 0).map(([k, v]) => [k, fromLen(v as number)])),
        note: note.trim(),
        createdAt: entry?.createdAt ?? now,
        updatedAt: now,
      });
      toast.success(entry ? 'Entry updated.' : 'Measurement saved.');
      onClose();
    } catch (e) {
      setError(toUserMessage(e));
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={entry ? 'Edit entry' : 'Log measurements'} variant="full" footer={<Button variant="primary" onClick={() => void save()}>Save</Button>}>
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Date" htmlFor="b-date">
            <TextInput id="b-date" type="date" value={date} max={isoDate(Date.now())} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={`Weight (${settings.unit})`} htmlFor="b-weight">
            <NumberInput id="b-weight" value={weight} onValue={setWeight} />
          </Field>
          <Field label="Body fat (%)" htmlFor="b-fat">
            <NumberInput id="b-fat" value={fat} onValue={setFat} />
          </Field>
        </div>
        <fieldset>
          <legend className="label">Measurements ({lenUnit})</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {MEASUREMENT_KEYS.map((k) => (
              <div key={k}>
                <label htmlFor={`b-${k}`} className="mb-1 block text-sm text-muted">
                  {MEASUREMENT_LABEL[k]}
                </label>
                <NumberInput id={`b-${k}`} value={m[k] ?? null} onValue={(v) => setM((x) => ({ ...x, [k]: v ?? undefined }))} />
              </div>
            ))}
          </div>
        </fieldset>
        <Field label="Note" htmlFor="b-note">
          <TextInput id="b-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function PhotoThumb({ p, onOpen, selected }: { p: ProgressPhoto; onOpen: () => void; selected?: boolean }) {
  const url = useMemo(() => URL.createObjectURL(p.blob), [p.blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <button type="button" onClick={onOpen} className={clsx('group relative aspect-[3/4] overflow-hidden rounded-lg bg-raised', selected && 'ring-4 ring-accent')} aria-label={`${POSE_LABEL[p.pose]} photo from ${formatDate(parseIsoDate(p.date))}`} aria-pressed={selected}>
      <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-6 text-left text-[13px] text-white">
        {formatDate(parseIsoDate(p.date), { day: 'numeric', month: 'short', year: 'numeric' })}, {POSE_LABEL[p.pose].toLowerCase()}
      </span>
    </button>
  );
}

function PhotoView({ p }: { p: ProgressPhoto }) {
  const url = useMemo(() => URL.createObjectURL(p.blob), [p.blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img src={url} alt={`${POSE_LABEL[p.pose]} progress photo from ${formatDate(parseIsoDate(p.date))}`} className="max-h-[65vh] w-full rounded-lg object-contain" />;
}

function Photos() {
  const photos = usePhotos();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pose, setPose] = useState<PhotoPose>('front');
  const [date, setDate] = useState(isoDate(Date.now()));
  const [viewing, setViewing] = useState<ProgressPhoto | null>(null);
  const [compare, setCompare] = useState<string[] | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) return toast.error(new Error('Use a JPEG, PNG or WebP image.'));
    if (file.size > MAX_PHOTO_BYTES) return toast.error(new Error('That image is larger than 8 MB.'));
    try {
      await addPhoto({ date, pose, blob: file, mime: file.type, note: '' });
      toast.success('Photo saved on this device.');
    } catch (e) {
      toast.error(e);
    }
  };

  if (!photos) return <Spinner />;
  const picked = compare?.map((id) => photos.find((p) => p.id === id)).filter(Boolean) as ProgressPhoto[] | undefined;

  return (
    <div>
      <div className="card mb-5 p-4">
        <p className="mb-3 text-sm text-muted">Photos never leave this device unless you include them in a backup.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Date" htmlFor="ph-date">
            <TextInput id="ph-date" type="date" value={date} max={isoDate(Date.now())} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Pose" htmlFor="ph-pose">
            <Select id="ph-pose" value={pose} onChange={(e) => setPose(e.target.value as PhotoPose)}>
              {(Object.keys(POSE_LABEL) as PhotoPose[]).map((p) => <option key={p} value={p}>{POSE_LABEL[p]}</option>)}
            </Select>
          </Field>
          <Button variant="primary" className="col-span-2 sm:col-span-1" icon={<Camera size={18} />} onClick={() => fileRef.current?.click()}>
            Add photo
          </Button>
        </div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {photos.length === 0 ? (
        <EmptyState icon={<Camera />} title="No progress photos" body="Photos taken in the same pose and light make change easier to see." />
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm text-muted">{compare ? `Select two photos to compare (${compare.length}/2)` : `${photos.length} photos`}</p>
            {photos.length > 1 && (
              <Button size="sm" icon={<Columns2 size={16} />} onClick={() => setCompare(compare ? null : [])}>
                {compare ? 'Cancel' : 'Compare'}
              </Button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.map((p) => (
              <PhotoThumb
                key={p.id}
                p={p}
                selected={compare?.includes(p.id)}
                onOpen={() => (compare ? setCompare((c) => (c!.includes(p.id) ? c!.filter((x) => x !== p.id) : [...c!, p.id].slice(-2))) : setViewing(p))}
              />
            ))}
          </div>
        </>
      )}
      <Dialog
        open={!!viewing}
        onClose={() => setViewing(null)}
        title={viewing ? `${POSE_LABEL[viewing.pose]}, ${formatDate(parseIsoDate(viewing.date))}` : ''}
        variant="full"
        footer={
          <Button
            variant="danger"
            icon={<Trash2 size={18} />}
            onClick={async () => {
              if (viewing && (await confirm({ title: 'Delete photo?', body: 'It will be removed from this device.', confirmLabel: 'Delete', danger: true }))) {
                await deletePhoto(viewing.id);
                setViewing(null);
              }
            }}
          >
            Delete photo
          </Button>
        }
      >
        {viewing && <PhotoView p={viewing} />}
      </Dialog>
      <Dialog open={!!picked && picked.length === 2} onClose={() => setCompare(null)} title="Compare photos" variant="full" size="lg">
        {picked && picked.length === 2 && (
          <div className="grid grid-cols-2 gap-2">
            {[...picked].sort((a, b) => a.date.localeCompare(b.date)).map((p) => (
              <div key={p.id}>
                <PhotoView p={p} />
                <p className="mt-1 text-center text-sm text-muted">{formatDate(parseIsoDate(p.date))}</p>
              </div>
            ))}
          </div>
        )}
      </Dialog>
    </div>
  );
}

function Measurements() {
  const entries = useBodyEntries();
  const settings = useSettings();
  const [editing, setEditing] = useState<BodyEntry | null>(null);
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<'weight' | 'fat' | MeasurementKey>('weight');
  const [height, setHeight] = useState<number | null>(null);
  const imperial = settings.unit === 'lb';

  if (!entries) return <Spinner />;
  const latestWeight = [...entries].reverse().find((e) => e.weightKg != null);
  const latestFat = [...entries].reverse().find((e) => e.bodyFatPct != null);
  const bmiValue = bmi(latestWeight?.weightKg, settings.heightCm);
  const heightDisplay = settings.heightCm == null ? null : imperial ? round(settings.heightCm / CM_PER_IN, 1) : settings.heightCm;

  const present = new Set<string>();
  for (const e of entries) {
    if (e.weightKg != null) present.add('weight');
    if (e.bodyFatPct != null) present.add('fat');
    for (const k of Object.keys(e.measurements)) present.add(k);
  }
  const options = [
    ...(present.has('weight') ? [{ value: 'weight', label: 'Weight' }] : []),
    ...(present.has('fat') ? [{ value: 'fat', label: 'Body fat' }] : []),
    ...MEASUREMENT_KEYS.filter((k) => present.has(k)).map((k) => ({ value: k, label: MEASUREMENT_LABEL[k] })),
  ] as Array<{ value: typeof metric; label: string }>;
  const m = options.some((o) => o.value === metric) ? metric : (options[0]?.value ?? 'weight');
  const valueOf = (e: BodyEntry): number | null => {
    if (m === 'weight') return e.weightKg != null ? toDisplayWeight(e.weightKg, settings.unit) : null;
    if (m === 'fat') return e.bodyFatPct;
    const v = e.measurements[m];
    return v == null ? null : round(imperial ? v / CM_PER_IN : v, 1);
  };
  const unitOf = m === 'weight' ? settings.unit : m === 'fat' ? '%' : imperial ? 'in' : 'cm';
  const points = entries.filter((e) => valueOf(e) != null).map((e) => ({ label: formatDate(parseIsoDate(e.date), { day: 'numeric', month: 'short' }), detail: formatDate(parseIsoDate(e.date)), value: valueOf(e)! }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-sm text-muted">Weight</p>
          <p className="num text-[28px] font-semibold">{latestWeight ? `${formatNumber(toDisplayWeight(latestWeight.weightKg!, settings.unit), 1)} ${settings.unit}` : '-'}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-muted">Body fat</p>
          <p className="num text-[28px] font-semibold">{latestFat ? `${formatNumber(latestFat.bodyFatPct!, 1)}%` : '-'}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-muted">BMI</p>
          <p className="num text-[28px] font-semibold" data-testid="bmi">{bmiValue ? formatNumber(bmiValue, 1) : '-'}</p>
          <p className="text-[13px] text-faint">{bmiValue ? bmiCategory(bmiValue) : settings.heightCm ? 'Log your weight' : 'Add your height'}</p>
        </div>
        <div className="card p-4">
          <label htmlFor="height" className="text-sm text-muted">
            Height ({imperial ? 'in' : 'cm'})
          </label>
          <NumberInput
            id="height"
            bare
            className="num w-full bg-transparent text-[28px] font-semibold outline-none focus:underline"
            placeholder="Add"
            value={height ?? heightDisplay}
            onValue={setHeight}
            onBlur={async () => {
              if (height == null) return;
              const cm = imperial ? height * CM_PER_IN : height;
              try {
                await updateSettings({ heightCm: round(cm, 1) });
                toast.success('Height saved.');
              } catch {
                toast.error(new Error(`Enter a height between ${imperial ? '20 and 107 in' : '50 and 272 cm'}.`));
              } finally {
                setHeight(null);
              }
            }}
          />
        </div>
      </div>
      <p className="text-[13px] text-faint">BMI is a rough screening number. It doesn’t distinguish muscle from fat, so it often reads high for people who lift.</p>

      <Button variant="primary" block size="lg" icon={<Plus size={20} />} onClick={() => { setEditing(null); setOpen(true); }}>
        Log measurements
      </Button>

      {entries.length === 0 ? (
        <EmptyState icon={<Ruler />} title="No measurements yet" body="Log your weight and measurements to see trends." />
      ) : (
        <>
          {options.length > 0 && (
            <ChartCard title="Trend" empty={points.length < 2 ? 'Log at least two entries to see a trend.' : null} action={<Select aria-label="Measurement" className="w-auto" value={m} onChange={(e) => setMetric(e.target.value as typeof metric)}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>}>
              <TrendLine data={points} format={(v) => `${formatNumber(v, 1)} ${unitOf}`} ariaLabel={`${options.find((o) => o.value === m)?.label} over time`} />
            </ChartCard>
          )}
          <section>
            <h2 className="mb-2 text-xl">History</h2>
            <ul className="card divide-y divide-line">
              {[...entries].reverse().map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{formatDate(parseIsoDate(e.date))}</p>
                    <p className="truncate text-sm text-muted">
                      {[
                        e.weightKg != null && `${formatNumber(toDisplayWeight(e.weightKg, settings.unit), 1)} ${settings.unit}`,
                        e.bodyFatPct != null && `${e.bodyFatPct}% fat`,
                        Object.keys(e.measurements).length > 0 && `${Object.keys(e.measurements).length} measurement${Object.keys(e.measurements).length > 1 ? 's' : ''}`,
                        e.note,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  </div>
                  <IconButton label={`Edit entry from ${e.date}`} onClick={() => { setEditing(e); setOpen(true); }}>
                    <Pencil size={18} />
                  </IconButton>
                  <IconButton
                    label={`Delete entry from ${e.date}`}
                    tone="danger"
                    onClick={async () => {
                      if (await confirm({ title: 'Delete entry?', confirmLabel: 'Delete', danger: true })) await deleteBodyEntry(e.id);
                    }}
                  >
                    <Trash2 size={18} />
                  </IconButton>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      <EntryDialog entry={editing} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

export default function Body() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'photos' ? 'photos' : 'measurements';
  return (
    <Page title="Body">
      <div className="mb-5">
        <Segmented label="Section" value={tab} onChange={(v) => setParams(v === 'photos' ? { tab: 'photos' } : {}, { replace: true })} options={[{ value: 'measurements', label: 'Measurements' }, { value: 'photos', label: 'Progress photos' }]} />
      </div>
      {tab === 'measurements' ? <Measurements /> : <Photos />}
    </Page>
  );
}

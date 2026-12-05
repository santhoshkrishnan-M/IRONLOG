import { useState, type ReactNode } from 'react';
import { AlertTriangle, Check, Info, Trophy, X } from 'lucide-react';
import clsx from 'clsx';
import { useConfirmStore, useToasts } from '@/stores/ui';
import { Dialog } from './Dialog';
import { Button } from './Button';
import { TextInput } from './Form';

export function ToastHost() {
  const { toasts, dismiss } = useToasts();
  return (
    <div aria-live="polite" aria-atomic="false" className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top)+68px)] lg:items-end lg:pr-6 lg:pt-20">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.kind === 'error' ? 'alert' : 'status'}
          className={clsx(
            'pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-lg border px-4 py-2.5 shadow-2xl shadow-black/40 animate-rise',
            t.kind === 'pr' ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-ink',
          )}
        >
          <span className={clsx('shrink-0', t.kind === 'error' && 'text-danger', t.kind === 'success' && 'text-good')}>
            {t.kind === 'success' && <Check size={18} />}
            {t.kind === 'error' && <AlertTriangle size={18} />}
            {t.kind === 'info' && <Info size={18} className="text-muted" />}
            {t.kind === 'pr' && <Trophy size={18} />}
          </span>
          <p className="flex-1 text-[15px] font-medium">{t.message}</p>
          {t.action && (
            <button
              type="button"
              className="font-semibold text-accent-ink underline-offset-2 hover:underline"
              onClick={() => {
                t.action?.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="shrink-0 opacity-60 hover:opacity-100">
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function ConfirmHost() {
  const { current, close } = useConfirmStore();
  const [typed, setTyped] = useState('');
  const blocked = !!current?.typeToConfirm && typed.trim().toLowerCase() !== current.typeToConfirm.toLowerCase();
  const done = (v: boolean) => {
    setTyped('');
    close(v);
  };
  return (
    <Dialog
      open={!!current}
      onClose={() => done(false)}
      title={current?.title ?? ''}
      variant="center"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => done(false)}>
            {current?.cancelLabel ?? 'Cancel'}
          </Button>
          <Button variant={current?.danger ? 'danger' : 'primary'} disabled={blocked} onClick={() => done(true)} data-testid="confirm-ok">
            {current?.confirmLabel}
          </Button>
        </>
      }
    >
      {current?.body && <p className="text-muted">{current.body}</p>}
      {current?.typeToConfirm && (
        <div className="mt-4">
          <label className="label" htmlFor="type-confirm">
            Type “{current.typeToConfirm}” to confirm
          </label>
          <TextInput id="type-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </div>
      )}
    </Dialog>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-12">
      {icon && <div className="mb-4 text-faint [&>svg]:h-10 [&>svg]:w-10">{icon}</div>}
      <h3 className="text-xl">{title}</h3>
      {body && <p className="mt-1 max-w-sm text-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center py-16 text-muted">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-accent" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded bg-raised', className)} />;
}

export function ErrorState({ title = 'This page couldn’t load', message, onRetry }: { title?: string; message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center text-center px-6 py-12">
      <AlertTriangle className="mb-3 h-9 w-9 text-danger" />
      <h3 className="text-xl">{title}</h3>
      <p className="mt-1 max-w-md text-muted">{message}</p>
      {onRetry && (
        <Button className="mt-5" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

import { forwardRef, useEffect, useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import clsx from 'clsx';

export function Field({ label, error, hint, children, htmlFor, className }: { label: string; error?: string | null; hint?: string; children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <div className={className}>
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-sm text-faint">{hint}</p>
      ) : null}
    </div>
  );
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(function TextInput({ className, invalid, ...rest }, ref) {
  return <input ref={ref} className={clsx('input', invalid && 'border-danger', className)} aria-invalid={invalid || undefined} {...rest} />;
});

/** Password input with a button to toggle visibility. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { invalid?: boolean }>(function PasswordInput({ className, invalid, disabled, ...rest }, ref) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <TextInput ref={ref} type={shown ? 'text' : 'password'} invalid={invalid} disabled={disabled} className={clsx('pr-11', className)} {...rest} />
      <button
        type="button"
        disabled={disabled}
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
        onClick={() => setShown((s) => !s)}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-muted hover:text-ink disabled:opacity-40"
      >
        {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
});

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={clsx('input min-h-[88px] resize-y', className)} {...rest} />;
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx('input appearance-none bg-[length:16px] bg-no-repeat bg-[right_12px_center] pr-9', className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23999' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...rest}>
      {children}
    </select>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center gap-4 py-3">
      <div className="flex-1 min-w-0">
        <label htmlFor={id} className="font-medium block">
          {label}
        </label>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx('relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40', checked ? 'bg-accent' : 'bg-line')}
      >
        <span className={clsx('absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} />
      </button>
    </div>
  );
}

export function Segmented<T extends string | number>({ value, onChange, options, label, size = 'md' }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: string }>; label: string; size?: 'sm' | 'md' }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded bg-raised p-1 gap-1 max-w-full overflow-x-auto scrollbar-none">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => {
            const i = options.findIndex((x) => x.value === value);
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              const next = options[(i + (e.key === 'ArrowRight' ? 1 : options.length - 1)) % options.length];
              if (next) {
                onChange(next.value);
                const parent = e.currentTarget.parentElement;
                requestAnimationFrame(() => parent?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
              }
            }
          }}
          tabIndex={o.value === value ? 0 : -1}
          className={clsx(
            'rounded-[7px] font-medium whitespace-nowrap transition-colors',
            size === 'md' ? 'px-3 h-9 text-sm' : 'px-2.5 h-8 text-[13px]',
            o.value === value ? 'bg-surface text-ink shadow-sm dark:bg-line' : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Parses user text into a number; accepts a comma as the decimal separator. */
export function parseDecimal(raw: string, decimals: boolean): number | null | undefined {
  const t = raw.replace(',', '.').trim();
  if (t === '') return null;
  if (!(decimals ? /^\d*\.?\d*$/ : /^\d*$/).test(t)) return undefined;
  if (t === '.') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/** Numeric input that keeps the raw text while typing ("80.") and reports a parsed number or null. */
export const NumberInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: number | null; onValue: (v: number | null) => void; decimals?: boolean; bare?: boolean }
>(function NumberInput({ value, onValue, decimals = true, bare, className, ...rest }, ref) {
  const [draft, setDraft] = useState(value == null ? '' : String(value));
  useEffect(() => {
    // Sync external changes without clobbering an in-progress "80." entry.
    setDraft((d) => (parseDecimal(d, decimals) === value ? d : value == null ? '' : String(value)));
  }, [value, decimals]);
  return (
    <input
      ref={ref}
      type="text"
      inputMode={decimals ? 'decimal' : 'numeric'}
      autoComplete="off"
      enterKeyHint="next"
      className={clsx(!bare && 'input', className)}
      value={draft}
      onChange={(e) => {
        const parsed = parseDecimal(e.target.value, decimals);
        if (parsed === undefined) return;
        setDraft(e.target.value.replace(',', '.'));
        onValue(parsed);
      }}
      onFocus={(e) => e.currentTarget.select()}
      {...rest}
    />
  );
});

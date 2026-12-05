import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

/** Dropdown menu with keyboard support (arrows, Home/End, Escape) and outside-click dismissal. */
export function Menu({ trigger, items, label, align = 'right' }: { trigger: (props: { onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'menu'; 'aria-controls': string; 'aria-label': string }) => ReactNode; items: MenuItem[]; label: string; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    const rect = wrap.current?.getBoundingClientRect();
    setUp(!!rect && window.innerHeight - rect.bottom < 280 && rect.top > 280);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus());
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const focusTrigger = () => wrap.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();

  const onKeyDown = (e: React.KeyboardEvent) => {
    const els = Array.from(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); els[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); els[els.length - 1]?.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { setOpen(false); if (e.key === 'Escape') { e.stopPropagation(); focusTrigger(); } }
  };

  return (
    <div ref={wrap} className="relative inline-flex">
      {trigger({ onClick: () => setOpen((o) => !o), 'aria-expanded': open, 'aria-haspopup': 'menu', 'aria-controls': id, 'aria-label': label })}
      {open && (
        <div
          ref={list}
          id={id}
          role="menu"
          aria-label={label}
          onKeyDown={onKeyDown}
          className={clsx(
            'absolute z-40 min-w-[200px] rounded-lg border border-line bg-surface p-1 shadow-xl shadow-black/30 animate-fade-in',
            align === 'right' ? 'right-0' : 'left-0',
            up ? 'bottom-full mb-1' : 'top-full mt-1',
          )}
        >
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                setOpen(false);
                focusTrigger();
                it.onSelect();
              }}
              className={clsx(
                'flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-[15px] outline-none hover:bg-raised focus:bg-raised disabled:opacity-40',
                it.danger ? 'text-danger' : 'text-ink',
              )}
            >
              {it.icon && <span className="text-muted [&>svg]:h-[18px] [&>svg]:w-[18px]">{it.icon}</span>}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

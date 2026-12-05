import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import clsx from 'clsx';
import { IconButton } from './Button';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** "sheet" docks to the bottom on small screens; "full" fills the screen on small screens. */
  variant?: 'sheet' | 'full' | 'center';
  size?: 'sm' | 'md' | 'lg';
  hideTitle?: boolean;
  initialFocus?: string;
}

/**
 * Accessible modal built on the native <dialog> element: focus is trapped and restored by the
 * browser, Escape closes it, and the rest of the page becomes inert.
 */
export function Dialog({ open, onClose, title, children, footer, variant = 'sheet', size = 'md', hideTitle, initialFocus }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!open) {
      if (d.open) d.close();
      return;
    }
    if (!d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    if (initialFocus) requestAnimationFrame(() => d.querySelector<HTMLElement>(initialFocus)?.focus());
    return () => {
      document.documentElement.style.overflow = prevOverflow;
      if (d.open) d.close();
    };
  }, [open, initialFocus]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onCloseRef.current();
    };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        // Clicking the backdrop (the dialog element itself, outside the panel) closes it.
        if (e.target === ref.current) onClose();
      }}
      className={clsx(
        'm-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:backdrop-blur-[2px]',
        open ? 'flex justify-center' : 'hidden',
        open && (variant === 'sheet' ? 'items-end sm:items-center' : 'items-center'),
        open && variant === 'center' && 'px-4',
      )}
    >
      <div
        className={clsx(
          'bg-surface text-ink border border-line flex flex-col w-full animate-rise sm:rounded-xl sm:max-h-[85vh]',
          size === 'sm' && 'sm:max-w-sm',
          size === 'md' && 'sm:max-w-lg',
          size === 'lg' && 'sm:max-w-2xl',
          variant === 'sheet' && 'rounded-t-xl max-h-[92dvh] sm:animate-rise animate-sheet safe-bottom',
          variant === 'full' && 'h-full sm:h-auto safe-top safe-bottom',
          variant === 'center' && 'rounded-xl max-w-sm max-h-[85vh]',
        )}
      >
        <header className={clsx('flex items-center gap-2 px-4 pt-3 pb-2 shrink-0', hideTitle && 'sr-only')}>
          <h2 id={titleId} className="text-xl flex-1 min-w-0 truncate">
            {title}
          </h2>
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <X size={20} />
          </IconButton>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
        {footer && <footer className="shrink-0 border-t border-line px-4 py-3 flex gap-2 justify-end">{footer}</footer>}
      </div>
    </dialog>
  );
}

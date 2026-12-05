import { create } from 'zustand';
import { toUserMessage, reportError } from '@/lib/errors';

export type ToastKind = 'success' | 'error' | 'info' | 'pr';
export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  action?: { label: string; run: () => void };
}

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, 'id'>, ttl?: number) => void;
  dismiss: (id: number) => void;
}

let nextId = 1;
export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (t, ttl = 3500) => {
    const id = nextId++;
    set({ toasts: [...get().toasts.slice(-2), { ...t, id }] });
    setTimeout(() => get().dismiss(id), ttl);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = {
  success: (message: string, action?: Toast['action']) => useToasts.getState().push({ kind: 'success', message, action }, action ? 6000 : 3000),
  info: (message: string) => useToasts.getState().push({ kind: 'info', message }),
  pr: (message: string) => useToasts.getState().push({ kind: 'pr', message }, 4500),
  error: (err: unknown, context?: string) => {
    reportError(err, context);
    useToasts.getState().push({ kind: 'error', message: toUserMessage(err) }, 6000);
  },
};

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Require typing this word before confirming, for irreversible actions. */
  typeToConfirm?: string;
}

interface ConfirmState {
  current: (ConfirmOptions & { resolve: (v: boolean) => void }) | null;
  ask: (o: ConfirmOptions) => Promise<boolean>;
  close: (v: boolean) => void;
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  current: null,
  ask: (o) =>
    new Promise<boolean>((resolve) => {
      get().current?.resolve(false);
      set({ current: { ...o, resolve } });
    }),
  close: (v) => {
    get().current?.resolve(v);
    set({ current: null });
  },
}));

export const confirm = (o: ConfirmOptions) => useConfirmStore.getState().ask(o);

interface PaletteState {
  open: boolean;
  setOpen: (v: boolean) => void;
}
export const usePalette = create<PaletteState>((set) => ({ open: false, setOpen: (open) => set({ open }) }));

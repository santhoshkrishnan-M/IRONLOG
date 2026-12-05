// Which profile is open. Locking closes the database handle in memory; nothing is decrypted
// or cached outside IndexedDB, so a locked app shows only the profile picker.
import { create } from 'zustand';
import { switchDatabase, db } from '@/db/db';
import type { PublicProfile } from '@/db/profiles';
import { flushActiveWorkout, useActiveWorkout } from './activeWorkout';
import { releaseWakeLock } from '@/lib/alerts';
import { useConfirmStore, usePalette } from './ui';

interface SessionState {
  profile: PublicProfile | null;
  open: (p: PublicProfile) => Promise<void>;
  lock: (opts?: { skipFlush?: boolean }) => Promise<void>;
  setProfile: (p: PublicProfile) => void;
}

export const useSession = create<SessionState>((set) => ({
  profile: null,
  open: async (p) => {
    await flushActiveWorkout();
    await switchDatabase(p.dbName);
    useActiveWorkout.setState({ session: null, loaded: false, saveError: null });
    await useActiveWorkout.getState().load();
    set({ profile: p });
  },
  lock: async (opts) => {
    if (!opts?.skipFlush) await flushActiveWorkout();
    void releaseWakeLock();
    useConfirmStore.getState().close(false);
    usePalette.getState().setOpen(false);
    useActiveWorkout.setState({ session: null, loaded: false });
    set({ profile: null });
    // Let React unmount live queries before the handle closes.
    await new Promise((r) => setTimeout(r, 50));
    db.close();
  },
  setProfile: (p) => set({ profile: p }),
}));

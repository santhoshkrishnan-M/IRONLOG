# Architecture

IRONLOG is a static single-page app. It has no server: all data lives in IndexedDB in the user's browser.

```
React UI (features/*)  ──reads──▶  useLiveQuery hooks (hooks/data.ts)
        │                                   │
        └──writes──▶ repo.ts / backup.ts ──▶ Dexie (db/db.ts) ──▶ IndexedDB
                          │ validates with Zod (db/schemas.ts)
Pure logic: lib/calc.ts (PRs, e1RM, streaks, buckets), lib/workoutOps.ts (immutable workout edits)
State: stores/activeWorkout.ts (in-progress session, debounced persistence), stores/session.ts (open profile), stores/ui.ts (toasts, confirm)
Offline: vite-plugin-pwa (Workbox precache of the whole app)
```

## Stack

| Concern | Choice | Why |
| --- | --- | --- |
| UI | React 18, TypeScript (strict, `noUncheckedIndexedAccess`) | Requested stack, typed throughout |
| Build | Vite 6 | Fast builds, code-splitting per page |
| Styling | Tailwind CSS 3 with CSS-variable themes | One accent token, dark and light themes |
| Storage | Dexie 4 over IndexedDB | Versioned schema, transactions, live queries |
| State | Zustand 5 | Small store for the active workout and session |
| Validation | Zod 3 | Forms, backups and CSV imports share one schema |
| Charts | Recharts 2 | Maintained, accessible-enough with data-table fallbacks |
| Routing | React Router 6, hash history | Deploys to any static host or sub-path without rewrites |
| Icons | Lucide | Requested |
| Fonts | Barlow and Barlow Condensed, self-hosted via Fontsource | Work offline, no third-party requests |
| Tests | Vitest with fake-indexeddb, Playwright with axe-core | Unit, integration and end-to-end |

## Data model (`src/db/types.ts`)

All weights are stored in kilograms, distances in metres, durations in seconds and times as epoch milliseconds. Conversion to pounds or miles happens only at display time, so switching units never changes data.

- `exercises`: about 160 built-in exercises plus custom ones. Custom exercises that have history are archived on delete so past workouts keep their names.
- `workouts`: exercises and sets are embedded, plus a cached `summary` (volume, sets, reps, duration).
- `routines`, `folders`: templates with set types, target weight, rep ranges and rest times; `days` holds the schedule.
- `bodyEntries`, `photos`: measurements in centimetres; photos are stored as Blobs.
- `settings`: one row per profile.
- `active`: the in-progress workout and rest timer. It's written about 200 ms after each change and flushed on `pagehide` and `visibilitychange`.
- `meta`: the seed version, so new built-in exercises reach existing users.

### Migrations

`defineSchema` in `db/db.ts` lists every version. A released version is never edited.

- **v1:** initial schema.
- **v2:** adds the cached `summary` and an `endedAt` index. The upgrade backfills existing workouts; a test opens a real v1 database and upgrades it.

Backups record `schemaVersion`. Older backups are accepted and recomputed; newer ones are rejected with a clear message.

## Profiles (`src/db/profiles.ts`)

A separate `ironlog-registry` database lists profiles. Each profile has its own Dexie database: `ironlog` for the first profile, which keeps pre-profile data, and `ironlog-p-<id>` for the others. Switching profile closes one Dexie instance and opens another (`switchDatabase`). The `db` export is a live ES-module binding, so every importer sees the current database.

## Personal records (`lib/calc.ts`)

`computePrTimeline` walks finished workouts in time order and records an event each time a best improves. Record types depend on the exercise type: heaviest weight, estimated 1RM (Epley), best set volume, best session volume, most reps, longest duration and longest distance. Warm-up sets never count. A first performance sets a baseline and isn't an event. `livePrKinds` makes the same comparison while a set is being completed.

## Error handling

- `AppError` carries messages that are safe to show; `toUserMessage` maps IndexedDB failures such as a full quota, private mode or a version mismatch.
- Every write goes through `repo.ts`, which validates input before touching the database.
- A root error boundary, a route error element and an `unhandledrejection` listener show errors instead of a blank screen.
- Imports parse and validate everything before writing, inside one transaction.

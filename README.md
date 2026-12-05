# IRONLOG

A free, private workout tracker that runs in the browser and works offline. It's a clean-room web app with the core of a modern lifting log: live workout logging, routines, an exercise library, progress charts, personal records and body metrics. It has no accounts, no server, no subscriptions and no locked features.

## Quick start

Requires Node.js 18 or newer (developed on Node 22).

```bash
npm install
npm run dev          # http://localhost:5173
```

Production build:

```bash
npm run build        # type-checks, then builds to dist/
npm run preview      # serves dist/ on http://localhost:4173
```

`dist/` is a static site. Deploy it to any static host (Netlify, Cloudflare Pages, Vercel, GitHub Pages, nginx). It uses relative paths and hash routing, so it also works from a sub-folder. Serve it over HTTPS so offline mode and encryption are available. Security headers for common hosts are in `public/_headers` and `vercel.json`; see [docs/SECURITY.md](docs/SECURITY.md).

Install as an app: in Chrome or Edge choose "Install app"; on iPhone use Safari's Share menu, then "Add to Home Screen".

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Strict TypeScript check and production build with service worker |
| `npm run preview` | Serves the production build with security headers |
| `npm test` | Unit and integration tests (Vitest, fake IndexedDB) |
| `npm run test:e2e` | End-to-end tests on desktop and mobile viewports (Playwright, uses installed Google Chrome; set `PW_CHANNEL=` to use bundled Chromium) |
| `npm run lint` | ESLint |

Run `npm run build` before `npm run test:e2e`: the e2e tests run against the production build.

## Features

**Workout logging**
- Start an empty workout, start from a routine, or repeat a past workout
- Weight and reps, bodyweight, weighted or assisted bodyweight, duration (with an inline stopwatch) and distance-and-time exercises
- Warm-up, normal, drop and failure sets; optional RPE column
- A PREVIOUS column from your last session; tap it to fill, and empty fields use it automatically when you check a set off
- Rest timer per exercise with sound, vibration and notification; ±15 s, pause and skip. No rest before a drop set, and in a superset the timer runs after the last exercise in the group
- Supersets, exercise and workout notes, pinned notes, reorder, replace and remove
- Warm-up set calculator and plate calculator
- Live personal record alerts and a running volume and set count
- Auto-saved to the device on every change; survives refreshes, crashes and closed tabs
- Finish summary with PRs, a muscle map, image or text sharing, and "Save as routine"

**Routines:** unlimited routines with folders, weekday schedules, rep ranges, target weights, rest times and supersets. Duplicate, share as a link or file, import, and a library of six programs (Push Pull Legs, Upper Lower, Full Body, Strength 5x5, Five Day Split, Home Bodyweight).

**Exercise library:** about 160 exercises with primary and secondary muscles, equipment, category, written instructions and a front-and-back muscle diagram. Search and filter. Unlimited custom exercises you can edit and delete.

**Progress:** weekly or monthly workouts, volume, sets and minutes; muscle distribution and sets per muscle per week; per-exercise charts (estimated 1RM, heaviest weight, volume, reps, time, distance); records and a rep-max table; monthly report; year in review; body-weight trend. All history, every range.

**History:** calendar and list views, search by name, exercise or note, filter by routine and period. Detailed view, edit (sets, times, notes), delete, repeat, and compare with an earlier session.

**Body:** weight, body fat and 13 measurements with charts and history; height and BMI; progress photos with side-by-side compare. Photos stay on the device.

**Home:** today's scheduled routines, quick start, this week with a weekly goal, totals, week streak, a 10-week chart, month-on-month change, recent records and workouts.

**Profiles and security:** several people can share a device, each with a separate database and an optional password (PBKDF2-hashed), auto-lock, lockout after wrong attempts, and AES-256-GCM encrypted backups. See [docs/SECURITY.md](docs/SECURITY.md).

**Everything else:** dark (default) and light themes; kg/lb and km/mi; responsive with a mobile tab bar and a desktop sidebar; offline PWA; JSON backup and restore (merge or replace); CSV export and import; search everything with Ctrl+K; keyboard and screen-reader support.

## Project layout

```
src/
  db/          Dexie schema and migrations, Zod schemas, repository, backup/CSV, profiles, seed data
  lib/         Pure logic: calculations, workout operations, units, dates, CSV, sharing, alerts
  security/    Password hashing and encryption (Web Crypto)
  stores/      Zustand stores: active workout, session, toasts and dialogs
  components/  UI primitives, layout, charts, muscle map, exercise picker
  features/    Pages: dashboard, workout, history, routines, exercises, progress, body, tools, settings, profiles
tests/e2e/     Playwright end-to-end tests
docs/          Research, architecture, security
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/RESEARCH.md](docs/RESEARCH.md) (reference analysis and feature comparison).

## Testing

- **Unit and integration (53 tests):** PR detection, e1RM, streaks, buckets, BMI, plates, warm-ups, unit conversion, CSV escaping, workout operations, DB seeding, the v1 to v2 migration, validation, archive-on-delete, backup round-trips, corrupt or newer or foreign backups, prototype pollution, CSV import and export, password hashing, encryption and tampering, profile lockout.
- **End to end (20 scenarios on desktop and mobile viewports; the offline and keyboard scenarios run on desktop only):** full workout logging with rest timer and refresh persistence, live PRs, edit, delete, repeat and compare, discard, supersets, duration sets, warm-up and plate tools, routines and programs, custom exercises (including an XSS check), body metrics and BMI, theme and unit persistence, JSON and CSV export and import, progress and reports, search, navigation with no horizontal overflow, axe accessibility (no serious or critical violations), offline use with a service worker, keyboard operation, multi-profile isolation with lock and unlock, and encrypted backups. Every test fails on any browser console error.

## Limitations and future work

- **No cloud sync.** Data lives in one browser on one device; use backups to move it. Syncing across devices would need a backend with real accounts and end-to-end encryption, which this project deliberately doesn't have.
- **No social features, watch apps, Live Activity, widgets, heart-rate straps or Strava.** These need a server or native apps.
- **Profile passwords lock the app, not the storage.** IndexedDB itself isn't encrypted; see the security notes.
- **No exercise videos.** The library uses written steps and a muscle diagram.
- **Rest-timer alerts depend on the browser.** They can be delayed or skipped when the app is fully closed.
- **Next steps:** drag-and-drop reordering, a plate inventory editor, encrypted IndexedDB at rest, optional self-hosted sync, and more languages.

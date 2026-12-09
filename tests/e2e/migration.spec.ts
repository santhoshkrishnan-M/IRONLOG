import { test, expect, open, startWorkoutWith, logSet, finishWorkout } from './fixtures';

test('automatically recovers legacy IRONLOG IndexedDB data on launch and persists new workouts', async ({ page, errors }) => {
  void errors;

  // Seed legacy IRONLOG registry, workout, routine, body measurement, and theme before app opens.
  await page.goto('./#/');
  await page.evaluate(async () => {
    localStorage.setItem('ironlog-theme', 'dark');

    const reg = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('ironlog-registry', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('profiles', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = reg.transaction('profiles', 'readwrite');
      tx.objectStore('profiles').put({
        id: 'default',
        name: 'Me',
        dbName: 'ironlog',
        color: 0,
        password: null,
        autoLockMinutes: 15,
        failedAttempts: 0,
        lockedUntil: 0,
        createdAt: 1700000000000,
        lastUsedAt: 1700000000000,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    reg.close();

    const leg = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('ironlog', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('exercises', { keyPath: 'id' });
        db.createObjectStore('workouts', { keyPath: 'id' });
        db.createObjectStore('routines', { keyPath: 'id' });
        db.createObjectStore('folders', { keyPath: 'id' });
        db.createObjectStore('bodyEntries', { keyPath: 'id' });
        db.createObjectStore('photos', { keyPath: 'id' });
        db.createObjectStore('settings', { keyPath: 'id' });
        db.createObjectStore('active', { keyPath: 'id' });
        db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    await new Promise<void>((resolve, reject) => {
      const tx = leg.transaction(['workouts', 'routines', 'bodyEntries', 'settings'], 'readwrite');
      tx.objectStore('workouts').put({
        id: 'legacy-w-1',
        name: 'Legacy Squat Session',
        notes: 'Migrated from IRONLOG',
        startedAt: 1700000000000,
        endedAt: 1700003600000,
        routineId: null,
        exercises: [
          {
            id: 'legacy-we-1',
            exerciseId: 'squat-barbell',
            notes: '',
            restSec: 90,
            supersetId: null,
            sets: [
              {
                id: 'legacy-s-1',
                type: 'normal',
                weight: 120,
                reps: 5,
                durationSec: null,
                distanceM: null,
                rpe: null,
                completed: true,
                completedAt: 1700003600000,
              },
            ],
          },
        ],
        createdAt: 1700000000000,
        updatedAt: 1700003600000,
      });
      tx.objectStore('routines').put({
        id: 'legacy-r-1',
        name: 'Legacy Strength Template',
        notes: '',
        folderId: null,
        days: [],
        order: 1,
        exercises: [],
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      });
      tx.objectStore('bodyEntries').put({
        id: 'legacy-b-1',
        date: '2026-11-01',
        weightKg: 79.5,
        bodyFatPct: null,
        measurements: {},
        note: '',
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      });
      tx.objectStore('settings').put({
        id: 'app',
        displayName: 'Sam',
        unit: 'kg',
        distanceUnit: 'km',
        heightCm: 178,
        theme: 'dark',
        defaultRestSec: 90,
        restSound: true,
        restVibrate: true,
        restNotifications: false,
        timerVolume: 0.6,
        rpeEnabled: false,
        countWarmups: false,
        keepAwake: true,
        prAlerts: true,
        previousValues: 'any',
        weekStartsOn: 1,
        weeklyGoal: 3,
        barWeightKg: 20,
        plateInventoryKg: [25, 20, 15, 10, 5, 2.5, 1.25],
        warmupScheme: [{ pct: 40, reps: 8 }],
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    leg.close();
  });

  // Reload ATLYS: legacy user should land straight in dashboard with old history intact
  await page.reload();
  await expect(page.locator('#main')).toBeVisible();
  await expect(page.getByTestId('total-workouts')).toHaveText('1');

  await open(page, '/history');
  await expect(page.getByTestId('workout-card').first()).toContainText('Legacy Squat Session');

  await open(page, '/train');
  await expect(page.locator('main')).toContainText('Legacy Strength Template');

  // Verify Data Management UI displays database status, record counts, migration status, and last backup
  await open(page, '/settings/data');
  await expect(page.getByTestId('db-status')).toContainText('Connected');
  await expect(page.getByTestId('total-workout-records')).toHaveText('1');
  await expect(page.getByTestId('migration-status')).toContainText('Completed');

  // Log a brand-new workout and confirm both legacy + new persist across reload
  await startWorkoutWith(page, ['Bench Press (Barbell)']);
  await logSet(page, 'Bench Press (Barbell)', 0, '80', '6');
  await finishWorkout(page);

  await page.reload();
  await open(page, '/history');
  await expect(page.getByTestId('workout-card')).toHaveCount(2);
});

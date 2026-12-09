import { readFileSync, writeFileSync } from 'node:fs';
import { test, expect, open, startWorkoutWith, logSet, finishWorkout } from './fixtures';

test('create a routine, schedule it and start a workout from it', async ({ page, errors }) => {
  void errors;
  await open(page, '/routines/new');
  await page.getByLabel('Routine name').fill('Push A');
  await page.getByRole('button', { name: 'Mon' }).click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const picker = page.getByRole('dialog', { name: 'Add exercises' });
  await picker.getByRole('searchbox').fill('Overhead Press (Barbell)');
  await picker.getByRole('button', { name: /Overhead Press \(Barbell\)/ }).click();
  await picker.getByRole('button', { name: 'Add 1 exercise' }).click();
  await expect(page.getByRole('region', { name: 'Overhead Press (Barbell)' }).getByLabel('Minimum reps')).toHaveCount(3);
  await page.getByRole('region', { name: 'Overhead Press (Barbell)' }).getByLabel('Target weight').first().fill('40');
  await page.getByRole('button', { name: 'Save routine' }).click();
  await expect(page).toHaveURL(/#\/train$/);
  const card = page.getByTestId('routine-card').filter({ hasText: 'Push A' }).first();
  await expect(card).toContainText('Overhead Press (Barbell)');
  await expect(card.getByLabel('Scheduled days')).toContainText('Mon');

  await card.getByRole('button', { name: 'Start routine' }).click();
  await expect(page).toHaveURL(/#\/workout$/);
  await expect(page.getByLabel('Workout name')).toHaveValue('Push A');
  await expect(page.getByLabel('Weight in kg, Overhead Press (Barbell), set 1')).toHaveValue('40');
  await expect(page.getByLabel('Reps, Overhead Press (Barbell), set 1')).toHaveValue('12');
});

test('copy a program from the library into a folder and duplicate a routine', async ({ page, errors }) => {
  void errors;
  await open(page, '/programs');
  await page.getByRole('article').filter({ hasText: 'Push Pull Legs' }).getByRole('button', { name: 'Add to my routines' }).click();
  await expect(page).toHaveURL(/#\/train$/);
  const pplSection = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Push Pull Legs' }) });
  await expect(pplSection).toBeVisible();
  await expect(pplSection.getByTestId('routine-card')).toHaveCount(3);
  const pull = page.getByTestId('routine-card').filter({ hasText: 'Pull' }).first();
  await pull.getByRole('button', { name: 'Options for Pull' }).click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(page.getByTestId('routine-card').filter({ hasText: 'Pull (copy)' })).toHaveCount(1);
});

test('custom exercise: create, find, use and delete', async ({ page, errors }) => {
  void errors;
  await open(page, '/exercises/new');
  await page.getByRole('button', { name: 'Create exercise' }).click();
  await expect(page.getByRole('alert')).toContainText('Name is required');
  await page.getByLabel('Name').fill('Zercher Squat <b>bold</b>');
  await page.getByRole('group', { name: 'Primary muscles' }).getByRole('button', { name: 'Quads' }).click();
  await page.getByRole('button', { name: 'Create exercise' }).click();
  // Markup in names is shown as text, never rendered as HTML.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zercher Squat <b>bold</b>');
  await expect(page.locator('main b')).toHaveCount(0);

  await open(page, '/exercises?q=zercher');
  await expect(page.getByRole('list', { name: 'Exercise list' }).getByRole('link')).toHaveCount(1);

  await open(page, '/exercises?muscle=calves&equipment=machine');
  await expect(page.getByRole('list', { name: 'Exercise list' })).toContainText('Standing Calf Raise');

  await open(page, '/exercises?q=zercher');
  await page.getByRole('list', { name: 'Exercise list' }).getByRole('link').first().click();
  await page.getByRole('button', { name: 'Exercise options' }).click();
  await page.getByRole('menuitem', { name: 'Delete exercise' }).click();
  await page.getByTestId('confirm-ok').click();
  await expect(page).toHaveURL(/#\/exercises$/);
});

test('body metrics: height, weight and BMI', async ({ page, errors }) => {
  void errors;
  await open(page, '/body');
  await page.getByLabel('Height (cm)').fill('180');
  await page.getByLabel('Height (cm)').blur();
  await page.getByRole('button', { name: 'Log measurements' }).click();
  const dialog = page.getByRole('dialog', { name: 'Log measurements' });
  await dialog.getByLabel('Weight (kg)').fill('80');
  await dialog.getByLabel('Waist').fill('82');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('bmi')).toHaveText('24.7');
  await expect(page.locator('main')).toContainText('Healthy range');
  await page.getByRole('button', { name: /^Edit entry from/ }).click();
  await expect(page.getByRole('dialog', { name: 'Edit entry' }).getByLabel('Waist')).toHaveValue('82');
});

test('theme and units persist across reloads', async ({ page, errors }) => {
  void errors;
  await open(page, '/settings');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('radio', { name: 'Light' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.getByRole('radio', { name: 'lb' }).click();
  await page.reload();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect(page.getByRole('radio', { name: 'lb' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('export a JSON backup, restore it, and reject a damaged file', async ({ page, errors }, info) => {
  void errors;
  await startWorkoutWith(page, ['Leg Press']);
  await logSet(page, 'Leg Press', 0, '150', '10');
  await finishWorkout(page);

  await open(page, '/settings/data');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download full backup (JSON)' }).click()]);
  const path = info.outputPath('backup.json');
  await download.saveAs(path);
  const backup = JSON.parse(readFileSync(path, 'utf8'));
  expect(backup.format).toBe('atlys-backup');
  expect(backup.data.workouts).toHaveLength(1);

  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Workouts as CSV' }).click()]);
  const csvPath = info.outputPath('w.csv');
  await csv.saveAs(csvPath);
  expect(readFileSync(csvPath, 'utf8')).toContain('Leg Press');

  // Reset everything, then restore.
  await page.getByRole('button', { name: 'Delete all data' }).click();
  await page.getByLabel('Type “delete” to confirm').fill('delete');
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('total-workouts')).toHaveText('0');

  await open(page, '/settings/data');
  await page.getByTestId('import-json').setInputFiles(path);
  const dialog = page.getByRole('dialog', { name: 'Restore backup' });
  await expect(dialog).toContainText('Workouts');
  await dialog.getByRole('button', { name: 'Merge into my data' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Restored 1 workouts' })).toBeVisible();
  await open(page, '/');
  await expect(page.getByTestId('total-workouts')).toHaveText('1');

  const bad = info.outputPath('bad.json');
  writeFileSync(bad, '{"format":"atlys-backup","schemaVersion":2,"data":{"workouts":[{"id":1}]}}');
  await open(page, '/settings/data');
  await page.getByTestId('import-json').setInputFiles(bad);
  await expect(page.getByRole('alert')).toContainText('invalid data');

  const csvBack = info.outputPath('w2.csv');
  writeFileSync(csvBack, readFileSync(csvPath, 'utf8'));
  await page.getByTestId('import-csv').setInputFiles(csvBack);
  await expect(page.getByRole('status').filter({ hasText: 'Imported 1 workout' })).toBeVisible();
});

test('progress, reports, calendar and search work with data', async ({ page, errors }) => {
  void errors;
  await startWorkoutWith(page, ['Bench Press (Barbell)']);
  await logSet(page, 'Bench Press (Barbell)', 0, '80', '5');
  await finishWorkout(page);

  await open(page, '/progress');
  await expect(page.getByRole('heading', { name: 'Muscle distribution' })).toBeVisible();
  await expect(page.locator('main')).toContainText('Chest');
  await open(page, '/progress/report');
  await expect(page.locator('main')).toContainText('Top exercises');
  await open(page, '/progress/year');
  await expect(page.locator('main')).toContainText('You trained');
  await open(page, '/exercises/bench-press-barbell');
  await page.getByRole('radio', { name: 'Records' }).click();
  await expect(page.locator('main')).toContainText('1RM');

  await open(page, '/history');
  await page.getByRole('radio', { name: 'Calendar' }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search workouts' }).fill('nothing-matches');
  await expect(page.getByText('No matching workouts')).toBeVisible();

  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: /Search pages/ }).fill('squat');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/exercises\//);
});

test('tools calculate one-rep max and plates', async ({ page, errors }) => {
  void errors;
  await open(page, '/tools');
  await page.getByLabel('Weight (kg)', { exact: true }).fill('100');
  await page.getByLabel('Reps', { exact: true }).fill('5');
  await expect(page.getByTestId('orm-result')).toContainText('116.7');
  await page.getByLabel('Target weight (kg)').fill('140');
  await expect(page.locator('main')).toContainText('25 + 25 + 10');
});

test('navigation works from the mobile tab bar or sidebar', async ({ page, errors, isMobile }) => {
  void errors;
  await open(page, '/');
  const nav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).first();
  await nav.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('heading', { name: 'History', level: 1 })).toBeVisible();
  await nav.getByRole('link', { name: 'Progress' }).click();
  await expect(page.getByRole('heading', { name: 'Progress', level: 1 })).toBeVisible();
  if (isMobile) {
    await nav.getByRole('link', { name: 'More' }).click();
    await page.getByRole('link', { name: /Exercises/ }).click();
    await expect(page.getByRole('heading', { name: 'Exercises', level: 1 })).toBeVisible();
  }
  // No horizontal overflow on any core page.
  for (const p of ['/', '/train', '/history', '/progress', '/exercises', '/body', '/settings', '/tools']) {
    await open(page, p);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal overflow on ${p}`).toBeLessThanOrEqual(1);
  }
});

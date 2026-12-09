import { readFileSync } from 'node:fs';
import { test, expect, open, startWorkoutWith, logSet, finishWorkout } from './fixtures';

test('multiple profiles keep separate data and password profiles lock', async ({ page, errors }) => {
  void errors;
  // Fresh launch goes straight to the Create user screen (no default Me profile).
  await page.goto('./#/');
  await expect(page.getByRole('heading', { name: 'Create user', level: 1 })).toBeVisible();
  await page.getByLabel('Profile name').fill('Alex');
  await page.getByRole('button', { name: 'Create profile' }).click();
  await expect(page.locator('#main')).toBeVisible();

  await startWorkoutWith(page, ['Squat (Barbell)']);
  await logSet(page, 'Squat (Barbell)', 0, '100', '5');
  await finishWorkout(page);

  // Add a password-protected second profile.
  await open(page, '/settings/security');
  await page.getByRole('button', { name: 'Add profile' }).click();
  const add = page.getByRole('dialog', { name: 'Add profile' });
  await add.getByLabel('Profile name').fill('Ravi');
  await add.getByRole('switch', { name: 'Protect with a password' }).click();
  await add.getByLabel('Password', { exact: true }).fill('short');
  await add.getByLabel('Confirm password').fill('short');
  await add.getByRole('button', { name: 'Create profile' }).click();
  await expect(add.getByRole('alert')).toContainText('8 characters');
  await add.getByLabel('Password', { exact: true }).fill('ravi-lifts-2026');
  await add.getByLabel('Confirm password').fill('ravi-lifts-2026');
  await add.getByRole('button', { name: 'Create profile' }).click();
  const recDialog = page.getByRole('dialog', { name: /Save recovery key/ });
  await expect(recDialog).toBeVisible();
  await recDialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('main')).toContainText('Ravi');

  // Switch: the picker appears.
  await page.getByRole('button', { name: 'Switch profile' }).first().click();
  await expect(page.getByRole('heading', { name: 'Who’s training?' })).toBeVisible();
  await page.getByRole('button', { name: /Ravi/ }).click();
  await page.getByLabel('Password', { exact: true }).fill('wrong-password');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('alert')).toContainText('Wrong password');
  await page.getByLabel('Password', { exact: true }).fill('ravi-lifts-2026');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('heading', { name: 'Who’s training?' })).toBeHidden();
  await open(page, '/');

  // Ravi's profile is empty: no data leaks between profiles.
  await expect(page.getByTestId('total-workouts')).toHaveText('0');

  // Locking returns to the picker; reloading never bypasses the password.
  await open(page, '/settings/security');
  await page.getByRole('button', { name: 'Lock now' }).click();
  await expect(page.getByRole('heading', { name: 'Who’s training?' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Who’s training?' })).toBeVisible();

  // The original profile still has its workout.
  await page.getByRole('button', { name: /^Alex/ }).click();
  await open(page, '/');
  await expect(page.getByTestId('total-workouts')).toHaveText('1');
});

test('encrypted backup round trip', async ({ page, errors }, info) => {
  void errors;
  await startWorkoutWith(page, ['Leg Press']);
  await logSet(page, 'Leg Press', 0, '120', '10');
  await finishWorkout(page);

  await open(page, '/settings/data');
  await page.getByRole('switch', { name: 'Encrypt the backup' }).click();
  await page.getByRole('textbox', { name: 'Backup password' }).fill('vault-pass-99');
  await page.getByRole('textbox', { name: 'Confirm password' }).fill('vault-pass-99');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download full backup (JSON)' }).click()]);
  const path = info.outputPath('enc.json');
  await download.saveAs(path);
  const text = readFileSync(path, 'utf8');
  expect(JSON.parse(text).format).toBe('atlys-encrypted');
  expect(text).not.toContain('Leg Press');

  await page.getByTestId('import-json').setInputFiles(path);
  const dlg = page.getByRole('dialog', { name: 'Encrypted backup' });
  await dlg.getByLabel('Backup password').fill('not-the-pass');
  await dlg.getByRole('button', { name: 'Decrypt' }).click();
  await expect(dlg.getByRole('alert')).toContainText('Wrong password');
  await dlg.getByLabel('Backup password').fill('vault-pass-99');
  await dlg.getByRole('button', { name: 'Decrypt' }).click();
  await expect(page.getByRole('dialog', { name: 'Restore backup' })).toContainText('Workouts');
});

import AxeBuilder from '@axe-core/playwright';
import { test, expect, open, startWorkoutWith, logSet, finishWorkout } from './fixtures';

const PAGES = ['/', '/train', '/history', '/exercises', '/exercises/squat-barbell', '/progress', '/body', '/settings', '/settings/data', '/tools', '/programs', '/routines/new', '/more'];

test('no serious accessibility violations on core pages', async ({ page, errors }) => {
  test.setTimeout(150_000);
  void errors;
  await startWorkoutWith(page, ['Squat (Barbell)']);
  await logSet(page, 'Squat (Barbell)', 0, '100', '5');
  const live = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(live.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')})`), 'logger').toEqual([]);
  await page.getByTestId('rest-timer').getByRole('button', { name: 'Skip rest' }).click();
  await finishWorkout(page);

  for (const p of PAGES) {
    await open(page, p);
    await page.waitForTimeout(300);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')})`), p).toEqual([]);
  }
});

test('works offline after the first visit', async ({ page, context, errors, isMobile }) => {
  test.skip(isMobile, 'Covered once on desktop.');
  void errors;
  await open(page, '/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The page must be controlled by the service worker before going offline.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await startWorkoutWith(page, ['Bench Press (Barbell)']);
  await context.setOffline(true);
  await logSet(page, 'Bench Press (Barbell)', 0, '70', '5');
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Completed Bench Press (Barbell), set 1' })).toBeVisible();
  await finishWorkout(page);
  await open(page, '/progress');
  await expect(page.getByRole('heading', { name: 'Progress', level: 1 })).toBeVisible();
  await context.setOffline(false);
});

test('keyboard users can reach and operate the logger', async ({ page, errors, isMobile }) => {
  test.skip(isMobile, 'Keyboard flow is a desktop concern.');
  void errors;
  await open(page, '/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await startWorkoutWith(page, ['Leg Extension (Machine)']);
  await page.getByLabel('Weight in kg, Leg Extension (Machine), set 1').focus();
  await page.keyboard.type('50');
  await page.keyboard.press('Tab');
  await page.keyboard.type('12');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Completed Leg Extension (Machine), set 1' })).toBeVisible();
  // Escape closes menus.
  await page.getByRole('button', { name: 'Options for Leg Extension (Machine)' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
});

import { test as base, expect, type Page } from '@playwright/test';

/** Fails a test if the page logs an error or throws. */
export const test = base.extend<{ errors: string[] }>({
  errors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await use(errors);
    expect(errors, 'browser console errors').toEqual([]);
  },
});
export { expect };

export async function open(page: Page, path = '/') {
  await page.goto(`./#${path}`);
  const main = page.locator('#main');
  const createHeading = page.getByRole('heading', { name: 'Create user', level: 1 });
  await expect(main.or(createHeading)).toBeVisible();
  if (await createHeading.isVisible()) {
    await page.getByLabel('Profile name').fill('Athlete');
    await page.getByRole('button', { name: 'Create profile' }).click();
    await expect(main).toBeVisible();
    if (path !== '/') {
      await page.goto(`./#${path}`);
      await expect(main).toBeVisible();
    }
  }
}

/** Starts an empty workout and adds the given exercises through the picker. */
export async function startWorkoutWith(page: Page, exercises: string[]) {
  await open(page, '/train');
  await page.getByTestId('start-empty').click();
  await expect(page).toHaveURL(/#\/workout$/);
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add exercises' });
  for (const name of exercises) {
    await dialog.getByRole('searchbox', { name: 'Search exercises' }).fill(name);
    await dialog.getByRole('button', { name: new RegExp(`^.?${escape(name)}`) }).first().click();
  }
  await dialog.getByRole('button', { name: /^Add \d+ exercise/ }).click();
}

export function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Fills one set row (0-based index within an exercise block) and completes it. */
export async function logSet(page: Page, exercise: string, index: number, weight: string | null, reps: string) {
  const block = page.getByRole('region', { name: exercise });
  if (weight != null) await block.getByLabel(new RegExp(`^Weight in (kg|lb), ${escape(exercise)}, set ${index + 1}$`)).fill(weight);
  await block.getByLabel(`Reps, ${exercise}, set ${index + 1}`).fill(reps);
  await block.getByRole('button', { name: `Complete ${exercise}, set ${index + 1}` }).click();
  await expect(block.getByRole('button', { name: `Completed ${exercise}, set ${index + 1}` })).toBeVisible();
}

export async function finishWorkout(page: Page) {
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  const unfinished = page.getByRole('dialog', { name: 'Unfinished sets' });
  if (await unfinished.isVisible().catch(() => false)) await unfinished.getByRole('button', { name: 'Discard unfinished sets' }).click();
  await expect(page).toHaveURL(/#\/workout\/summary\//);
  await expect(page.getByRole('heading', { name: 'Workout saved', level: 1 })).toBeVisible();
}

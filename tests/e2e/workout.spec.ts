import { test, expect, open, startWorkoutWith, logSet, finishWorkout } from './fixtures';

test('log a workout end to end: sets, rest timer, persistence, finish, history', async ({ page, errors }) => {
  void errors;
  await startWorkoutWith(page, ['Bench Press (Barbell)']);
  const bench = page.getByRole('region', { name: 'Bench Press (Barbell)' });
  await expect(bench).toBeVisible();

  await logSet(page, 'Bench Press (Barbell)', 0, '60', '8');
  // Completing a set starts the rest timer (default 90 seconds).
  const timer = page.getByTestId('rest-timer');
  await expect(timer).toBeVisible();
  await expect(timer).toContainText(/1:2\d|1:30/);
  await timer.getByRole('button', { name: 'Add 15 seconds' }).click();
  await timer.getByRole('button', { name: 'Skip rest' }).click();
  await expect(timer).toBeHidden();

  // Add a set: it carries the previous load forward.
  await bench.getByRole('button', { name: 'Add set' }).click();
  await expect(bench.getByLabel('Weight in kg, Bench Press (Barbell), set 2')).toHaveValue('60');
  await bench.getByLabel('Reps, Bench Press (Barbell), set 2').fill('6');

  // Mark set 2 as a failure set via the set-type menu.
  await bench.getByRole('button', { name: 'Set type for Bench Press (Barbell), set 2' }).click();
  await page.getByRole('menuitem', { name: 'Failure' }).click();
  await expect(bench.getByRole('button', { name: 'Set type for Bench Press (Barbell), set 2' })).toHaveText('F');

  // Refresh mid-workout: nothing is lost.
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Bench Press (Barbell)' })).toBeVisible();
  await expect(page.getByLabel('Reps, Bench Press (Barbell), set 2')).toHaveValue('6');
  await expect(page.getByRole('button', { name: 'Completed Bench Press (Barbell), set 1' })).toBeVisible();

  await page.getByRole('button', { name: 'Complete Bench Press (Barbell), set 2' }).click();
  await expect(page.getByTestId('live-sets')).toHaveText('2');
  await page.getByTestId('rest-timer').getByRole('button', { name: 'Skip rest' }).click();

  await finishWorkout(page);
  await expect(page.getByText('Your 1st workout')).toBeVisible();
  await expect(page.locator('main')).toContainText('Bench Press (Barbell)');

  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByTestId('total-workouts')).toHaveText('1');
  await expect(page.getByTestId('week-streak')).toHaveText('1');

  await open(page, '/history');
  const card = page.getByTestId('workout-card').first();
  await expect(card).toContainText('Bench Press (Barbell)');
  await expect(card).toContainText('2 sets');
});

test('personal records are detected live and shown after finishing', async ({ page, errors }) => {
  void errors;
  await startWorkoutWith(page, ['Squat (Barbell)']);
  await logSet(page, 'Squat (Barbell)', 0, '100', '5');
  await finishWorkout(page);

  await startWorkoutWith(page, ['Squat (Barbell)']);
  // Previous values show in the PREVIOUS column.
  await expect(page.getByRole('button', { name: /Use previous: 100kg × 5/ })).toBeVisible();
  await logSet(page, 'Squat (Barbell)', 0, '110', '5');
  await expect(page.getByRole('status').filter({ hasText: 'New PR on Squat (Barbell)' })).toBeVisible();
  await finishWorkout(page);
  await expect(page.getByRole('list', { name: 'Personal records' })).toContainText('Heaviest weight');
});

test('edit and delete a past workout, repeat and compare', async ({ page, errors }) => {
  void errors;
  await startWorkoutWith(page, ['Deadlift (Barbell)']);
  await logSet(page, 'Deadlift (Barbell)', 0, '140', '3');
  await finishWorkout(page);

  await open(page, '/history');
  await page.getByTestId('workout-card').first().click();
  await page.getByRole('button', { name: 'Workout options' }).click();
  await page.getByRole('menuitem', { name: 'Edit workout' }).click();
  await page.getByLabel('Name').fill('Heavy pulls');
  await page.getByLabel('Reps, Deadlift (Barbell), set 1').fill('4');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Heavy pulls', level: 1 })).toBeVisible();
  await expect(page.locator('main')).toContainText('× 4');

  // Repeat creates a new in-progress workout with the same load.
  await page.getByRole('button', { name: 'Workout options' }).click();
  await page.getByRole('menuitem', { name: 'Repeat workout' }).click();
  await expect(page).toHaveURL(/#\/workout$/);
  await expect(page.getByLabel('Weight in kg, Deadlift (Barbell), set 1')).toHaveValue('140');
  await page.getByRole('button', { name: 'Complete Deadlift (Barbell), set 1' }).click();
  await finishWorkout(page);

  await open(page, '/history');
  await page.getByTestId('workout-card').first().click();
  await page.getByRole('button', { name: 'Workout options' }).click();
  await page.getByRole('menuitem', { name: 'Compare with previous' }).click();
  await expect(page.getByRole('heading', { name: 'Compare workouts', level: 1 })).toBeVisible();
  await expect(page.locator('main')).toContainText('Deadlift (Barbell)');

  await page.goBack();
  await page.getByRole('button', { name: 'Workout options' }).click();
  await page.getByRole('menuitem', { name: 'Delete workout' }).click();
  await page.getByTestId('confirm-ok').click();
  await expect(page).toHaveURL(/#\/history$/);
  await expect(page.getByTestId('workout-card')).toHaveCount(1);
});

test('discarding a workout and finishing with nothing completed', async ({ page, errors }) => {
  void errors;
  await startWorkoutWith(page, ['Pull-Up']);
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Nothing to save yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep going' }).click();
  await page.getByRole('button', { name: 'Discard workout' }).click();
  await page.getByTestId('confirm-ok').click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByTestId('total-workouts')).toHaveText('0');
});

test('supersets, warm-up calculator and duration exercises', async ({ page, errors }) => {
  void errors;
  await startWorkoutWith(page, ['Bicep Curl (Dumbbell)', 'Triceps Pushdown (Cable)', 'Plank']);
  const curl = page.getByRole('region', { name: 'Bicep Curl (Dumbbell)' });
  await curl.getByRole('button', { name: 'Options for Bicep Curl (Dumbbell)' }).click();
  await page.getByRole('menuitem', { name: 'Superset with next' }).click();
  await expect(curl).toContainText('Superset A');
  await expect(page.getByRole('region', { name: 'Triceps Pushdown (Cable)' })).toContainText('Superset A');

  // In a superset, completing the first exercise moves on without starting the rest timer.
  await logSet(page, 'Bicep Curl (Dumbbell)', 0, '12', '10');
  await expect(page.getByTestId('rest-timer')).toBeHidden();
  await logSet(page, 'Triceps Pushdown (Cable)', 0, '25', '12');
  await expect(page.getByTestId('rest-timer')).toBeVisible();
  await page.getByTestId('rest-timer').getByRole('button', { name: 'Skip rest' }).click();

  const plank = page.getByRole('region', { name: 'Plank' });
  await plank.getByLabel('Duration, Plank, set 1').fill('1:15');
  await plank.getByRole('button', { name: 'Complete Plank, set 1' }).click();
  await expect(plank.getByRole('button', { name: 'Completed Plank, set 1' })).toBeVisible();
  await page.getByTestId('rest-timer').getByRole('button', { name: 'Skip rest' }).click();

  await finishWorkout(page);
  await expect(page.locator('main')).toContainText('1:15');
});

test('warm-up sets are added from the working weight', async ({ page, errors }) => {
  void errors;
  await startWorkoutWith(page, ['Squat (Barbell)']);
  const squat = page.getByRole('region', { name: 'Squat (Barbell)' });
  await squat.getByLabel('Weight in kg, Squat (Barbell), set 1').fill('100');
  await squat.getByRole('button', { name: 'Options for Squat (Barbell)' }).click();
  await page.getByRole('menuitem', { name: 'Add warm-up sets' }).click();
  await expect(squat.getByTestId('set-row')).toHaveCount(4);
  await expect(squat.getByLabel('Weight in kg, Squat (Barbell), set 1')).toHaveValue('40');
  await squat.getByRole('button', { name: 'Options for Squat (Barbell)' }).click();
  await page.getByRole('menuitem', { name: 'Plate calculator' }).click();
  await expect(page.getByRole('dialog', { name: 'Plate calculator' })).toContainText('Each side');
});

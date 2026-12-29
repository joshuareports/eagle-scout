import {expect, test} from '@playwright/test';

test('Prestige Kit Allotment is replaced by Training with real squad 1v1 sessions', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await page.getByTestId('start-game-btn').click();
  await page.getByTestId('career-new-btn').click();
  await page.getByTestId('nation-select-cta').click();
  await page.getByTestId('manager-name-input').fill('Coach Train');
  await page.getByTestId('manager-confirm-btn').click();

  await expect(page.getByText('Prestige Kit Allotment')).toHaveCount(0);
  await expect(page.getByTestId('training-open-btn')).toContainText('Training');
  await page.getByTestId('training-open-btn').click();

  // Opens directly to the chosen nation's real squad; no country picker or placeholder names.
  await expect(page.getByTestId('training-view')).toBeVisible();
  await expect(page.getByTestId('training-view').locator('h1')).toHaveText('NIGERIA TRAINING LIST');
  await expect(page.getByText('CHOOSE YOUR NATIONAL TEAM')).toHaveCount(0);
  await expect(page.getByText('Cavan Sullivan')).toHaveCount(0);
  await expect(page.getByText('Ethan Nwaneri')).toHaveCount(0);
  await expect(page.getByText('Victor Osimhen')).toBeVisible();
  await expect(page.getByTestId('training-count')).toHaveText('0');
  await expect(page.getByTestId('training-send-btn')).toBeDisabled();

  // One 1v1 session improves OVR by 1 (up to potential) and morale by 6.
  const card = page.getByTestId('training-card-b_fredrick');
  await expect(card).toContainText('73');
  await expect(card).toContainText('MORALE 80%');
  await card.click();
  await expect(page.getByTestId('training-send-btn')).toContainText('Send Benjamin Fredrick to training');
  await page.getByTestId('training-send-btn').click();
  await expect(page.getByTestId('training-count')).toHaveText('1');
  await expect(page.getByTestId('training-hint')).toContainText('OVR 73 → 74, morale +6');
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('training-recall-b_fredrick')).toBeVisible();

  // Autosave keeps the session through refresh.
  await page.waitForTimeout(1200);
  await page.reload();
  await page.getByTestId('start-game-btn').click();
  await page.getByTestId('resume-save-btn').click();
  await page.getByTestId('training-open-btn').click();
  await expect(page.getByTestId('training-count')).toHaveText('1');
  await expect(page.getByTestId('training-recall-b_fredrick')).toBeVisible();

  // Recall restores the player and his original OVR/morale.
  await page.getByTestId('training-recall-b_fredrick').click();
  await expect(page.getByTestId('training-count')).toHaveText('0');
  await expect(page.getByTestId('training-card-b_fredrick')).toContainText('MORALE 80%');
  await expect(page.getByTestId('training-card-b_fredrick')).toContainText('73');

  // Return button exits back to Central.
  await page.getByTestId('training-back-btn').click();
  await expect(page.getByTestId('training-open-btn')).toBeVisible();
  expect(errors).toEqual([]);
});

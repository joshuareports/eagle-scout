import {expect, test} from '@playwright/test';

const VIEWPORTS = [
  {name: '1366x768 laptop', width: 1366, height: 768},
  {name: '1920x1080 desktop', width: 1920, height: 1080},
  {name: '2560x1080 ultrawide', width: 2560, height: 1080},
];

for (const viewport of VIEWPORTS) {
  test(`responsive layout at ${viewport.name}`, async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({width: viewport.width, height: viewport.height});

    await page.goto('/');
    const start = page.getByTestId('start-game-btn');
    await expect(start).toBeVisible();

    // Splash lockup and the "27" numeral must stay inside the viewport.
    const num = page.locator('.es-splash-num');
    await expect(num).toBeVisible();
    const numBox = await num.boundingBox();
    expect(numBox).not.toBeNull();
    expect(numBox!.x).toBeGreaterThanOrEqual(-2);
    expect(numBox!.y).toBeGreaterThanOrEqual(-2);
    expect(numBox!.x + numBox!.width).toBeLessThanOrEqual(viewport.width + 2);
    expect(numBox!.y + numBox!.height).toBeLessThanOrEqual(viewport.height + 2);

    const noHorizontalOverflow = async () => {
      const dimensions = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.innerWidth + 2);
    };
    await noHorizontalOverflow();

    await start.click();
    await expect(page.getByTestId('career-new-btn')).toBeVisible();
    await noHorizontalOverflow();

    await page.getByTestId('career-new-btn').click();
    await expect(page.getByTestId('nation-select-cta')).toBeVisible();
    await noHorizontalOverflow();

    await page.getByTestId('nation-select-cta').click();
    await expect(page.getByTestId('manager-name-input')).toBeVisible();
    await page.getByTestId('manager-name-input').fill('Coach Layout');
    await page.getByTestId('manager-confirm-btn').click();

    await expect(page.getByTestId('menu-toggle-btn')).toBeVisible();
    await expect(page.getByTestId('calendar-advance-btn')).toBeVisible();
    await expect(page.getByRole('button', {name: 'Squad', exact: true})).toBeVisible();
    await noHorizontalOverflow();

    await page.getByRole('button', {name: 'Squad', exact: true}).click();
    await expect(page.locator('[data-testid^="pitch-card-"]').first()).toBeVisible();
    await noHorizontalOverflow();

    expect(errors).toEqual([]);
  });
}

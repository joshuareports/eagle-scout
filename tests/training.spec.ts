import {expect, test} from '@playwright/test';

// Software WebGL so the 3D training camp renders in headless Chromium.
test.use({
  viewport: {width: 900, height: 650},
  launchOptions: {
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  },
});

test('Mid-week Training opens the exact Training List for the real squad and runs 3D 1v1 sessions', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  // In-engine 3D frames can starve Playwright's rAF/timer-based actionability checks in
  // headless software rendering, so we poll from Node and dispatch HUD clicks directly.
  const waitForSelector = async (selector: string, timeout = 75_000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const found = await page
        .evaluate((s) => Boolean(document.querySelector(s)), selector)
        .catch(() => false);
      if (found) return;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    throw new Error(`Timed out waiting for ${selector}`);
  };
  const jsClick = async (selector: string) => {
    await waitForSelector(selector);
    await page.evaluate((s) => {
      (document.querySelector(s) as HTMLElement).click();
    }, selector);
  };

  const runSession = async (playerId: string, verifyPauseExtras = false) => {
    await page.getByTestId(`training-card-${playerId}`).click();
    await expect(page.getByTestId('training-send-btn')).toContainText(
      'Send Benjamin Fredrick to Training',
    );
    await page.getByTestId('training-send-btn').click();

    // Real 3D drill gameplay mounts with the training HUD.
    await waitForSelector('[data-testid="menu-button"]');
    expect(await page.locator('canvas').count()).toBeGreaterThan(0);

    if (verifyPauseExtras) {
      // The Now Playing ribbon from the main game stays visible on the training ground.
      await waitForSelector('[data-testid="now-playing-ribbon"]');
      // Starting gameplay must clear any focused HUD button, and a synthetic
      // click on a still-focused button must not open the menu mid-rally.
      await page.waitForFunction(() => document.activeElement?.tagName !== 'BUTTON');
      await page.evaluate(() => {
        const btn = document.querySelector<HTMLButtonElement>(
          '[data-testid="menu-button"]',
        )!;
        btn.focus();
        btn.click(); // simulates gamepad A / keyboard activating the focused button
      });
      await page.waitForTimeout(300);
      expect(await page.locator('[data-testid="training-conclude-btn"]').count()).toBe(0);

      // Opening pause via the menu button still works, and audio options are present.
      await page.evaluate(() => {
        const btn = document.querySelector<HTMLButtonElement>(
          '[data-testid="menu-button"]',
        )!;
        btn.blur();
        btn.click();
      });
      await waitForSelector('[data-testid="training-conclude-btn"]');
      await waitForSelector('[data-testid="training-music-btn"]');
      await waitForSelector('[data-testid="training-skip-song-btn"]');
      const initialAudio = await page.evaluate(() => {
        const a = document.querySelector('audio');
        return a ? {src: a.src, muted: a.muted} : null;
      });
      expect(initialAudio).not.toBeNull();

      await jsClick('[data-testid="training-music-btn"]');
      await page.waitForFunction(() => {
        const a = document.querySelector('audio');
        return Boolean(a && a.muted);
      });
      await expect(page.getByTestId('training-music-btn')).toContainText('Music Off');
      await jsClick('[data-testid="training-music-btn"]');
      await page.waitForFunction(() => {
        const a = document.querySelector('audio');
        return Boolean(a && !a.muted);
      });
      await expect(page.getByTestId('training-music-btn')).toContainText('Music On');

      await jsClick('[data-testid="training-skip-song-btn"]');
      await page.waitForFunction((previousSrc) => {
        const a = document.querySelector('audio');
        return Boolean(a && a.src !== previousSrc);
      }, initialAudio!.src);

      // Conclude directly from the open pause menu.
      await jsClick('[data-testid="training-conclude-btn"]');
    } else {
      await jsClick('[data-testid="menu-button"]');
      await jsClick('[data-testid="training-conclude-btn"]');
    }
    await waitForSelector('[data-testid="training-assessment"]');

    const assessmentText = (await page
      .getByTestId('training-assessment')
      .textContent())!.replace(/\s+/g, ' ');
    expect(assessmentText).toMatch(/OVR 73\s*(->|→)\s*73/);
    expect(assessmentText).toMatch(/Morale Boost:\s*\+6/);
    expect(assessmentText).toMatch(/Stamina:\s*\d+%/);

    await jsClick('[data-testid="training-back-to-list-btn"]');
    await waitForSelector('[data-testid="training-view"]');
  };

  const readAutosave = () =>
    page.evaluate(() => {
      const raw = window.localStorage.getItem(
        'eagle_scout_27_save_AUTOSAVE_NIGERIA',
      );
      return raw ? JSON.parse(raw).snapshot : null;
    });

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
  await expect(page.getByTestId('training-view').locator('h1')).toHaveText(
    'NIGERIA TRAINING LIST',
  );
  await expect(page.getByText('CHOOSE YOUR NATIONAL TEAM')).toHaveCount(0);
  await expect(page.getByText('Cavan Sullivan')).toHaveCount(0);
  await expect(page.getByText('Ethan Nwaneri')).toHaveCount(0);
  await expect(page.getByText('Victor Osimhen')).toBeVisible();
  await expect(page.getByTestId('training-count')).toHaveText('0');
  await expect(page.getByTestId('training-send-btn')).toBeDisabled();
  await expect(page.getByTestId('training-send-btn')).toContainText(
    'Send to Training',
  );

  // Exact filter tabs: All, GK, Defenders, Midfielders, Forwards.
  await expect(page.locator('[data-testid^="training-filter-"]')).toHaveText([
    'All',
    'GK',
    'Defenders',
    'Midfielders',
    'Forwards',
  ]);
  await page.getByTestId('training-filter-GK').click();
  const gkCards = page.locator('[data-testid^="training-card-"]');
  const gkCount = await gkCards.count();
  expect(gkCount).toBeGreaterThan(0);
  for (const text of await gkCards.allTextContents()) {
    expect(text).toContain('GK');
  }
  await page.getByTestId('training-filter-All').click();
  await expect(page.getByTestId('training-card-b_fredrick')).toContainText('73');

  // One 1v1 session: pause controls, focus guard, OVR assessment, fitness drop, morale +6.
  await runSession('b_fredrick', true);
  await expect(page.getByTestId('training-count')).toHaveText('1');
  await expect(page.getByTestId('training-in-training')).toContainText(
    'IN TRAINING (1)',
  );
  await expect(page.getByTestId('training-card-b_fredrick')).toContainText(
    /STAMINA ?6\d%/,
  );
  await expect(page.getByTestId('training-recall-b_fredrick')).toBeVisible();
  await expect(page.locator('[data-testid^="training-card-b_fredrick"]')).toHaveCount(1);

  // A completed player cannot start a second session until recalled.
  await page.getByTestId('training-card-b_fredrick').click();
  await expect(page.getByTestId('training-hint')).toContainText(
    'already completed training this week',
  );

  // Autosave persists the session (OVR 73, fitness 60%, morale 80 → 86).
  await page.waitForTimeout(1300);
  let snapshot = await readAutosave();
  let allPlayers = [
    ...snapshot.startingSquad,
    ...snapshot.benchSquad,
    ...snapshot.standbySquad,
  ];
  let fredrick = allPlayers.find((p: {id: string}) => p.id === 'b_fredrick');
  expect(fredrick.ovr).toBe(73);
  expect(fredrick.fitness).toBe(60);
  expect(fredrick.morale).toBe(86);
  expect(snapshot.weeklyTraining.sessions.b_fredrick).toMatchObject({
    ovr: 73,
    morale: 80,
    fitness: 100,
    ratingDelta: 0,
  });

  // Recall restores the player, OVR, fitness and morale.
  await page.getByTestId('training-recall-b_fredrick').click();
  await expect(page.getByTestId('training-count')).toHaveText('0');
  await expect(page.getByTestId('training-hint')).toContainText(
    'Benjamin Fredrick recalled',
  );
  await expect(page.getByTestId('training-in-training')).toContainText(
    'No players sent to training yet.',
  );
  await expect(page.getByTestId('training-card-b_fredrick')).toContainText('73');
  await expect(page.getByTestId('training-card-b_fredrick')).toContainText(
    /STAMINA ?100%/,
  );
  await page.waitForTimeout(1300);
  snapshot = await readAutosave();
  allPlayers = [
    ...snapshot.startingSquad,
    ...snapshot.benchSquad,
    ...snapshot.standbySquad,
  ];
  fredrick = allPlayers.find((p: {id: string}) => p.id === 'b_fredrick');
  expect(fredrick.ovr).toBe(73);
  expect(fredrick.fitness).toBe(100);
  expect(fredrick.morale).toBe(80);
  expect(snapshot.weeklyTraining.sessions.b_fredrick).toBeUndefined();

  // Re-run the session, then confirm it survives refresh via the autosave.
  await runSession('b_fredrick');
  await expect(page.getByTestId('training-count')).toHaveText('1');
  await page.waitForTimeout(1300);
  await page.reload();
  await page.getByTestId('start-game-btn').click();
  await page.getByTestId('resume-save-btn').click();
  await page.getByTestId('training-open-btn').click();
  await expect(page.getByTestId('training-view')).toBeVisible();
  await expect(page.getByTestId('training-count')).toHaveText('1');
  await expect(page.getByTestId('training-recall-b_fredrick')).toBeVisible();
  await expect(page.getByTestId('training-card-b_fredrick')).toContainText(
    /STAMINA ?6\d%/,
  );

  // Return button exits back to Central.
  await page.getByTestId('training-back-btn').click();
  await expect(page.getByTestId('training-view')).toHaveCount(0);
  await expect(page.getByTestId('training-open-btn')).toBeVisible();
  expect(errors).toEqual([]);
});

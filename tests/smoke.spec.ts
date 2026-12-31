import {expect, test} from '@playwright/test';

test.describe('Eagle Scout 27 onboarding smoke test', () => {
  test('splash → career menu → nation select → manager setup → first match', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/');

    // 1. Splash screen is full viewport with unclipped "27" and no click-through save.
    const splash = page.getByTestId('start-game-btn');
    await expect(splash).toBeVisible();
    const viewport = page.viewportSize()!;
    const num = page.locator('.es-splash-num');
    await expect(num).toBeVisible();
    const numBox = await num.boundingBox();
    expect(numBox).not.toBeNull();
    expect(numBox!.x).toBeGreaterThanOrEqual(-2);
    expect(numBox!.y).toBeGreaterThanOrEqual(-2);
    expect(numBox!.x + numBox!.width).toBeLessThanOrEqual(viewport.width + 2);
    expect(numBox!.y + numBox!.height).toBeLessThanOrEqual(viewport.height + 2);

    await splash.click();

    // 2. Career menu with no saved career yet.
    await expect(page.getByTestId('career-new-btn')).toBeVisible();
    await expect(page.getByTestId('career-continue-btn')).toBeDisabled();
    await expect(page.getByTestId('resume-save-card')).toHaveCount(0);

    // 3. New Career → Nation Select → Manager Setup.
    await page.getByTestId('career-new-btn').click();
    await expect(page.getByTestId('nation-select-cta')).toBeVisible();
    await page.getByTestId('nation-select-cta').click();

    await expect(page.getByTestId('manager-name-input')).toBeVisible();
    await page.getByTestId('manager-name-input').fill('Coach Smoke');
    await page.getByTestId('manager-confirm-btn').click();

    // 4. In-game Central dashboard.
    await expect(page.getByTestId('menu-toggle-btn')).toBeVisible();
    await expect(page.getByText('Campaign Calendar')).toBeVisible();
    await expect(page.getByRole('heading', {name: 'Coach Smoke'})).toBeVisible();

    // 5. Advance calendar until the first fixture is playable, clearing any inbox items.
    const advance = page.getByTestId('calendar-advance-btn');
    const quickSim = page.getByTestId('quick-sim-btn');
    for (let i = 0; i < 75; i++) {
      if ((await quickSim.count()) > 0 && (await quickSim.isEnabled())) break;
      const label = (await advance.textContent())?.trim() || '';
      if (label === 'Play Match') {
        await advance.click();
        await page.waitForTimeout(250);
        continue;
      }
      if (label === 'Stop') {
        await page.waitForTimeout(220);
        continue;
      }
      // Any blocking inbox thread is surfaced automatically by the calendar.
      await advance.click();
      await page.waitForTimeout(250);
    }

    // If an inbox thread blocks match simulation, resolve it.
    if ((await quickSim.count()) === 0 || !(await quickSim.isEnabled())) {
      await page.getByTestId('tab-office-btn').click();
      const addressButton = page.getByText(/Address \d+ open player email/i);
      if ((await addressButton.count()) > 0) {
        await addressButton.first().click();
      }
      await page.getByRole('button', {name: 'Central', exact: true}).click();
    }

    await expect(quickSim).toBeEnabled({timeout: 15_000});
    await quickSim.click();
    await expect(
      page.getByText(/Victory!|Hard-Fought Draw|Defeat to Quality Opponent/).first(),
    ).toBeVisible({timeout: 20_000});
    await page.getByRole('button', {name: /Apply Development Boosts/i}).click();
    await expect(page.getByTestId('calendar-advance-btn')).toBeVisible();

    // Autosave should have persisted the campaign by now.
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.localStorage.getItem('eagle_scout_27_save_AUTOSAVE_NIGERIA'),
        ),
        {timeout: 8_000},
      )
      .toContain('Coach Smoke');

    expect(errors).toEqual([]);
  });

  test('manual save survives refresh and resumes from the career menu', async ({page}) => {
    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Persistent');
    await page.getByTestId('manager-confirm-btn').click();
    await expect(page.getByTestId('menu-toggle-btn')).toBeVisible();

    // Save into manual slot 1.
    await page.getByTestId('menu-toggle-btn').click();
    await page.getByTestId('save-load-btn').click();
    await expect(page.getByTestId('save-load-modal')).toBeVisible();
    await page.getByTestId('save-SLOT_1').click();
    await expect(page.getByTestId('save-toast')).toContainText('SLOT 1');

    // Refresh → splash → career menu resume card → load.
    await page.reload();
    await page.getByTestId('start-game-btn').click();
    await expect(page.getByTestId('resume-save-card')).toBeVisible();
    await expect(page.getByTestId('resume-save-card')).toContainText('Coach Persistent');
    await page.getByTestId('resume-save-btn').click();
    await expect(page.getByRole('heading', {name: 'Coach Persistent'})).toBeVisible();
    await expect(page.getByTestId('menu-toggle-btn')).toBeVisible();
  });

  test('legacy age-only saves migrate to DOB and ages follow the game date', async ({page}) => {
    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Legacy');
    await page.getByTestId('manager-confirm-btn').click();
    await expect(page.getByTestId('menu-toggle-btn')).toBeVisible();

    // Write a manual save, then rewrite it into the legacy age-only format.
    await page.getByTestId('menu-toggle-btn').click();
    await page.getByTestId('save-load-btn').click();
    await expect(page.getByTestId('save-load-modal')).toBeVisible();
    await page.getByTestId('save-SLOT_1').click();
    await expect(page.getByTestId('save-toast')).toContainText('SLOT 1');

    const legacy = await page.evaluate(() => {
      const key = 'eagle_scout_27_save_SLOT_1';
      const save = JSON.parse(window.localStorage.getItem(key)!);
      const toLegacy = (record: Record<string, unknown>) => {
        const {dob: _dob, ...rest} = record;
        return {...rest, age: 27};
      };
      save.snapshot.currentDate = '2026-06-10';
      save.snapshot.startingSquad = save.snapshot.startingSquad.map(toLegacy);
      save.snapshot.benchSquad = save.snapshot.benchSquad.map(toLegacy);
      save.snapshot.standbySquad = save.snapshot.standbySquad.map(toLegacy);
      save.snapshot.prospects = save.snapshot.prospects.map(toLegacy);
      window.localStorage.setItem(key, JSON.stringify(save));
      const first = save.snapshot.startingSquad[0];
      return {hasDob: 'dob' in first, legacyAge: first.age};
    });
    expect(legacy).toEqual({hasDob: false, legacyAge: 27});

    await page.getByTestId('load-SLOT_1').click();
    await expect(page.getByTestId('save-load-modal')).toHaveCount(0);
    await page.getByRole('button', {name: 'Squad', exact: true}).click();
    await page.getByTestId('pitch-card-p_gk').click();
    const modal = page.getByTestId('player-bio-modal');
    await expect(modal).toBeVisible();
    const ageCell = modal
      .getByText('Age', {exact: true})
      .locator('xpath=following-sibling::div');
    // Stanley Nwabali was born 1996-06-10: he turns 30 on the saved game date.
    await expect(ageCell).toHaveText('30');
  });

  test('player bio shows abbreviated other positions', async ({page}) => {
    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Bio');
    await page.getByTestId('manager-confirm-btn').click();

    await page.getByRole('button', {name: 'Squad', exact: true}).click();
    await page.locator('[data-testid^="pitch-card-"]').first().click();

    const modal = page.getByTestId('player-bio-modal');
    await expect(modal).toBeVisible();
    const otherPositions = modal
      .getByText('Other Positions', {exact: true})
      .locator('xpath=following-sibling::div');
    const text = (await otherPositions.innerText()).trim();
    expect(text).toMatch(/^(None listed|[A-Z]{2,3}(?:, [A-Z]{2,3})*)$/);
  });

  test('Jeremiaha Maluze is scoutable with portrait, 68 OVR and 77 POT', async ({page}) => {
    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Maluze');
    await page.getByTestId('manager-confirm-btn').click();

    const scoutingTab = page.locator('button.game-tab').filter({hasText: 'Scouting'});
    await scoutingTab.click();

    const maluze = page
      .locator('div.rounded-2xl')
      .filter({hasText: /JEREMIAHA MALUZE/i})
      .first();
    await expect(maluze).toBeVisible();
    await expect(maluze).toContainText('CB');
    await expect(maluze).toContainText('Age 21');
    await expect(maluze).toContainText('Eintracht Frankfurt');

    const portrait = maluze.locator('img').first();
    await expect(portrait).toHaveAttribute('src', /avatar_maluze\.png/);
    await expect
      .poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);

    await maluze.getByRole('button', {name: /START SCOUTING/i}).click();
    const advance = page.getByTestId('calendar-advance-btn');
    for (let i = 0; i < 8; i++) {
      await page.getByRole('button', {name: 'Central', exact: true}).click();
      const label = (await advance.textContent())?.trim() || '';
      if (label === 'Stop') {
        await page.waitForTimeout(250);
      } else {
        await advance.click();
        await page.waitForTimeout(300);
      }
      await scoutingTab.click();
      const text = await maluze.innerText();
      if (text.includes('OVR 68') && text.includes('POT 77')) break;
    }
    await expect(maluze).toContainText('OVR 68');
    await expect(maluze).toContainText('POT 77');
  });

  test('Femi Azeez is in Nigeria ranks as a capped RW/LW with portrait', async ({page}) => {
    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Azeez');
    await page.getByTestId('manager-confirm-btn').click();

    await page.getByRole('button', {name: 'Squad', exact: true}).click();
    await page.getByRole('button', {name: /TEAM SQUAD/i}).first().click();
    await page.getByRole('button', {name: /^Reserves \(\d+\/\d+\)$/}).click();

    const azeez = page.locator('.fifa-card').filter({hasText: /FEMI AZEEZ/i}).first();
    await expect(azeez).toBeVisible();
    await expect(azeez).toContainText('RW');
    await expect(azeez).toContainText('75');
    await expect(azeez).toContainText('80');
    await expect(azeez).toContainText('Age 24');
    await expect(azeez).toContainText('1/3 Caps');

    const portrait = azeez.locator('img').first();
    await expect(portrait).toHaveAttribute('src', /avatar_femi_azeez\.png/);
    await expect
      .poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);

    await azeez.locator('button').first().click({button: 'right'});
    const modal = page.getByTestId('player-bio-modal');
    await expect(modal).toBeVisible();
    const otherPositions = modal
      .getByText('Other Positions', {exact: true})
      .locator('xpath=following-sibling::div');
    await expect(otherPositions).toHaveText('LW');
    await expect(modal).toContainText('Nigeria / England');
    await expect(modal).toContainText('Committed (Not Cap-Locked)');
    await expect(modal).toContainText('Mandatory Caps');
    await expect(modal).toContainText('1/3');
  });

  test('Ayodele Thomas is scoutable with portrait, 68 OVR and 84 POT', async ({page}) => {
    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Thomas');
    await page.getByTestId('manager-confirm-btn').click();

    const scoutingTab = page.locator('button.game-tab').filter({hasText: 'Scouting'});
    await scoutingTab.click();

    const thomas = page
      .locator('div.rounded-2xl')
      .filter({hasText: /AYODELE THOMAS/i})
      .first();
    await expect(thomas).toBeVisible();
    await expect(thomas).toContainText('LW');
    await expect(thomas).toContainText('Age 18');
    await expect(thomas).toContainText('NEC Nijmegen');
    await expect(thomas).toContainText('Dutch-Nigerian winger (also eligible for Croatia)');

    const portrait = thomas.locator('img').first();
    await expect(portrait).toHaveAttribute('src', /avatar_ayodele_thomas\.png/);
    await expect
      .poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);

    await thomas.getByRole('button', {name: /START SCOUTING/i}).click();
    const advance = page.getByTestId('calendar-advance-btn');
    for (let i = 0; i < 8; i++) {
      await page.getByRole('button', {name: 'Central', exact: true}).click();
      const label = (await advance.textContent())?.trim() || '';
      if (label === 'Stop') {
        await page.waitForTimeout(250);
      } else {
        await advance.click();
        await page.waitForTimeout(300);
      }
      await scoutingTab.click();
      const text = await thomas.innerText();
      if (text.includes('OVR 68') && text.includes('POT 84')) break;
    }
    await expect(thomas).toContainText('OVR 68');
    await expect(thomas).toContainText('POT 84');
  });

  test('Noah Adedeji-Sternberg is scoutable with portrait, 70 OVR and 84 POT', async ({page}) => {
    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Noah');
    await page.getByTestId('manager-confirm-btn').click();

    const scoutingTab = page.locator('button.game-tab').filter({hasText: 'Scouting'});
    await scoutingTab.click();

    const noah = page
      .locator('div.rounded-2xl')
      .filter({hasText: /NOAH ADEDEJI-STERNBERG/i})
      .first();
    await expect(noah).toBeVisible();
    await expect(noah).toContainText('LW');
    await expect(noah).toContainText('Age 20');
    await expect(noah).toContainText('KRC Genk');

    const portrait = noah.locator('img').first();
    await expect(portrait).toHaveAttribute('src', /avatar_adedeji_sternberg\.png/);
    await expect
      .poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);

    await noah.getByRole('button', {name: /START SCOUTING/i}).click();
    const advance = page.getByTestId('calendar-advance-btn');
    for (let i = 0; i < 8; i++) {
      await page.getByRole('button', {name: 'Central', exact: true}).click();
      const label = (await advance.textContent())?.trim() || '';
      if (label === 'Stop') {
        await page.waitForTimeout(250);
      } else {
        await advance.click();
        await page.waitForTimeout(300);
      }
      await scoutingTab.click();
      const text = await noah.innerText();
      if (text.includes('OVR 70') && text.includes('POT 84')) break;
    }
    await expect(noah).toContainText('OVR 70');
    await expect(noah).toContainText('POT 84');
    await expect(noah).toContainText('Tied to Belgium but not cap-locked');
  });

  test('Arthur Okonkwo is a cap-locked Nigeria bench keeper with portrait', async ({page}) => {
    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Okonkwo');
    await page.getByTestId('manager-confirm-btn').click();

    await page.getByRole('button', {name: 'Squad', exact: true}).click();
    await page.getByRole('button', {name: /TEAM SQUAD/i}).first().click();

    const okonkwo = page.locator('.fifa-card').filter({hasText: /ARTHUR OKONKWO/i}).first();
    await expect(okonkwo).toBeVisible();
    await expect(okonkwo).toContainText('GK');
    await expect(okonkwo).toContainText('70');
    await expect(okonkwo).toContainText('76');
    await expect(okonkwo).toContainText('BENCH');
    await expect(okonkwo).toContainText('Age 24');
    await expect(okonkwo).toContainText('Wrexham');
    await expect(okonkwo).not.toContainText('Caps');

    const portrait = okonkwo.locator('img').first();
    await expect(portrait).toHaveAttribute('src', /avatar_arthur_okonkwo\.png/);
    await expect
      .poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);

    await okonkwo.locator('button').first().click({button: 'right'});
    const modal = page.getByTestId('player-bio-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Committed (Cap-Locked)');
    await expect(modal).not.toContainText('Mandatory Caps');
    await expect(modal).toContainText('Nigeria / England');
  });

  test('Tobi Oluwayemi is a recruitable England-tied keeper in Nigeria scouting', async ({page}) => {
    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Tobi');
    await page.getByTestId('manager-confirm-btn').click();

    const scoutingTab = page.locator('button.game-tab').filter({hasText: 'Scouting'});
    await scoutingTab.click();

    const oluwayemi = page
      .locator('div.rounded-2xl')
      .filter({hasText: /TOBI OLUWAYEMI/i})
      .first();
    await expect(oluwayemi).toBeVisible();
    await expect(oluwayemi).toContainText('GK');
    await expect(oluwayemi).toContainText('Age 23');
    await expect(oluwayemi).toContainText('Motherwell');
    await expect(oluwayemi).toContainText('Unscouted');

    const portrait = oluwayemi.locator('img').first();
    await expect(portrait).toHaveAttribute('src', /avatar_tobi_oluwayemi\.png/);
    await expect
      .poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);

    await oluwayemi.getByRole('button', {name: /START SCOUTING/i}).click();
    const advance = page.getByTestId('calendar-advance-btn');
    for (let i = 0; i < 8; i++) {
      await page.getByRole('button', {name: 'Central', exact: true}).click();
      const label = (await advance.textContent())?.trim() || '';
      if (label === 'Stop') {
        await page.waitForTimeout(250);
      } else {
        await advance.click();
        await page.waitForTimeout(300);
      }
      await scoutingTab.click();
      const text = await oluwayemi.innerText();
      if (text.includes('OVR 63') && text.includes('POT 75')) break;
    }
    await expect(oluwayemi).toContainText('OVR 63');
    await expect(oluwayemi).toContainText('POT 75');
    await expect(oluwayemi).toContainText('Tied to England but not cap-locked');
  });

  test('Alessandro Marcandalli replaces Tomori in Nigeria scouting', async ({page}) => {
    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Marcandalli');
    await page.getByTestId('manager-confirm-btn').click();

    const scoutingTab = page.locator('button.game-tab').filter({hasText: 'Scouting'});
    await scoutingTab.click();

    await expect(page.getByText(/Fikayo Tomori/i)).toHaveCount(0);

    const marcandalli = page
      .locator('div.rounded-2xl')
      .filter({hasText: /ALESSANDRO MARCANDALLI/i})
      .first();
    await expect(marcandalli).toBeVisible();
    await expect(marcandalli).toContainText('CB');
    await expect(marcandalli).toContainText('Age 23');
    await expect(marcandalli).toContainText('Genoa');
    await expect(marcandalli).toContainText('Unscouted');

    const portrait = marcandalli.locator('img').first();
    await expect(portrait).toHaveAttribute('src', /avatar_marcandalli\.png/);
    await expect
      .poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);

    await marcandalli.getByRole('button', {name: /START SCOUTING/i}).click();
    const advance = page.getByTestId('calendar-advance-btn');
    for (let i = 0; i < 8; i++) {
      await page.getByRole('button', {name: 'Central', exact: true}).click();
      const label = (await advance.textContent())?.trim() || '';
      if (label === 'Stop') {
        await page.waitForTimeout(250);
      } else {
        await advance.click();
        await page.waitForTimeout(300);
      }
      await scoutingTab.click();
      const text = await marcandalli.innerText();
      if (text.includes('OVR 72') && text.includes('POT 79')) break;
    }
    await expect(marcandalli).toContainText('OVR 72');
    await expect(marcandalli).toContainText('POT 79');
    await expect(marcandalli).toContainText('Italian-Nigerian Serie A defender');
  });
});

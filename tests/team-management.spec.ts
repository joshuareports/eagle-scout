import {expect, test} from '@playwright/test';

const VIEWPORTS = [
  {name: '1366x768 laptop', width: 1366, height: 768},
  {name: '1920x1080 desktop', width: 1920, height: 1080},
];

for (const viewport of VIEWPORTS) {
  test(`Team Management pitch fits without overlap at ${viewport.name}`, async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({width: viewport.width, height: viewport.height});

    await page.goto('/');
    await page.getByTestId('start-game-btn').click();
    await page.getByTestId('career-new-btn').click();
    await page.getByTestId('nation-select-cta').click();
    await page.getByTestId('manager-name-input').fill('Coach Manage');
    await page.getByTestId('manager-confirm-btn').click();
    await page.getByRole('button', {name: 'Squad', exact: true}).click();
    await page.getByRole('button', {name: /TEAM SQUAD/i}).first().click();

    // Dedicated Team Management page: no global HUD or tab bar headers.
    await expect(page.locator('.game-hud')).toHaveCount(0);
    await expect(page.locator('.game-tabs')).toHaveCount(0);
    await expect(page.getByTestId('manage-pitch')).toBeVisible();

    const metrics = await page.evaluate(() => {
      const rect = (el: Element) => {
        const b = el.getBoundingClientRect();
        return {
          top: b.top, bottom: b.bottom, left: b.left, right: b.right,
          x: b.x, y: b.y, w: b.width, h: b.height,
          cx: b.x + b.width / 2, cy: b.y + b.height / 2,
        };
      };
      const all = [...document.querySelectorAll('*')];
      const pitch = document.querySelector('[data-testid="manage-pitch"]')!.firstElementChild!;
      const field = pitch.querySelector('.h-\\[590px\\]')!;
      const fr = rect(field);
      const scale = pitch.getBoundingClientRect().width / 900;
      const scroller = all.find((e) =>
        (e.className || '').toString().includes('overflow-y-auto overscroll-contain') &&
        (e.className || '').toString().includes('max-w-[1600px]'),
      ) as HTMLElement | undefined;
      const cards = [...document.querySelectorAll('[data-testid^="pitch-card-"]')].map((el) => ({
        id: el.getAttribute('data-testid')!,
        r: rect(el),
        contentBottom: el.querySelector('.relative.z-10') ? rect(el.querySelector('.relative.z-10')!) : rect(el),
        minFont: Math.min(...[...el.querySelectorAll('*')]
          .filter((x) => x.children.length === 0 && (x.textContent || '').trim())
          .map((x) => parseFloat(getComputedStyle(x).fontSize) * scale)),
      }));
      const markerLayer = all.find((e) =>
        (e.className || '').toString().includes('z-[12]') &&
        (e.className || '').toString().includes('absolute inset-0'),
      )!;
      const markers = [...markerLayer.querySelectorAll('div')]
        .filter((e) => e.children.length === 0)
        .map((el) => ({label: (el.textContent || '').trim(), r: rect(el)}));
      const linkLayer = all.find((e) =>
        (e.className || '').toString().includes('z-[6]') &&
        (e.className || '').toString().includes('absolute inset-0'),
      )!;
      const lines = [...linkLayer.querySelectorAll('line')]
        .filter((l) => l.getAttribute('stroke-width') === '0.72')
        .map((l) => ({
          x1: +l.getAttribute('x1')!, y1: +l.getAttribute('y1')!,
          x2: +l.getAttribute('x2')!, y2: +l.getAttribute('y2')!,
        }));

      const overlapArea = (a: ReturnType<typeof rect>, b: ReturnType<typeof rect>) =>
        Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
        Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

      let cardOverlaps = 0;
      let markerOverlaps = 0;
      const markerGaps: number[] = [];
      const markerToNextCardGaps: number[] = [];
      for (let i = 0; i < cards.length; i++) {
        for (let j = i + 1; j < cards.length; j++) {
          if (overlapArea(cards[i].r, cards[j].r) > 1) cardOverlaps++;
        }
        const marker = markers
          .filter((m) => Math.abs(m.r.cx - cards[i].r.cx) < 2 && m.r.top >= cards[i].r.bottom)
          .sort((a, b) => a.r.top - b.r.top)[0];
        if (marker) markerGaps.push(marker.r.top - cards[i].r.bottom);
      }
      for (const m of markers) {
        for (const c of cards) {
          if (overlapArea(m.r, c.r) > 1) markerOverlaps++;
        }
        const next = cards
          .filter((c) => c.r.top >= m.r.bottom && Math.abs(c.r.cx - m.r.cx) < 2)
          .sort((a, b) => a.r.top - b.r.top)[0];
        if (next) markerToNextCardGaps.push(next.r.top - m.r.bottom);
      }

      const dist = (p: {x: number; y: number}, m: {r: ReturnType<typeof rect>}) =>
        Math.hypot(m.r.cx - p.x, m.r.cy - p.y);
      const maxLinkEndpointError = Math.max(0, ...lines.flatMap((l) => {
        const p1 = {x: fr.left + l.x1 / 100 * fr.w, y: fr.top + l.y1 / 100 * fr.h};
        const p2 = {x: fr.left + l.x2 / 100 * fr.w, y: fr.top + l.y2 / 100 * fr.h};
        const near1 = markers.reduce((best, m) => dist(p1, m) < dist(p1, best) ? m : best, markers[0]);
        const near2 = markers.reduce((best, m) => dist(p2, m) < dist(p2, best) ? m : best, markers[0]);
        return [dist(p1, near1), dist(p2, near2)];
      }));

      const bottomBar = document.querySelector('[data-testid="manage-bottom-bar"]')!;
      const bottomText = [...bottomBar.querySelectorAll('div')]
        .filter((e) => e.children.length === 0 && /registered/.test(e.textContent || ''))[0];

      return {
        viewport: {w: window.innerWidth, h: window.innerHeight},
        pitchRect: rect(pitch),
        bottomBarRect: rect(bottomBar),
        bottomText: bottomText?.textContent?.trim() || '',
        bottomFont: bottomText ? parseFloat(getComputedStyle(bottomText).fontSize) * scale : 0,
        scrollH: scroller?.scrollHeight ?? 0,
        clientH: scroller?.clientHeight ?? 0,
        cards: cards.length,
        clippedCards: cards.filter((c) => c.contentBottom.bottom > c.r.bottom + 1).length,
        minCardFont: Math.min(...cards.map((c) => c.minFont)),
        cardOverlaps,
        markerOverlaps,
        minMarkerGap: Math.min(...markerGaps),
        minMarkerToNextCardGap: Math.min(...markerToNextCardGaps),
        links: lines.length,
        verticalLinks: lines.filter((l) => Math.abs(l.x1 - l.x2) < 0.01).length,
        maxLinkEndpointError,
      };
    });

    expect(errors).toEqual([]);
    expect(metrics.scrollH).toBeLessThanOrEqual(metrics.clientH);
    expect(metrics.pitchRect.bottom).toBeLessThanOrEqual(viewport.height + 1);
    expect(metrics.bottomBarRect.bottom).toBeLessThanOrEqual(viewport.height + 1);
    expect(metrics.cards).toBeGreaterThanOrEqual(11);
    expect(metrics.clippedCards).toBe(0);
    expect(metrics.minCardFont).toBeGreaterThanOrEqual(10);
    expect(metrics.bottomFont).toBeGreaterThanOrEqual(12);
    expect(metrics.cardOverlaps).toBe(0);
    expect(metrics.markerOverlaps).toBe(0);
    expect(metrics.minMarkerGap).toBeGreaterThanOrEqual(6);
    expect(metrics.minMarkerToNextCardGap).toBeGreaterThanOrEqual(6);
    expect(metrics.links).toBeGreaterThanOrEqual(10);
    expect(metrics.verticalLinks).toBeGreaterThanOrEqual(1);
    expect(metrics.maxLinkEndpointError).toBeLessThan(1.5);
    expect(metrics.bottomText).toContain('registered');
    expect(metrics.bottomText).not.toContain('4-3-3');
  });
}

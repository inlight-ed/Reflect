import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Screenshot tests (Phase 10, #33 5.2): a change that alters how a screen looks shows up in CI as a
 * failed comparison, so "no visual change" is checked by a machine, not by eye.
 *
 * Baselines are taken in CI, in the same browser and fonts that compare them: pixels from another
 * machine differ in font smoothing. The tests run only where CI or VISUAL=1 is set.
 *
 * A screen without a baseline writes one and passes with a note (Playwright itself would fail it).
 * CI uploads the folder as the "visual-snapshots" artifact and warns about new files; they are then
 * committed to e2e/visual.spec.ts-snapshots. To approve a planned change of a screen, delete its two
 * files and let CI write them again.
 */
test.skip(!process.env['CI'] && !process.env['VISUAL'], 'screenshots are compared in CI only (set VISUAL=1 to run here)');

type Demo = 'shop' | 'brand' | null;

const SCREENS: Array<{ name: string; path: string; demo: Demo }> = [
  { name: 'landing', path: '/', demo: null },
  { name: 'login', path: '/login', demo: null },
  { name: 'register', path: '/register', demo: null },
  { name: 'shop-overview', path: '/overview', demo: 'shop' },
  { name: 'shop-attention', path: '/attention', demo: 'shop' },
  { name: 'shop-advertising', path: '/advertising', demo: 'shop' },
  { name: 'shop-products', path: '/products', demo: 'shop' },
  { name: 'shop-external-media', path: '/external-media', demo: 'shop' },
  { name: 'shop-competitors', path: '/competitors', demo: 'shop' },
  { name: 'shop-content', path: '/content', demo: 'shop' },
  { name: 'shop-assistant', path: '/assistant', demo: 'shop' },
  { name: 'shop-report', path: '/report', demo: 'shop' },
  { name: 'shop-not-found', path: '/no-such-page', demo: 'shop' },
  { name: 'brand-overview', path: '/overview', demo: 'brand' },
  { name: 'brand-competitors', path: '/competitors', demo: 'brand' },
];

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
] as const;

// The demo data is pinned to this day (DEMO_SNAPSHOT_DATE in CI); the browser clock is pinned too, so
// "today", the greeting and relative dates on screen do not change from one day to the next.
const SNAPSHOT_TIME = new Date('2026-08-18T09:00:00Z');

async function open(page: Page, path: string, demo: Demo) {
  await page.clock.setFixedTime(SNAPSHOT_TIME);
  await page.goto('/');
  await page.evaluate((flag) => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    if (flag) window.sessionStorage.setItem('reflect-demo', flag === 'shop' ? '1' : 'brand');
  }, demo);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}

for (const viewport of VIEWPORTS) {
  test.describe(`screens on ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, reducedMotion: 'reduce' });

    for (const screen of SCREENS) {
      test(`${screen.name} looks as approved`, async ({ page }, testInfo) => {
        await open(page, screen.path, screen.demo);
        const file = `${screen.name}-${viewport.name}.png`;
        const baseline = testInfo.snapshotPath(file);
        if (!existsSync(baseline)) {
          // No approved picture yet: take it now, from this browser, and say so in the report.
          await page.waitForTimeout(500);
          mkdirSync(dirname(baseline), { recursive: true });
          await page.screenshot({ path: baseline, fullPage: true, animations: 'disabled', caret: 'hide' });
          testInfo.annotations.push({ type: 'baseline written', description: baseline });
          return;
        }
        await expect(page).toHaveScreenshot(file, {
          fullPage: true,
          animations: 'disabled',
          caret: 'hide',
          // Small anti-aliasing noise passes; a moved block, a new colour or a changed text does not.
          maxDiffPixelRatio: 0.002,
        });
      });
    }
  });
}

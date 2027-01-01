import { expect, test, type Page } from '@playwright/test';

// Dates and times below assume the API runs with DEMO_SNAPSHOT_DATE=2026-08-18,
// which pins the demo snapshot to its authored day (otherwise it follows today's date).
import { sourceMessageCatalog, sourceMessageKeys, type Locale } from '../src/lib/i18n';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type LocaleExpectation = {
  locale: 'ru' | 'kk' | 'en';
  languageText: string;
  advertisingHeading: string;
  /** The freshness label; the date part depends on the day the tests run, so only the label and the time are checked. */
  refreshedLabel: RegExp;
  refreshedTime: string;
  activityDate: string;
  ctr: string;
  currency: string;
  demoLabel: string;
  demoSource: string;
  signalLabel: string;
  errorTitle: string;
  errorBody: string;
  retryLabel: string;
  connectorStatus: string;
  connectorDetail: string;
};

const expectations: LocaleExpectation[] = [
  {
    locale: 'ru',
    languageText: 'Русский',
    advertisingHeading: 'Рекламные каналы',
    refreshedLabel: /обновлено/i,
    refreshedTime: '09:42',
    activityDate: '17 авг.',
    ctr: '4,57%',
    currency: '92,40 ₸',
    demoLabel: 'Демо · оценка',
    demoSource: 'Демо-данные',
    signalLabel: 'Сигнал ИИ',
    // A 503 is a failure on the server's side, and the state says so.
    errorTitle: 'Сервис временно недоступен',
    errorBody: 'Ошибка на стороне сервера. Повторите попытку чуть позже.',
    retryLabel: 'Повторить',
    connectorStatus: 'Не подключено',
    connectorDetail: 'Прямое подключение появится позже. Сейчас можно загрузить отчёт продаж из файла.',
  },
  {
    locale: 'kk',
    languageText: 'Қазақша',
    advertisingHeading: 'Жарнама арналары',
    refreshedLabel: /жаңартылды/i,
    refreshedTime: '09:42',
    activityDate: '17 там.',
    ctr: '4,57%',
    currency: '92,40 ₸',
    demoLabel: 'Демо · бағалау',
    demoSource: 'Демо деректер',
    signalLabel: 'AI сигналы',
    errorTitle: 'Сервис уақытша қолжетімсіз',
    errorBody: 'Сервер жағындағы қате. Сәл кейінірек қайталап көріңіз.',
    retryLabel: 'Қайталау',
    connectorStatus: 'Қосылмаған',
    connectorDetail: 'Тікелей қосылым кейінірек пайда болады. Қазір сату есебін файлдан жүктеуге болады.',
  },
  {
    locale: 'en',
    languageText: 'English',
    advertisingHeading: 'Advertising channels',
    refreshedLabel: /updated/i,
    refreshedTime: '09:42 AM',
    activityDate: 'Aug 17',
    ctr: '4.57%',
    currency: '₸92.40',
    demoLabel: 'Demo · estimate',
    demoSource: 'Demo data',
    signalLabel: 'AI signal',
    errorTitle: 'The service is temporarily unavailable',
    errorBody: 'Something went wrong on our side. Try again a little later.',
    retryLabel: 'Retry',
    connectorStatus: 'Not connected',
    connectorDetail: 'A direct connection is coming later. You can upload a sales report from a file now.',
  },
];

const channelIds = ['google', 'meta', 'tiktok', 'kaspi'];

test('keeps every API source message key translated in every supported locale', async ({ request }) => {
  const response = await request.get('/api/shift-market/integrations');
  expect(response.ok()).toBeTruthy();
  const integrations = await response.json();
  const statuses = [integrations.kaspi, integrations.redstat, ...integrations.media];

  for (const locale of ['ru', 'kk', 'en'] as Locale[]) {
    for (const key of sourceMessageKeys) {
      expect(sourceMessageCatalog[locale][key], `${locale} is missing ${key}`).toBeTruthy();
    }
  }

  for (const status of statuses) {
    expect(sourceMessageKeys, `API returned an unknown source message key: ${status.detail}`).toContain(status.detail);
  }
});

async function chooseLanguage(
  page: Page,
  locale: LocaleExpectation['locale'],
) {
  await page.getByTestId('select-language').selectOption(locale);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

// Guests land on the start page; the demo opens from there.
async function openDemo(page: Page) {
  await page.goto('/');
  await page.evaluate(() => { window.localStorage.removeItem('shift-market-locale'); window.sessionStorage.clear(); });
  await page.reload();
  await page.getByTestId('button-demo').click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByTestId('select-language')).toHaveValue('ru');
}

// The API limits requests per client address. Each test is a separate person, so each gets its own
// address; otherwise the whole suite, run from one machine, shares one person's limit and the tests
// near the end fail with "too many requests" depending on how fast the earlier ones ran.
let clientNumber = 0;

test.beforeEach(async ({ page }, testInfo) => {
  clientNumber += 1;
  await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': `10.${testInfo.workerIndex % 250}.${Math.floor(clientNumber / 250) % 250}.${(clientNumber % 250) + 1}` });
  if (testInfo.title.startsWith('seller:')) return;
  await openDemo(page);
});

test('keeps the selected interface language after navigation and reload', async ({ page }) => {
  await expect(page.getByTestId('link-nav-обзор')).toHaveText('Обзор');

  await chooseLanguage(page, 'kk');
  await expect(page.getByTestId('link-nav-обзор')).toHaveText('Шолу');
  await page.getByTestId('link-nav-реклама').click();
  await expect(page).toHaveURL(/\/advertising$/);
  await expect(page.getByRole('heading', { name: 'Жарнама арналары', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('select-language')).toHaveValue('kk');
  await expect(page.getByRole('heading', { name: 'Жарнама арналары', exact: true })).toBeVisible();

  await chooseLanguage(page, 'en');
  await expect(page.getByRole('heading', { name: 'Advertising channels', exact: true })).toBeVisible();
  await page.getByTestId('link-nav-обзор').click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole('heading', { name: 'What to do today', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('select-language')).toHaveValue('en');
  await expect(page.getByRole('heading', { name: 'What to do today', exact: true })).toBeVisible();

  await chooseLanguage(page, 'ru');
  await expect(page.getByTestId('link-nav-обзор')).toHaveText('Обзор');
});

for (const expected of expectations) {
  test(`formats advertising analytics and marks every channel as demo in ${expected.languageText}`, async ({ page }) => {
    await chooseLanguage(page, expected.locale);
    await page.getByTestId('link-nav-реклама').click();
    await expect(page).toHaveURL(/\/advertising$/);
    await expect(page.getByRole('heading', { name: expected.advertisingHeading, exact: true })).toBeVisible();

    await expect(page.getByTestId('page-refreshed-at')).toContainText(expected.refreshedLabel);
    await expect(page.getByTestId('page-refreshed-at')).toContainText(expected.refreshedTime);
    await expect(page.getByTestId('advertising-activity-google-1').locator('td').first()).toHaveText(expected.activityDate);

    const googleMetrics = page.getByTestId('card-ad-channel-google').locator('.channel-metrics');
    await expect(googleMetrics).toContainText('CTR');
    await expect(googleMetrics).toContainText(expected.ctr);
    await expect(googleMetrics).toContainText(expected.currency);

    for (const channelId of channelIds) {
      const card = page.getByTestId(`card-ad-channel-${channelId}`);
      await expect(card).toBeVisible();
      await expect(card).not.toContainText(expected.demoLabel); // demo is marked once, in the page head
      await expect(card).toContainText(expected.signalLabel);
    }
    await expect(page.getByTestId('status-data-source')).toHaveCount(1);
  });
}

for (const expected of expectations) {
  test(`keeps empty, failed, and connector states localized in ${expected.languageText}`, async ({ page }) => {
    const rawApiMessage = 'Upstream connector diagnostic that must not reach the seller';
    let responseMode: 'error' | 'empty' = 'error';

    await chooseLanguage(page, expected.locale);
    await page.route('**/api/shift-market/advertising', async (route) => {
      if (responseMode === 'error') {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: rawApiMessage }),
        });
        return;
      }

      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ source: 'DEMO DATA', channels: [], activities: [] }),
      });
    });

    await page.getByTestId('link-nav-реклама').click();
    const errorState = page.getByTestId('status-error');
    await expect(errorState).toContainText(expected.errorTitle);
    await expect(errorState).toContainText(expected.errorBody);
    await expect(errorState).toContainText(expected.retryLabel);
    await expect(errorState).toContainText(expected.demoSource);
    await expect(errorState).not.toContainText(rawApiMessage);

    responseMode = 'empty';
    await page.getByTestId('button-retry').click();
    await expect(page.getByTestId('empty-channels')).toBeVisible();
    await expect(page.getByTestId('status-data-source')).toContainText(expected.demoSource);
    await expect(page.getByTestId('advertising-demo-notice')).toHaveCount(0); // demo is marked once, in the page head

    await page.getByTestId('link-nav-settings').click();
    const kaspiConnector = page.getByTestId('row-integration-Kaspi Seller API');
    await expect(kaspiConnector).toContainText(expected.connectorStatus);
    await expect(kaspiConnector).toContainText(expected.connectorDetail);
  });
}
const assistantExpectations = [
  { locale: 'ru' as const, question: 'Какие SKU стоит масштабировать?', answer: 'Масштабировать стоит эти товары', insufficient: 'Недостаточно данных для уверенного вывода.' },
  { locale: 'kk' as const, question: 'Қай SKU-ларды ауқымдау керек?', answer: 'Мына тауарларды ауқымдау керек', insufficient: 'Сенімді қорытынды жасау үшін деректер жеткіліксіз.' },
  { locale: 'en' as const, question: 'Which SKUs should I scale?', answer: 'These products are worth scaling', insufficient: 'Not enough data for a confident conclusion.' },
];

for (const expected of assistantExpectations) {
  test(`answers from app data and admits missing data in ${expected.locale}`, async ({ page }) => {
    await chooseLanguage(page, expected.locale);
    await page.goto('/assistant');
    const suggestions = page.getByTestId('assistant-suggestion');
    await expect(suggestions.nth(1)).toHaveText(expected.question);
    await suggestions.nth(1).click();
    await expect(page.getByTestId('assistant-answer').first()).toContainText(expected.answer);
    await suggestions.nth(4).click();
    await expect(page.getByTestId('assistant-answer').nth(1)).toContainText(expected.insufficient);
  });
}

test('explains every dashboard confidence with its supporting signals', async ({ page }) => {
  const actions = page.locator('[data-testid^="card-action-"]');
  await expect(actions.first()).toBeVisible();
  const count = await actions.count();
  for (let index = 0; index < count; index += 1) {
    const toggle = actions.nth(index).getByTestId('reveal-action');
    await expect(toggle).toContainText('Подтверждают');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(actions.nth(index).locator('.confidence-basis li').first()).toBeVisible();
  }
});

test('guests without demo are sent to the start page', async ({ page }) => {
  await page.evaluate(() => window.sessionStorage.clear());
  await page.goto('/products');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('link-register')).toBeVisible();
});

test('F2-3: the report prints on A4 without the app around it', async ({ page }) => {
  await openDemo(page);
  await page.goto('/report');
  await expect(page.getByTestId('report-period')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.rf-appbar')).toBeHidden();
  await expect(page.locator('.rf-bottom-nav')).toBeHidden();
  await expect(page.getByTestId('demo-banner')).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Отчёт' })).toBeVisible();
  // Print colours come from the print tokens: dark text on white paper.
  const colours = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, text: getComputedStyle(document.querySelector('h1')!).color }));
  expect(colours).toEqual({ bg: 'rgb(255, 255, 255)', text: 'rgb(17, 18, 20)' });
});

test('a missing page is a calm empty state and names itself, not the Overview', async ({ page }) => {
  await openDemo(page);
  await page.goto('/no-such-page');
  await expect(page.getByTestId('empty-page')).toContainText('Страница не найдена');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.rf-crumb-page')).toHaveText('Страница не найдена');
  await expect(page).toHaveTitle(/Страница не найдена/);
});

/**
 * The orders fixture has fixed dates. Stock forecasts only look at recent sales, so the dates are
 * shifted to end yesterday; otherwise this test starts failing a few weeks after the fixture was made.
 */
function freshOrdersFixture(): string {
  const source = readFileSync(new URL('./fixtures/kaspi-orders.csv', import.meta.url), 'utf8');
  const stamp = /(\d{2})\.(\d{2})\.(\d{4})/g;
  const days = [...source.matchAll(stamp)].map((match) => Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])));
  const shift = Math.floor((Date.now() - 86_400_000 - Math.max(...days)) / 86_400_000) * 86_400_000;
  const two = (value: number) => String(value).padStart(2, '0');
  const shifted = source.replace(stamp, (_all, day, month, year) => {
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)) + shift);
    return `${two(date.getUTCDate())}.${two(date.getUTCMonth() + 1)}.${date.getUTCFullYear()}`;
  });
  const path = join(mkdtempSync(join(tmpdir(), 'reflect-e2e-')), 'kaspi-orders.csv');
  writeFileSync(path, shifted);
  return path;
}

test('seller: registers, imports a Kaspi export and marks a recommendation', async ({ page }) => {
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`e2e-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();

  await page.getByTestId('onboarding-upload').click();
  await page.getByTestId('input-data-file').setInputFiles([freshOrdersFixture(), new URL('./fixtures/products.csv', import.meta.url).pathname]);
  await expect(page.getByTestId('import-card')).toHaveCount(2);
  await expect(page.getByTestId('select-dataset').first()).toHaveValue('ORDERS');
  await expect(page.getByTestId('select-dataset').nth(1)).toHaveValue('PRODUCTS');
  await page.getByTestId('button-import-all').click();
  await expect(page.getByText(/Загружено строк/)).toHaveCount(2);

  await page.getByTestId('link-nav-обзор').click();
  await expect(page.getByTestId('revenue-chart')).toBeVisible();
  // The chart ends where the data ends and says so, instead of dropping to zero after the export.
  await expect(page.getByTestId('chart-data-as-of')).toContainText('данные по');
  await expect(page.getByTestId('forecast')).toContainText('Крем для рук');
  const firstAction = page.getByTestId('card-action-0');
  await expect(firstAction).toContainText('Дозаказать');
  await firstAction.getByTestId('verdict-worked').click();
  await expect(firstAction.getByTestId('verdict-worked')).toHaveAttribute('aria-pressed', 'true');
  // the confirmed answer is said inline, next to the buttons, politely.
  await expect(firstAction.getByTestId('verdict-status')).toHaveText('Ответ сохранён');
  await expect(firstAction.getByTestId('verdict-status')).toHaveAttribute('role', 'status');
  await expect(page.getByTestId('outcomes')).toContainText('Сработало');

  await page.getByTestId('period-7').click();
  await expect(page.getByTestId('period-7')).toHaveAttribute('aria-pressed', 'true');
});

test('import: a large ads file without SKUs adds up, and orders without a number warn first', async ({ page }) => {
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`e2e-ads-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  await page.goto('/data');

  // The ads are a day older than the order: the report ends where the orders end.
  const [orderDay, day] = [1, 2].map((ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10));
  const folder = mkdtempSync(join(tmpdir(), 'reflect-e2e-ads-'));
  const orders = join(folder, 'sales.csv');
  writeFileSync(orders, `Дата,Артикул,Количество,Сумма\n${orderDay},ADS-1,1,9000\n`);
  await page.getByTestId('input-data-file').setInputFiles(orders);
  await expect(page.getByTestId('import-no-order-code')).toContainText('Нет номера заказа в строках: 1');
  await page.getByTestId('button-import').click();
  await expect(page.getByText('Загружено строк: 1. Пропущено: 0.')).toBeVisible();

  // More rows than one request carries, all for the same day and channel.
  const ads = join(folder, 'ads.csv');
  writeFileSync(ads, `Дата,Канал,Расход\n${`${day},Kaspi,1\n`.repeat(6000)}`);
  for (let round = 1; round <= 2; round += 1) {
    await page.getByTestId('input-data-file').setInputFiles(ads);
    await page.getByTestId('button-import').click();
    await expect(page.getByText(/Загружено строк: 6\s?000\. Пропущено: 0\./)).toHaveCount(round);
  }

  await page.goto('/advertising');
  await expect(page.getByTestId('text-metric-0')).toHaveText(/^6\sтыс/);
  await expect(page.getByTestId('sku-ads-unattributed')).toContainText('Без привязки к товару');
  await expect(page.getByTestId('sku-ads-unattributed')).toContainText(/6\s000/);
  await expect(page.getByTestId('ads-unattributed-note')).toContainText('ROAS считается только по рекламе, привязанной к товарам');

  // Ads on a product without a cost price: no verdict, and the page says what to add.
  writeFileSync(ads, `Дата,Артикул,Канал,Расход\n${day},ADS-1,Kaspi,500\n`);
  await page.goto('/data');
  await page.getByTestId('input-data-file').setInputFiles(ads);
  await page.getByTestId('button-import').click();
  await expect(page.getByText('Загружено строк: 1. Пропущено: 0.')).toBeVisible();
  await page.goto('/advertising');
  await expect(page.getByText('Товаров без оценки: 1. Добавьте себестоимость на странице «Данные».')).toBeVisible();
  await expect(page.getByTestId('sku-ads')).toContainText('недостаточно данных');
  const hint = page.getByTestId('sku-ads').getByTestId('hint-info');
  await hint.scrollIntoViewIfNeeded(); // a scroll closes the hint
  await hint.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tooltip')).toContainText('1 ÷ маржа');
});

test('forgot password: same answer for any address, link from the sign-in form', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('link-forgot-password').click();
  await expect(page).toHaveURL(/forgot-password/);
  await page.getByTestId('input-reset-email').fill(`nobody-${Date.now()}@example.kz`);
  await page.getByTestId('button-reset-request').click();
  await expect(page.getByTestId('reset-sent')).toContainText('Проверьте почту');
  await page.goto('/reset-password?token=not-a-real-token-but-long-enough');
  await page.getByTestId('input-new-password').fill('new-password-123');
  await page.getByTestId('button-reset-submit').click();
  await expect(page.getByTestId('reset-error')).toContainText('Ссылка недействительна');
});

test('first screen: a Kaspi token loads orders and the plan without any file', async ({ page }) => {
  test.skip(!process.env.FAKE_KASPI, 'needs the fake Kaspi API (FAKE_KASPI=1, see e2e/fake-kaspi.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`token-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  await page.getByTestId('input-onboarding-kaspi_api').fill('wrong-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  await expect(page.getByTestId('onboarding-connect-kaspi_api').getByRole('alert')).toBeVisible();
  await page.getByTestId('input-onboarding-kaspi_api').fill('test-kaspi-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  // The first sync runs in the background; the overview appears when it is done.
  await expect(page.getByTestId('revenue-chart')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('chart-data-as-of')).toBeVisible();
});

test('overview: the period\'s figures come first, then actions with their kind, effect and confidence', async ({ page }) => {
  // Wait for the loaded overview: right after opening, the skeleton has no section titles yet.
  await expect(page.getByRole('heading', { name: 'Что сделать сегодня', exact: true })).toBeVisible();
  const order = await page.locator('#main-content h2.section-title').allTextContents();
  expect(order.indexOf('Пульс бизнеса')).toBeGreaterThanOrEqual(0);
  expect(order.indexOf('Пульс бизнеса')).toBeLessThan(order.indexOf('Что сделать сегодня'));
  const first = page.getByTestId('card-action-0');
  await expect(first.locator('.rf-badge')).toHaveText(/Исправить|Масштабировать|Оптимизировать|Защищать|Наблюдать|Дозаказать/);
  await expect(first.getByRole('meter')).toHaveAttribute('aria-valuenow', /\d+/);
  await expect(first.locator('.rf-action-impact')).toContainText('Ожидаемый эффект');
  // The demo's log covers a fixed window, and says so.
  await expect(page.locator('.rf-timeline-card .rf-card__meta')).toHaveText('последние 7 дней');
  // A store has its own orders above; the brand's partner report belongs to the brand demo.
  await expect(page.getByTestId('sales-dashboard')).toHaveCount(0);
});

test('overview: while loading, the page shows its own outline', async ({ page }) => {
  await page.route('**/api/shift-market/dashboard**', async (route) => { await new Promise((done) => setTimeout(done, 1500)); await route.continue(); });
  await page.goto('/overview');
  await expect(page.getByTestId('status-loading')).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId('status-loading').locator('.rf-skeleton-metric')).toHaveCount(4);
  await expect(page.getByTestId('card-action-0')).toBeVisible();
});

test('overview: no sideways scrolling on a phone, with demo data and for a new workspace', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/overview');
  await expect(page.getByTestId('card-action-0')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`phone-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

// ---- Common UI states: transitions between loading, error, retry and data ----

test('states: a failed overview says what failed, then loads again and shows the data after one retry request', async ({ page }) => {
  let failing = true;
  let requests = 0;
  await page.route('**/api/shift-market/dashboard**', async (route) => {
    requests += 1;
    if (failing) { await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"down"}' }); return; }
    await new Promise((done) => setTimeout(done, 600));
    await route.continue();
  });
  await page.goto('/overview');
  const error = page.getByTestId('status-error');
  await expect(error).toHaveAttribute('data-error-kind', 'server');
  await expect(error.getByRole('heading', { level: 1 })).toHaveText('Сервис временно недоступен');
  failing = false;
  const before = requests;
  const retry = page.getByTestId('button-retry');
  // Error → loading (the page's outline) → data; a quick second click lands on nothing.
  await retry.click();
  await retry.click({ timeout: 300 }).catch(() => undefined);
  await expect(page.getByTestId('status-loading')).toBeVisible();
  await expect(page.getByTestId('card-action-0')).toBeVisible();
  expect(requests - before).toBe(1);
  // Focus is not left on a button that disappeared.
  await expect(page.locator('#main-content')).toBeFocused();
});

test('states: a lost connection is not called a server error', async ({ page }) => {
  await page.route('**/api/shift-market/dashboard**', (route) => route.abort('internetdisconnected'));
  await page.goto('/overview');
  await expect(page.getByTestId('status-error')).toHaveAttribute('data-error-kind', 'network');
  await expect(page.getByTestId('status-error')).toContainText('Нет связи с сервером');
});

test('states: a filter that hides every product explains itself and can be reset', async ({ page }) => {
  await page.route('**/api/shift-market/products**', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.products = body.products.map((product: Record<string, unknown>) => ({ ...product, opportunity: 'SCALE' }));
    await route.fulfill({ response, json: body });
  });
  await page.goto('/products');
  await page.getByTestId('filter-products-fix').click();
  const empty = page.getByTestId('empty-filtered-products');
  await expect(empty).toContainText('Фильтр скрыл все товары');
  await empty.getByTestId('button-reset-filter').click();
  await expect(page.getByTestId('empty-filtered-products')).toHaveCount(0);
  await expect(page.getByTestId('filter-products-all')).toHaveAttribute('aria-pressed', 'true');
});

test('states with seller data: partial failure, a new period and a failed refresh keep what is on screen', async ({ page }) => {
  test.skip(!process.env.FAKE_KASPI, 'needs the fake Kaspi API (FAKE_KASPI=1, see e2e/fake-kaspi.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`states-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('input-onboarding-kaspi_api').fill('test-kaspi-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  await expect(page.getByTestId('revenue-chart')).toBeVisible({ timeout: 30_000 });

  // One block fails, the rest of the page keeps working.
  await page.route('**/api/feedback**', (route) => route.fulfill({ status: 500, body: '{}' }));
  await page.reload();
  await expect(page.getByTestId('outcomes-error')).toContainText('Результаты действий');
  await expect(page.getByTestId('revenue-chart')).toBeVisible();
  // The block keeps its retry button busy while it retries, so a second click sends nothing.
  let feedbackRequests = 0;
  await page.unroute('**/api/feedback**');
  await page.route('**/api/feedback**', async (route) => { feedbackRequests += 1; await new Promise((done) => setTimeout(done, 800)); await route.continue(); });
  const blockRetry = page.getByTestId('outcomes-error-retry');
  await blockRetry.click();
  await expect(blockRetry).toBeDisabled();
  await expect(blockRetry).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId('outcomes-error')).toHaveCount(0);
  expect(feedbackRequests).toBe(1);
  await page.unroute('**/api/feedback**');

  // Verdicts already on screen stay when their update fails, marked as older, with a retry.
  const verdict = { id: 'f1', actionKey: 'k1', actionType: 'RESTOCK', sku: 'X-1', object: 'Тестовый товар', verdict: 'TOO_EARLY', createdAt: new Date().toISOString(), beforePerDay: 1000, afterPerDay: null, changePct: null };
  await page.route('**/api/feedback**', (route) => route.fulfill({ json: [verdict] }));
  await page.reload();
  await expect(page.getByTestId('outcomes')).toContainText('Тестовый товар');
  await page.unroute('**/api/feedback**');
  await page.route('**/api/feedback**', (route) => route.fulfill({ status: 500, body: '{}' }));
  await page.getByTestId('button-refresh-workspace').click();
  await expect(page.getByTestId('outcomes-error')).toContainText('Показаны прежние данные');
  await expect(page.getByTestId('outcomes-error-retry')).toBeEnabled();
  await expect(page.getByTestId('outcomes')).toContainText('Тестовый товар');
  await page.unroute('**/api/feedback**');

  // A new period: the figures stay on screen, marked as updating, until the answer comes.
  await page.route('**/api/shift-market/dashboard**', async (route) => { await new Promise((done) => setTimeout(done, 1200)); await route.continue(); });
  await page.getByTestId('period-7').click();
  await expect(page.getByTestId('status-refreshing')).toHaveAttribute('data-active', 'true');
  await expect(page.getByTestId('revenue-chart')).toBeVisible();
  await expect(page.locator('main.rf-overview')).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId('status-refreshing')).not.toHaveAttribute('data-active', 'true');
  await page.unroute('**/api/shift-market/dashboard**');

  // The refresh fails: the earlier figures stay, with a warning and a retry, not an error page.
  await page.route('**/api/shift-market/dashboard**', (route) => route.fulfill({ status: 503, body: '{}' }));
  await page.getByTestId('period-90').click();
  await expect(page.getByTestId('overview-stale-error')).toContainText('Показаны прежние данные');
  await expect(page.getByTestId('revenue-chart')).toBeVisible();
  await expect(page.getByTestId('status-error')).toHaveCount(0);
  await page.unroute('**/api/shift-market/dashboard**');
  const stale = page.getByTestId('overview-stale-error');
  const staleRetry = page.getByTestId('overview-stale-error-retry');
  // A retry that fails again: the warning stays while it runs and says so (the only notice), then shows the error again.
  await page.route('**/api/shift-market/dashboard**', async (route) => { await new Promise((done) => setTimeout(done, 800)); await route.fulfill({ status: 503, body: '{}' }); });
  await staleRetry.click();
  await expect(stale).toContainText('Обновляем данные…');
  await expect(staleRetry).toBeDisabled();
  await expect(page.getByTestId('status-refreshing')).not.toHaveAttribute('data-active', 'true');
  await expect(page.getByTestId('revenue-chart')).toBeVisible();
  await expect(stale).toContainText('Ошибка на стороне сервера');
  await expect(staleRetry).toBeEnabled();
  await page.unroute('**/api/shift-market/dashboard**');
  // A retry that succeeds: the warning stays until the answer comes, then goes.
  await page.route('**/api/shift-market/dashboard**', async (route) => { await new Promise((done) => setTimeout(done, 800)); await route.continue(); });
  await staleRetry.click();
  await expect(stale).toContainText('Обновляем данные…');
  await expect(stale).toHaveCount(0);
  await expect(page.getByTestId('revenue-chart')).toBeVisible();
  await page.unroute('**/api/shift-market/dashboard**');

  // The data summary on screen stays when its update fails, marked as older.
  await page.goto('/data');
  await expect(page.locator('.grid-3 .metric-value')).toHaveCount(3);
  await page.route('**/api/data/status**', (route) => route.fulfill({ status: 500, body: '{}' }));
  await page.getByTestId('button-refresh-workspace').click();
  await expect(page.getByTestId('data-summary-error')).toContainText('Показаны прежние данные');
  await expect(page.locator('.grid-3 .metric-value')).toHaveCount(3);
  // With nothing loaded yet, it never shows a made-up 0 when its request fails.
  await page.goto('/data');
  await expect(page.getByTestId('data-summary-error')).toBeVisible();
  await expect(page.getByTestId('data-summary-error')).not.toContainText('Показаны прежние данные');
  await expect(page.locator('.grid-3 .metric-value')).toHaveCount(0);
  await page.unroute('**/api/data/status**');

  // The team list and the sync log on screen stay when their update fails, each marked as older.
  await page.goto('/settings');
  await expect(page.getByTestId('team-members')).toBeVisible();
  await expect(page.getByTestId('sync-runs')).toBeVisible();
  await page.route('**/api/workspace/members**', (route) => route.fulfill({ status: 500, body: '{}' }));
  await page.route('**/api/integrations/runs**', (route) => route.fulfill({ status: 500, body: '{}' }));
  await page.getByTestId('button-refresh-workspace').click();
  await expect(page.getByTestId('team-members-error')).toContainText('Показаны прежние данные');
  await expect(page.getByTestId('team-members')).toBeVisible();
  await expect(page.getByTestId('sync-log-error')).toContainText('Показаны прежние данные');
  await expect(page.getByTestId('sync-runs')).toBeVisible();
  await page.unroute('**/api/workspace/members**');
  await page.unroute('**/api/integrations/runs**');

  // Signed in, but the server no longer accepts the session: a way back in, not a dead end or a loop.
  await page.route('**/api/shift-market/dashboard**', (route) => route.fulfill({ status: 401, body: '{}' }));
  await page.goto('/overview');
  await expect(page.getByTestId('status-error')).toHaveAttribute('data-error-kind', 'auth');
  await page.getByTestId('button-signin-again').click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('input-email')).toBeVisible();
  await page.unroute('**/api/shift-market/dashboard**');
});

test('states: signing in while the data page is open keeps the page working', async ({ page }) => {
  const crashes: string[] = [];
  page.on('pageerror', (error) => crashes.push(error.message));
  // A guest in the demo (opened before each test) is asked to sign in here.
  await page.goto('/data');
  await expect(page.getByTestId('empty-data')).toBeVisible();
  // Signed in elsewhere (another tab); the same page picks up the new session on refresh.
  const registered = await page.request.post('/api/auth/register', { data: { email: `data-${Date.now()}@example.kz`, password: 'password-123' } });
  expect(registered.ok()).toBe(true);
  await page.getByTestId('button-refresh-workspace').click();
  await expect(page.getByTestId('dropzone')).toBeVisible();
  await expect(page.getByTestId('empty-data')).toHaveCount(0);
  await expect(page.getByTestId('status-error')).toHaveCount(0);
  expect(crashes).toEqual([]);
});

// A timestamp the server makes at the moment of the request is not a data update: none is shown for it.
const freshnessRoutes = ['/overview', '/attention', '/products', '/advertising', '/external-media'];

test('states: when the session cannot be checked, a signed-in person gets an error with retry, not the start page', async ({ page }) => {
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`e2e-outage-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();

  for (const path of ['/products', '/']) {
    await page.route('**/api/auth/me', (route) => route.fulfill({ status: 503, headers: { 'Retry-After': '5' }, json: { error: 'TEMPORARILY_UNAVAILABLE' } }));
    await page.goto(path);
    await expect(page.getByTestId('status-error')).toHaveAttribute('data-error-kind', 'server');
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    // A retry that fails again keeps the message on screen.
    await page.getByTestId('button-retry').click();
    await expect(page.getByTestId('button-retry')).toBeEnabled();
    await expect(page.getByTestId('status-error')).toBeVisible();
    await page.unroute('**/api/auth/me');
    await page.getByTestId('button-retry').click();
    await expect(page.getByTestId('workspace-switcher')).toBeVisible();
    await expect(page).toHaveURL(path === '/' ? /\/overview$/ : /\/products$/);
  }
});

test('freshness: an empty workspace shows no update time', async ({ page }) => {
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`fresh-empty-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  for (const route of freshnessRoutes) {
    await page.goto(route);
    await expect(page.locator('.page-head')).toBeVisible();
    await expect(page.getByTestId('page-refreshed-at'), route).toHaveCount(0);
  }
});

test('freshness: with seller data, ads and campaigns show no update time the API cannot vouch for', async ({ page }) => {
  test.skip(!process.env.FAKE_KASPI, 'needs the fake Kaspi API (FAKE_KASPI=1, see e2e/fake-kaspi.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`fresh-user-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('input-onboarding-kaspi_api').fill('test-kaspi-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  await expect(page.getByTestId('revenue-chart')).toBeVisible({ timeout: 30_000 });
  // The overview's time is the last import and its "data up to" the last order: both shown.
  await expect(page.getByTestId('page-refreshed-at')).toBeVisible();
  await expect(page.getByTestId('page-data-as-of')).toBeVisible();
  // A workspace's log is its latest imports and verdicts, not a fixed window: no "last 7 days".
  await expect(page.locator('.rf-timeline-card')).toBeVisible();
  await expect(page.locator('.rf-timeline-card .rf-card__meta')).toHaveCount(0);
  for (const route of ['/advertising', '/external-media']) {
    await page.goto(route);
    await expect(page.locator('.page-head')).toBeVisible();
    await expect(page.getByTestId('status-data-source'), route).toBeVisible();
    await expect(page.getByTestId('page-refreshed-at'), route).toHaveCount(0);
  }
});

test('brand demo: the overview answers a brand that sells through partners, not a store', async ({ page }) => {
  await page.evaluate(() => window.sessionStorage.setItem('reflect-demo', 'brand'));
  await page.goto('/overview');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Обзор бренда');
  await expect(page.getByTestId('demo-banner')).toContainText('Демо-бренд');
  // Partners, seller prices and media, each from its own page's data; no store figures.
  await expect(page.getByText('Динамика по дистрибьюторам')).toBeVisible();
  // The demo brand set an RRP of 6 990 ₸: four of the seven sellers are 5% or more under it.
  await expect(page.getByTestId('brand-prices').getByTestId('seller-prices-rrp')).toContainText('6');
  await expect(page.getByTestId('brand-prices').getByTestId('seller-prices-undercut')).toHaveText('4');
  // For a brand, the sellers of its cards are its network: the section is not called competitors.
  await expect(page.getByTestId('link-nav-конкуренты')).toHaveText('Продавцы на Kaspi');
  await expect(page.getByTestId('brand-media-incremental')).toBeVisible();
  await expect(page.getByText('Пульс бизнеса')).toHaveCount(0);
  await page.getByTestId('link-brand-sellers').click();
  await expect(page).toHaveURL(/\/competitors\?sku=11700213$/);
  // Leaving the demo and opening the store demo shows the store overview again.
  await page.getByRole('button', { name: 'Выйти из демо' }).click();
  await page.getByTestId('button-demo').click();
  await expect(page.getByText('Пульс бизнеса')).toBeVisible();
});

test('brand demo: the overview, external media and the report count the same partner orders', async ({ page }) => {
  const digits = (text: string | null) => Number((text ?? '').replace(/\D/g, ''));
  await page.evaluate(() => window.sessionStorage.setItem('reflect-demo', 'brand'));
  await page.goto('/overview');
  await expect(page.getByText('Заказы за последние 30 дн.')).toBeVisible();
  const orders = digits(await page.getByTestId('sales-summary-orders').textContent());
  const extra = digits(await page.getByTestId('brand-media-incremental').textContent());
  expect(orders).toBeGreaterThan(3000);
  expect(extra).toBeGreaterThan(0);

  await page.goto('/external-media');
  await expect(page.getByTestId('partner-impact-table')).toBeVisible();
  await expect(page.getByTestId('impact-partner-incremental')).toContainText(String(extra));
  await expect(page.getByTestId('impact-incremental')).toHaveCount(0); // never money for a brand without orders

  await page.goto('/report');
  expect(digits(await page.getByTestId('report-partners-total').locator('td').nth(1).textContent())).toBe(orders);
  await expect(page.getByTestId('report-partners-table').locator('tbody tr')).toHaveCount(5);
  await expect(page.getByTestId('report-media-table')).toContainText(String(extra));
  // A store's sales and ads are not the brand's.
  await expect(page.getByTestId('report-sales')).toHaveCount(0);
  await expect(page.getByTestId('report-ads')).toHaveCount(0);
});

test('brand demo: "Требует внимания" lists the card with undercutting sellers and links to its sellers', async ({ page }) => {
  await page.evaluate(() => window.sessionStorage.setItem('reflect-demo', 'brand'));
  await page.goto('/attention');
  await expect(page.getByTestId('brand-signals-high')).toContainText('Продавцов ниже РРЦ на 5% и больше: 4');
  await expect(page.getByTestId('attention-badge')).toHaveText('1');
  await page.getByTestId('brand-signal-11700213').getByRole('link').click();
  await expect(page).toHaveURL(/\/competitors\?sku=11700213$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Продавцы на Kaspi');
  await expect(page.getByTestId('seller-prices-undercut')).toHaveText('4');
  await expect(page.getByRole('columnheader', { name: 'К РРЦ' })).toBeVisible();
});

test('charts: every chart has a text summary and can be read as a table', async ({ page }) => {
  // The demo report ends with the browser's current month, so the clock is pinned.
  await page.clock.setFixedTime(new Date('2026-12-21T12:00:00+05:00'));
  await page.evaluate(() => window.sessionStorage.setItem('reflect-demo', 'brand'));
  await page.goto('/overview');
  const chart = page.getByTestId('brand-orders-chart');
  // The report keeps its own months, and the block names them (analytics-ui 2.6).
  await expect(page.getByTestId('sales-report-scope')).toContainText('Месяцы отчёта: май 2026');
  // The picture is an image with a name and a one-line summary built from the points.
  await expect(chart.getByRole('img', { name: 'Динамика заказов бренда' })).toBeVisible();
  await expect(chart.getByTestId('brand-orders-chart-summary')).toContainText('последнее значение 1');
  // The same points as a table, distributors included.
  await chart.getByTestId('brand-orders-chart-table-toggle').click();
  await expect(chart.getByTestId('brand-orders-chart-table-toggle')).toHaveAttribute('aria-expanded', 'true');
  const table = chart.getByRole('table', { name: 'Динамика заказов бренда' });
  await expect(table).toBeVisible();
  await expect(table.getByRole('columnheader', { name: 'Сеть 1' })).toBeVisible();
  await expect(table.locator('tbody tr')).toHaveCount(90);
  // Small multiples are named by their own summary.
  await expect(page.getByTestId('chart-distributor-сеть-1').locator('div[role="img"]')).toHaveAttribute('aria-label', /^Сеть 1, /);
});

test('competitors: the demo card shows who sells it and who pulls the price under the median', async ({ page }) => {
  await page.goto('/competitors');
  await expect(page.getByTestId('seller-prices')).toBeVisible();
  await expect(page.getByTestId('seller-prices-count')).toHaveText('7');
  await expect(page.getByTestId('seller-prices-undercut')).toHaveText('2');
  await expect(page.getByTestId('seller-prices')).toContainText('не с РРЦ');
  // Demo data is never presented as live: the page carries the demo badge.
  await expect(page.locator('main')).toContainText('Демо-данные');
});

test('competitors: the card in its market from RedStat, without growth claims across broken months', async ({ page }) => {
  test.skip(!process.env.FAKE_REDSTAT, 'needs the fake RedStat MCP server (FAKE_REDSTAT=1, see e2e/fake-redstat.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`market-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  const connect = await page.request.put('/api/integrations/REDSTAT_MCP', { data: { url: 'http://127.0.0.1:8098/mcp' } });
  expect(connect.status()).toBe(200);
  await page.goto('/competitors');
  await page.getByTestId('input-competitor-sku').fill('102277651');
  await page.getByTestId('button-analyze-competitors').click();
  await expect(page.getByTestId('market-product')).toContainText('EVO Laboratoires');
  await expect(page.getByTestId('market-change')).toContainText('42,7');
  await expect(page.getByTestId('market-segments').locator('tr.yours')).toContainText('Бюджетный');
  await expect(page.getByTestId('market-dynamics')).toBeVisible();
  await expect(page.getByTestId('market-brands')).toContainText('MIXIT');
  await page.getByTestId('market-note').click();
  await expect(page.getByTestId('market-product')).toContainText('неполный');
});

test('products: data gaps are listed by revenue and fixed in place from the product economics', async ({ page }) => {
  test.skip(!process.env.FAKE_KASPI, 'needs the fake Kaspi API (FAKE_KASPI=1, see e2e/fake-kaspi.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`profit-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('input-onboarding-kaspi_api').fill('test-kaspi-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  await expect(page.getByTestId('revenue-chart')).toBeVisible({ timeout: 30_000 });
  const imported = await page.request.post('/api/data/import', { data: { kind: 'PRODUCTS', products: [{ sku: 'FX-1', costPrice: 1800, commissionPct: 12, stock: 40 }] } });
  expect(imported.status()).toBe(200);

  await page.goto('/products');
  await expect(page.getByTestId('data-issue-SOLD_NOT_IN_CATALOG')).toContainText('2');
  await expect(page.getByTestId('data-issue-NO_LOGISTICS')).toBeVisible();
  await page.getByTestId('fix-NO_LOGISTICS-FX-1').click();
  await expect(page.getByTestId('product-economics')).toContainText('Крем для рук');
  await page.getByTestId('economics-logisticsCost').fill('500');
  await page.getByTestId('economics-save').click();
  // "Saved" is an inline status next to the button, not a toast.
  await expect(page.getByTestId('economics-status')).toHaveText('Сохранено, цифры пересчитаны.');
  await expect(page.getByTestId('economics-status')).toHaveAttribute('role', 'status');
  await expect(page.getByTestId('toast-region')).toBeEmpty();
  await expect(page.getByTestId('data-issue-NO_LOGISTICS')).toHaveCount(0);
  await expect(page.getByTestId('economics-net')).not.toContainText('не указано');
});

test('needs attention: thresholds crossed are listed, counted in the menu and lead to the product', async ({ page }) => {
  test.skip(!process.env.FAKE_KASPI, 'needs the fake Kaspi API (FAKE_KASPI=1, see e2e/fake-kaspi.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`attention-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('input-onboarding-kaspi_api').fill('test-kaspi-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  await expect(page.getByTestId('revenue-chart')).toBeVisible({ timeout: 30_000 });
  // One unit left of a product that sells every day, with a 14-day lead time.
  await page.request.post('/api/data/import', { data: { kind: 'PRODUCTS', products: [{ sku: 'FX-1', costPrice: 1800, commissionPct: 12, logisticsCost: 300, stock: 1, leadTimeDays: 14 }] } });
  await page.goto('/attention');
  await expect(page.getByTestId('attention-STOCK_BEFORE_DELIVERY:FX-1')).toBeVisible();
  await expect(page.getByTestId('attention-DATA_SOLD_NOT_IN_CATALOG')).toBeVisible();
  await expect(page.getByTestId('attention-badge')).toBeVisible();
  await page.getByTestId('attention-STOCK_BEFORE_DELIVERY:FX-1').getByRole('link').click();
  await expect(page).toHaveURL(/\/products\?sku=FX-1/);
  await expect(page.getByTestId('product-economics')).toContainText('Крем для рук');
});

test('needs attention: the demo shop shows its list without signing in', async ({ page }) => {
  await page.goto('/attention');
  await expect(page.getByTestId('attention-high')).toBeVisible();
});

// the row link to a problem shows the standard focus ring, not just a faint background.
test('keyboard: the "Needs attention" row link shows a visible focus ring', async ({ page }) => {
  await page.goto('/attention');
  const go = page.locator('.attention-go').first();
  await expect(go).toBeVisible();
  await go.focus();
  await expect(go).toBeFocused();
  const ring = await go.evaluate((element) => {
    const style = getComputedStyle(element);
    return { visible: element.matches(':focus-visible'), style: style.outlineStyle, width: style.outlineWidth };
  });
  expect(ring).toEqual({ visible: true, style: 'solid', width: '2px' });
});

// a campaign opens from a button with its name; the row itself is not a focus stop and has no aria-selected.
test('keyboard: external media opens a campaign from its name with Enter and Space, and a click on the row still works', async ({ page }) => {
  await page.goto('/external-media');
  const rows = page.locator('[data-testid^="row-campaign-"]');
  const buttons = page.locator('[data-testid^="button-campaign-"]');
  await expect(rows.first()).toBeVisible();
  expect(await buttons.count()).toBeGreaterThan(1);
  await expect(rows.first()).not.toHaveAttribute('tabindex', /.*/);
  await expect(rows.first()).not.toHaveAttribute('aria-selected', /.*/);
  // The first campaign is open on arrival.
  await expect(buttons.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'false');

  await buttons.nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(buttons.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await expect(rows.nth(1)).toHaveClass(/selected-row/);
  expect(await buttons.nth(1).evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid');

  // Tab moves from one campaign name to the next; Space opens it.
  await page.keyboard.press('Tab');
  if (await buttons.count() > 2) {
    await expect(buttons.nth(2)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(buttons.nth(2)).toHaveAttribute('aria-pressed', 'true');
  }

  // A pointer click anywhere on the row still opens it.
  await rows.nth(0).locator('td').nth(2).click();
  await expect(buttons.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.nth(0)).toHaveClass(/selected-row/);
});

test('media plans: the agency file is read as written, its arithmetic checked, and the fact gives delivery', async ({ page }) => {
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`media-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();

  await page.goto('/media-plans');
  await page.getByTestId('media-file').setInputFiles(new URL('./fixtures/media-plan.xlsx', import.meta.url).pathname);
  // The detailed sheet wins over the summary and over the rate card with more rows.
  await expect(page.getByTestId('media-preview')).toContainText('Детальный Медиаплан');
  await expect(page.getByTestId('media-preview')).toContainText('5');
  await page.getByTestId('media-client').fill("L'Oréal");
  await page.getByTestId('media-save').click();

  await page.getByTestId('media-plan-list').getByRole('link').first().click();
  // Light: rows add up to 3 050 000 ₸, the file's total says 3 850 000 ₸; the Kaspi package has no forecast.
  await expect(page.getByTestId('media-check-TOTAL_MISMATCH')).toBeVisible();
  await expect(page.getByTestId('media-check-MISSING_FORECAST')).toContainText('Kaspi');

  await page.getByRole('tab', { name: /МЕДИУМ/ }).click();
  await page.getByTestId('media-fact-impressions-3').fill('900 000');
  await page.getByTestId('media-fact-clicks-3').fill('7200');
  await page.getByTestId('media-fact-save-3').click();
  await expect(page.getByTestId('media-delivery-3')).toContainText('75');
  await expect(page.getByTestId('media-totals')).toContainText('75');
});

test('brand workspace: created from the switcher, it keeps its Kaspi cards on the server and shows brand signals', async ({ page }) => {
  const stamp = Date.now();
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`brand-owner-${stamp}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('workspace-switcher')).toContainText('Магазин');

  await page.getByTestId('workspace-switcher').click();
  await page.getByTestId('workspace-create-brand').click();
  await page.getByTestId('workspace-new-name').fill(`Бренд ${stamp}`);
  await page.getByTestId('workspace-create-submit').click();
  await expect(page.getByTestId('workspace-switcher')).toContainText('Бренд');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Обзор бренда');
  // No card yet: the page asks for one instead of showing demo prices.
  await expect(page.getByTestId('brand-card-empty')).toBeVisible();
  // No partner report yet: the page asks for the file and shows none of the demo's figures.
  await expect(page.getByTestId('empty-partner-report')).toContainText('Excel или CSV');
  await expect(page.getByTestId('brand-orders-chart')).toHaveCount(0);
  await expect(page.locator('.rf-timeline-card .rf-card__meta')).toHaveCount(0);
  await page.getByTestId('input-sales-report').setInputFiles({ name: 'broken.csv', mimeType: 'text/csv', buffer: Buffer.from('это не отчёт\n') });
  await expect(page.getByTestId('status-sales-report')).toHaveClass(/rf-status--error/);
  await page.getByTestId('input-sales-report').setInputFiles({ name: 'partners.csv', mimeType: 'text/csv', buffer: Buffer.from('период,дистрибьютор,заказы\n2026-07-01,Магнум,120\n2026-07-01,Сеть 1,80\n') });
  await expect(page.getByTestId('chart-distributor-magnum')).toBeVisible();
  await hold(page, 'button-clear-sales-report');
  await expect(page.getByTestId('status-sales-report')).toHaveText('Загруженный отчёт удалён.');
  await expect(page.getByTestId('empty-partner-report')).toBeVisible();
  await page.getByTestId('input-brand-card').fill('11700213');
  await page.getByTestId('button-brand-card').click();
  await expect(page.getByTestId('brand-card-11700213')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('input-brand-card').fill('22200001');
  await page.getByTestId('button-brand-card').click();
  await expect(page.getByTestId('brand-card-22200001')).toHaveAttribute('aria-pressed', 'true');
  // Stored on the server: a fresh browser storage still shows both cards.
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('brand-cards')).toContainText('11700213');
  await expect(page.getByTestId('brand-cards')).toContainText('22200001');

  // An RRP for the open card, then a price list that sets one card's RRP and adds another.
  await page.getByTestId('input-brand-rrp').fill('6990');
  await page.getByTestId('button-brand-rrp').click();
  await expect(page.getByTestId('button-brand-rrp-clear')).toBeVisible();
  await page.getByTestId('input-brand-price-list').setInputFiles({
    name: 'prices.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Прайс-лист\nНаименование;Код Kaspi;РРЦ\nRevitalift;11700213;7190\nElseve;33300001;3490\nбез кода;;100\n'),
  });
  await expect(page.getByTestId('brand-price-list-status')).toContainText('РРЦ обновлена: 1, новых карточек: 1, пропущено строк: 1.');
  await expect(page.getByTestId('brand-cards')).toContainText('Elseve');
  await page.getByTestId('brand-card-11700213').click();
  await expect(page.getByTestId('input-brand-rrp')).toHaveValue('7190');

  // Without RedStat, "Требует внимания" says what to connect instead of a store's stock.
  await page.goto('/attention');
  await expect(page.getByTestId('brand-signals-offline')).toBeVisible();
  await expect(page.getByTestId('attention-high')).toHaveCount(0);

  // The shop next to it keeps the store overview.
  await page.getByTestId('workspace-switcher').click();
  await page.getByTestId('workspace-option-shop').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Обзор');
});

/** Holds a destructive button until it fires (HoldButton). */
async function hold(page: Page, testId: string) {
  await page.getByTestId(testId).hover();
  await page.mouse.down();
  await page.waitForTimeout(1300);
  await page.mouse.up();
}

test('partner report: it belongs to its workspace, colleagues see it, another person in the same browser does not', async ({ page, browser }) => {
  test.slow();
  const stamp = Date.now();
  const signUp = async (name: string) => {
    await page.goto('/register');
    await page.getByTestId('input-email').fill(`${name}-${stamp}@example.kz`);
    await page.getByTestId('input-password').fill('password-123');
    await page.getByTestId('button-auth-submit').click();
    await expect(page.getByTestId('workspace-switcher')).toContainText('Магазин');
  };
  const createBrand = async (name: string) => {
    await page.getByTestId('workspace-switcher').click();
    await page.getByTestId('workspace-create-brand').click();
    await page.getByTestId('workspace-new-name').fill(name);
    await page.getByTestId('workspace-create-submit').click();
    await expect(page.getByTestId('workspace-name')).toHaveText(name);
    await page.goto('/overview');
  };
  const file = (partner: string) => ({ name: `${partner}.csv`, mimeType: 'text/csv', buffer: Buffer.from(`период,дистрибьютор,заказы\n2026-07-01,${partner},120\n2026-07-01,Сеть 1,80\nИтого,,200\n`) });

  // An upload in the demo stays in the tab: it survives a reload there and reaches no workspace.
  const sent: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/partner-report') && request.method() !== 'GET') sent.push(request.method()); });
  await page.evaluate(() => window.sessionStorage.setItem('reflect-demo', 'brand'));
  await page.goto('/overview');
  await page.getByTestId('input-sales-report').setInputFiles(file('Демосеть'));
  await expect(page.getByTestId('chart-distributor-демосеть')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('chart-distributor-демосеть')).toBeVisible();
  expect(sent).toEqual([]);

  await signUp('partner-a');
  // What an earlier version left in the browser is offered once and never imported by itself.
  await createBrand(`Клиент А ${stamp}`);
  await expect(page.getByTestId('empty-partner-report')).toBeVisible();
  const leaveOld = () => page.evaluate(() => window.localStorage.setItem('shift-market-sales-report-v2', JSON.stringify({ fileName: 'old.csv', uploadedAt: '2026-07-01T00:00:00.000Z', rowsProcessed: 1, series: [{ key: 's0', label: 'Старая сеть' }], points: [{ period: '2026-06-01', sortKey: 1, total: 5, s0: 5 }] })));
  await leaveOld();
  await page.reload();
  await expect(page.getByTestId('old-sales-report')).toContainText('«old.csv»');
  await expect(page.getByTestId('empty-partner-report')).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem('shift-market-sales-report-v2'))).toBeNull();
  await hold(page, 'button-old-report-discard');
  await expect(page.getByTestId('old-sales-report')).toHaveCount(0);
  await leaveOld();
  await page.reload();
  await page.getByTestId('button-old-report-save').click();
  await expect(page.getByTestId('brand-orders-chart')).toBeVisible();
  await expect(page.getByTestId('old-sales-report')).toHaveCount(0);

  // A new file replaces it as a whole.
  await page.getByTestId('input-sales-report').setInputFiles(file('Аптека А'));
  await expect(page.getByTestId('chart-distributor-аптека-а')).toBeVisible();
  await expect(page.getByTestId('chart-distributor-старая-сеть')).toHaveCount(0);
  await expect(page.getByTestId('status-sales-report')).toContainText('Строк без даты пропущено: 1.');
  await page.getByTestId('reveal-report').click();
  await expect(page.getByTestId('sales-dashboard')).toContainText('сохраняются в пространстве');
  expect(await page.evaluate(() => JSON.stringify({ ...window.localStorage, ...window.sessionStorage }))).not.toContain('Аптека А');

  // The other client's workspace has none of it.
  await createBrand(`Клиент Б ${stamp}`);
  await expect(page.getByTestId('empty-partner-report')).toBeVisible();
  await page.getByTestId('workspace-switcher').click();
  await page.getByRole('button', { name: `Клиент А ${stamp}` }).click();
  await expect(page.getByTestId('chart-distributor-аптека-а')).toBeVisible();

  // A colleague in another browser sees the same report.
  const token = await page.evaluate(async () => {
    const response = await fetch('/api/workspace/invites', { method: 'POST', headers: { 'content-type': 'application/json', 'x-workspace-id': window.sessionStorage.getItem('reflect-workspace')! }, body: JSON.stringify({ role: 'MEMBER' }) });
    return ((await response.json()) as { token: string }).token;
  });
  const colleague = await browser.newContext();
  const theirs = await colleague.newPage();
  await theirs.goto(`/invite/${token}`);
  await theirs.evaluate(async ([email, invite]) => {
    const post = (path: string, body?: object) => fetch(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
    await post('/auth/register', { email, password: 'password-123' });
    await post(`/invites/${invite}/accept`);
  }, [`partner-colleague-${stamp}@example.kz`, token] as const);
  await theirs.goto('/overview');
  await expect(theirs.getByTestId('chart-distributor-аптека-а')).toBeVisible();
  await colleague.close();

  // Signing out and in as someone else in the same browser shows nothing of it.
  await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
  await signUp('partner-b');
  await createBrand(`Чужой бренд ${stamp}`);
  await expect(page.getByTestId('empty-partner-report')).toBeVisible();
  await expect(page.getByText('Аптека А')).toHaveCount(0);
});

test('partner impact: a brand without its own orders sees what media gave in orders, from daily rows only', async ({ page }) => {
  test.slow();
  const stamp = Date.now();
  const day = (ago: number) => new Date(Date.now() + 5 * 3_600_000 - ago * 86_400_000).toISOString().slice(0, 10);
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`impact-${stamp}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('workspace-switcher').click();
  await page.getByTestId('workspace-create-brand').click();
  await page.getByTestId('workspace-new-name').fill(`Бренд ${stamp}`);
  await page.getByTestId('workspace-create-submit').click();
  await expect(page.getByTestId('empty-partner-report')).toContainText('заказы по дням');
  await page.evaluate(async ([startDate, endDate]) => {
    await fetch('/api/shift-market/external-media/campaigns', { method: 'POST', headers: { 'content-type': 'application/json', 'x-workspace-id': window.sessionStorage.getItem('reflect-workspace')! }, body: JSON.stringify({ name: 'Блогеры', channel: 'Instagram', startDate, endDate, budget: 500000, objective: 'Охват' }) });
  }, [day(20), day(11)] as const);
  await page.reload();
  const media = page.getByTestId('brand-media');
  await expect(media).toContainText('отчёта партнёров ещё нет');

  // Months cannot answer for a campaign inside them.
  const upload = async (lines: string[]) => {
    await page.getByTestId('input-sales-report').setInputFiles({ name: 'partners.csv', mimeType: 'text/csv', buffer: Buffer.from(['дата,дистрибьютор,заказы', ...lines].join('\n')) });
    await expect(page.getByTestId('status-sales-report')).toHaveClass(/rf-status--success/);
  };
  await upload([95, 64, 33, 2].map((ago) => `${day(ago)},Магнум,300`));
  await expect(media).toContainText('в отчёте партнёров заказы не по дням');

  // Days can. «Сеть 2» stops in the middle of the campaign: it is left out instead of reading as a fall.
  const days = Array.from({ length: 60 }, (_, index) => 60 - index);
  await upload([...days.map((ago) => `${day(ago)},Магнум,${ago <= 20 && ago >= 11 ? 15 : 10}`), ...days.filter((ago) => ago > 15).map((ago) => `${day(ago)},Сеть 2,10`)]);
  await expect(page.getByTestId('brand-media-incremental')).toHaveText(/^50/);
  await expect(media).toContainText('Дополнительные заказы');
  await expect(media).toContainText('оценка по отчёту партнёров');

  await page.goto('/external-media');
  await expect(page.getByTestId('partner-impact-table').locator('tbody tr')).toHaveCount(3);
  await expect(page.getByTestId('partner-impact-table')).toContainText('+50%');
  await expect(page.getByTestId('impact-partner-source')).toContainText('Партнёры: Magnum. Не посчитаны, потому что в отчёте есть не все их дни: Сеть 2.');
  await expect(page.getByTestId('partner-impact-table')).not.toContainText('₸');
  await expect(page.getByTestId('impact-partner-incremental')).not.toContainText('₸');

  await page.goto('/report');
  await expect(page.getByTestId('report-media-incremental')).toContainText('Дополнительные заказы');
  await expect(page.getByTestId('report-media-incremental')).toContainText('50');
  await expect(page.getByTestId('report-media-incremental')).not.toContainText('₸');
  await expect(page.getByTestId('report-media-partners')).toContainText('в заказах по отчёту партнёров, не в деньгах');
});

test('agency: one sign-in, an agency next to the shop, and a viewer invited by link who can only look', async ({ page, browser }) => {
  const stamp = Date.now();
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`agency-owner-${stamp}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('workspace-switcher')).toContainText('Магазин');

  // The agency is created from the switcher and opens straight away.
  await page.getByTestId('workspace-switcher').click();
  await page.getByTestId('workspace-create-agency').click();
  await page.getByTestId('workspace-new-name').fill(`Okori ${stamp}`);
  await page.getByTestId('workspace-create-submit').click();
  await expect(page.getByTestId('workspace-name')).toHaveText(`Okori ${stamp}`);
  await expect(page.getByTestId('workspace-switcher')).toContainText('Агентство');
  await page.getByTestId('media-file').setInputFiles(new URL('./fixtures/media-plan.xlsx', import.meta.url).pathname);
  await page.getByTestId('media-client').fill("L'Oréal");
  await page.getByTestId('media-save').click();
  await expect(page.getByTestId('media-plan-list')).toContainText("L'Oréal");

  // The shop does not see the agency's plans.
  await page.getByTestId('workspace-switcher').click();
  await page.getByTestId('workspace-option-shop').click();
  await page.goto('/media-plans');
  await expect(page.getByTestId('media-file')).toBeAttached();
  await expect(page.getByTestId('media-plan-list')).toHaveCount(0);
  await page.getByTestId('workspace-switcher').click();
  await page.getByTestId('workspace-option-agency').click();

  await page.goto('/settings');
  await page.getByTestId('invite-role').selectOption('VIEWER');
  await page.getByTestId('invite-create').click();
  const link = await page.getByTestId('invite-url').inputValue();
  expect(link).toMatch(/\/invite\//);
  // copying says so inline next to the button; the button keeps its own label.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByTestId('invite-copy').click();
  await expect(page.getByTestId('invite-copy-status')).toHaveText('Скопировано');
  await expect(page.getByTestId('invite-copy-status')).toHaveAttribute('role', 'status');
  await expect(page.getByTestId('invite-copy')).toHaveText('Скопировать');

  // A colleague opens the link, creates an account and comes back to accept it.
  const context = await browser.newContext();
  const guest = await context.newPage();
  await guest.goto(link);
  await expect(guest.getByTestId('invite-text')).toContainText(`Okori ${stamp}`);
  await guest.getByTestId('invite-register').click();
  await guest.getByTestId('input-email').fill(`agency-viewer-${stamp}@example.kz`);
  await guest.getByTestId('input-password').fill('password-123');
  await guest.getByTestId('button-auth-submit').click();
  await guest.getByTestId('invite-accept').click();
  await expect(guest.getByTestId('workspace-name')).toHaveText(`Okori ${stamp}`);
  await expect(guest.getByTestId('viewer-banner')).toBeVisible();
  // A viewer of the whole workspace is the agency's client: the report and nothing else.
  await expect(guest).toHaveURL(/\/report$/);
  await expect(guest.getByTestId('report-period')).toBeVisible();
  await expect(guest.getByTestId('link-nav-обзор')).toHaveCount(0);
  await expect(guest.getByTestId('report-share')).toHaveCount(0);
  // The client prints the report or saves it as PDF themselves.
  await expect(guest.getByTestId('report-print')).toBeVisible();
  await guest.goto('/media-plans');
  await expect(guest).toHaveURL(/\/report$/);
  // A shared link opens the report for the period it was sent for.
  await guest.goto('/report?period=90&compare=year');
  await expect(guest.getByTestId('report-period')).toContainText('90');

  await page.reload();
  await expect(page.getByTestId(`member-agency-viewer-${stamp}@example.kz`)).toContainText('Наблюдатель');
  await context.close();
});

test('seller: two tabs with two workspaces keep to their own; an import lands in the one its tab shows', async ({ page }) => {
  const stamp = Date.now();
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`tabs-${stamp}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  const first = `tabs-${stamp}`;
  await expect(page.getByTestId('workspace-name')).toHaveText(first);
  await page.goto('/data');
  await page.getByTestId('input-data-file').setInputFiles(new URL('./fixtures/products.csv', import.meta.url).pathname);
  await expect(page.getByTestId('import-card')).toHaveCount(1);

  // The second tab opens another workspace; the session now remembers that one.
  const other = await page.context().newPage();
  await other.goto('/overview');
  await other.getByTestId('workspace-switcher').click();
  await other.getByTestId('workspace-create-shop').click();
  await other.getByTestId('workspace-new-name').fill(`Второй ${stamp}`);
  await other.getByTestId('workspace-create-submit').click();
  await expect(other.getByTestId('workspace-name')).toHaveText(`Второй ${stamp}`);

  // The first tab still shows the first workspace, so its import goes there and it stays there.
  await page.getByTestId('button-import').click();
  await expect(page.getByText(/Загружено строк/)).toHaveCount(1);
  await expect(page.getByTestId('workspace-name')).toHaveText(first);
  const products = async (tab: Page) => {
    const answer = tab.waitForResponse((response) => response.url().endsWith('/api/data/status'));
    await tab.goto('/data');
    return ((await (await answer).json()) as { products: number }).products;
  };
  // Each tab also keeps its workspace over a reload.
  expect(await products(other)).toBe(0);
  await expect(other.getByTestId('workspace-name')).toHaveText(`Второй ${stamp}`);
  expect(await products(page)).toBeGreaterThan(0);
  await expect(page.getByTestId('workspace-name')).toHaveText(first);

  // Switching inside a tab still works and shows the other workspace's data.
  await page.getByTestId('workspace-switcher').click();
  await page.getByRole('button', { name: `Второй ${stamp}` }).click();
  await expect(page.getByTestId('workspace-name')).toHaveText(`Второй ${stamp}`);
  expect(await products(page)).toBe(0);
});

test('seller: a tab whose workspace was taken away moves to another one, and a new sign-in starts afresh', async ({ page, browser }) => {
  const stamp = Date.now();
  const signUp = async (tab: Page, tag: string) => {
    await tab.goto('/register');
    await tab.getByTestId('input-email').fill(`${tag}-${stamp}@example.kz`);
    await tab.getByTestId('input-password').fill('password-123');
    await tab.getByTestId('button-auth-submit').click();
    await expect(tab.getByTestId('workspace-name')).toHaveText(`${tag}-${stamp}`);
  };
  await signUp(page, 'lost-owner');
  const invite = (await (await page.request.post('/api/workspace/invites', { data: { role: 'MEMBER' } })).json()) as { token: string };
  const context = await browser.newContext();
  const guest = await context.newPage();
  await signUp(guest, 'lost-guest');
  await guest.goto(`/invite/${invite.token}`);
  await guest.getByTestId('invite-accept').click();
  await expect(guest.getByTestId('workspace-name')).toHaveText(`lost-owner-${stamp}`);
  await guest.goto('/data');
  await expect(guest.getByTestId('data-summary-loading')).toHaveCount(0);

  const members = (await (await page.request.get('/api/workspace/members')).json()) as Array<{ userId: string; email: string }>;
  const removed = members.find((member) => member.email.startsWith('lost-guest'))!;
  expect((await page.request.delete(`/api/workspace/members/${removed.userId}`)).status()).toBe(204);

  // The next request is refused; the tab says so once, opens the person's own workspace and goes on working.
  let refused = 0;
  guest.on('response', (response) => { if (response.status() === 409) refused += 1; });
  await guest.getByTestId('button-refresh-workspace').click();
  await expect(guest.getByTestId('workspace-name')).toHaveText(`lost-guest-${stamp}`);
  await expect(guest.getByTestId('toast-workspace-changed')).toBeVisible();
  await expect(guest.getByTestId('dropzone')).toBeVisible();
  await expect(guest.getByTestId('status-error')).toHaveCount(0);
  await expect(guest.getByTestId('data-summary-error')).toHaveCount(0);
  const settled = refused;
  expect(settled).toBeGreaterThan(0);
  await guest.getByTestId('button-refresh-workspace').click();
  await guest.reload();
  await expect(guest.getByTestId('workspace-name')).toHaveText(`lost-guest-${stamp}`);
  expect(refused, 'no further refused requests').toBe(settled);

  // Somebody else signs in in the same tab: nothing of the previous person's choice is left.
  await guest.getByTestId('button-sidebar-logout').click();
  await expect(guest).toHaveURL(/\/$/);
  await guest.goto('/login');
  await guest.getByTestId('input-email').fill(`lost-owner-${stamp}@example.kz`);
  await guest.getByTestId('input-password').fill('password-123');
  await guest.getByTestId('button-auth-submit').click();
  await expect(guest.getByTestId('workspace-name')).toHaveText(`lost-owner-${stamp}`);
  expect(refused, 'the new person is not refused').toBe(settled);
  await context.close();
});

test('agency: a brand representative invited to one client sees that client only', async ({ page, browser }) => {
  const stamp = Date.now();
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`limited-owner-${stamp}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('workspace-switcher').click();
  await page.getByTestId('workspace-create-agency').click();
  await page.getByTestId('workspace-new-name').fill(`Okori ${stamp}`);
  await page.getByTestId('workspace-create-submit').click();
  await expect(page.getByTestId('workspace-name')).toHaveText(`Okori ${stamp}`);

  // Two clients, one plan each.
  for (const client of ["L'Oréal", 'LG']) {
    await page.getByTestId('media-file').setInputFiles(new URL('./fixtures/media-plan.xlsx', import.meta.url).pathname);
    await page.getByTestId('media-client').fill(client);
    await page.getByTestId('media-save').click();
    await expect(page.getByTestId('media-plan-list')).toContainText(client);
  }

  // The link gives the guest L'Oréal only.
  await page.goto('/settings');
  await page.getByTestId('invite-role').selectOption('VIEWER');
  await page.getByTestId('invite-clients-some').check();
  await page.getByTestId("invite-clients-client-L'Oréal").check();
  await page.getByTestId('invite-create').click();
  const link = await page.getByTestId('invite-url').inputValue();

  const context = await browser.newContext();
  const guest = await context.newPage();
  await guest.goto(link);
  await guest.getByTestId('invite-register').click();
  await guest.getByTestId('input-email').fill(`limited-brand-${stamp}@example.kz`);
  await guest.getByTestId('input-password').fill('password-123');
  await guest.getByTestId('button-auth-submit').click();
  await guest.getByTestId('invite-accept').click();
  await expect(guest.getByTestId('workspace-name')).toHaveText(`Okori ${stamp}`);

  // Workspace-wide pages are closed: the guest lands in media plans, which show their client only.
  await guest.goto('/overview');
  await expect(guest).toHaveURL(/\/media-plans$/);
  await expect(guest.getByTestId('media-plan-list')).toContainText("L'Oréal");
  await expect(guest.getByTestId('media-plan-list')).not.toContainText('LG');
  await expect(guest.getByTestId('link-nav-обзор')).toHaveCount(0);
  // A viewer limited to a client keeps their media plans, read-only.
  await guest.getByTestId('media-plan-list').getByRole('link').first().click();
  await expect(guest.getByTestId('media-fact-readonly-0')).toBeVisible();
  await guest.goBack();

  // The owner sees what the guest was given, and can change it.
  await page.reload();
  const summary = page.getByTestId(`member-clients-limited-brand-${stamp}@example.kz-summary`);
  await expect(summary).toContainText('1 из 2');
  await page.getByTestId(`member-clients-limited-brand-${stamp}@example.kz-edit`).click();
  await page.getByTestId(`member-clients-limited-brand-${stamp}@example.kz-picker-all`).check();
  await page.getByTestId(`member-clients-limited-brand-${stamp}@example.kz-save`).click();
  await expect(summary).toContainText('Все клиенты');
  // A viewer of every client is a viewer of the whole workspace: the agency's client, who sees the report only.
  await guest.goto('/media-plans');
  await expect(guest).toHaveURL(/\/report$/);
  await context.close();
});

// ---- responsive layout and table visibility ----
// Phone, tablet, laptop and wide desktop. The page itself never scrolls sideways; a wide table
// scrolls inside its own wrapper, keeps the row name in view and, from tablet up, the decision too.
const layoutViewports = [{ width: 375, height: 812 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }, { width: 1440, height: 900 }];

async function checkLayout(page: Page, label: string, decisionFrom?: number) {
  const width = page.viewportSize()?.width ?? 0;
  const layout = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    return {
      pageOverflow: document.documentElement.scrollWidth - viewport,
      tables: [...document.querySelectorAll('.table-scroll')].map((wrap) => {
        const box = wrap.getBoundingClientRect();
        const first = wrap.querySelector('thead th')?.getBoundingClientRect();
        const decision = wrap.querySelector('thead .col-decision')?.getBoundingClientRect();
        const visible = (cell?: DOMRect) => (cell ? cell.left >= box.left - 1 && cell.right <= Math.min(box.right, viewport) + 1 : null);
        return { inside: box.right <= viewport + 1, firstVisible: visible(first), decisionVisible: visible(decision) };
      }),
    };
  });
  expect(layout.pageOverflow, `${label} at ${width}px: page scrolls sideways`).toBeLessThanOrEqual(0);
  expect(layout.tables.length, `${label}: tables found`).toBeGreaterThan(0);
  for (const table of layout.tables) {
    expect(table.inside, `${label} at ${width}px: table wrapper stays inside the page`).toBe(true);
    expect(table.firstVisible, `${label} at ${width}px: first column in view`).toBe(true);
    if (decisionFrom !== undefined && table.decisionVisible !== null && width >= decisionFrom) expect(table.decisionVisible, `${label} at ${width}px: decision column in view`).toBe(true);
  }
}

test('layout: external media, products and advertising fit every screen width with demo data', async ({ page }) => {
  const routes: Array<[string, string, string, number?]> = [
    ['/external-media', '[data-testid^="row-campaign-"]', 'external media'],
    ['/products', '[data-testid^="row-product-"]', 'products', 768],
    ['/advertising', '[data-testid="advertising-activity-feed"]', 'advertising'],
  ];
  for (const viewport of layoutViewports) {
    await page.setViewportSize(viewport);
    for (const [route, ready, label, decisionFrom] of routes) {
      await page.goto(route);
      await expect(page.locator(ready).first()).toBeVisible();
      await checkLayout(page, label, decisionFrom);
    }
  }
});

test('layout: a seller\'s products keep the period, the source and the update time in view at every width, and the decision from tablet up', async ({ page }) => {
  test.skip(!process.env.FAKE_KASPI, 'needs the fake Kaspi API (FAKE_KASPI=1, see e2e/fake-kaspi.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`layout-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('input-onboarding-kaspi_api').fill('test-kaspi-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  await expect(page.getByTestId('revenue-chart')).toBeVisible({ timeout: 30_000 });
  for (const viewport of layoutViewports) {
    await page.setViewportSize(viewport);
    await page.goto('/products');
    await expect(page.locator('[data-testid^="row-product-"]').first()).toBeVisible();
    // The page head: period (7/30/90 and the comparison), data source and update time, all within the screen.
    for (const testId of ['period-7', 'period-30', 'period-90', 'select-compare', 'status-data-source', 'page-refreshed-at']) {
      const element = page.getByTestId(testId);
      await expect(element, `${testId} at ${viewport.width}px`).toHaveCount(1);
      await expect(element, `${testId} at ${viewport.width}px`).toBeVisible();
      const box = await element.boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= viewport.width + 1, `${testId} at ${viewport.width}px: within the screen`).toBe(true);
    }
    await checkLayout(page, 'seller products', 768);
  }
});

// The scroll cue is a scroll-driven CSS animation of two custom properties on the wrapper:
// --rf-table-start (0 at the left edge, then 1) and --rf-table-end (1 until the right edge, then 0).
// Where the browser lacks scroll-driven animations only the geometry is checked.
async function tableScroll(page: Page, wrapper: string) {
  return page.evaluate((selector) => {
    const wrap = document.querySelector(selector) as HTMLElement;
    const box = wrap.getBoundingClientRect();
    const style = getComputedStyle(wrap);
    const rect = (cell: Element | null) => cell?.getBoundingClientRect();
    const first = rect(wrap.querySelector('thead th'));
    const decision = rect(wrap.querySelector('thead .col-decision'));
    const last = rect(wrap.querySelector('thead th:last-child'));
    return {
      scrollLeft: wrap.scrollLeft, maxScroll: wrap.scrollWidth - wrap.clientWidth,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      firstOffset: first ? Math.round(first.left - box.left) : null,
      decisionOffset: decision ? Math.round(box.right - decision.right) : null,
      lastVisible: last ? last.right <= box.right + 1 && last.left >= box.left - 1 : null,
      cue: CSS.supports('animation-timeline: scroll()') ? { start: Number(style.getPropertyValue('--rf-table-start')), end: Number(style.getPropertyValue('--rf-table-end')) } : null,
    };
  }, wrapper);
}

async function scrollTable(page: Page, wrapper: string, deltaX: number) {
  const before = (await tableScroll(page, wrapper)).scrollLeft;
  await page.locator(wrapper).hover();
  await page.mouse.wheel(deltaX, 0);
  await expect.poll(async () => (await tableScroll(page, wrapper)).scrollLeft).not.toBe(before);
}

test('layout: a wide table scrolls inside its wrapper with pinned columns and a cue at start, middle and end', async ({ page }) => {
  const cases: Array<{ route: string; ready: string; wrapper: string; width: number; pinned: 'first' | 'decision' | 'none' }> = [
    { route: '/products', ready: '[data-testid^="row-product-"]', wrapper: 'main .table-scroll', width: 768, pinned: 'decision' },
    { route: '/products', ready: '[data-testid^="row-product-"]', wrapper: 'main .table-scroll', width: 375, pinned: 'first' },
    { route: '/advertising', ready: '[data-testid="advertising-activity-feed"]', wrapper: '[data-testid="advertising-activity-feed"] .table-scroll', width: 768, pinned: 'none' },
  ];
  for (const { route, ready, wrapper, width, pinned } of cases) {
    const label = `${route} at ${width}px`;
    await page.setViewportSize({ width, height: 900 });
    await page.goto(route);
    await expect(page.locator(ready).first()).toBeVisible();

    // Start: the table is wider than its wrapper, the page is not.
    const start = await tableScroll(page, wrapper);
    expect(start.maxScroll, `${label}: table overflows its wrapper`).toBeGreaterThan(0);
    expect(start.scrollLeft, label).toBe(0);
    expect(start.pageOverflow, `${label}: page scrolls sideways`).toBeLessThanOrEqual(0);
    if (start.cue) await expect.poll(async () => (await tableScroll(page, wrapper)).cue, `${label}: cue at start`).toEqual({ start: 0, end: 1 });

    // Middle: scrolled by the wheel, the page still does not move, pinned columns stay where they were.
    // Half the overflow, so the middle is a middle whatever the font makes the table width.
    await scrollTable(page, wrapper, Math.max(1, Math.floor(start.maxScroll / 2)));
    const middle = await tableScroll(page, wrapper);
    expect(middle.scrollLeft, label).toBeLessThan(middle.maxScroll);
    expect(middle.pageOverflow, `${label}: page scrolls sideways`).toBeLessThanOrEqual(0);
    if (pinned === 'first') expect(middle.firstOffset, `${label}: first column pinned`).toBe(start.firstOffset);
    if (pinned === 'decision') expect(middle.decisionOffset, `${label}: decision column pinned`).toBe(start.decisionOffset);
    if (middle.cue) await expect.poll(async () => (await tableScroll(page, wrapper)).cue, `${label}: cue in the middle`).toEqual({ start: 1, end: 1 });

    // End: every column reachable, including the last one (decision / impact on orders).
    await scrollTable(page, wrapper, 5000);
    await expect.poll(async () => { const state = await tableScroll(page, wrapper); return state.maxScroll - state.scrollLeft; }, `${label}: scrolled to the end`).toBeLessThanOrEqual(1);
    const end = await tableScroll(page, wrapper);
    expect(end.lastVisible, `${label}: last column in view at the end`).toBe(true);
    expect(end.pageOverflow, `${label}: page scrolls sideways`).toBeLessThanOrEqual(0);
    if (pinned === 'first') expect(end.firstOffset, `${label}: first column pinned`).toBe(start.firstOffset);
    if (pinned === 'decision') expect(end.decisionOffset, `${label}: decision column pinned`).toBe(start.decisionOffset);
    if (end.cue) await expect.poll(async () => (await tableScroll(page, wrapper)).cue, `${label}: cue at the end`).toEqual({ start: 1, end: 0 });
  }
});

test('layout: advertising keeps the whole impact on orders readable at every width', async ({ page }) => {
  for (const viewport of layoutViewports) {
    await page.setViewportSize(viewport);
    await page.goto('/advertising');
    await expect(page.getByTestId('advertising-activity-feed')).toBeVisible();
    const impact = await page.evaluate(() => {
      const wrap = document.querySelector('[data-testid="advertising-activity-feed"] .table-wrap') as HTMLElement;
      const cells = [...wrap.querySelectorAll('tbody td:last-child')] as HTMLElement[];
      const header = wrap.querySelector('thead th:last-child') as HTMLElement;
      return {
        rows: cells.length,
        clipped: cells.filter((cell) => cell.scrollWidth > cell.clientWidth + 1).map((cell) => cell.textContent),
        columnEnd: header.offsetLeft + header.offsetWidth,
        scrollWidth: wrap.scrollWidth,
      };
    });
    expect(impact.rows, `${viewport.width}px`).toBeGreaterThan(0);
    // No value is cut off, and the column lies within the scrollable width, so it can be reached.
    expect(impact.clipped, `${viewport.width}px: clipped impact values`).toEqual([]);
    expect(impact.columnEnd, `${viewport.width}px: impact column inside the scrollable table`).toBeLessThanOrEqual(impact.scrollWidth + 1);
  }
});

// ---- truthful states and interaction fixes ----
// Every point within 11.5 px of a control's centre must land on the control itself (a 24 px circle, WCAG 2.5.8).
async function hitArea(page: Page, selector: string, { inline = true }: { inline?: boolean } = {}) {
  return page.evaluate(async ({ selector, inline }) => {
    const misses: string[] = [];
    let checked = 0;
    for (const control of document.querySelectorAll(selector)) {
      if (!control.getBoundingClientRect().width) continue;
      control.scrollIntoView({ block: 'center', inline: inline ? 'center' : 'nearest' });
      await new Promise((done) => requestAnimationFrame(() => done(null)));
      const box = control.getBoundingClientRect();
      // Inside a wide table that is not scrolled: only controls the wrapper actually shows can be hit.
      const wrapper = inline ? null : control.closest('.table-scroll')?.getBoundingClientRect();
      if (wrapper && (box.left - 12 < wrapper.left || box.right + 12 > wrapper.right)) continue;
      checked += 1;
      for (let step = 0; step < 8; step += 1) {
        const angle = (step * Math.PI) / 4;
        const hit = document.elementFromPoint(box.left + box.width / 2 + 11.5 * Math.cos(angle), box.top + box.height / 2 + 11.5 * Math.sin(angle));
        if (!hit || !(hit === control || control.contains(hit))) { misses.push(`${(control as HTMLElement).className} → ${hit?.className ?? 'nothing'}`); break; }
      }
    }
    return { checked, misses };
  }, { selector, inline });
}

// The effective target is the element's border box joined with its ::after, which these controls use to grow
// their hit area (getBoundingClientRect() leaves the pseudo-element out). An absolutely positioned ::after is
// placed against the element's padding box, so its box = padding box pushed out by the negative insets.
// The joined box must measure at least 24 × 24 px, and its centre, four corners and four edge midpoints
// (1 px inside the edge) must all land on the control itself: nothing clips it and nothing covers it.
async function effectiveHitArea(page: Page, selector: string, { inline = true }: { inline?: boolean } = {}) {
  return page.evaluate(async ({ selector, inline }) => {
    const problems: string[] = [];
    let checked = 0;
    for (const control of document.querySelectorAll(selector)) {
      if (!control.getBoundingClientRect().width) continue;
      control.scrollIntoView({ block: 'center', inline: inline ? 'center' : 'nearest' });
      await new Promise((done) => requestAnimationFrame(() => done(null)));
      const box = control.getBoundingClientRect();
      // Inside a wide table that is not scrolled: only controls the wrapper actually shows can be hit.
      const wrapper = inline ? null : control.closest('.table-scroll')?.getBoundingClientRect();
      if (wrapper && (box.left - 12 < wrapper.left || box.right + 12 > wrapper.right)) continue;
      checked += 1;
      const name = (control as HTMLElement).className.split(' ')[0];
      const own = getComputedStyle(control);
      const after = getComputedStyle(control, '::after');
      let area = { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
      if (after.content !== 'none' && after.position === 'absolute' && after.display !== 'none') {
        const px = (value: string) => parseFloat(value) || 0;
        const padding = { left: box.left + px(own.borderLeftWidth), top: box.top + px(own.borderTopWidth), right: box.right - px(own.borderRightWidth), bottom: box.bottom - px(own.borderBottomWidth) };
        const pseudo = { left: padding.left + px(after.left), top: padding.top + px(after.top), right: padding.right - px(after.right), bottom: padding.bottom - px(after.bottom) };
        area = { left: Math.min(area.left, pseudo.left), top: Math.min(area.top, pseudo.top), right: Math.max(area.right, pseudo.right), bottom: Math.max(area.bottom, pseudo.bottom) };
      }
      const width = area.right - area.left;
      const height = area.bottom - area.top;
      if (width < 24 || height < 24) { problems.push(`${name}: ${width.toFixed(1)} × ${height.toFixed(1)} px`); continue; }
      const xs = [area.left + 1, (area.left + area.right) / 2, area.right - 1];
      const ys = [area.top + 1, (area.top + area.bottom) / 2, area.bottom - 1];
      for (const x of xs) for (const y of ys) {
        const hit = document.elementFromPoint(x, y);
        if (!hit || !(hit === control || control.contains(hit))) { problems.push(`${name} at (${Math.round(x - area.left)}, ${Math.round(y - area.top)}) of ${width.toFixed(1)} × ${height.toFixed(1)} → ${hit ? `${hit.tagName.toLowerCase()}.${hit.className}` : 'nothing'}`); break; }
      }
    }
    return { checked, problems };
  }, { selector, inline });
}

test('hit areas: glossary hints and "more" toggles are at least 24 × 24 and still work from the keyboard', async ({ page }) => {
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['/overview', '/advertising', '/external-media']) {
      await page.goto(route);
      await expect(page.locator('.hint-trigger').first()).toBeVisible();
      for (const selector of ['.hint-trigger', '.reveal-toggle']) {
        const result = await effectiveHitArea(page, selector);
        expect(result.checked, `${route} ${selector} at ${width}px`).toBeGreaterThan(0);
        expect(result.problems, `${route} ${selector} at ${width}px`).toEqual([]);
      }
    }
    // Table headers, with the table at its start: the hints in columns the wrapper shows.
    await page.goto('/products');
    await expect(page.locator('[data-testid^="row-product-"]').first()).toBeVisible();
    const headers = await effectiveHitArea(page, 'main .table-scroll .hint-trigger', { inline: false });
    expect(headers.checked, `products table hints at ${width}px`).toBeGreaterThan(0);
    expect(headers.problems, `products table hints at ${width}px`).toEqual([]);
    // Matrix dots already had a 28 px area; where two products sit closer than that, the nearer dot wins.
    const dots = await hitArea(page, 'button.matrix-dot', { inline: false });
    expect(dots.checked).toBeGreaterThan(0);
    expect(dots.misses.filter((miss) => !miss.split('→')[1].includes('matrix-dot')), `matrix dots at ${width}px`).toEqual([]);
  }
  // Keyboard: the enlarged controls are still ordinary buttons.
  await page.goto('/overview');
  const toggle = page.getByTestId('reveal-action').first();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const hint = page.locator('.hint-trigger').first();
  await hint.focus();
  await expect(hint).toBeFocused();
});

test('seller: settings tell help from errors, give each card one main action, and keep small controls reachable', async ({ page }) => {
  test.skip(!process.env.FAKE_KASPI, 'needs the fake Kaspi API (FAKE_KASPI=1, see e2e/fake-kaspi.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`settings-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('input-onboarding-kaspi_api').fill('test-kaspi-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  await expect(page.getByTestId('revenue-chart')).toBeVisible({ timeout: 30_000 });

  // the first import has nothing to compare with yet, so every change is zero: no colour, no arrow.
  const changes = page.locator('[data-testid^="metric-change-"]');
  await expect(changes.first()).toBeVisible();
  for (const change of await changes.all()) {
    if ((await change.textContent())?.trim() !== '0%') continue;
    await expect(change).toHaveClass(/\bneutral\b/);
    await expect(change.locator('svg')).toHaveCount(0);
  }

  await page.goto('/settings');
  const colour = (testId: string) => page.getByTestId(testId).evaluate((element) => { const style = getComputedStyle(element); return { color: style.color, size: parseFloat(style.fontSize) }; });
  const danger = await page.evaluate(() => { const probe = document.createElement('span'); probe.style.color = 'var(--rf-color-danger-text)'; document.body.append(probe); const color = getComputedStyle(probe).color; probe.remove(); return color; });

  // the saved-key note is guidance, linked to its field, and does not look like an error.
  const helper = await colour('hint-secret-kaspi_api');
  expect(helper.color).not.toBe(danger);
  expect(helper.size).toBeGreaterThanOrEqual(11);
  await expect(page.getByTestId('input-secret-kaspi_api')).toHaveAttribute('aria-describedby', /secret-hint-KASPI_API/);
  await expect(page.getByTestId('input-secret-kaspi_api')).not.toHaveAttribute('aria-invalid', 'true');

  // An error is announced, coloured as an error and attached to the fields it is about.
  await page.getByTestId('button-save-custom_mcp').click();
  const error = page.getByTestId('error-connection-custom_mcp');
  await expect(error).toHaveAttribute('role', 'alert');
  expect((await colour('error-connection-custom_mcp')).color).toBe(danger);
  for (const input of ['input-url-custom_mcp', 'input-secret-custom_mcp']) {
    await expect(page.getByTestId(input)).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId(input)).toHaveAttribute('aria-describedby', /connection-error-CUSTOM_MCP/);
  }
  // The other cards stay as they were.
  await expect(page.getByTestId('input-secret-kaspi_api')).not.toHaveAttribute('aria-invalid', 'true');

  // one primary action per card; disconnecting is destructive, never a plain secondary.
  const isPrimary = async (testId: string) => !/\b(secondary|danger)\b/.test((await page.getByTestId(testId).getAttribute('class')) ?? '');
  expect(await isPrimary('button-sync-kaspi_api'), 'connected: update data is the main action').toBe(true);
  expect(await isPrimary('button-save-kaspi_api'), 'connected: a new key is secondary').toBe(false);
  await expect(page.getByTestId('button-remove-kaspi_api')).toHaveClass(/\bdanger\b/);
  for (const kind of ['moysklad', 'redstat_mcp', 'custom_mcp']) expect(await isPrimary(`button-save-${kind}`), `${kind}: connecting is the main action`).toBe(true);
  for (const card of await page.locator('[data-testid^="connection-"]').all()) {
    const primaries = await card.locator('button.rf-button').evaluateAll((buttons) => buttons.filter((button) => !/\b(secondary|danger)\b/.test(button.className)).length);
    expect(primaries, `${await card.getAttribute('data-testid')}: primary actions`).toBe(1);
  }
  await expect(page.getByTestId('button-logout-all')).toHaveClass(/\bdanger\b/);

  // the product name in the decision table is a full-size target too.
  await page.goto('/products');
  await expect(page.locator('.row-link').first()).toBeVisible();
  const links = await effectiveHitArea(page, '.row-link', { inline: false });
  expect(links.checked).toBeGreaterThan(0);
  expect(links.problems).toEqual([]);
});

// ---- semantic colour ----
// Resolves a design token to the colour the browser paints, so tests compare colours, not class names.
async function tokenColour(page: Page, token: string) {
  return page.evaluate((name) => { const probe = document.createElement('span'); probe.style.color = `var(${name})`; document.body.append(probe); const colour = getComputedStyle(probe).color; probe.remove(); return colour; }, token);
}

test('colour: demo is a warning, distinct from the accent, and never painted as success', async ({ page }) => {
  await page.goto('/overview');
  const [warning, accent, success] = await Promise.all(['--rf-color-warning-text', '--rf-color-accent-text', '--rf-color-success'].map((token) => tokenColour(page, token)));
  expect(warning, 'warning has its own colour').not.toBe(accent);
  const banner = page.getByTestId('demo-banner');
  await expect(banner).toHaveCSS('color', warning);
  const badge = page.getByTestId('status-data-source').first();
  await expect(badge).toHaveClass(/rf-badge--warning/);
  await expect(badge).toHaveCSS('color', warning);
  await expect(page.locator('.rf-source-mini strong')).not.toHaveCSS('color', success);
});

test('colour: a seller\'s own source and a connected integration are neutral, not success', async ({ page }) => {
  test.skip(!process.env.FAKE_KASPI, 'needs the fake Kaspi API (FAKE_KASPI=1, see e2e/fake-kaspi.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`colour-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('input-onboarding-kaspi_api').fill('test-kaspi-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  await expect(page.getByTestId('revenue-chart')).toBeVisible({ timeout: 30_000 });
  const [success, neutral, text] = await Promise.all(['--rf-color-success', '--rf-color-neutral', '--rf-color-text'].map((token) => tokenColour(page, token)));
  const badge = page.getByTestId('status-data-source').first();
  await expect(badge).toHaveClass(/rf-badge--neutral/);
  await expect(badge).toHaveCSS('color', neutral);
  await page.goto('/settings');
  const status = page.getByTestId('connection-kaspi_api').locator('.connection-status');
  await expect(status).toContainText(/Подключено|Қосылған|Connected/);
  await expect(status).toHaveCSS('color', text);
  await expect(status).not.toHaveCSS('color', success);
});

// the comparison and language pickers are the shared Select. Same values, same storage, a proper name.
test('shared Select: comparison is named, works from the keyboard, persists and is the same on every screen', async ({ page }) => {
  test.skip(!process.env.FAKE_KASPI, 'needs the fake Kaspi API (FAKE_KASPI=1, see e2e/fake-kaspi.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`compare-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('input-onboarding-kaspi_api').fill('test-kaspi-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  await expect(page.getByTestId('revenue-chart')).toBeVisible({ timeout: 30_000 });

  const compare = page.getByRole('combobox', { name: 'Сравнение' });
  await expect(compare).toHaveValue('previous');
  await expect(compare.locator('option')).toHaveText(['к прошлому периоду', 'к прошлому году']);
  await compare.focus();
  await expect(compare).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(compare).toHaveValue('year');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('reflect-period') ?? '{}').compare)).toBe('year');

  await page.reload();
  await expect(page.getByTestId('select-compare')).toHaveValue('year');
  for (const route of ['/products', '/attention', '/advertising']) {
    await page.goto(route);
    await expect(page.getByTestId('select-compare'), route).toHaveValue('year');
  }

  // The language picker in the sidebar keeps its visible label; on a phone the top bar one is named for screen readers.
  await expect(page.getByRole('combobox', { name: 'Язык' })).toHaveValue('ru');
  await page.setViewportSize({ width: 375, height: 812 });
  const mobile = page.getByRole('combobox', { name: 'Язык интерфейса' });
  await expect(mobile).toBeVisible();
  await mobile.selectOption('kk');
  await expect(page.getByRole('combobox', { name: 'Салыстыру' })).toHaveValue('year');
  await page.reload();
  await expect(page.getByTestId('select-language-mobile')).toHaveValue('kk');
});

// Destructive actions are confirmed by holding the button. A short press does nothing, but says to hold:
// on a phone there is no tooltip to explain it.
test('hold to confirm: a short press shows "Hold" and does nothing', async ({ page }) => {
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`hold-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  await page.goto('/settings');
  const button = page.getByTestId('button-logout-all');
  const name = button.getByText('Выйти на всех устройствах', { exact: true });
  const hint = button.getByText('Удерживайте', { exact: true });
  const width = (await button.boundingBox())!.width;
  await button.click();
  await expect(hint).toBeVisible();
  await expect(name).toBeHidden();
  expect((await button.boundingBox())!.width).toBe(width);
  await expect(name).toBeVisible({ timeout: 5_000 });
  await expect(hint).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('button-logout-all')).toBeVisible();

  // A real hold confirms, wherever on the button it starts: the button does not shrink under the pointer.
  const box = (await page.getByTestId('button-logout-all').boundingBox())!;
  await page.mouse.move(box.x + box.width - 6, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1_600);
  await page.mouse.up();
  await expect(page).not.toHaveURL(/\/settings$/);
});

// the product picked on Content lives in the address (?sku=…), so a reload, a link and Back/Forward
// show the same product, and other query parameters are kept.
test('content: the picked product is kept in the address', async ({ page }) => {
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`content-url-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('onboarding-upload').click();
  await page.getByTestId('input-data-file').setInputFiles([freshOrdersFixture(), new URL('./fixtures/products.csv', import.meta.url).pathname]);
  await expect(page.getByTestId('import-card')).toHaveCount(2);
  await page.getByTestId('button-import-all').click();
  await expect(page.getByText(/Загружено строк/)).toHaveCount(2);

  let analysisRequests = 0;
  page.on('request', (request) => { if (request.url().includes('/api/content/analysis')) analysisRequests += 1; });
  const select = page.getByTestId('select-card-sku');
  const skuInUrl = () => new URL(page.url()).searchParams.get('sku');

  // No id: the default product, and the address stays as it was.
  await page.goto('/content?from=e2e');
  await expect(select).toBeVisible();
  const first = await select.inputValue();
  const second = first === 'FX-1' ? 'FX-2' : 'FX-1';
  expect(skuInUrl()).toBeNull();
  expect(new URL(page.url()).searchParams.get('from')).toBe('e2e');

  // A pick writes the id and keeps the other parameter.
  await select.selectOption(second);
  await expect(page).toHaveURL(new RegExp(`[?&]sku=${second}(&|$)`));
  await expect(select).toHaveValue(second);
  expect(new URL(page.url()).searchParams.get('from')).toBe('e2e');

  // A reload restores it.
  await page.reload();
  await expect(select).toHaveValue(second);
  expect(skuInUrl()).toBe(second);

  // Back returns to the product before the pick, Forward to the pick: one history entry per pick.
  await page.goBack();
  await expect(select).toHaveValue(first);
  expect(skuInUrl()).toBeNull();
  await page.goForward();
  await expect(select).toHaveValue(second);
  expect(skuInUrl()).toBe(second);

  // A direct link opens with the product picked; while it loads the page shows its outline, never "no products".
  await page.route('**/api/content/analysis**', async (route) => { await new Promise((done) => setTimeout(done, 800)); await route.continue(); });
  await page.goto(`/content?sku=${second}`);
  await expect(page.getByTestId('status-loading')).toBeVisible();
  await expect(page.getByTestId('empty-products')).toHaveCount(0);
  await expect(select).toHaveValue(second);
  await page.unroute('**/api/content/analysis**');

  // An unknown id falls back to the default product, and the address drops it without a new history entry.
  await page.goto('/overview');
  await page.goto('/content?sku=NO-SUCH-SKU&from=e2e');
  await expect(select).toHaveValue(first);
  await expect(page).not.toHaveURL(/sku=/);
  expect(new URL(page.url()).searchParams.get('from')).toBe('e2e');
  await page.goBack();
  await expect(page).toHaveURL(/\/overview$/);

  // No update or refetch loop: once the page settles, it sends no more requests.
  await page.goto(`/content?sku=${second}`);
  await expect(select).toHaveValue(second);
  await page.waitForTimeout(1_000);
  const settled = analysisRequests;
  await page.waitForTimeout(1_500);
  expect(analysisRequests).toBe(settled);
});

// Shared Dialog, shown through the one dialog in the app: "Add campaign event" on External media.
async function openCampaignPage(page: Page, prefix: string) {
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`${prefix}-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  await page.goto('/external-media');
  await expect(page.getByTestId('button-add-campaign')).toBeVisible();
}

const bodyOverflow = (page: Page) => page.evaluate(() => document.body.style.overflow);

test('dialog: focus moves in and wraps, Escape and the backdrop close it, focus and page scroll come back', async ({ page }) => {
  await openCampaignPage(page, 'dialog');
  const add = page.getByTestId('button-add-campaign');
  const dialog = page.getByRole('dialog', { name: 'Добавить событие кампании' });
  // A value of its own on <body>, so the test sees that exactly this value comes back.
  await page.evaluate(() => { document.body.style.overflow = 'clip'; });

  await add.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(dialog).toHaveAccessibleDescription('Зафиксируйте момент, когда внешний спрос вошёл в рынок.');
  await expect(page.getByTestId('input-campaign-name')).toBeFocused();
  expect(await bodyOverflow(page)).toBe('hidden');

  // Keys typed in the dialog do not reach listeners of the page behind it.
  await page.evaluate(() => { (window as unknown as { pageKeys: number }).pageKeys = 0; document.addEventListener('keydown', () => { (window as unknown as { pageKeys: number }).pageKeys += 1; }); });
  await page.keyboard.type('abc');
  await expect(page.getByTestId('input-campaign-name')).toHaveValue('abc');
  expect(await page.evaluate(() => (window as unknown as { pageKeys: number }).pageKeys)).toBe(0);

  // Shift+Tab from the first field reaches the × button, then wraps to the last action; Tab wraps back.
  const close = page.getByTestId('button-close-campaign-modal');
  await expect(close).toHaveAccessibleName('Закрыть');
  await page.keyboard.press('Shift+Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByTestId('button-submit-campaign')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  for (let step = 0; step < 12; step += 1) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((node) => node.contains(document.activeElement)), `Tab ${step + 1} stays inside`).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
  expect(await bodyOverflow(page)).toBe('clip');

  // A click inside does not close, nor does a drag that starts in a field and ends on the backdrop.
  await add.click();
  await expect(dialog).toBeVisible();
  await page.getByText('Зафиксируйте момент, когда внешний спрос вошёл в рынок.').click();
  await expect(dialog).toBeVisible();
  const field = (await page.getByTestId('input-campaign-name').boundingBox())!;
  await page.mouse.move(field.x + 10, field.y + field.height / 2);
  await page.mouse.down();
  await page.mouse.move(4, 4);
  await page.mouse.up();
  await expect(dialog).toBeVisible();

  // A click on the backdrop itself closes it.
  await page.mouse.click(4, 4);
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
  expect(await bodyOverflow(page)).toBe('clip');
});

test('dialog: the campaign form validates, submits once, keeps errors inside and selects the new campaign', async ({ page }) => {
  await openCampaignPage(page, 'campaign');
  const add = page.getByTestId('button-add-campaign');
  const dialog = page.getByTestId('dialog-campaign');
  const error = dialog.getByRole('alert');

  const toasts = page.getByTestId('toast-region');
  // The toast live region is there before any message.
  await expect(toasts).toHaveAttribute('role', 'status');
  await expect(toasts).toBeEmpty();

  // Cancel and × close without saving, and without a toast.
  await add.click();
  await page.getByTestId('button-cancel-campaign').click();
  await expect(dialog).toBeHidden();
  await add.click();
  await page.getByTestId('button-close-campaign-modal').click();
  await expect(dialog).toBeHidden();
  await expect(toasts).toBeEmpty();

  await add.click();
  for (const label of ['Название кампании', 'Канал', 'Цель', 'Дата начала', 'Дата окончания', 'Бюджет']) {
    await expect(dialog.getByLabel(label, { exact: true }), label).toBeVisible();
  }
  // Actions: the secondary first, the primary last.
  await expect(dialog.locator('.rf-dialog__actions button')).toHaveText(['Отмена', 'Добавить кампанию']);

  await page.getByTestId('button-submit-campaign').click();
  await expect(error).toHaveText('Заполните все поля перед добавлением кампании.');

  const name = `Кампания ${Date.now()}`;
  await page.getByTestId('input-campaign-name').fill(name);
  await page.getByTestId('input-campaign-channel').fill('Telegram');
  await page.getByTestId('input-campaign-objective').fill('Захват спроса');
  await page.getByTestId('input-campaign-start').fill('2026-09-10');
  await page.getByTestId('input-campaign-end').fill('2026-09-01');
  await page.getByTestId('input-campaign-budget').fill('150000');
  // The end field's min stops the browser from submitting; the page's own check says the same when it runs.
  await page.getByTestId('input-campaign-end').evaluate((input) => input.removeAttribute('min'));
  await page.getByTestId('button-submit-campaign').click();
  await expect(error).toHaveText('Дата окончания не может быть раньше даты начала.');
  await expect(toasts).toBeEmpty();
  await page.getByTestId('input-campaign-end').fill('2026-09-20');

  // A failed request keeps the dialog and the form, and says so inside the dialog.
  let requests = 0;
  await page.route('**/api/shift-market/external-media/campaigns', async (route) => {
    requests += 1;
    await route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' });
  });
  await page.getByTestId('button-submit-campaign').click();
  await expect(error).toHaveText('Не удалось добавить кампанию. Проверьте подключение и повторите попытку.');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('input-campaign-name')).toHaveValue(name);
  expect(requests).toBe(1);
  // An error is never a toast.
  await expect(toasts).toBeEmpty();
  await page.unroute('**/api/shift-market/external-media/campaigns');

  // While saving: one request only, and neither Escape nor the backdrop closes the dialog.
  requests = 0;
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/shift-market/external-media/campaigns', async (route) => {
    requests += 1;
    await held;
    await route.continue();
  });
  const submit = page.getByTestId('button-submit-campaign');
  await page.getByTestId('input-campaign-budget').focus();
  await page.keyboard.press('Enter');
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveAttribute('aria-busy', 'true');
  await expect(submit).toHaveText('Добавляем…');
  await page.getByTestId('input-campaign-budget').focus();
  await page.keyboard.press('Enter');
  await submit.click({ force: true });
  await page.keyboard.press('Escape');
  await page.mouse.click(4, 4);
  await expect(dialog).toBeVisible();
  // Nothing is confirmed before the API answers.
  await expect(toasts).toBeEmpty();
  release();

  await expect(dialog).toBeHidden();
  expect(requests).toBe(1);
  // the dialog that caused it is gone, so the confirmation is the one shared toast, once.
  await expect(page.getByTestId('status-campaign-created')).toHaveText('Кампания добавлена в ленту медиа.');
  await expect(toasts.getByTestId('status-campaign-created')).toHaveCount(1);
  const row = page.locator('tr', { hasText: name });
  // the open campaign is marked on the button with its name, not with aria-selected on the row.
  await expect(row.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  await expect(row).toHaveClass(/selected-row/);
  await expect(page.getByRole('heading', { name: new RegExp(`Разбор эффекта / ${name}`) })).toBeVisible();
  await expect(add).toBeFocused();
  expect(await bodyOverflow(page)).toBe('');
});

// Shared Toast and Inline Status.
async function addCampaign(page: Page, name: string) {
  await page.getByTestId('button-add-campaign').click();
  await page.getByTestId('input-campaign-name').fill(name);
  await page.getByTestId('input-campaign-channel').fill('Telegram');
  await page.getByTestId('input-campaign-objective').fill('Захват спроса');
  await page.getByTestId('input-campaign-start').fill('2026-09-10');
  await page.getByTestId('input-campaign-end').fill('2026-09-20');
  await page.getByTestId('input-campaign-budget').fill('150000');
  await page.getByTestId('button-submit-campaign').click();
  await expect(page.getByTestId('dialog-campaign')).toBeHidden();
}

test('toast: hides itself after about 4 s, closes by hand and by keyboard, never takes focus', async ({ page }) => {
  await openCampaignPage(page, 'toast');
  const toast = page.getByTestId('status-campaign-created');

  await addCampaign(page, `Тост ${Date.now()}`);
  await expect(toast).toBeVisible();
  await expect(page.getByTestId('button-add-campaign')).toBeFocused();
  await page.waitForTimeout(3_000);
  await expect(toast).toBeVisible();
  await expect(toast).toBeHidden({ timeout: 2_500 });
  await expect(page.getByTestId('toast-region')).toBeEmpty();

  // Closed by hand with the pointer.
  await addCampaign(page, `Тост 2 ${Date.now()}`);
  await toast.getByRole('button', { name: 'Закрыть уведомление' }).click();
  await expect(toast).toBeHidden();

  // And from the keyboard: Tab reaches the close button; Enter closes.
  await addCampaign(page, `Тост 3 ${Date.now()}`);
  const close = toast.getByRole('button', { name: 'Закрыть уведомление' });
  await close.focus();
  await expect(close).toBeFocused();
  // While focus is inside, the toast waits.
  await page.waitForTimeout(4_500);
  await expect(toast).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(toast).toBeHidden();
});

test('toast: sits above the phone bottom bar, at the bottom right on a desktop, and does not move with reduced motion', async ({ page }) => {
  await openCampaignPage(page, 'toast-layout');
  const toast = page.getByTestId('status-campaign-created');
  for (const [width, height] of [[375, 667], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await addCampaign(page, `Тост ${width} ${Date.now()}`);
    const box = (await toast.boundingBox())!;
    expect(box.x, `${width}: inside the screen`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${width}: inside the screen`).toBeLessThanOrEqual(width);
    expect(box.y + box.height, `${width}: inside the screen`).toBeLessThanOrEqual(height);
    const nav = page.locator('.rf-bottom-nav');
    if (await nav.isVisible()) {
      const bar = (await nav.boundingBox())!;
      expect(box.y + box.height, `${width}: above the bottom bar`).toBeLessThanOrEqual(bar.y);
    } else {
      expect(box.x + box.width, `${width}: at the right`).toBeGreaterThan(width - 60);
    }
    await toast.getByRole('button', { name: 'Закрыть уведомление' }).click();
    await expect(toast).toBeHidden();
  }

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await addCampaign(page, `Тост без движения ${Date.now()}`);
  expect(await toast.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
});

// AN-2: a change needs a base. One period or a zero previous period is "—" with its reason, never "+0%";
// a change that rounds to zero is neutral, not green.
test('change: the sales summary shows no growth without a base and no colour for zero', async ({ page }) => {
  await page.evaluate(() => window.sessionStorage.setItem('reflect-demo', 'brand'));
  await page.goto('/overview');
  await expect(page.getByTestId('sales-dashboard')).toBeVisible();
  const change = page.getByTestId('sales-summary-change');
  const dir = mkdtempSync(join(tmpdir(), 'reflect-sales-'));
  const upload = async (name: string, rows: string) => {
    const file = join(dir, name);
    writeFileSync(file, `период,заказы\n${rows}\n`);
    await page.getByTestId('input-sales-report').setInputFiles(file);
    await expect(page.getByTestId('status-sales-report')).toHaveClass(/rf-status--success/);
  };

  await upload('one.csv', '2026-07-01,120');
  await expect(change).toHaveAttribute('data-tone', 'neutral');
  await expect(change.getByTestId('missing-value')).toBeVisible();
  await expect(change).not.toContainText('%');

  await upload('zero-base.csv', '2026-06-01,0\n2026-07-01,50');
  await expect(change).toHaveAttribute('data-tone', 'neutral');
  await expect(change.getByTestId('missing-value')).toBeVisible();

  await upload('flat.csv', '2026-06-01,100\n2026-07-01,100');
  await expect(change).toHaveAttribute('data-tone', 'neutral');
  await expect(change).toHaveText('0%');
  await expect(change).not.toHaveClass(/positive/);

  await upload('fall.csv', '2026-06-01,100\n2026-07-01,97');
  await expect(change).toHaveAttribute('data-tone', 'negative');
  await expect(change).toHaveText('\u22123%');
});

test('inline status: a failed sales file is an inline alert that stays, never a toast', async ({ page }) => {
  await page.evaluate(() => window.sessionStorage.setItem('reflect-demo', 'brand'));
  await page.goto('/overview');
  await expect(page.getByTestId('sales-dashboard')).toBeVisible();
  const status = page.getByTestId('status-sales-report');
  await expect(status).toHaveCount(0);
  const dir = mkdtempSync(join(tmpdir(), 'reflect-sales-'));
  const broken = join(dir, 'broken.csv');
  writeFileSync(broken, 'это не отчёт\n');
  await page.getByTestId('input-sales-report').setInputFiles(broken);
  await expect(status).toHaveAttribute('role', 'alert');
  await expect(status).toHaveClass(/rf-status--error/);
  // It does not hide on a timer and no toast stands in for it.
  await page.waitForTimeout(4_500);
  await expect(status).toBeVisible();
  await expect(page.getByTestId('toast-region')).toBeEmpty();
});

test('dialog: fits a phone and a desktop, scrolls its body and keeps the actions in view', async ({ page }) => {
  await openCampaignPage(page, 'dialog-size');
  for (const [width, height] of [[375, 667], [390, 844], [430, 932], [768, 1024], [1280, 800], [1440, 900], [375, 420]]) {
    await page.setViewportSize({ width, height });
    await page.getByTestId('button-add-campaign').click();
    const dialog = page.getByTestId('dialog-campaign');
    await expect(dialog).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.x, `${width}×${height} left`).toBeGreaterThanOrEqual(0);
    expect(box.y, `${width}×${height} top`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${width}×${height} right`).toBeLessThanOrEqual(width);
    expect(box.y + box.height, `${width}×${height} bottom`).toBeLessThanOrEqual(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} no sideways scroll`).toBeLessThanOrEqual(width);
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth), `${width} nothing sticks out`).toBe(true);
    await expect(page.getByTestId('button-submit-campaign')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('button-cancel-campaign')).toBeInViewport({ ratio: 1 });
    if (height < 500) {
      // A short screen: the content scrolls inside the dialog, the last field is reachable.
      expect(await dialog.locator('.rf-dialog__body').evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
      await page.getByTestId('input-campaign-budget').focus();
      await expect(page.getByTestId('input-campaign-budget')).toBeInViewport();
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
});

test('drawer: the mobile menu keeps the same focus trap, Escape, focus return and scroll lock', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/overview');
  const more = page.getByTestId('mobile-nav-more');
  const drawer = page.locator('#mobile-menu');
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(drawer).toBeVisible();
  const close = drawer.getByRole('button', { name: 'Закрыть меню' });
  await expect(close).toBeFocused();
  expect(await bodyOverflow(page)).toBe('hidden');

  await page.keyboard.press('Shift+Tab');
  expect(await drawer.evaluate((node) => node.contains(document.activeElement) && document.activeElement !== node.querySelector('button'))).toBe(true);
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  for (let step = 0; step < 25; step += 1) {
    await page.keyboard.press('Tab');
    expect(await drawer.evaluate((node) => node.contains(document.activeElement)), `Tab ${step + 1} stays inside`).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(more).toBeFocused();
  expect(await bodyOverflow(page)).toBe('');

  // The backdrop still closes it, and a link inside navigates and closes it.
  await more.click();
  await expect(drawer).toBeVisible();
  await page.getByTestId('menu-backdrop').click({ position: { x: 360, y: 400 } });
  await expect(drawer).toBeHidden();
  expect(await bodyOverflow(page)).toBe('');
  await more.click();
  await drawer.getByRole('link').last().click();
  await expect(drawer).toBeHidden();
  expect(await bodyOverflow(page)).toBe('');
});

test('report: the demo report has every section with its source, marks estimates and needs no sign-in for its figures', async ({ page }) => {
  await page.getByTestId('link-nav-report').click();
  await expect(page).toHaveURL(/\/report$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Отчёт' })).toBeVisible();
  await expect(page.getByTestId('report-period')).toContainText('Последние 30 дн.');
  for (const section of ['sales', 'ads', 'media']) {
    await expect(page.getByTestId(`report-${section}-source`)).toContainText('Демо-данные');
  }
  await expect(page.getByTestId('report-sales').getByTestId('metric-card-0')).toBeVisible();
  // Labels are translated, never the API's capitalised keys.
  await expect(page.getByTestId('report-ads')).toContainText('Расход');
  await expect(page.getByTestId('report-ads')).not.toContainText('SPEND');
  await expect(page.getByTestId('report-media-table').locator('tbody tr')).toHaveCount(3);
  await expect(page.getByTestId('report-media-incremental-estimated')).toBeVisible();
  // A guest sees no media plans and no sign-in error in their place.
  await expect(page.getByTestId('report-plans')).toContainText('Медиапланы видны после входа.');
  await expect(page.getByTestId('report-outcomes')).toHaveCount(0);
  await expect(page.getByTestId('report-missing')).toHaveCount(0);
});

// Campaign effect: a loss is shown as a loss, a part-covered period says so, and no estimate means no figures.
test('campaigns: a negative effect, a partial period, a missing estimate and overlapping campaigns are said plainly', async ({ page }) => {
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  const campaign = (id: string, from: number, to: number) => ({ id, name: id, channel: 'Meta', startDate: day(from), endDate: day(to), budget: 1000, objective: 'x', status: 'COMPLETE' });
  const period = (label: string, gmv: number, growth: number | null, days: number, plannedDays: number) => ({ label, gmv, orders: 10, units: 10, aov: gmv / 10, growth, days, plannedDays, partial: days < plannedDays });
  const basis = { supporting: 1, total: 1, signals: [{ key: 'enough_history', met: true }] };
  const impact = (campaignId: string, incremental: number) => ({ campaignId, baseline: 140000, incremental, confidence: 60, confidenceBasis: basis, periods: [period('BEFORE', 140000, 0, 14, 14), period('DURING', 20000, -50, 4, 10)] });
  await page.route('**/api/shift-market/external-media', (route) => route.fulfill({ json: {
    mode: 'USER', source: 'USER DATA', refreshedAt: new Date().toISOString(),
    campaigns: [campaign('Loss', 12, 3), campaign('Twin', 10, 5), campaign('Short', 9, 6), campaign('Old', 200, 190)],
    impacts: [impact('Loss', -20000), impact('Twin', 5000), { campaignId: 'Short', baseline: null, incremental: null, confidence: null, noEstimate: 'SHORT_HISTORY', periods: [period('BEFORE', 30000, 0, 3, 14)] }],
    insight: { eyebrow: 'media.signal.eyebrow', title: 'media.signal.title', body: 'media.signal.body', confidence: null, impact: '\u2014', severity: 'MEDIUM' },
  } }));
  await page.goto('/external-media');
  await expect(page.getByTestId('impact-incremental')).toContainText('-20 000 ₸');
  await expect(page.getByText('данные за 4 из 10 дн.')).toBeVisible();
  await expect(page.getByTestId('card-ai-summary')).not.toContainText('%');
  await page.getByTestId('button-campaign-Short').click();
  await expect(page.getByTestId('impact-no-estimate')).toContainText('Данных мало: для сравнения нужны все 14 дней до старта');
  await expect(page.getByTestId('impact-incremental')).toHaveCount(0);
  await expect(page.getByTestId('reveal-impact-confidence')).toHaveCount(0);
  // The report: only campaigns of its period, and no total that counts the same days twice.
  await page.goto('/report');
  await expect(page.getByTestId('report-media-table').locator('tbody tr')).toHaveCount(3);
  await expect(page.getByTestId('report-media-table')).not.toContainText('Old');
  await expect(page.getByTestId('report-media-incremental')).toContainText('Кампании шли в одни и те же дни');
  await expect(page.getByTestId('report-media-incremental-estimated')).toHaveCount(0);
});

// The first Kaspi sync reads 60 days: enough to compare 30 days with the 30 before, not 90 with 90.
test('seller: without the whole earlier period every screen says there is no comparison yet', async ({ page }) => {
  test.skip(!process.env.FAKE_KASPI, 'needs the fake Kaspi API (FAKE_KASPI=1, see e2e/fake-kaspi.mjs)');
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`no-compare-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await page.getByTestId('input-onboarding-kaspi_api').fill('test-kaspi-token');
  await page.getByTestId('onboarding-connect-kaspi_api').getByRole('button').click();
  await expect(page.getByTestId('revenue-chart')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('comparison-unavailable')).toHaveCount(0);
  await expect(page.getByTestId('metric-change-0')).toContainText('%');
  await page.getByTestId('period-90').click();
  await expect(page.getByTestId('comparison-unavailable')).toContainText('Сравнения пока нет');
  await expect(page.getByTestId('metric-change-0')).not.toContainText('%');
  for (const route of ['/products', '/attention']) {
    await page.goto(route);
    await expect(page.getByTestId('comparison-unavailable'), route).toBeVisible();
  }
  await page.goto('/report');
  await expect(page.getByTestId('report-period')).toContainText('Сравнения пока нет');
});

test('seller: an empty workspace report says what is missing instead of showing zeros', async ({ page }) => {
  await page.goto('/register');
  await page.getByTestId('input-email').fill(`report-${Date.now()}@example.kz`);
  await page.getByTestId('input-password').fill('password-123');
  await page.getByTestId('button-auth-submit').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  await page.getByTestId('link-nav-report').click();
  await expect(page).toHaveURL(/\/report$/);
  const missing = page.getByTestId('report-missing');
  await expect(missing).toBeVisible();
  for (const section of ['sales', 'ads', 'media', 'plans', 'outcomes']) {
    await expect(missing.getByTestId(`report-missing-${section}`)).toBeVisible();
  }
  // Empty sections are listed, not drawn as headings with nothing under them.
  await expect(page.getByTestId('report-sales')).toHaveCount(0);
  await expect(page.getByTestId('report-plans')).toHaveCount(0);
  await expect(missing.getByRole('link', { name: 'Загрузить данные' })).toHaveAttribute('href', '/data');
});

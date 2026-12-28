import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

(globalThis as { React?: typeof React }).React = React;
const memory = new Map<string, string>([['shift-market-locale', 'ru']]);
const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => void memory.set(key, value), removeItem: (key: string) => void memory.delete(key) };
(globalThis as { window?: unknown }).window = { localStorage: storage, sessionStorage: storage, location: { reload: () => undefined } };

const { I18nProvider } = await import('../lib/i18n');
const { KpiTile, KpiGrid } = await import('../components/kpi');
const h = React.createElement;
const render = (node: React.ReactElement) => renderToStaticMarkup(h(I18nProvider, null, node));

describe('KpiTile (analytics-ui 2.3)', () => {
  it('shows a missing value as "—" with its reason, never 0', () => {
    const markup = render(h(KpiTile, { label: 'Выручка', value: null, missing: 'notCalculable' }));
    assert.match(markup, /data-testid="missing-value"/);
    assert.doesNotMatch(markup, />0</);
  });

  it('marks partial data with a badge that says what is missing', () => {
    const markup = render(h(KpiTile, { label: 'Маржа', value: '12 %', partial: 'Нет себестоимости у 3 товаров', testId: 'kpi' }));
    assert.match(markup, /data-testid="kpi-partial"/);
    assert.match(markup, /title="Нет себестоимости у 3 товаров"/);
    assert.match(markup, />частично</);
  });

  it('is a pressed button when it filters the page, a plain block otherwise', () => {
    const button = render(h(KpiTile, { label: 'Риск', value: '4', onClick: () => undefined, active: true }));
    assert.match(button, /^<button type="button" class="rf-card metric-card kpi-tile kpi-tile--button active" aria-pressed="true"/);
    assert.match(render(h(KpiTile, { label: 'Риск', value: '4' })), /^<div class="rf-card metric-card kpi-tile"/);
  });

  it('names its grid for screen readers only when given a label', () => {
    assert.match(render(h(KpiGrid, { label: 'Итоги', children: null })), /role="group" aria-label="Итоги"/);
    assert.doesNotMatch(render(h(KpiGrid, { children: null })), /role=/);
  });
});

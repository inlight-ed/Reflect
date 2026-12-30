import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// The test runner compiles JSX with the classic transform and has no browser: give it React and storage.
(globalThis as { React?: typeof React }).React = React;
const memory = new Map<string, string>([['shift-market-locale', 'ru']]);
const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => void memory.set(key, value), removeItem: (key: string) => void memory.delete(key) };
(globalThis as { window?: unknown }).window = { localStorage: storage, sessionStorage: storage, location: { reload: () => undefined } };

const { I18nProvider } = await import('../lib/i18n');
const { Delta, changeTone, percentChange } = await import('../components/delta');
const h = React.createElement;

const render = (props: Parameters<typeof Delta>[0]) => {
  const markup = renderToStaticMarkup(h(I18nProvider, null, h(Delta, props)));
  const tone = markup.match(/data-tone="([a-z]+)"/)?.[1];
  return { tone, arrow: markup.includes('<svg'), missing: markup.includes('data-testid="missing-value"'), text: markup.replace(/<span class="visually-hidden">.*?<\/span>/g, '').replace(/<[^>]+>/g, '') };
};

describe('changeTone (docs/analytics-ui.md, section 2)', () => {
  it('calls a change that shows as zero neutral', () => {
    for (const pct of [0, -0, 0.04, -0.04]) assert.equal(changeTone(pct), 'neutral', String(pct));
    assert.equal(changeTone(0.4, true, 0), 'neutral');
  });
  it('is neutral when there is no change to show', () => {
    for (const pct of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(changeTone(pct), 'neutral', String(pct));
  });
  it('follows the sign, unless the API gives a verdict', () => {
    assert.equal(changeTone(5), 'positive');
    assert.equal(changeTone(-5), 'negative');
    assert.equal(changeTone(-5, true), 'positive');
    assert.equal(changeTone(5, false), 'negative');
  });
});

describe('percentChange', () => {
  it('has no value without a base to compare with', () => {
    assert.equal(percentChange(10, 0), null);
    assert.equal(percentChange(10, undefined), null);
    assert.equal(percentChange(undefined, 10), null);
    assert.equal(percentChange(10, -5), null);
  });
  it('is the change in percent otherwise', () => {
    assert.equal(percentChange(110, 100), 10);
    assert.equal(percentChange(100, 100), 0);
  });
});

describe('Delta', () => {
  it('shows a rise and a fall with sign, tone and an arrow that follows the sign', () => {
    assert.deepEqual(render({ pct: 12.4, arrow: true }), { tone: 'positive', arrow: true, missing: false, text: '+12,4%' });
    assert.deepEqual(render({ pct: -3, arrow: true }), { tone: 'negative', arrow: true, missing: false, text: '−3%' });
  });
  it('shows zero without colour, sign or arrow', () => {
    assert.deepEqual(render({ pct: 0, arrow: true }), { tone: 'neutral', arrow: false, missing: false, text: '0%' });
  });
  it('shows a dash with its reason, never 0 or +0%, when there is no change', () => {
    for (const pct of [null, undefined]) assert.deepEqual(render({ pct }), { tone: 'neutral', arrow: false, missing: true, text: '—' });
  });
});

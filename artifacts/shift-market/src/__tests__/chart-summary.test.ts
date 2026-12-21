import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chartSummaryParts } from '../lib/chart-summary';
import { seriesColors } from '../lib/chart-theme';

const format = { value: (value: number) => String(value), change: (pct: number) => `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%` };

describe('chart text alternative', () => {
  it('describes span, last value with its change, and the extremes', () => {
    const parts = chartSummaryParts([{ label: 'июн', value: 100 }, { label: 'июл', value: 80 }, { label: 'авг', value: 120 }], format);
    assert.deepEqual(parts, { from: 'июн', to: 'авг', last: '120', change: '+50.0%', min: '80', minAt: 'июл', max: '120', maxAt: 'авг' });
  });

  it('skips missing points and has no change without a base', () => {
    assert.equal(chartSummaryParts([{ label: 'a', value: 0 }, { label: 'b', value: 5 }], format)?.change, null);
    assert.equal(chartSummaryParts([{ label: 'a', value: null }, { label: 'b', value: 5 }], format)?.from, 'b');
    assert.equal(chartSummaryParts([{ label: 'a', value: undefined }], format), null);
  });
});

describe('series colours (C01-13)', () => {
  it('keeps a series colour whatever the order of the list', () => {
    const one = seriesColors(['Magnum', 'MonAmie', 'Cosmart', 'Французский дом']);
    const two = seriesColors(['Французский дом', 'Cosmart', 'MonAmie', 'Magnum']);
    assert.deepEqual(one, two);
  });

  it('gives different series different colours while the palette lasts', () => {
    const colors = Object.values(seriesColors(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']));
    assert.equal(new Set(colors).size, 8);
  });
});

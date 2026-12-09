import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MINUS, formatChange, formatMultiplier, formatPercentValue, formatPoints, formatShare } from '../lib/format';
import { formatCompactCurrency } from '../lib/i18n';

// Intl puts a non-breaking or narrow space between groups; compare with plain spaces.
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

describe('analytics formats (docs/analytics-ui.md, 2.1)', () => {
  it('shows a change with its sign, the real minus and one decimal', () => {
    assert.equal(formatChange(12.5, 'ru'), '+12,5%');
    assert.equal(formatChange(12.5, 'kk'), '+12,5%');
    assert.equal(formatChange(12.5, 'en'), '+12.5%');
    assert.equal(formatChange(-3, 'ru'), `${MINUS}3%`);
    assert.equal(formatChange(-11.24, 'en'), `${MINUS}11.2%`);
    assert.equal(plain(formatChange(1234.5, 'ru')), '+1 234,5%');
  });

  it('gives a change that shows as zero no sign', () => {
    for (const value of [0, 0.04, -0.04, -0]) {
      assert.equal(formatChange(value, 'ru'), '0%', String(value));
    }
    assert.equal(formatChange(0.05, 'ru'), '+0,1%');
    assert.equal(formatChange(-0.4, 'ru', 0), '0%');
  });

  it('shows a value already in percent and a share given as a fraction the same way', () => {
    assert.equal(formatPercentValue(12.5, 'ru'), '12,5%');
    assert.equal(formatShare(0.125, 'ru'), '12,5%');
    assert.equal(formatShare(0.125, 'en'), '12.5%');
    assert.equal(formatPercentValue(1.234, 'ru', 2), '1,23%');
    assert.equal(formatPercentValue(-2, 'ru'), `${MINUS}2%`);
  });

  it('names percentage points in each language', () => {
    assert.equal(plain(formatPoints(1.2, 'ru')), '+1,2 п.п.');
    assert.equal(plain(formatPoints(-1.2, 'kk')), `${MINUS}1,2 п.т.`);
    assert.equal(plain(formatPoints(0.01, 'en')), '0 pp');
  });

  it('shows a multiplier with an x', () => {
    assert.equal(formatMultiplier(3.4, 'ru'), '3,4x');
    assert.equal(formatMultiplier(3.456, 'en'), '3.46x');
    assert.equal(formatMultiplier(3.456, 'ru', 1), '3,5x');
  });

  it('writes thousands in Kazakh as мың, the rest as in Russian', () => {
    assert.equal(plain(formatCompactCurrency(1234, 'ru')), '1,2 тыс. ₸');
    assert.equal(plain(formatCompactCurrency(1234, 'kk')), '1,2 мың ₸');
    assert.equal(plain(formatCompactCurrency(1_234_567, 'kk')), '1,2 млн ₸');
    assert.equal(plain(formatCompactCurrency(1_234_567, 'ru')), '1,2 млн ₸');
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { median, summarizeSellerPrices, vsMedian } from '../lib/seller-prices';

describe('price discipline across the sellers of one card', () => {
  it('takes the median as the reference, for odd and even counts', () => {
    assert.equal(median([3, 1, 2]), 2);
    assert.equal(median([4, 1, 3, 2]), 2.5);
  });

  it('says how far an offer is from the median, rounded to 0.1 %', () => {
    assert.equal(vsMedian(9200, 10000), -8);
    assert.equal(vsMedian(10_050, 10000), 0.5);
  });

  it('summarises the spread and counts offers 5 % or more under the median', () => {
    const summary = summarizeSellerPrices([
      { name: 'A', price: 10000 }, { name: 'B', price: 10200 }, { name: 'C', price: 9400 }, { name: 'D', price: 9600 }, { name: 'E', price: 12000 },
    ]);
    assert.deepEqual(summary, { count: 5, min: 9400, median: 10000, max: 12000, spreadPct: 27.7, reference: 'MEDIAN', referencePrice: 10000, undercutting: 1 });
  });

  it('compares with the RRP when the brand set one, even for a single offer', () => {
    const sellers = [{ name: 'A', price: 10000 }, { name: 'B', price: 10000 }];
    assert.equal(summarizeSellerPrices(sellers)?.undercutting, 0);
    const summary = summarizeSellerPrices(sellers, 11000);
    assert.equal(summary?.reference, 'RRP');
    assert.equal(summary?.referencePrice, 11000);
    assert.equal(summary?.undercutting, 2);
    assert.equal(summarizeSellerPrices([{ name: 'A', price: 9000 }], 10000)?.undercutting, 1);
  });

  it('leaves out sellers without a price and needs two prices to compare', () => {
    assert.equal(summarizeSellerPrices([{ name: 'A', price: 10000 }, { name: 'B', price: null }]), null);
    assert.equal(summarizeSellerPrices([]), null);
    assert.equal(summarizeSellerPrices([{ name: 'A', price: 100 }, { name: 'B', price: 0 }, { name: 'C', price: 100 }])?.count, 2);
  });
});

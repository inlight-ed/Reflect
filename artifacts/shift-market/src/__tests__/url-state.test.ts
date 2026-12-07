/** Keeping a pick in the address: one parameter changes, the others stay as they were. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readParam, withParam } from '../lib/url-state';

describe('readParam', () => {
  it('reads a value with or without the leading "?"', () => {
    assert.equal(readParam('?sku=FX-2', 'sku'), 'FX-2');
    assert.equal(readParam('sku=FX-2&period=7', 'sku'), 'FX-2');
  });
  it('treats a missing or empty value as no pick', () => {
    assert.equal(readParam('', 'sku'), undefined);
    assert.equal(readParam('?period=7', 'sku'), undefined);
    assert.equal(readParam('?sku=', 'sku'), undefined);
    assert.equal(readParam('?sku=%20', 'sku'), undefined);
  });
  it('decodes characters a SKU may contain', () => {
    assert.equal(readParam('?sku=A%2FB%20C%26D', 'sku'), 'A/B C&D');
  });
});

describe('withParam', () => {
  it('sets the parameter and keeps the others in order', () => {
    assert.equal(withParam('?period=7&tab=x', 'sku', 'FX-2'), '?period=7&tab=x&sku=FX-2');
    assert.equal(withParam('?period=7&sku=FX-1&tab=x', 'sku', 'FX-2'), '?period=7&sku=FX-2&tab=x');
  });
  it('removes the parameter and keeps the others', () => {
    assert.equal(withParam('?period=7&sku=bad', 'sku', undefined), '?period=7');
    assert.equal(withParam('?sku=bad', 'sku', undefined), '');
    assert.equal(withParam('', 'sku', ''), '');
  });
  it('encodes the value so it reads back the same', () => {
    const search = withParam('', 'sku', 'A/B C&D');
    assert.equal(readParam(search, 'sku'), 'A/B C&D');
  });
});

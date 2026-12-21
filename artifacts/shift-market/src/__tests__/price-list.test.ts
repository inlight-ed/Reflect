import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parsePrice, parseSku, readPriceList } from '../lib/price-list';

describe("a brand's price list", () => {
  it('reads prices written the way people write them', () => {
    assert.equal(parsePrice('6 990 ₸'), 6990);
    assert.equal(parsePrice('6990,50'), 6990.5);
    assert.equal(parsePrice(3490), 3490);
    assert.equal(parsePrice('по запросу'), undefined);
    assert.equal(parsePrice(0), undefined);
  });

  it('takes a Kaspi code held as text or as a number', () => {
    assert.equal(parseSku(11700213), '11700213');
    assert.equal(parseSku(' 11700213 '), '11700213');
    assert.equal(parseSku('L-1170'), undefined);
  });

  it('finds the header under a title, reads names and counts bad rows', () => {
    const list = readPriceList([{ matrix: [
      ["Прайс-лист L'Oréal, декабрь"],
      [],
      ['Наименование', 'Код Kaspi', 'РРЦ, ₸'],
      ['Revitalift Filler 50 мл', 11700213, '6 990'],
      ['Elseve шампунь', '22200001', 3490],
      ['Без кода', '', 1990],
      ['', '', ''],
    ] }]);
    assert.deepEqual(list, { rows: [{ kaspiSku: '11700213', rrp: 6990, name: 'Revitalift Filler 50 мл' }, { kaspiSku: '22200001', rrp: 3490, name: 'Elseve шампунь' }], skipped: 1 });
  });

  it('says nothing was found when no sheet has both columns', () => {
    assert.equal(readPriceList([{ matrix: [['Товар', 'Цена'], ['A', 100]] }]), null);
  });
});

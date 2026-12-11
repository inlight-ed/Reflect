/**
 * Price discipline across the sellers of one Kaspi card: what a brand that sells through other people's
 * stores needs to see first. The reference is the median offer, not a recommended retail price, which
 * the card does not carry. Sellers without a price are left out of every figure.
 */
export type PricedSeller = { name: string; price: number };

/** The demo's brand card (api-server lib/demo-competitors.ts): seven anonymous sellers of one L'Oréal SKU. */
export const DEMO_BRAND_SKU = '11700213';

/** An offer this far under the median, or more, is counted as undercutting. */
export const UNDERCUT_PCT = 5;

export type SellerPriceSummary = {
  count: number;
  min: number;
  median: number;
  max: number;
  /** How much the dearest offer is above the cheapest one, in %. */
  spreadPct: number;
  /** Offers at least UNDERCUT_PCT % under the median. */
  undercutting: number;
};

export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** One offer against the median, in %: −8 means 8 % cheaper. Rounded to 0.1. */
export function vsMedian(price: number, reference: number) {
  return Math.round(((price - reference) / reference) * 1000) / 10;
}

/** Null when fewer than two sellers have a usable price: one offer has nothing to be compared with. */
export function summarizeSellerPrices(sellers: Array<{ name: string; price?: number | null }>): SellerPriceSummary | null {
  const prices = sellers.map((seller) => seller.price).filter((price): price is number => typeof price === 'number' && Number.isFinite(price) && price > 0);
  if (prices.length < 2) return null;
  const reference = median(prices);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return {
    count: prices.length,
    min,
    median: reference,
    max,
    spreadPct: Math.round(((max - min) / min) * 1000) / 10,
    undercutting: prices.filter((price) => vsMedian(price, reference) <= -UNDERCUT_PCT).length,
  };
}

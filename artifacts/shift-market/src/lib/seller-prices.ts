/**
 * Price discipline across the sellers of one Kaspi card: what a brand that sells through other people's
 * stores needs to see first. The reference is the brand's RRP when it set one, else the median offer
 * (the card itself carries no RRP). Sellers without a price are left out of every figure.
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
  /** What the offers are compared with, and its price. */
  reference: 'RRP' | 'MEDIAN';
  referencePrice: number;
  /** Offers at least UNDERCUT_PCT % under the reference. */
  undercutting: number;
};

export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** One offer against a reference price (the median or the RRP), in %: −8 means 8 % cheaper. Rounded to 0.1. */
export function vsMedian(price: number, reference: number) {
  return Math.round(((price - reference) / reference) * 1000) / 10;
}

/**
 * Null when there is nothing to compare: fewer than two priced offers without an RRP, or none at all.
 * With an RRP, a single offer already says whether it holds the brand's price.
 */
export function summarizeSellerPrices(sellers: Array<{ name: string; price?: number | null }>, rrp?: number | null): SellerPriceSummary | null {
  const prices = sellers.map((seller) => seller.price).filter((price): price is number => typeof price === 'number' && Number.isFinite(price) && price > 0);
  const withRrp = typeof rrp === 'number' && rrp > 0;
  if (prices.length < (withRrp ? 1 : 2)) return null;
  const reference = median(prices);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return {
    count: prices.length,
    min,
    median: reference,
    max,
    spreadPct: Math.round(((max - min) / min) * 1000) / 10,
    reference: withRrp ? 'RRP' : 'MEDIAN',
    referencePrice: withRrp ? rrp : reference,
    undercutting: prices.filter((price) => vsMedian(price, withRrp ? rrp : reference) <= -UNDERCUT_PCT).length,
  };
}

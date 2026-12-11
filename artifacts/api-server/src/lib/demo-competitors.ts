import type { CompetitorsOverview } from "@workspace/api-zod";
import { demoProducts } from "./demo-products";
import { demoRefreshedAt } from "./demo-clock";

/**
 * The demo's one Kaspi card with several sellers, for the brand view: who sells the product and at what price.
 * Sellers are anonymous on purpose: the demo must not put prices in the mouth of real stores.
 * The prices sit around the product's average Kaspi price from RedStat (demo-products.ts) and are marked as demo.
 */
export const DEMO_COMPETITOR_SKU = "11700213";

const product = demoProducts[0];

/** Each offer as a share of the average price, with its rating, reviews and delivery. */
const offers: Array<[name: string, ratio: number, rating: number, reviews: number, availability: string]> = [
  ["Продавец 1", 1.0, 4.9, 1840, "Завтра"],
  ["Продавец 2", 1.02, 4.8, 960, "Завтра"],
  ["Продавец 3", 0.99, 4.7, 412, "1–2 дня"],
  ["Продавец 4", 1.05, 4.9, 2210, "Сегодня"],
  ["Продавец 5", 0.97, 4.6, 133, "2–3 дня"],
  ["Продавец 6", 0.9, 4.4, 58, "3–5 дней"],
  ["Продавец 7", 0.87, 4.2, 21, "3–5 дней"],
];

const round10 = (value: number) => Math.round(value / 10) * 10;

export function getDemoCompetitors(kaspiSku: string): CompetitorsOverview | undefined {
  if (kaspiSku !== DEMO_COMPETITOR_SKU) return undefined;
  return {
    source: "DEMO DATA",
    status: "READY",
    refreshedAt: demoRefreshedAt(),
    kaspiSku,
    sellers: offers.map(([name, ratio, rating, reviews, availability]) => ({ name, price: round10(product.price * ratio), rating, reviews, availability })),
    alternatives: demoProducts.slice(1, 3).map((item, index) => ({ kaspiSku: `${Number(DEMO_COMPETITOR_SKU) + index + 1}`, name: item.name, price: item.price, sellerCount: 5 - index, saleQty: item.orders })),
  };
}

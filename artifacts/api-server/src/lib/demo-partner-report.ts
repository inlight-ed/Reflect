/**
 * The brand demo's one partners' report: orders by day from four neutral chains (the demo must not put
 * invented orders under a real company; the app translates the names). The overview, the campaign effect and
 * the report all read these rows, so their figures follow from one another.
 */
import { demoDay, demoRefreshedAt } from "./demo-clock";
import type { PartnerReport, PartnerRow } from "./partner-report";

const FIRST_DAY = Date.parse("2026-05-20T00:00:00Z");
const DAYS = 90; // the last one is 17 August, the day before the demo's snapshot
const DAY = 86_400_000;
/** Orders a day before the campaign, their growth over the 90 days and how strongly Beauty Pulse is felt. */
const CHAINS = [
  { partner: "Сеть 1", base: 27, growth: 0.22, lift: 1.25 },
  { partner: "Сеть 2", base: 25, growth: 0.16, lift: 1 },
  { partner: "Сеть 3", base: 20, growth: 0.12, lift: 0.9 },
  { partner: "Сеть 4", base: 15, growth: -0.12, lift: 0.4 },
];
const WEEK = [0.94, 0.92, 0.96, 0.99, 1.04, 1.1, 1.05];
/** Beauty Pulse runs from day 61 to day 74 (20 July to 2 August); half of the lift stays for two weeks after. */
const lift = (day: number) => (day < 61 ? 0 : day <= 74 ? 0.13 : 0.05);

export function demoPartnerReport(): PartnerReport {
  const rows: PartnerRow[] = [];
  for (let day = 0; day < DAYS; day += 1) {
    const date = demoDay(new Date(FIRST_DAY + day * DAY).toISOString().slice(0, 10));
    CHAINS.forEach((chain, index) => {
      const wobble = (((day * 37 + index * 17) % 11) - 5) / 100; // fixed, so the demo is the same for everyone
      const orders = chain.base * (1 + (chain.growth * day) / DAYS) * (1 + lift(day) * chain.lift) * WEEK[day % 7]! * (1 + wobble);
      rows.push({ day: date, partner: chain.partner, orders: Math.round(orders) });
    });
  }
  return { fileName: "demo-sales-report.csv", rowsProcessed: rows.length, uploadedAt: demoRefreshedAt(), rows };
}

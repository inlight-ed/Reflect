# Analytics UI standards (Blueprint v3, Phase 5)

How Reflect shows numbers: KPI blocks, changes, charts, tables, formats, periods, drill-down and trust cues. Section 1 is the audit of `main` (9 Dec 2026), section 2 the rules, section 3 the PRs that bring the code to the rules. Nothing in this document changes API, calculations or business logic: only how a value the API already sends is shown.

Related: `visual-direction.md` (C01), `interaction-patterns.md` (Phase 4), `ui-components.md`, `design-tokens.md`.

## 1. Audit

### 1.1 Where analytics live

| Screen | KPI blocks | Charts | Tables |
|---|---|---|---|
| Overview | `MetricCards` | `RevenueChart` (current vs previous), `SalesDashboard` (brand orders + one small chart per distributor) | — |
| Products | ad-hoc `.metric-card` | opportunity matrix (buttons, not Recharts) | products, seller table (`SellerTable`) |
| Advertising | `MetricCards` ×2 | — | 2 |
| Competitors | — | `MarketChart` (market by month) | segments, sellers |
| Content | — | — | card events |
| External media | campaign totals (ad-hoc) | — | campaigns, before / during / after |
| Media plans | plan totals (ad-hoc) | — | 2 |
| Data | ad-hoc `.metric-card` ×3 | — | imports |
| Settings | — | — | team (`workspace.tsx`) |

Four Recharts charts in three files (`components/seller.tsx`, `sales-dashboard.tsx`, `market.tsx`), one theme file (`lib/chart-theme.ts`), eleven tables, three KPI patterns.

### 1.2 Findings

| ID | Area | Finding | Where | Priority |
|---|---|---|---|---|
| AN-01 | Change | **A missing comparison is shown as growth.** With no previous period (or a zero one) the sales summary shows "+0%" in green. | `sales-dashboard.tsx:52,103` | P1 · ✅ AN-2 |
| AN-02 | Change | **Zero change is painted as success.** "≥ 0 → positive" is re-implemented in six places; five of them make 0 green, against C01-12 (zero is neutral, no arrow, no colour). `MetricCards` already follows C01-12 through `metricChangeTone`. | `sales-dashboard.tsx:103`, `content.tsx:84,113`, `external-media.tsx:68`, `market.tsx:45`, `seller.tsx:133` | P1 · ✅ AN-2 |
| AN-03 | Change | A missing change in Content events is coloured as positive (`changePct ?? 0`). | `content.tsx:113` | P1 · ✅ AN-2 |
| AN-04 | Format | Percent is built by hand (`formatNumber(x)` + `"%"`) on 18 lines across 11 files; `formatPercent` (takes a fraction) is used in one. The sign prefix `x > 0 ? '+' : ''` is repeated in 8 places. | see grep in PR AN-1 | P2 · ✅ AN-1 (#49) |
| AN-05 | Format | `formatCompactCurrency` formats Kazakh with Russian compact words ("1,2 тыс. ₸"), unlike `formatCurrency`, which has a Kazakh branch; Kazakh needs "мың" for thousands. | `lib/i18n.ts:138` | P2 · ✅ AN-1 (#49) |
| AN-06 | Missing | A value that is not there is a bare `'—'` in 33 places across 10 files; `MissingValue` (reason for screen readers and tooltip) is used in 2 components. | 10 files | P2 · ✅ AN-5 |
| AN-07 | KPI | Three KPI patterns: `MetricCards`, hand-built `.metric-card` (Products, Data), `.sales-summary-strip`, plus ad-hoc totals in External media and Media plans. Estimated / missing / partial states exist only in `MetricCards`. | | P2 · ✅ AN-3 |
| AN-08 | Chart | Chart colours are hex copies of tokens (`chart-theme.ts`), and the distributor series palette is a hex list picked **by position**, so a distributor changes colour when the list order changes (C01-13). | `chart-theme.ts:7`, `sales-dashboard.tsx:28` | P2 · ✅ AN-4 |
| AN-09 | Chart | Charts have no text alternative: no accessible name or summary; a screen reader gets nothing. | all four charts | P2 · ✅ AN-4 |
| AN-10 | Chart | Each chart builds its own card, head, legend and empty handling; a chart with one point or no points is handled differently in each. | 3 files | P3 · ✅ AN-4 |
| AN-11 | Table | Numbers are left-aligned (`.data-table th, td` have no numeric alignment), so digits do not line up; cell text colour is a literal (`#bfc6ce`). | `index.css:153-157` | P2 · ✅ AN-5 |
| AN-12 | Table | Column pinning and the scroll cue exist (C01 PR1) but are not written down as a rule for new tables. | `index.css:665,817` | P3 · ✅ AN-5 (`ui-components.md`) |
| AN-13 | Trust | Period, source and update time are shown by `PageHead`, `DataSourceBadge` and `DataFreshness`; blocks inside a page do not say when their period or source differs from the page's (e.g. market months vs the seller's period). | | P3 · ✅ AN-6 |

What already works and stays: `metricChangeTone` (C01-12), estimate badge on KPI cards, dashed "previous" line (a non-colour cue), "not comparable" months drawn faded with a legend, `formatMonthShort` / `formatMonthYear`, product drill-down kept in the URL (I-5), sticky first column and decision column on narrow screens.

## 2. Standards

### 2.1 Numbers and formats

One module for display formatting, `lib/format.ts` (money, counts and dates stay in `i18n.ts`):

| Value | Function | ru | kk | en |
|---|---|---|---|---|
| Money | `formatCurrency` | 1 234 567 ₸ | 1 234 567 ₸ | ₸1,234,567 |
| Money, compact (KPI, axis) | `formatCompactCurrency` | 1,2 млн ₸ | 1,2 млн ₸ (мың for thousands) | ₸1.2M |
| Count | `formatNumber` | 1 234 | 1 234 | 1,234 |
| Percent value | `formatPercentValue(pct)` | 12,5% | 12,5% | 12.5% |
| Share (a part of a whole) | `formatShare(fraction)` | 12,5% | 12,5% | 12.5% |
| Change | `formatChange(pct)` | +12,5% / −3,0% / 0% | same | +12.5% / −3.0% / 0% |
| Percentage points | `formatPoints(pp)` | +1,2 п.п. | +1,2 п.т. | +1.2 pp |
| Multiplier (ROAS) | `formatMultiplier` | 3,4x | 3,4x | 3.4x |
| Days | existing `metric.days` | | | |

- Change always has a sign; the minus is the real minus sign (U+2212), not a hyphen.
- One decimal for change and share, none for money and counts unless the value is below 10.
- Margins and shares that change are compared in percentage points, never in percent of percent.
- A value is never invented: missing → `MissingValue` with a reason (`notProvided`, `notCalculable`, `notApplicable`, `unknown`), never "0", "—" without a reason, or "+0%".

### 2.2 Change and tone

- One component, `Delta` (`components/delta.tsx`), shows every change: value, sign, arrow and tone; `changeTone` and `percentChange` are the shared rule and base check. `MetricCards` (now on `KpiTile`) keeps its arrow by the API's verdict, since spend going down is good news.
- Tone comes from one function (`metricChangeTone` generalised): what is "good" is the API's verdict (`positive`) or, for plain growth, the sign; **a change that rounds to zero is neutral**; a missing change is `MissingValue`, neutral.
- No comparison base (no previous period, previous is 0, months not comparable) → no change at all: `MissingValue reason="notCalculable"`, never 0.
- Colour is never the only cue: the arrow and the sign carry the direction.

### 2.3 KPI blocks

- One component, `KpiTile`, in one grid, `KpiGrid` (`MetricCards` becomes a thin wrapper over it). Anatomy: label (with glossary hint if the term has one) → value → `Delta` with the comparison named ("к прошлому периоду") → optional note.
- States: estimated (existing dashed badge), missing (`MissingValue`), partial (badge "частично" with what is missing in the tooltip), loading (skeleton of the same size), error (`BlockError` inside the tile row, not a page error).
- Strips like `.sales-summary-strip` and page totals use `KpiTile` with `size="sm"`.
- A tile that filters the page (Products' decision matrix) is `KpiTile` with `onClick` and `active`: a button with `aria-pressed`.
- Done in AN-3 (`components/kpi.tsx`): `MetricCards`, seller prices, Data, brand media, the Products matrix, the sales strip and the campaign totals. The media plan totals stay a definition list (`<dl>`): they are a plan's sums read as label and value, not KPIs with a change.

### 2.4 Charts

- **Colours from tokens.** New tokens in `tokens.css`: `--rf-chart-current` (accent), `--rf-chart-previous`, `--rf-chart-grid`, `--rf-chart-axis`, and a categorical palette `--rf-chart-cat-1 … 8`, checked for contrast on `--rf-color-surface-1` and distinct from success / warning / danger. `chart-theme.ts` reads them once instead of copying hex.
- **Stable series colours.** A series keeps its colour by key (hash of the series key into the palette, collisions resolved in order), not by position in the list.
- **Non-colour cues.** Previous period: dashed line. Not comparable / estimated: faded fill and a legend entry. Forecast (when published): dashed and labelled.
- **`ChartCard`.** One wrapper for every chart: title, legend, "data as of", body of fixed height, and the states — loading (skeleton of the same height), empty (`EmptyState` with the reason), one point (show the value as a KPI, not a lone dot), error (`BlockError`).
- **Text alternative.** The chart body is `role="img"` with an accessible name (title + period) and a one-line summary generated from the data (last value, change, min / max); the summary is also the chart's `aria-describedby`. A "Таблица" toggle under the chart shows the same points as a table for keyboard and screen-reader users.
- Axes: compact money on Y, short month or date on X (existing helpers), Y starts at zero for bars and areas.

### 2.5 Tables

- Numeric columns (`.num`): right-aligned header and cells, tabular numbers. Text columns left. Status column centred only if it holds one tag.
- Cell colours from tokens; the first column stays the strong one.
- Missing values: `MissingValue`. A missing value is never replaced by 0 (the demo product table used to show missing conversion, spend and ROAS as 0).
- `.table-wrap` is a positioning context, so the hidden reason inside `MissingValue` stays in the scroll area and never widens the page.
- Width: tables keep `min-width` and scroll inside `.table-wrap`; on narrow screens the first column is pinned and, where a table has a decision column, it is pinned to the right with the scroll cue (C01 PR1). New tables follow this, it is not per-table work.
- Sorting is **not** added now: no screen has a stated need. If one is defined, it uses a button in the header with `aria-sort`.

### 2.6 Periods, comparisons and trust

- The page period comes from `usePeriod`; a block whose period differs (market months, campaign windows, plan dates) says so in its head. Done in AN-6: the sales report names its months (`.block-scope`, "Месяцы отчёта: … Период страницы к нему не применяется"); the brand overview names RedStat and its date over seller prices and the campaign window over media; the market block already carries "RedStat · month".
- The comparison is always named next to the change (to the previous period / to last year), never implied.
- Source and freshness: the page shows them in `PageHead`; a block from another source (RedStat on Competitors) shows its own `DataSourceBadge`. Demo is always marked as demo (C01).

### 2.7 Drill-down

- A row or a mark that opens details is a button (`.row-link`) or a link, never a clickable `tr` (I-6). The picked item lives in the URL (`?sku=`, I-5) so back and reload keep it; the page period is kept on the way.

### Charts as built (AN-4)

- Colours: `--rf-chart-*` tokens in `styles/tokens.css`; `lib/chart-theme.ts` reads them once (fallbacks are the same values).
- A series keeps its colour by key: `seriesColors(keys)` hashes each name into the categorical palette and places keys in sorted order, so reordering a report does not repaint a partner.
- `components/chart-card.tsx`: title, legend, "data as of"; no points shows the reason, one point shows the value as a tile. The body is `role="img"` with the chart's title as its name and a one-line summary (`lib/chart-summary.ts`: span, last value and its change, lowest and highest with when). "Показать таблицей" shows the same points as a table.
- Moved: revenue (Overview), brand orders (sales report, the table lists every distributor), market dynamics. Distributor small multiples are named by their own summary; the brand chart's table holds their points.

## 3. Plan

One PR each, in this order. Each PR: screenshots before / after for the screens it touches, the checks from CI green, translations in ru / kk / en.

| PR | Scope | Fixes | Depends on |
|---|---|---|---|
| AN-1 ✅ #49 | `lib/format.ts`: `formatShare`, `formatChange`, `formatPoints`, `formatMultiplier`; Kazakh compact money; replace the hand-built percents and signs; unit tests for every format in three locales | AN-04, AN-05 | — |
| AN-2 ✅ | `Delta` + one tone rule; fix the six "≥ 0 → positive" places, the "+0%" sales summary and the missing Content change; e2e: zero is neutral, no base is "—" | AN-01, AN-02, AN-03 | AN-1 |
| AN-3 ✅ | `KpiTile` / `KpiGrid`; `MetricCards`, Products, Data, the sales strip and the totals move to it; partial state | AN-07 | AN-2 |
| AN-4 ✅ | Chart tokens and palette, `chart-theme.ts` on tokens, stable colours by key, `ChartCard` with states and text alternative; the four charts move to it | AN-08, AN-09, AN-10, C01-13 | AN-1 |
| AN-5 ✅ | Tables: `.num` alignment, cell colours on tokens, `MissingValue` instead of bare "—" in tables and KPI; table rule written into `ui-components.md` | AN-06, AN-11, AN-12 | AN-1 |
| AN-6 ✅ | Block-level period / source where it differs from the page; update this document to "done" | AN-13 | AN-3, AN-4 |

Phase 5 is done when AN-1 to AN-6 are merged and every finding in 1.2 is marked fixed here.

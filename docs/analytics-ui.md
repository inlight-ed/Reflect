# Analytics UI standards

How Reflect shows numbers: formats, changes, KPI blocks, charts, tables, periods and drill-down. Look: [`DESIGN.md`](../DESIGN.md). Behaviour: [`interaction-patterns.md`](interaction-patterns.md). Components: [`ui-components.md`](ui-components.md).

## 1. Numbers and formats

One module for display formatting, `lib/format.ts` (money, counts and dates stay in `i18n.ts`):

| Value | Function | ru | kk | en |
|---|---|---|---|---|
| Money | `formatCurrency` | 1 234 567 ₸ | 1 234 567 ₸ | ₸1,234,567 |
| Money, compact (KPI, axis) | `formatCompactCurrency` | 1,2 млн ₸ | 1,2 млн ₸ (мың for thousands) | ₸1.2M |
| Count | `formatNumber` | 1 234 | 1 234 | 1,234 |
| Percent value | `formatPercentValue(pct)` | 12,5% | 12,5% | 12.5% |
| Share (a part of a whole) | `formatShare(fraction)` | 12,5% | 12,5% | 12.5% |
| Change | `formatChange(pct)` | +12,5% / −3,0% / 0% | same | +12.5% / −3.0% / 0% |
| Multiplier (ROAS) | `formatMultiplier` | 3,4x | 3,4x | 3.4x |
| Days | existing `metric.days` | | | |

- Change always has a sign; the minus is the real minus sign (U+2212), not a hyphen.
- One decimal for change and share, none for money and counts unless the value is below 10.
- Margins and shares that change are compared in percentage points, never in percent of percent.
- A value is never invented: missing → `MissingValue` with a reason (`notProvided`, `notCalculable`, `notApplicable`, `unknown`), never "0", "—" without a reason, or "+0%".

## 2. Change and tone

- One component, `Delta` (`components/delta.tsx`), shows every change: value, sign, arrow and tone; `changeTone` and `percentChange` are the shared rule and base check. `MetricCards` keeps its arrow by the API's verdict, since spend going down is good news.
- Tone comes from one function (`metricChangeTone`): what is "good" is the API's verdict (`positive`) or, for plain growth, the sign; **a change that rounds to zero is neutral**; a missing change is `MissingValue`, neutral.
- No comparison base (no previous period, previous is 0, months not comparable) → no change at all: `MissingValue reason="notCalculable"`, never 0.
- Colour is never the only cue: the arrow and the sign carry the direction.

## 3. KPI blocks

- One component, `KpiTile`, in one grid, `KpiGrid` (`MetricCards` is a thin wrapper over it). Anatomy: label (with glossary hint if the term has one) → value → `Delta` with the comparison named ("к прошлому периоду") → optional note.
- States: estimated (existing dashed badge), missing (`MissingValue`), partial (badge "частично" with what is missing in the tooltip), loading (skeleton of the same size), error (`BlockError` inside the tile row, not a page error).
- Strips like `.sales-summary-strip` and page totals use `KpiTile` with `size="sm"`.
- A tile that filters the page (Products' decision matrix) is `KpiTile` with `onClick` and `active`: a button with `aria-pressed`.
- The media plan totals stay a definition list (`<dl>`): they are a plan's sums read as label and value, not KPIs with a change.

## 4. Charts

- **Colours from tokens.** Tokens in `tokens.css`: `--rf-chart-current` (accent), `--rf-chart-previous`, `--rf-chart-grid`, `--rf-chart-axis`, and a categorical palette `--rf-chart-cat-1 … 8`, checked for contrast on `--rf-color-surface-1` and distinct from success / warning / danger. `chart-theme.ts` reads them once instead of copying hex.
- **Stable series colours.** A series keeps its colour by key (hash of the series key into the palette, collisions resolved in order), not by position in the list.
- **Non-colour cues.** Previous period: dashed line. Not comparable / estimated: faded fill and a legend entry. Forecast (when published): dashed and labelled.
- **`ChartCard`.** One wrapper for every chart: title, legend, "data as of", body of fixed height, and the states: loading (skeleton of the same height), empty (`EmptyState` with the reason), one point (show the value as a KPI, not a lone dot), error (`BlockError`).
- **Text alternative.** The chart body is `role="img"` with an accessible name (title + period) and a one-line summary generated from the data (last value, change, min / max); the summary is also the chart's `aria-describedby`. A "Таблица" toggle under the chart shows the same points as a table for keyboard and screen-reader users.
- Axes: compact money on Y, short month or date on X (existing helpers), Y starts at zero for bars and areas.

## 5. Tables

- Numeric columns (`.num`): right-aligned header and cells, tabular numbers. Text columns left. Status column centred only if it holds one tag.
- Cell colours from tokens; the first column stays the strong one.
- Missing values: `MissingValue`. A missing value is never replaced by 0.
- `.table-wrap` is a positioning context, so the hidden reason inside `MissingValue` stays in the scroll area and never widens the page.
- Width: tables keep `min-width` and scroll inside `.table-wrap`; on narrow screens the first column is pinned and, where a table has a decision column, it is pinned to the right with the scroll cue. New tables follow this, it is not per-table work.
- Sorting is **not** added now: no screen has a stated need. If one is defined, it uses a button in the header with `aria-sort`.

## 6. Periods, comparisons and trust

- The page period comes from `usePeriod`; a block whose period differs (market months, campaign windows, plan dates) says so in its head. The sales report names its months (`.block-scope`, "Месяцы отчёта: …"); the brand overview names RedStat and its date over seller prices and the campaign window over media; the market block already carries "RedStat · month".
- The comparison is always named next to the change (to the previous period / to last year), never implied.
- Source and freshness: the page shows them in `PageHead`; a block from another source (RedStat on Competitors) shows its own `DataSourceBadge`. Demo is always marked as demo.

## 7. Drill-down

- A row or a mark that opens details is a button (`.row-link`) or a link, never a clickable `tr`. The picked item lives in the URL (`?sku=`) so back and reload keep it; the page period is kept on the way.

### Charts in code

- Colours: `--rf-chart-*` tokens in `styles/tokens.css`; `lib/chart-theme.ts` reads them once (fallbacks are the same values).
- A series keeps its colour by key: `seriesColors(keys)` hashes each name into the categorical palette and places keys in sorted order, so reordering a report does not repaint a partner.
- `components/chart-card.tsx`: title, legend, "data as of"; no points shows the reason, one point shows the value as a tile. The body is `role="img"` with the chart's title as its name and a one-line summary (`lib/chart-summary.ts`: span, last value and its change, lowest and highest with when). "Показать таблицей" shows the same points as a table.
- Distributor small multiples are named by their own summary; the brand chart's table holds their points.

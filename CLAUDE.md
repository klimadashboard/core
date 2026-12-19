# Klimadashboard – Chart Authoring Guide

## Structure

Every chart is a directory under `src/lib/components/charts/custom/<chartName>/` with two files:

- **`config.ts`** — server-side: fetch data, return `ChartData`
- **`index.svelte`** — client-side: render the chart

The system auto-discovers any `config.ts` that exports `fetchChartData`. No registration needed.

**Reference charts:**
- Simple line: `co2PriceHistory` — minimal config + primitives usage
- Stacked area: `historicalEmissions` — multi-series with Legend
- Stat cards: `renewablesTypes` — no SVG chart, custom layout

---

## `config.ts`

Must export `fetchChartData(params: ChartFetchParams): Promise<ChartData | null>`.

**Critical:** always pass the `fetch` param from `ChartFetchParams` to every HTTP call — it enables the 4h response cache. Never use `globalThis.fetch`.

```ts
export async function fetchChartData({ fetch, regionId, translations }: ChartFetchParams): Promise<ChartData | null> {
  const res = await fetch('https://...');
  if (!res.ok || !data.length) return null;
  return {
    raw: data,
    table: { columns, rows: data, filename: 'my-chart' },
    placeholders: { lastValue: formatNumber(data.at(-1).value, 1) },
    meta: { source: 'Source Name', updateDate: '...' }
  };
}
```

`TableColumn` fields: `key`, `label`, `align?: 'left'|'center'|'right'`, `format?: (v) => string`.

---

## `index.svelte`

Required props — always exactly these two:

```svelte
export let region: Region | null = null;
export let onChartData: ((data: ChartData | null, failed?: boolean) => void) | undefined = undefined;
```

Call `onChartData(data)` on success, `onChartData(null)` when the region has no data, and `onChartData(null, true)` when loading failed: the card then stays on the region page and shows your error instead of disappearing.

Always handle all three states: loading skeleton, error, empty data.

```svelte
{#if loading}
  <div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
  <div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
{:else if !data.length}
  <div class="h-[300px] flex items-center justify-center text-gray-500">Keine Daten verfügbar</div>
{:else}
  <!-- chart -->
{/if}
```

---

## Chart primitives

Import from `$lib/components/charts/primitives`. Available: `Chart`, `AxisX`, `AxisY`, `Line`, `Area`, `BarY`, `BarStack`, `Tooltip`, `Legend`, `RuleX`, `RuleY`.

`<Chart>` handles responsive sizing, D3 scales, and hover. Key props:

| Prop | Default | Notes |
|---|---|---|
| `data` | `[]` | array of data points |
| `x` | `'x'` | field name for x |
| `y` | `'y'` | field name(s) for y |
| `xType` | `'linear'` | `'band'` for bar charts |
| `height` | `300` | px |
| `yMin/yMax` | auto | pin axis bounds |
| `margin` | `{top:15,right:20,bottom:35,left:55}` | adjust left for label width |

Slot props from `slot="default"`: `xScale`, `yScale`, `xDomain`, `innerWidth`, `innerHeight`, `bandwidth`, `hover`.

Use the two-pass AxisY pattern so grid lines render behind marks, labels on top:
```svelte
<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
<!-- marks here -->
<AxisY mode="labels" {yScale} {innerWidth} {innerHeight} format={...} unit="GW" />
```

---

## UI components

Import from `$lib/components/ui`. All components are WCAG 2.1 AA compliant and dark-mode ready.

| Component | Props | Usage |
|---|---|---|
| `Toggle` | `label`, `bind:checked`, `disabled?` | On/off switch |
| `Select` | `label`, `bind:value`, `options`, `hideLabel?`, `small?`, `disabled?` | Dropdown — options: `{value, label, group?}[]` |
| `RangeSlider` | `label`, `bind:value`, `min`, `max`, `step?`, `format?`, `hideLabel?`, `disabled?` | Slider with visible value |
| `Checkbox` | `label`, `bind:checked`, `disabled?` | Single checkbox |

All emit a `change` event with the new value. Example:

```svelte
import { Toggle, Select, RangeSlider } from '$lib/components/ui';

<Select label="Jahr" bind:value={year} options={years.map(y => ({ value: y, label: String(y) }))} hideLabel />
<Toggle label="Pro Kopf" bind:checked={perCapita} />
<RangeSlider label="Jahr" bind:value={year} min={1990} max={2024} format={(v) => String(v)} />
```

### Toggling between views/modes → always `Switch`

For a toggle between a few views or modes (e.g. "Ganzes Jahr / Jeweils bis …", "Absolut / Pro Kopf"),
always use `$lib/components/Switch.svelte` (segmented control), never radio buttons or hand-rolled
buttons. Dropdowns (`Select` / `<select>`) are fine for picking a value such as a year, region or
reference period.

`Switch` does **not** update `activeView` itself: pass `activeView` and set it in `on:itemClick`
(`bind:activeView` alone does nothing on click). Keys must be strings.

```svelte
import Switch from '$lib/components/Switch.svelte';

<Switch
  label="Ansicht"
  views={[{ key: 'day', label: 'Tag' }, { key: 'year', label: 'Jahr' }]}
  activeView={view}
  on:itemClick={(e) => (view = e.detail)}
/>
```

---

## Population

Never read `regions.population` (deprecated, will be dropped). Use `$lib/utils/population` — it reads the Directus `population` table (one row per region and Stichtag, history since 1990/2002):

- `withPopulation(regions, fetch)` / `withRegionPopulation(region, fetch)` — sets `population` + `populationYear` (latest value)
- `getLatestPopulation(ids, fetch)` → `Map<id, {year, period, value}>`
- `getPopulationSeries(ids, fetch)` → `Map<id, PopulationPoint[]>`; `populationInYear(series, year, { nearest })` for per-capita time series

A row counts for the calendar year of its Stichtag (DE 31.12., AT 1.1.). Data is imported with `klimadashboard-flow/manual/import-population.py`.

---

## Formatters

Always use `$lib/utils/formatters` — never hand-roll number formatting.

`formatNumber(v, decimals?)` · `formatPercent(v)` · `formatCO2(tons)` · `formatPower(kw)` · `formatDate(date)` · `formatArea(km2)` · `formatPopulation(v)`

---

## Styling

**Tailwind only — no `<style>` blocks.** Always add `dark:` variants for background and text colors.

Form fields (text, number, date, `<select>`) always use the shared pill style from `app.css`: `class="input"`, plus `input-sm` for compact chart controls and `input-filled` on forms with a solid background. Don't hand-roll borders or corner radii for fields.

Responsive margins: use `bind:clientWidth` on the container and reduce left/right margins below 500px.

---

## Colors & accessibility

Semantic sector colors (match Tailwind config):

| Sector | Hex |
|---|---|
| Energy | `#BD3737` |
| Buildings | `#4880A8` |
| Industry | `#616480` |
| Agriculture | `#65987D` |
| Mobility/Transport | `#EE9A30` |
| Waste | `#B7693D` |
| F-gases | `#4D9DAE` |

Every colour that carries data (bar, line, area, legend swatch) must reach **3:1 on both the light card (white) and the dark card (gray-900 `#18181B`) with one value** — fix it at the source (Tailwind config, Directus category colour, code constant), not with a dark-mode variant. The styleguide (`/org/styleguide`, "Farben") shows the ratios. Exceptions, by editorial choice (darkened they look mustard/brown, ~2–2.3:1 on white): PV `#E0A906`, Mobility/Transport `#EE9A30`, Strom `#E5A91E`, Schnellladepunkte and ÖPNV in the modal split `#EBAA00` (labels on such fills: `textOnFill`) — listed in `KEEP_AS_IS` in `themedColor.ts`. `graphicFillVars`/`graphicLineVars` in `$lib/utils/themedColor` are a runtime safety net, not a substitute.

For multi-series without sector semantics, use the ColorBrewer-derived palettes in `tailwind.config.cjs`: green (100–1000), blue (100–1000), red (100–1000). As a single data colour only steps that pass 3:1 on both cards: green-700, blue-600/700, red-600/700; lighter or darker steps only in maps/heatmaps with a legend.

**A11y rules:**
- Never differentiate series by color alone — also vary line dash, labels, or marker shape
- Always show a `<Legend>` for multi-series charts
- Tooltip must show the actual value (not just a color swatch)
- Avoid red+green as the only pair (color-blind unsafe)

---

# Data conventions

Apply to every dataset, CSV/TSV, database table and import script for Klimadashboard.

## General rules

- All variables, files, folders and datasets are **written in English**.
- Use **snake_case** (split_by_underscore) for variables, files and folders.
  - Correct: `01a_emissions_production`, `country_code`
  - Incorrect: `01a-emissionsProduction`, `countryCode`
- **Missing values: leave the field empty.** No `NA`, `-`, `n/a` or other strings in the final file (`null` in the database). If a gap needs explaining, add a README file.
- **Decimal separator: dot (`.`).** **No thousands separator.**
- **Cell separator: semicolon (`;`).**
- **Encoding: UTF-8**, so `ä`, `ö`, `ü` are kept.
- Prefer **long format** over wide format. If unsure, ask the dev team in the `#development` Slack channel.
- **GHG emissions are given in tons**, never Mt or Gt: `1056456`, not `1.056456`.
- **Regions are given as the region ID** from the Klimadashboard database (regions table). An extra `region_name` column (Burgenland, Wien, …) may be kept for readability.

## Typography

Use the type-role utilities from `src/lib/app.css` — never hand-combine `text-*` size, `font-*` weight, `uppercase`/`tracking-*` or grey text colors. Overview with live examples: `/org/styleguide/typografie`.

| Class | Use |
|---|---|
| `t-title` | Page title (H1), once per page |
| `t-title-sm` | Page title that sits inside a tile or card (regional dashboard intro tile, map overlay box) |
| `t-section` | Section heading (H2) |
| `t-headline` | Chart statement above a chart (full sentence, regular weight) |
| `t-label` | Card titles, eyebrows, group headings in menus/panels — sentence case, may carry the sector color + icon |
| `t-display` / `t-display-sm` | Key numbers (Barlow Condensed 500); color from the data |
| `t-lead` | Intro text under H1/H2 |
| `t-body` | Default text |
| `t-small` | Controls, legends, tooltips, tables — incl. labels of toggles, sliders, selects, checkboxes and ghost buttons (never bold) |
| `t-meta` | Source, data date, axis ticks, footnotes — the only muted text |

Rules:
- Weights: only `font-normal` and `font-semibold` (Barlow 400/600 are loaded; `font-medium` renders as 400, `font-bold` as 600, `font-light` as 200).
- No `uppercase` + `tracking-*` eyebrows. No `text-gray-*` or `opacity-*` to mute text: hierarchy comes from size and weight; `t-meta` is the single muted tone (derived from `currentColor`).
- Roles carry no color; text inherits ink. Color for emphasis comes from the data (sector/series color), green only for links/brand.

---

## Commonly used variables

| Variable | Rule | Example |
|---|---|---|
| `date` | ISO 8601 | `2023-01-31` |
| `date` (with time) | Optional; ISO 8601 with UTC offset | `2023-01-31T17:29:55+00:00` |
| `year` | four digits | `2023` |
| `state` | Country as 2-letter code (ISO 3166-1 alpha-2), not 3-letter | `AT`, `DE` |
| `region` | Region ID from the Klimadashboard database ([how to find it](https://wiki.klimadashboard.org/doc/database-McNwRkly5C#h-how-to-get-the-klimadashboard-region-ids)) | |
| `value` | Always a number (float), never a string; no quotes around values in CSVs; empty if not provided. Emissions in tons; all other values need a separate `unit` column stating the unit. In general, prefer smaller units over bigger ones. | `1`, `10`, `10.1` |
| `postcode` | Number only, no country prefix or letters | `1010` |

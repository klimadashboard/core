<!--
	Bar chart: number of climate index days (summer days, heat days, …) per year
	for one weather station. Uses the daily data already loaded by the temperature chart.
-->
<script lang="ts">
	import { Chart, AxisX, AxisY, BarY, Tooltip, Legend } from '$lib/components/charts/primitives';
	import Switch from '$lib/components/Switch.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import { countNormal, fieldForType, type MonthlyStats, type Period } from './climateNormals';

	type DailyRow = Record<string, any>;
	type YearRow = {
		year: number;
		value: number | null;
		missing: number;
		incomplete: boolean;
		current: boolean;
		// Finished year without data or with more than MAX_MISSING_DAYS missing days: drawn as 0 with a gap marker
		gap: boolean;
		plot: number;
	};

	export let data: DailyRow[] = [];
	export let type: { key: string; label: string; color: string };
	export let isDay: (key: string, d: DailyRow) => boolean;
	export let stationName: string = '';
	// Monthly statistics and reference period shared with the cards (WMO normals, see climateNormals.ts)
	export let stats: MonthlyStats;
	export let referencePeriod: Period | null = null;

	// A year with more missing days than this is shown as incomplete
	const MAX_MISSING_DAYS = 5;
	const REFERENCE_COLOR = '#6B7280'; // gray-500, readable in light and dark mode

	let mode: 'full' | 'ytd' = 'full';
	let width = 0;
	const uid = Math.random().toString(36).slice(2, 8);
	const hatchId = `weather-days-hatch-${uid}`;
	const gapHatchId = `weather-days-gap-${uid}`;

	const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

	// Number of days from 1 January up to and including MM-DD
	function dayOfYear(year: number, md: string): number {
		const safeMd = md === '02-29' && !isLeap(year) ? '02-28' : md;
		const [m, d] = safeMd.split('-').map(Number);
		return Math.round((Date.UTC(year, m - 1, d) - Date.UTC(year, 0, 1)) / 86400000) + 1;
	}

	function aggregate(
		rows: DailyRow[],
		key: string,
		field: string,
		mode: 'full' | 'ytd',
		cutoff: string,
		lastYear: number
	): YearRow[] {
		const byYear = new Map<number, { count: number; valid: number }>();
		for (const d of rows) {
			const date = String(d.date);
			if (mode === 'ytd' && date.slice(5, 10) > cutoff) continue;
			const year = Number(date.slice(0, 4));
			let entry = byYear.get(year);
			if (!entry) {
				entry = { count: 0, valid: 0 };
				byYear.set(year, entry);
			}
			if (d[field] == null) continue;
			entry.valid++;
			if (isDay(key, d)) entry.count++;
		}
		if (!byYear.size) return [];

		const result: YearRow[] = [];
		for (let year = Math.min(...byYear.keys()); year <= lastYear; year++) {
			const entry = byYear.get(year) ?? { count: 0, valid: 0 };
			const current = year === lastYear;
			const expected =
				current || mode === 'ytd' ? dayOfYear(year, cutoff) : isLeap(year) ? 366 : 365;
			const missing = Math.max(0, expected - entry.valid);
			const value = entry.valid ? entry.count : null;
			const incomplete = missing > MAX_MISSING_DAYS;
			const gap = !current && (value == null || incomplete);
			result.push({ year, value, missing, incomplete, current, gap, plot: gap ? 0 : (value ?? 0) });
		}
		// Start at the first year with measurements; later years without data stay on the axis as gaps
		const first = result.findIndex((r) => r.value != null);
		return first === -1 ? [] : result.slice(first);
	}

	$: lastDate = data.length ? String(data[data.length - 1].date).slice(0, 10) : '';
	$: lastYear = Number(lastDate.slice(0, 4));
	$: cutoff = lastDate.slice(5, 10);
	$: cutoffLabel = lastDate ? `${Number(lastDate.slice(8, 10))}.${Number(lastDate.slice(5, 7))}.` : '';

	$: field = fieldForType(type.key);
	$: years = aggregate(data, type.key, field, mode, cutoff, lastYear);
	$: referenceValue = referencePeriod
		? countNormal(stats, type.key, referencePeriod, mode === 'ytd' ? cutoff : undefined)
		: null;
	$: reference =
		referencePeriod && referenceValue != null
			? { start: referencePeriod[0], end: referencePeriod[1], value: referenceValue }
			: null;

	$: completeBars = years.filter((r) => !r.current && !r.gap);
	$: currentBar = years.find((r) => r.current);
	$: hasAnyDay = years.some((r) => (r.value ?? 0) > 0);
	$: yMax = Math.max(5, reference?.value ?? 0, ...years.map((r) => r.plot));
	$: hasGaps = years.some((r) => r.gap);

	// Consecutive gap years merged into runs, each marked once along the x axis
	function gapRuns(rows: YearRow[]): Array<{ start: number; end: number }> {
		const runs: Array<{ start: number; end: number }> = [];
		for (const r of rows) {
			if (!r.gap) continue;
			const last = runs[runs.length - 1];
			if (last && last.end === r.year - 1) last.end = r.year;
			else runs.push({ start: r.year, end: r.year });
		}
		return runs;
	}
	$: gaps = gapRuns(years);

	$: narrow = width < 500;
	// Extra top margin: the current-year label sits above the plot area, never on top of bars
	$: margin = { top: 34, right: narrow ? 8 : 20, bottom: 30, left: narrow ? 32 : 45 };
	$: decadeStep = narrow ? 20 : 10;
	// Skip a decade tick that would overlap the label of the current year
	$: minTickGap = Math.max(5, Math.ceil(years.length / (narrow ? 8 : 15)));
	$: yearTicks = [
		...years.map((r) => r.year).filter((y) => y % decadeStep === 0 && lastYear - y >= minTickGap),
		lastYear
	];

	$: modeViews = [
		{ key: 'full', label: 'Ganzes Jahr' },
		{ key: 'ytd', label: `Jeweils bis ${cutoffLabel}` }
	];

	// Slot scales are typed as a union (linear | band); here x is always a band scale
	const barRight = (xScale: any, year: number): number =>
		(xScale(year) ?? 0) + xScale.bandwidth();
	const yPos = (yScale: any, value: number): number => yScale(value);

	// German dative plural for the legend: "Tropennächte" → "Tropennächten"
	const dativePlural = (label: string): string => (label.endsWith('e') ? `${label}n` : label);

	function periodLabel(row: YearRow): string {
		if (row.current) return `bis ${cutoffLabel}${row.year}`;
		return mode === 'ytd' ? `bis ${cutoffLabel}` : 'im ganzen Jahr';
	}

	function tooltipItems(row: YearRow) {
		const items: Array<{ label: string; value: string; color?: string }> = [
			{
				label: `${type.label} ${periodLabel(row)}`,
				value: row.gap ? 'Datenlücke' : formatNumber(row.value ?? 0),
				color: type.color
			}
		];
		if (row.missing > 0) {
			items.push({ label: 'Fehlende Messtage', value: formatNumber(row.missing) });
		}
		if (reference) {
			items.push({
				label: `Ø ${reference.start}–${reference.end}`,
				value: formatNumber(reference.value, 1),
				color: REFERENCE_COLOR
			});
		}
		return items;
	}
</script>

<div class="mt-6" bind:clientWidth={width}>
	<div class="flex flex-wrap items-end justify-between gap-2 mb-2">
		<h4 class="text-lg font-semibold text-gray-900 dark:text-gray-100">
			{type.label} pro Jahr{stationName ? ` für ${stationName}` : ''}
		</h4>
		<Switch
			label="Zählweise"
			views={modeViews}
			activeView={mode}
			on:itemClick={(e) => (mode = e.detail)}
		/>
	</div>

	{#if !years.length}
		<div class="h-[300px] flex items-center justify-center text-gray-500 dark:text-gray-400">
			Keine Daten verfügbar
		</div>
	{:else if !hasAnyDay}
		<div class="h-[300px] flex items-center justify-center text-gray-500 dark:text-gray-400">
			An dieser Station wurden bisher keine {type.label} gemessen.
		</div>
	{:else}
		<Chart data={years} x="year" y="plot" xType="band" padding={0.15} height={300} yMin={0} {yMax} {margin}>
			<svelte:fragment let:xScale let:yScale let:xDomain let:innerWidth let:innerHeight let:hover>
				<defs>
					<pattern id={hatchId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
						<line x1="0" y1="0" x2="0" y2="5" stroke={type.color} stroke-width="3" />
					</pattern>
					<pattern id={gapHatchId} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
						<line x1="0" y1="0" x2="0" y2="4" stroke={REFERENCE_COLOR} stroke-width="1.5" />
					</pattern>
				</defs>

				<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />

				<BarY data={completeBars} x="year" y="value" {xScale} {yScale} {hover} color={type.color} />
				{#if currentBar}
					<BarY
						data={[currentBar]}
						x="year"
						y="plot"
						{xScale}
						{yScale}
						{hover}
						color={mode === 'full' ? `url(#${hatchId})` : type.color}
					/>
					<text
						x={barRight(xScale, currentBar.year)}
						y="-12"
						text-anchor="end"
						paint-order="stroke"
						stroke-width="4"
						stroke-linejoin="round"
						class="text-xs font-semibold fill-gray-900 stroke-white dark:fill-white dark:stroke-gray-900"
					>
						{currentBar.year}: {formatNumber(currentBar.value ?? 0)}{mode === 'full' ? ' (bisher)' : ''}
					</text>
				{/if}

				{#if reference}
					<line
						x1="0"
						x2={innerWidth}
						y1={yPos(yScale, reference.value)}
						y2={yPos(yScale, reference.value)}
						stroke={REFERENCE_COLOR}
						stroke-width="2"
						stroke-dasharray="6 4"
					/>
					<text
						x="4"
						y={yPos(yScale, reference.value) - 6}
						paint-order="stroke"
						stroke-width="3"
						class="text-xs font-semibold fill-gray-700 stroke-white dark:fill-gray-200 dark:stroke-gray-900"
					>
						Ø {reference.start}–{reference.end}: {formatNumber(reference.value, 1)}
					</text>
				{/if}

				<AxisX {xScale} {xDomain} {innerWidth} {innerHeight} tickCount={1} forceTicks={yearTicks} />
				<!-- Years with a data gap keep their place on the axis: shown as 0 with a hatched marker -->
				{#each gaps as run (run.start)}
					<rect
						x={xScale(run.start) ?? 0}
						y={innerHeight - 7}
						width={Math.max(3, barRight(xScale, run.end) - (xScale(run.start) ?? 0))}
						height="7"
						fill={`url(#${gapHatchId})`}
						stroke={REFERENCE_COLOR}
						stroke-width="0.75"
						aria-hidden="true"
					/>
				{/each}
				<AxisY mode="labels" {yScale} {innerWidth} {innerHeight} format={(v) => formatNumber(v)} unit="Tage" />
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover>
				{#if hover.x !== null}
					{@const row = years.find((r) => r.year === hover.x)}
					{#if row}
						<Tooltip visible x={hover.clientX} y={hover.clientY} title={String(row.year)} items={tooltipItems(row)} />
					{/if}
				{/if}
			</svelte:fragment>
		</Chart>

		<div class="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
			<Legend
				items={[
					{ key: 'complete', label: `Anzahl an ${dativePlural(type.label)}`, color: type.color },
					...(reference
						? [{ key: 'reference', label: `Ø ${reference.start}–${reference.end}`, color: REFERENCE_COLOR, dashed: true }]
						: [])
				]}
			/>
			{#if hasGaps}
				<div class="inline-flex items-center gap-1.5 text-sm">
					<svg width="12" height="12" aria-hidden="true">
						<rect x="0.5" y="0.5" width="11" height="11" fill={`url(#${gapHatchId})`} stroke={REFERENCE_COLOR} stroke-width="0.75" />
					</svg>
					<span class="text-gray-700 dark:text-gray-300">Datenlücke (keine Zählung)</span>
				</div>
			{/if}
			{#if currentBar && mode === 'full'}
				<div class="inline-flex items-center gap-1.5 text-sm">
					<svg width="12" height="12" aria-hidden="true">
						<rect width="12" height="12" fill={`url(#${hatchId})`} />
					</svg>
					<span class="text-gray-700 dark:text-gray-300">{currentBar.year} (läuft noch)</span>
				</div>
			{/if}
		</div>
	{/if}
</div>

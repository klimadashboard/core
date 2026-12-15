<!--
	Bar chart: days per year meeting a climate index (Sommertage, Hitzetage, …) at one station,
	with the average of the first fully covered reference period as a dashed line, labelled
	right of the last bar (like the end labels of the cumulative charging/storage views).
-->
<script lang="ts">
	import { Chart, AxisX, AxisY, BarY, Tooltip, Legend, RuleY } from '$lib/components/charts/primitives';
	import Switch from '$lib/components/Switch.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import { countPerYear, formatMd, periodAverage, type ClimateIndex, type YearCount } from '$lib/weather/analysis';
	import { REFERENCE_PERIODS } from '$lib/weather/config';
	import type { DailyRow } from '$lib/weather/types';

	export let rows: DailyRow[] = [];
	export let index: ClimateIndex;
	export let mode: 'full' | 'ytd' = 'full';
	/** Show the full-year / year-to-date switch */
	export let showModeSwitch = true;
	/** Computed rows, for the card's table */
	export let years: YearCount[] = [];
	export let reference: { start: number; end: number; value: number } | null = null;

	const REFERENCE_COLOR = '#6B7280';
	const hatchId = `days-hatch-${Math.random().toString(36).slice(2, 8)}`;
	let width = 0;

	$: last = rows[rows.length - 1];
	$: cutoffLabel = last ? formatMd(last.md) : '';
	$: years = countPerYear(rows, index, mode === 'ytd' && last ? last.md : null);
	$: reference = (() => {
		// Oldest period first: it shows the change best
		for (const period of REFERENCE_PERIODS.filter(([s, e]) => e < (last?.year ?? 0))) {
			const value = periodAverage(years, period);
			if (value != null) return { start: period[0], end: period[1], value };
		}
		return null;
	})();

	$: bars = years.filter((r) => r.value != null);
	$: completeBars = bars.filter((r) => !r.current && !r.incomplete);
	$: incompleteBars = bars.filter((r) => !r.current && r.incomplete);
	$: currentBar = bars.find((r) => r.current);
	$: hasAnyDay = bars.some((r) => (r.value ?? 0) > 0);
	$: yMax = Math.max(5, reference?.value ?? 0, ...bars.map((r) => r.value ?? 0));

	$: narrow = width < 500;
	// Room right of the last bar for the reference label ("Ø 1961–1990" / value)
	$: labelSize = narrow ? 11 : 12;
	const LABEL_GAP = 6;
	$: referenceTitle = reference ? `Ø ${reference.start}–${reference.end}` : '';
	$: labelRoom = reference ? LABEL_GAP + Math.ceil(referenceTitle.length * labelSize * 0.55) + 4 : narrow ? 8 : 20;
	$: margin = { top: 34, right: labelRoom, bottom: 30, left: narrow ? 32 : 45 };
	$: decadeStep = narrow ? 20 : 10;
	$: lastYear = last?.year ?? 0;
	$: minTickGap = Math.max(5, Math.ceil(bars.length / (narrow ? 8 : 15)));
	$: yearTicks = [...bars.map((r) => r.year).filter((y) => y % decadeStep === 0 && lastYear - y >= minTickGap), lastYear];

	$: modeOptions = [
		{ value: 'full', label: 'Ganzes Jahr' },
		{ value: 'ytd', label: `Jeweils bis ${cutoffLabel}` }
	];

	// Slot scales are typed as a union (linear | band); here x is always a band scale
	const barRight = (xScale: any, year: number): number => (xScale(year) ?? 0) + xScale.bandwidth();
	/** Reference label: centred on the line, kept clear of the x axis */
	const labelY = (yScale: any, value: number, innerHeight: number, size: number): number =>
		Math.min(yScale(value), innerHeight - size - 6);

	function tooltipItems(row: YearCount) {
		const period = row.current ? `bis ${cutoffLabel}${row.year}` : mode === 'ytd' ? `bis ${cutoffLabel}` : 'im ganzen Jahr';
		const items: Array<{ label: string; value: string; color?: string }> = [
			{ label: `${index.label} ${period}`, value: row.value == null ? 'keine Daten' : formatNumber(row.value), color: index.color }
		];
		if (row.missing > 0) items.push({ label: 'Fehlende Messtage', value: formatNumber(row.missing) });
		if (reference)
			items.push({ label: `Ø ${reference.start}–${reference.end}`, value: formatNumber(reference.value, 1), color: REFERENCE_COLOR });
		return items;
	}
</script>

{#if showModeSwitch}
	<ChartSettings>
		<Switch label="Zählweise" views={modeOptions.map((o) => ({ key: o.value, label: o.label }))} activeView={mode} on:itemClick={(e) => (mode = e.detail)} />
	</ChartSettings>
{/if}

<div bind:clientWidth={width}>
	{#if !bars.length}
		<div class="h-[300px] flex items-center justify-center text-gray-500 dark:text-gray-400">Keine Daten verfügbar</div>
	{:else if !hasAnyDay}
		<div class="h-[300px] flex items-center justify-center text-gray-500 dark:text-gray-400">
			An dieser Station wurden bisher keine {index.label} gemessen.
		</div>
	{:else}
		<div class="flex flex-wrap items-center gap-x-4 gap-y-1 mb-2">
			<div class="text-gray-300 dark:text-gray-600">
				<Legend
					items={[
						{ key: 'complete', label: `Anzahl an ${index.labelDative}`, color: index.color },
						...(incompleteBars.length ? [{ key: 'incomplete', label: 'Jahr mit Datenlücke', color: 'currentColor' }] : []),
						...(reference ? [{ key: 'reference', label: `Durchschnitt ${reference.start}–${reference.end}`, color: REFERENCE_COLOR, dashed: true }] : [])
					]}
				/>
			</div>
			{#if currentBar && mode === 'full'}
				<div class="inline-flex items-center gap-1.5 text-sm">
					<svg width="12" height="12" aria-hidden="true"><rect width="12" height="12" fill={`url(#${hatchId})`} /></svg>
					<span class="text-gray-700 dark:text-gray-300">{currentBar.year} (läuft noch)</span>
				</div>
			{/if}
		</div>
		<Chart data={bars} x="year" y="value" xType="band" padding={0.15} height={300} yMin={0} {yMax} {margin}>
			<svelte:fragment let:xScale let:yScale let:xDomain let:innerWidth let:innerHeight let:hover>
				<defs>
					<pattern id={hatchId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
						<line x1="0" y1="0" x2="0" y2="5" stroke={index.color} stroke-width="3" />
					</pattern>
				</defs>

				<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />

				<BarY data={completeBars} x="year" y="value" {xScale} {yScale} {hover} color={index.color} />
				<g class="text-gray-300 dark:text-gray-600">
					<BarY data={incompleteBars} x="year" y="value" {xScale} {yScale} {hover} color="currentColor" />
				</g>
				{#if currentBar}
					<BarY data={[currentBar]} x="year" y="value" {xScale} {yScale} {hover} color={mode === 'full' ? `url(#${hatchId})` : index.color} />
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
					<RuleY y={reference.value} {yScale} {innerWidth} stroke={REFERENCE_COLOR} strokeWidth={2} strokeDasharray="6 4" />
					<g class="pointer-events-none" font-size={labelSize} paint-order="stroke" stroke-width="3" stroke-linejoin="round">
						<text
							x={innerWidth + LABEL_GAP}
							y={labelY(yScale, reference.value, innerHeight, labelSize)}
							dominant-baseline="middle"
							font-weight="600"
							class="fill-gray-700 stroke-white dark:fill-gray-200 dark:stroke-gray-900"
						>
							{referenceTitle}
						</text>
						<text
							x={innerWidth + LABEL_GAP}
							y={labelY(yScale, reference.value, innerHeight, labelSize) + labelSize + 2}
							dominant-baseline="middle"
							class="fill-gray-600 stroke-white tabular-nums dark:fill-gray-300 dark:stroke-gray-900"
						>
							{formatNumber(reference.value, 1)} Tage
						</text>
					</g>
				{/if}

				<AxisX {xScale} {xDomain} {innerWidth} {innerHeight} tickCount={1} forceTicks={yearTicks} />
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

		{#if !reference}
			<p class="text-sm text-gray-500 dark:text-gray-400 mt-1">
				Für diese Station gibt es keinen vollständig gemessenen Referenzzeitraum.
			</p>
		{/if}
	{/if}
</div>

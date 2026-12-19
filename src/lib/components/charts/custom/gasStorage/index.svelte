<script lang="ts">
	import { onMount } from 'svelte';
	import { PUBLIC_VERSION } from '$env/static/public';
	import { Chart, AxisY, Line, Area, RuleY, Tooltip, Legend } from '$lib/components/charts/primitives';
	import Switch from '$lib/components/Switch.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import {
		loadStorage,
		buildSeries,
		buildStorageChartData,
		AT_STRATEGIC_RESERVE_TWH,
		MONTH_STARTS,
		fmtPct,
		fmtTwh,
		type Country,
		type Unit,
		type StorageRow
	} from './data';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	const COLOR_CURRENT = '#08519C'; // blue-800
	const COLOR_PREVIOUS = '#4292C6'; // blue-600
	const COLOR_RANGE = '#a1a1aa';
	const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

	let rows: StorageRow[] = [];
	let loading = true;
	let error = '';
	const country: Country = PUBLIC_VERSION === 'at' ? 'AT' : 'DE';
	let unit: Unit = 'pct';
	let containerWidth = 0;

	onMount(async () => {
		try {
			rows = await loadStorage(fetch);
		} catch {
			error = 'Die Daten konnten nicht geladen werden.';
			onChartData?.(null);
		} finally {
			loading = false;
		}
	});

	$: series = rows.length ? buildSeries(rows, country, unit) : null;
	$: if (!loading && !error) {
		const cd = buildStorageChartData(rows, country);
		onChartData?.(cd && { ...cd, meta: { ...cd.meta, region } });
	}

	$: fmt = unit === 'pct' ? fmtPct : fmtTwh;
	$: isMobile = containerWidth < 500;
	$: margin = { top: 15, right: isMobile ? 10 : 20, bottom: 30, left: isMobile ? 40 : 55 };
	$: yMax =
		unit === 'pct'
			? 100
			: Math.ceil(
					Math.max(...rows.filter((r) => r.country === country).map((r) => r.working_gas_volume ?? r.gas_in_storage ?? 0)) /
						10
				) * 10;
	$: legendItems = series
		? [
				{ key: 'current', label: String(series.currentYear), color: COLOR_CURRENT },
				{ key: 'previous', label: String(series.previousYear), color: COLOR_PREVIOUS, dashed: true },
				{ key: 'range', label: `Spanne ${series.rangeFrom}–${series.rangeTo}`, color: COLOR_RANGE }
			]
		: [];

	// Chart's slot types its scales as nullable band|linear; ours is always linear here
	const at = (scale: any, v: number): number => scale?.(v) ?? 0;
	const dayLabel = (p: { day: number; month: number }) => `${p.day}. ${MONTHS[p.month - 1]}`;
</script>

<div bind:clientWidth={containerWidth} class="flex flex-col gap-3">
	<!-- Unit only changes the chart: the table lists % and TWh -->
	<ChartSettings chartOnly>
		<Switch
			label="Einheit"
			views={[
				{ key: 'pct', label: 'Prozent' },
				{ key: 'twh', label: 'TWh' }
			]}
			activeView={unit}
			on:itemClick={(e) => (unit = e.detail)}
		/>
	</ChartSettings>

	{#if loading}
		<div class="h-[340px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if error}
		<div class="h-[340px] flex items-center justify-center text-red-500">{error}</div>
	{:else if !series}
		<div class="h-[340px] flex items-center justify-center text-gray-500 dark:text-gray-400">
			Keine Daten verfügbar
		</div>
	{:else}
		<Legend items={legendItems} />

		<Chart
			data={series.points}
			x="x"
			y={['current', 'previous', 'rangeMax']}
			yMin={0}
			{yMax}
			height={340}
			{margin}
		>
			<svelte:fragment slot="default" let:xScale let:yScale let:innerWidth let:innerHeight let:hover>
			<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
			<Area
				data={series.points}
				x="x"
				y0Field="rangeMin"
				y1Field="rangeMax"
				color={COLOR_RANGE}
				opacity={0.3}
				curve="linear"
				{xScale}
				{yScale}
			/>
			{#if country === 'AT' && unit === 'twh'}
				<RuleY
					y={AT_STRATEGIC_RESERVE_TWH}
					{yScale}
					{innerWidth}
					stroke="#71717a"
					strokeDasharray="2 3"
				/>
				<text
					x={innerWidth}
					y={at(yScale, AT_STRATEGIC_RESERVE_TWH) - 5}
					text-anchor="end"
					class="text-[11px] fill-gray-600 dark:fill-gray-400"
				>
					davon strategische Gasreserve ({AT_STRATEGIC_RESERVE_TWH} TWh)
				</text>
			{/if}
			<Line data={series.points} x="x" y="previous" stroke={COLOR_PREVIOUS} strokeWidth={2} strokeDasharray="5 4" {xScale} {yScale} />
			<Line data={series.points} x="x" y="current" stroke={COLOR_CURRENT} strokeWidth={3} {xScale} {yScale} {hover} />
			{#key unit}
			<AxisY
				mode="labels"
				{yScale}
				{innerWidth}
				{innerHeight}
				format={(v) => (unit === 'pct' ? `${v} %` : String(v))}
				unit={unit === 'twh' ? 'TWh' : ''}
			/>
			{/key}
			{#each MONTH_STARTS as m, i}
				{#if !isMobile || i % 2 === 0}
					<text
						x={at(xScale, m + 15)}
						y={innerHeight + 20}
						text-anchor="middle"
						class="text-xs fill-gray-500 dark:fill-gray-400">{MONTHS[i]}</text
					>
				{/if}
			{/each}
			{#if hover.x !== null}
				<line
					x1={at(xScale, hover.x)}
					x2={at(xScale, hover.x)}
					y1={0}
					y2={innerHeight}
					class="stroke-gray-400 dark:stroke-gray-500"
					stroke-width="1"
				/>
			{/if}
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover>
				{#if hover.x !== null && series}
					{@const p = series.points[hover.x]}
					<Tooltip
						visible={true}
						x={hover.clientX}
						y={hover.clientY}
						title={dayLabel(p)}
						items={[
							{ label: String(series.currentYear), value: fmt(p.current), color: COLOR_CURRENT, highlight: true },
							{ label: String(series.previousYear), value: fmt(p.previous), color: COLOR_PREVIOUS },
							{
								label: `Spanne ${series.rangeFrom}–${series.rangeTo}`,
								value: p.rangeMin == null ? '–' : `${fmt(p.rangeMin)} – ${fmt(p.rangeMax)}`,
								color: COLOR_RANGE
							}
						]}
					/>
				{/if}
			</svelte:fragment>
		</Chart>
	{/if}
</div>

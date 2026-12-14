<!-- $lib/components/charts/custom/storageExplorer/YearlyBarView.svelte -->
<script lang="ts">
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import Chart from '$lib/components/charts/primitives/Chart.svelte';
	import AxisX from '$lib/components/charts/primitives/axes/AxisX.svelte';
	import AxisY from '$lib/components/charts/primitives/axes/AxisY.svelte';
	import RuleX from '$lib/components/charts/primitives/marks/RuleX.svelte';
	import RuleY from '$lib/components/charts/primitives/marks/RuleY.svelte';
	import BarStack from '$lib/components/charts/primitives/marks/BarStack.svelte';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import {
		buildChartData,
		getActiveCategories,
		getValue,
		getMetricField,
		LATE_REGISTRATION_MONTHS,
		NOTE_SPACE,
		capacityUnit,
		formatCapacityDe,
		niceTop,
		aggregateToYears,
		formatNumber,
		formatPeriodLabel,
		type MetricMode,
		type StoragePeriodData,
		type StorageCategory
	} from './config';
	import BatteryIcon from './BatteryIcon.svelte';

	export let region: Region | null = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;
	export let data: StoragePeriodData[] = [];
	export let updateDate: string | null = null;
	export let dataLoading: boolean = true;
	export let metricMode: MetricMode = 'power';

	let containerEl: HTMLElement;

	$: activeCategories = getActiveCategories(data);

	let hiddenCategories = new Set<string>();
	let _prevData: StoragePeriodData[] = [];
	$: if (data !== _prevData) { _prevData = data; hiddenCategories = new Set(); }

	$: displayCategories = activeCategories.filter((c) => !hiddenCategories.has(c.key));

	function handleLegendClick(catKey: string) {
		const allKeys = activeCategories.map((c) => c.key);
		const visibleKeys = allKeys.filter((k) => !hiddenCategories.has(k));
		if (visibleKeys.length === allKeys.length) {
			hiddenCategories = new Set(allKeys.filter((k) => k !== catKey));
		} else if (visibleKeys.length === 1 && visibleKeys[0] === catKey) {
			hiddenCategories = new Set();
		} else {
			const next = new Set(hiddenCategories);
			if (next.has(catKey)) {
				next.delete(catKey);
			} else {
				if (visibleKeys.filter((k) => k !== catKey).length === 0) { hiddenCategories = new Set(); return; }
				next.add(catKey);
			}
			hiddenCategories = next;
		}
	}

	$: metricField = getMetricField('yearly', metricMode);

	// Bars show yearly additions; `data` stays monthly (shared with the cumulative view)
	$: yearData = aggregateToYears(data);

	// Build stacked data: for each year, compute y0 and y1 for each category
	$: stackedData = yearData.map((row) => {
		let y0Pos = 0;
		let y0Neg = 0;
		const stacks: Array<{
			category: StorageCategory;
			y0: number;
			y1: number;
			value: number;
			period: number | string;
		}> = [];

		for (const cat of displayCategories) {
			const value = getValue(row, cat.key, metricField);
			if (value > 0) {
				stacks.push({ category: cat, y0: y0Pos, y1: y0Pos + value, value, period: row.period });
				y0Pos += value;
			} else if (value < 0) {
				stacks.push({ category: cat, y0: y0Neg + value, y1: y0Neg, value, period: row.period });
				y0Neg += value;
			}
		}
		return { period: row.period, total: y0Pos, totalNeg: y0Neg, stacks };
	});

	$: barData = stackedData.map((d) => ({
		period: d.period,
		segments: d.stacks.map((s) => ({ ...s, key: s.category.key, label: s.category.label, color: s.category.color }))
	}));

	$: xDomain = yearData.map((d) => d.period);
	$: yMax = Math.max(...stackedData.map((d) => d.total), 1);
	$: yMin = Math.min(...stackedData.map((d) => d.totalNeg), 0);
	$: unitsDivisor = yMax >= 1_000_000 ? 1_000_000 : yMax >= 1_000 ? 1_000 : 1;
	$: capacityDivisor = yMax >= 1_000_000 ? 1_000_000 : yMax >= 5_000 ? 1_000 : 1;
	$: unit = metricMode === 'power'
		? (yMax >= 1_000_000 ? 'GWh' : yMax >= 5_000 ? 'MWh' : 'kWh')
		: unitsDivisor >= 1_000_000 ? 'Mio' : unitsDivisor >= 1_000 ? 'Tsd' : '';
	$: yFormat = metricMode === 'power'
		? (v: number) => { const scaled = v / capacityDivisor; return formatNumber(scaled, scaled % 1 !== 0 ? 1 : 0); }
		: (v: number) => { const scaled = v / unitsDivisor; return formatNumber(scaled, scaled % 1 !== 0 ? 1 : 0); };

	// Shade from the year containing the first of the last LATE_REGISTRATION_MONTHS months
	$: lateRegistrationStart =
		data.length > LATE_REGISTRATION_MONTHS
			? parseInt(String(data[data.length - LATE_REGISTRATION_MONTHS]!.period).split('-')[0]!, 10)
			: undefined;

	$: if (!dataLoading && data.length > 0) {
		const chartData = buildChartData(
			data,
			region,
			activeCategories,
			updateDate,
			'yearly',
			yearData
		);
		onChartData?.(chartData);
	} else if (!dataLoading && data.length === 0) {
		onChartData?.(null);
	}
</script>

<div bind:this={containerEl} class="yearly-bar-view">
	{#if dataLoading || regionLoading}
		<div class="h-72 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if data.length === 0}
		<div class="h-72 flex items-center justify-center text-gray-500">Keine Daten verfügbar</div>
	{:else}
		<!-- Legend above the bars, like the charging infrastructure chart. Toggle buttons:
		     state via aria-pressed, hidden ones also struck through (not by transparency alone). -->
		<div class="flex flex-wrap gap-1 text-sm" role="group" aria-label="Speicherarten ein- und ausblenden">
			{#each activeCategories as cat}
				{@const isHidden = hiddenCategories.has(cat.key)}
				<button
					type="button"
					aria-pressed={!isHidden}
					class="flex items-center gap-2 px-2 py-1 rounded transition-colors hover:bg-gray-100 dark:hover:bg-gray-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-gray-900 dark:focus-visible:outline-white {isHidden
						? 'text-gray-500 line-through dark:text-gray-400'
						: 'text-gray-900 dark:text-gray-100'}"
					onclick={() => handleLegendClick(cat.key)}
				>
					<BatteryIcon color={cat.color} dimmed={isHidden} />
					<span>{cat.label}</span>
				</button>
			{/each}
		</div>

		<Chart
			data={stackedData}
			x="period"
			y="total"
			xType="band"
			{xDomain}
			{yMin}
			yMax={niceTop(yMax)}
			height={300}
			margin={{ top: NOTE_SPACE, right: 15, bottom: 28, left: 32 }}
		>
			<svelte:fragment
				slot="default"
				let:xScale
				let:yScale
				let:xDomain
				let:innerWidth
				let:innerHeight
				let:hover
			>
				<AxisY {yScale} {innerWidth} {innerHeight} format={yFormat} {unit} />
				{@const lastPeriod = xDomain.length > 0 ? xDomain[xDomain.length - 1] : null}
				<!-- As many year ticks as fit (AxisX thins them by width), always the last year -->
				<AxisX
					{xScale}
					{xDomain}
					{innerWidth}
					{innerHeight}
					format={formatPeriodLabel}
					tickCount={xDomain.length}
					forceTicks={lastPeriod !== null ? [lastPeriod] : []}
				/>
				<RuleY y={0} {yScale} {innerWidth} />

				<!-- Stacked bars -->
				<BarStack
					data={barData}
					x="period"
					{xScale}
					{yScale}
					{hover}
					opacity={0.85}
					hoverOpacity={1}
					hoverDim={false}
				/>

				<RuleX {xScale} {innerHeight} {hover} />

				<!-- Late registration overlay -->
				{#if lateRegistrationStart !== undefined}
					<!-- Shades exactly the bars of the affected year(s), up to the last bar's right edge -->
					{@const overlayX = xScale(lateRegistrationStart) ?? 0}
					{@const lastPeriod = xDomain[xDomain.length - 1]}
					{@const overlayRight = (xScale(lastPeriod) ?? 0) + (xScale.bandwidth?.() ?? 0)}
					<rect
						x={overlayX}
						y={-NOTE_SPACE}
						width={Math.max(0, overlayRight - overlayX)}
						height={innerHeight + NOTE_SPACE}
						fill="currentColor"
						opacity="0.06"
						class="pointer-events-none"
					/>
					<text
						text-anchor="end"
						class="fill-gray-600 dark:fill-gray-400 pointer-events-none"
						font-size="10"
					>
						<tspan x={overlayRight - 4} y={-17}>Nachmeldungen</tspan><tspan x={overlayRight - 4} dy="11">erwartet</tspan>
					</text>
				{/if}
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover>
				{@const periodData = stackedData.find((d) => d.period === hover.x)}
				{@const stacks = periodData ? periodData.stacks.filter((s) => s.value > 0).reverse() : []}
				<!-- Category rows share one unit; the total may use its own -->
				{@const rowUnit = capacityUnit(stacks.map((s) => s.value))}
				<Tooltip
					visible={hover.x !== null}
					x={hover.clientX}
					y={hover.clientY}
					title={hover.x !== null ? formatPeriodLabel(hover.x) : ''}
					items={periodData
						? [
								...stacks.map((s) => ({
									label: s.category.label,
									value:
										metricMode === 'power'
											? formatCapacityDe(s.value, rowUnit)
											: formatNumber(s.value, 0),
									color: s.category.color
								})),
								...(periodData.total > 0
									? [
											{
												label: 'Gesamt',
												value:
													metricMode === 'power'
														? formatCapacityDe(periodData.total)
														: formatNumber(periodData.total, 0)
											}
										]
									: [])
							]
						: []}
					container={containerEl}
				/>
			</svelte:fragment>
		</Chart>
	{/if}
</div>

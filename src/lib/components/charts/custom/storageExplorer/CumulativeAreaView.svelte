<!-- $lib/components/charts/custom/storageExplorer/CumulativeAreaView.svelte -->
<script lang="ts">
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import Chart from '$lib/components/charts/primitives/Chart.svelte';
	import AxisX from '$lib/components/charts/primitives/axes/AxisX.svelte';
	import AxisY from '$lib/components/charts/primitives/axes/AxisY.svelte';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import Area from '$lib/components/charts/primitives/marks/Area.svelte';
	import Line from '$lib/components/charts/primitives/marks/Line.svelte';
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
		formatNumber,
		formatPeriodLabel,
		periodToNumber,
		type MetricMode,
		type StoragePeriodData,
		type StorageCategory
	} from './config';
	import { interpolateLab } from 'd3-interpolate';

	export let region: Region | null = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;
	export let data: StoragePeriodData[] = [];
	export let updateDate: string | null = null;
	export let dataLoading: boolean = true;
	export let metricMode: MetricMode = 'power';

	let containerEl: HTMLElement;
	let containerWidth = 0;

	$: activeCategories = getActiveCategories(data);
	// All categories are always shown: the end labels replace the toggle legend here
	$: displayCategories = activeCategories;

	// End labels (like the Pkw-Entwicklung chart): name in the series colour, value below
	$: isMobile = containerWidth < 500;
	$: labelSize = isMobile ? 11 : 12;
	const LABEL_GAP = 10;
	/** Right margin just wide enough for the longest label (approx. glyph width of the UI font) */
	$: longestLabel = Math.max(0, ...activeCategories.map((c) => c.label.length));
	$: labelRoom = LABEL_GAP + Math.ceil(longestLabel * labelSize * 0.55) + 4;
	/** Series colour darkened for text, ≥ 4.5:1 on white (the plain colours are too light) */
	const textColor = (c: string) => interpolateLab(c, '#000000')(0.4);
	const textColorDark = (c: string) => interpolateLab(c, '#ffffff')(0.35);

	/**
	 * End label per category, centred on its band at the last data point, then pushed apart
	 * so the two-line labels never overlap (thin bands like Gewerbespeicher sit close together).
	 */
	function endLabels(yScale: any, innerHeight: number, spacing: number) {
		const labels = stackedSeries
			.map((s) => {
				const last = s.points[s.points.length - 1];
				if (!last || last.value <= 0) return null;
				const y = yScale((last.y0 + last.y1) / 2 / divisor);
				return {
					cat: s.category,
					value: last.value,
					y,
					adjustedY: y
				};
			})
			.filter((l): l is NonNullable<typeof l> => l !== null)
			.sort((a, b) => a.y - b.y);
		for (let i = 1; i < labels.length; i++) {
			const min = labels[i - 1].adjustedY + spacing;
			if (labels[i].adjustedY < min) labels[i].adjustedY = min;
		}
		const bottom = innerHeight - spacing / 2;
		const overflow = labels.length ? labels[labels.length - 1].adjustedY - bottom : 0;
		if (overflow > 0) labels.forEach((l) => (l.adjustedY -= overflow));
		return labels;
	}

	/** One unit for all end labels */
	$: endUnit = capacityUnit(stackedSeries.map((s) => s.points[s.points.length - 1]?.value ?? 0));

	function formatEndValue(v: number): string {
		return metricMode === 'power' ? formatCapacityDe(v, endUnit) : `${formatNumber(v, 0)} Anlagen`;
	}

	$: metricField = getMetricField('cumulative', metricMode);

	// Build stacked area data with numeric x values for linear scale
	$: stackedSeries = (() => {
		const series: Array<{
			category: StorageCategory;
			points: Array<{ xNum: number; period: number | string; y0: number; y1: number; value: number }>;
		}> = displayCategories.map((cat) => ({ category: cat, points: [] }));

		for (const row of data) {
			let y0 = 0;
			const xNum = periodToNumber(row.period);
			for (let i = 0; i < displayCategories.length; i++) {
				const cat = displayCategories[i]!;
				const value = getValue(row, cat.key, metricField);
				series[i]!.points.push({
					xNum,
					period: row.period,
					y0,
					y1: y0 + value,
					value
				});
				y0 += value;
			}
		}

		return series;
	})();

	$: yMax = (() => {
		let max = 1;
		for (const row of data) {
			let total = 0;
			for (const cat of displayCategories) {
				total += getValue(row, cat.key, metricField);
			}
			if (total > max) max = total;
		}
		return max;
	})();

	$: divisor = yMax >= 1_000_000 ? 1_000_000 : yMax >= 5_000 ? 1_000 : 1;
	$: unit = metricMode === 'power'
		? (yMax >= 1_000_000 ? 'GWh' : yMax >= 5_000 ? 'MWh' : 'kWh')
		: divisor >= 1_000_000 ? 'Mio' : divisor >= 1_000 ? 'Tsd' : '';
	$: yFormat = (v: number) => formatNumber(v, v % 1 !== 0 ? 1 : 0);

	$: lateRegistrationXNum =
		data.length > LATE_REGISTRATION_MONTHS
			? periodToNumber(data[data.length - LATE_REGISTRATION_MONTHS].period)
			: null;

	// Explicit year-boundary ticks derived from the actual data, so they always
	// land on January 1st regardless of how the linear scale spaces its auto-ticks.
	$: xAxisTicks = (() => {
		const januaries = data
			.filter((row) => new Date(periodToNumber(row.period)).getMonth() === 0)
			.map((row) => periodToNumber(row.period));
		// Thin to every other year when there are many (avoids overlap on mobile)
		const thinned = januaries.length > 8
			? januaries.filter((_, i) => i % 2 === 0)
			: januaries;
		// Include last data point only when its year isn't already represented by a January tick
		// (avoids overlap on mobile when last point is a few months after the most recent Jan tick)
		const lastRow = data[data.length - 1];
		if (lastRow) {
			const lastXNum = periodToNumber(lastRow.period);
			const lastYear = new Date(lastXNum).getFullYear();
			const lastJanInSameYear = januaries.find((x) => new Date(x).getFullYear() === lastYear);
			if (!lastJanInSameYear) thinned.push(lastXNum);
		}
		return thinned;
	})();

	// Stacked points in axis units (the y scale is in kWh / divisor)
	$: scaled = (points: Array<{ xNum: number; y0: number; y1: number }>) =>
		points.map((p) => ({ xNum: p.xNum, y0: p.y0 / divisor, y1: p.y1 / divisor }));

	$: if (!dataLoading && data.length > 0) {
		const chartData = buildChartData(data, region, activeCategories, updateDate, 'cumulative');
		onChartData?.(chartData);
	} else if (!dataLoading && data.length === 0) {
		onChartData?.(null);
	}
</script>

<div bind:this={containerEl} bind:clientWidth={containerWidth} class="cumulative-area-view">
	{#if dataLoading || regionLoading}
		<div class="h-72 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if data.length === 0}
		<div class="h-72 flex items-center justify-center text-gray-500">Keine Daten verfügbar</div>
	{:else}
		<Chart
			data={data.map((d) => ({ xNum: periodToNumber(d.period), value: 0 }))}
			x="xNum"
			y="value"
			xType="linear"
			yMax={niceTop(yMax / divisor)}
			height={300}
			margin={{ top: NOTE_SPACE, right: labelRoom, bottom: 28, left: 32 }}
		>
			<svelte:fragment
				slot="default"
				let:xScale
				let:yScale
				let:innerWidth
				let:innerHeight
				let:hover
			>
				<AxisY {yScale} {innerWidth} {innerHeight} format={yFormat} {unit} />
				<AxisX
					{xScale}
					xDomain={[]}
					{innerWidth}
					{innerHeight}
					format={(v) => {
						const d = new Date(v);
						const m = d.getMonth();
						const year = d.getFullYear();
						if (m === 0) return String(year);
						const names = ['','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'];
						return `${names[m]} '${String(year).slice(2)}`;
					}}
					tickCount={0}
					forceTicks={xAxisTicks}
				/>

				<!-- Stacked areas (render bottom-up, so first category is at bottom) -->
				{#each stackedSeries as series}
					<Area data={scaled(series.points)} x="xNum" y0Field="y0" y1Field="y1" color={series.category.color} opacity={0.75} curve="linear" {xScale} {yScale} />
				{/each}

				<!-- Upper edge lines -->
				{#each stackedSeries as series}
					{#if series.points.length > 1}
						<Line data={scaled(series.points)} x="xNum" y="y1" stroke={series.category.color} strokeWidth={1.5} {xScale} {yScale} />
					{/if}
				{/each}

				<!-- Late registration overlay -->
				{#if lateRegistrationXNum !== null}
					{@const overlayX = xScale(lateRegistrationXNum) ?? 0}
					<rect
						x={overlayX}
						y={-NOTE_SPACE}
						width={innerWidth - overlayX}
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
						<tspan x={innerWidth - 4} y={-17}>Nachmeldungen</tspan><tspan x={innerWidth - 4} dy="11">erwartet</tspan>
					</text>
				{/if}

				<!-- End labels right of the areas (the chart's legend), like the Pkw-Entwicklung chart:
				     name in the series colour, value below. A connector leads to labels that had to
				     move off their band. -->
				{#each endLabels(yScale, innerHeight, labelSize * 2 + 8) as l (l.cat.key)}
					{@const lx = innerWidth + LABEL_GAP}
					{#if Math.abs(l.adjustedY - l.y) > 2}
						<path
							d="M {innerWidth + 2} {l.y} L {lx - 3} {l.adjustedY}"
							stroke={l.cat.color}
							stroke-width="1"
							fill="none"
							class="pointer-events-none"
						/>
					{/if}
					<text x={lx} y={l.adjustedY - 2} font-size={labelSize} font-weight="600"
						style="--c: {textColor(l.cat.color)}; --c-dark: {textColorDark(l.cat.color)}"
						class="fill-[var(--c)] dark:fill-[var(--c-dark)] pointer-events-none">{l.cat.label}</text>
					<text
						x={lx}
						y={l.adjustedY + labelSize + 1}
						font-size={labelSize}
						class="fill-gray-600 dark:fill-gray-300 tabular-nums pointer-events-none">{formatEndValue(l.value)}</text
					>
				{/each}

				<!-- Hover indicator: vertical line + circles -->
				{#if hover.x !== null}
					{@const hx = hover.x}
					{@const closestIdx = data.reduce(
						(best, d, i) => {
							const dist = Math.abs(periodToNumber(d.period) - hx);
							return dist < best.dist ? { i, dist } : best;
						},
						{ i: 0, dist: Infinity }
					).i}
					{@const snapX = xScale(periodToNumber(data[closestIdx].period))}
					<line
						x1={snapX}
						x2={snapX}
						y1={0}
						y2={innerHeight}
						stroke="currentColor"
						stroke-width="1"
						stroke-dasharray="4 2"
						opacity="0.4"
						class="text-gray-500 pointer-events-none"
					/>
					{#each stackedSeries as series}
						{@const pt = series.points[closestIdx]}
						{#if pt && pt.value > 0}
							<circle
								cx={snapX}
								cy={yScale(pt.y1 / divisor)}
								r="4"
								fill={series.category.color}
								stroke="white"
								stroke-width="1.5"
								class="pointer-events-none"
							/>
						{/if}
					{/each}
				{/if}
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover>
				{#if hover.x !== null}
					{@const hoverX = hover.x}
					{@const closestRow = data.reduce(
						(best, d) => {
							const dist = Math.abs(periodToNumber(d.period) - hoverX);
							return dist < best.dist ? { row: d, dist } : best;
						},
						{ row: data[0], dist: Infinity }
					).row}
					{@const rows = closestRow
						? displayCategories
								.map((cat) => ({ cat, value: getValue(closestRow, cat.key, metricField) }))
								.filter((r) => r.value !== 0)
								.reverse()
						: []}
					<!-- Category rows share one unit; the total may use its own -->
					{@const rowUnit = capacityUnit(rows.map((r) => r.value))}
					{@const total = rows.reduce((sum, r) => sum + r.value, 0)}
					<Tooltip
						visible={true}
						x={hover.clientX}
						y={hover.clientY}
						title={closestRow ? formatPeriodLabel(closestRow.period) : ''}
						items={[
							...rows.map((r) => ({
								label: r.cat.label,
								value:
									metricMode === 'power'
										? formatCapacityDe(r.value, rowUnit)
										: formatNumber(r.value, 0),
								color: r.cat.color
							})),
							...(total > 0
								? [
										{
											label: 'Gesamt',
											value:
												metricMode === 'power'
													? formatCapacityDe(total)
													: formatNumber(total, 0)
										}
									]
								: [])
						]}
						container={containerEl}
					/>
				{/if}
			</svelte:fragment>
		</Chart>
	{/if}
</div>

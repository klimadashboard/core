<!-- Annual mean temperature at the selected weather station, with a 30-year rolling mean -->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import { Chart, AxisX, AxisY, Line, Tooltip, Legend } from '$lib/components/charts/primitives';
	import { formatNumber } from '$lib/utils/formatters';
	import StationScope from '$lib/components/weather/StationScope.svelte';
	import { periodMeans, rollingMean } from '$lib/weather/analysis';
	import { weatherChartData } from '$lib/weather/chartData';
	import type { DailyRow, Station } from '$lib/weather/types';

	export let chart: any = null;
	export let region: Region | null = null;
	export let regionLoading = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	const WINDOW = 30;
	const YEAR_COLOR = '#C2412B';
	// Trend line follows the text colour (gray-700 / gray-200), see the wrapping <g>
	const TREND_COLOR = 'currentColor';

	let station: Station | null = null;
	let rows: DailyRow[] = [];
	let width = 0;

	$: means = periodMeans(rows, 'year');
	$: rolling = rollingMean(means, WINDOW);
	$: data = means.map((m, i) => ({ year: m.year, mean: m.mean, trend: rolling[i].value }));
	$: valid = data.filter((d) => d.mean != null);
	$: first = valid[0];
	$: latest = valid[valid.length - 1];
	$: trendStart = data.find((d) => d.trend != null);
	$: trendEnd = [...data].reverse().find((d) => d.trend != null);
	$: warmest = [...valid].sort((a, b) => b.mean! - a.mean!)[0];

	$: headline =
		station && latest && trendStart && trendEnd && trendEnd.year > trendStart.year
			? `In ${station.name} ist das ${WINDOW}-jährige Mittel der Temperatur von ${trendStart.year - WINDOW + 1}–${trendStart.year} bis ${trendEnd.year - WINDOW + 1}–${trendEnd.year} um ${formatNumber(trendEnd.trend! - trendStart.trend!, 1)} °C ${trendEnd.trend! >= trendStart.trend! ? 'gestiegen' : 'gesunken'}. Das wärmste Jahr war ${warmest.year} mit ${formatNumber(warmest.mean!, 1)} °C.`
			: station && latest
				? `${latest.year} lag die Jahresmitteltemperatur in ${station.name} bei ${formatNumber(latest.mean!, 1)} °C.`
				: '';

	$: narrow = width < 500;
	$: margin = { top: 15, right: narrow ? 8 : 20, bottom: 30, left: narrow ? 40 : 50 };
	$: yMin = Math.floor(Math.min(...valid.map((d) => d.mean!)) - 0.5);
	$: yMax = Math.ceil(Math.max(...valid.map((d) => d.mean!)) + 0.5);

	$: if (station && rows.length && onChartData) {
		onChartData(
			weatherChartData(station, rows, {
				raw: data,
				columns: [
					{ key: 'year', label: 'Jahr' },
					{ key: 'mean', label: 'Jahresmittel (°C)', align: 'right', format: (v) => formatNumber(v, 1) },
					{ key: 'trend', label: `${WINDOW}-jähriges Mittel (°C)`, align: 'right', format: (v) => formatNumber(v, 1) }
				],
				tableRows: [...data].reverse(),
				filename: 'jahresmitteltemperatur',
				placeholders: {
					headline,
					latestYear: latest?.year ?? '',
					latestMean: latest ? formatNumber(latest.mean!, 1) : '',
					firstYear: first?.year ?? '',
					warmestYear: warmest?.year ?? '',
					warming: trendStart && trendEnd ? formatNumber(trendEnd.trend! - trendStart.trend!, 1) : ''
				},
				note: 'Jahre, in denen an mehr als 10 % der Tage Messwerte fehlen, werden ausgelassen.'
			})
		);
	}
</script>

<StationScope {region} {regionLoading} bind:station bind:rows onError={() => onChartData?.(null)}>
	{#if !valid.length}
		<p class="py-8 text-center text-gray-600 dark:text-gray-400">Für diese Station gibt es keine vollständig gemessenen Jahre.</p>
	{:else}
		{#if headline && !chart?.content?.heading}
			<p class="text-lg md:text-xl mb-3 text-balance">{headline}</p>
		{/if}
		<div bind:clientWidth={width}>
			<Chart {data} x="year" y={['mean', 'trend']} height={300} {yMin} {yMax} {margin}>
				<svelte:fragment let:xScale let:yScale let:xDomain let:innerWidth let:innerHeight let:hover>
					<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
					<Line {data} x="year" y="mean" {xScale} {yScale} {hover} stroke={YEAR_COLOR} strokeWidth={1} dots dotRadius={2.5} />
					<g class="text-gray-700 dark:text-gray-200">
						<Line {data} x="year" y="trend" {xScale} {yScale} {hover} stroke={TREND_COLOR} strokeWidth={3} curve="monotone" />
					</g>
					<AxisX {xScale} {xDomain} {innerWidth} {innerHeight} tickCount={narrow ? 5 : 10} />
					<AxisY mode="labels" {yScale} {innerWidth} {innerHeight} format={(v) => formatNumber(v)} unit="°C" />
				</svelte:fragment>
				<svelte:fragment slot="tooltip" let:hover>
					{#if hover.x !== null}
						{@const d = data.find((r) => r.year === hover.x)}
						{#if d}
							<Tooltip
								visible
								x={hover.clientX}
								y={hover.clientY}
								title={String(d.year)}
								items={[
									{ label: 'Jahresmittel', value: d.mean == null ? 'unvollständig' : `${formatNumber(d.mean, 1)} °C`, color: YEAR_COLOR },
									...(d.trend != null ? [{ label: `${WINDOW}-jähriges Mittel`, value: `${formatNumber(d.trend, 1)} °C`, color: '#6B7280' }] : [])
								]}
							/>
						{/if}
					{/if}
				</svelte:fragment>
			</Chart>
		</div>
		<div class="mt-2 text-gray-700 dark:text-gray-200">
			<Legend
				items={[
					{ key: 'mean', label: 'Jahresmitteltemperatur', color: YEAR_COLOR },
					{ key: 'trend', label: `Mittel der letzten ${WINDOW} Jahre`, color: TREND_COLOR }
				]}
			/>
		</div>
	{/if}
</StationScope>

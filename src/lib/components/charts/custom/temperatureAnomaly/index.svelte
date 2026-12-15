<!--
	Temperature anomaly per year at the selected weather station: mean temperature of each
	year, season or month compared with the same period's average in a reference period.
-->
<script lang="ts">
	import { graphicVars } from '$lib/utils/themedColor';
	import { scaleLinear } from 'd3-scale';
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import { Chart, AxisX, AxisY, Tooltip, RuleY } from '$lib/components/charts/primitives';
	import { Select } from '$lib/components/ui';
	import Switch from '$lib/components/Switch.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import StationScope from '$lib/components/weather/StationScope.svelte';
	import { MONTH_NAMES, SEASONS, anomalies, availablePeriods, periodMeans, type Anomaly, type Resolution } from '$lib/weather/analysis';
	import { weatherChartData } from '$lib/weather/chartData';
	import type { DailyRow, Station } from '$lib/weather/types';

	export let chart: any = null;
	export let region: Region | null = null;
	export let regionLoading = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	let station: Station | null = null;
	let rows: DailyRow[] = [];
	let resolution: Resolution = 'year';
	let seasonChoice = '2';
	let monthChoice = '';
	let periodChoice = '';
	let width = 0;

	$: last = rows[rows.length - 1];
	// Default month: the last finished one
	$: defaultMonth = last ? (last.month === 1 ? 12 : last.month - 1) : 1;
	$: part = resolution === 'season' ? +seasonChoice : resolution === 'month' ? +(monthChoice || defaultMonth) : 0;

	$: periods = availablePeriods(rows);
	$: period = periods.find(([s, e]) => `${s}-${e}` === periodChoice) ?? periods[0] ?? null;
	$: periodOptions = periods.map(([s, e]) => ({ value: `${s}-${e}`, label: `vs. Ø ${s}–${e}` }));

	$: means = periodMeans(rows, resolution, part);
	$: result = period ? anomalies(means, period) : { reference: null, values: [] as Anomaly[] };
	$: values = result.values;
	$: bars = values.filter((v) => v.anomaly != null);
	$: latest = bars[bars.length - 1];
	$: extent = Math.max(1, ...bars.map((b) => Math.abs(b.anomaly!)));

	$: partLabel = resolution === 'year' ? 'Jahr' : resolution === 'season' ? SEASONS[part].label : MONTH_NAMES[part - 1];
	$: warmest = [...bars].sort((a, b) => b.anomaly! - a.anomaly!).slice(0, 10);
	$: recentWarmest = warmest.filter((b) => latest && b.year > latest.year - 10).length;

	const color = scaleLinear<string>()
		.domain([-3, -1.5, 0, 1.5, 3])
		.range(['#08306b', '#4292c6', '#d1d5db', '#ef3b2c', '#67000d'])
		.clamp(true);

	// Slot scales are typed as a union (linear | band); here x is always a band scale
	function barRect(xScale: any, yScale: any, b: Anomaly) {
		const y0 = yScale(0);
		const y1 = yScale(b.anomaly ?? 0);
		return { x: xScale(b.year) ?? 0, y: Math.min(y0, y1), width: xScale.bandwidth(), height: Math.max(1, Math.abs(y1 - y0)) };
	}

	const sign = (v: number) => (v > 0.05 ? '+' : v < -0.05 ? '−' : '±');
	const fmtAnomaly = (v: number) => `${sign(v)}${formatNumber(Math.abs(v), 1)} °C`;

	$: headline =
		station && latest && period
			? `${latest.label} war in ${station.name} ${formatNumber(Math.abs(latest.anomaly!), 1)} °C ${latest.anomaly! >= 0 ? 'wärmer' : 'kühler'} als im Schnitt ${period[0]}–${period[1]}.` +
				(recentWarmest >= 3 ? ` ${recentWarmest} der zehn wärmsten Werte stammen aus den letzten zehn Jahren.` : '')
			: '';

	$: narrow = width < 500;
	$: decadeStep = narrow ? 20 : 10;
	$: yearTicks = bars.map((b) => b.year).filter((y) => y % decadeStep === 0);
	$: margin = { top: 15, right: narrow ? 8 : 20, bottom: 30, left: narrow ? 44 : 55 };

	$: if (station && rows.length && onChartData) {
		onChartData(
			weatherChartData(station, rows, {
				raw: values,
				columns: [
					{ key: 'label', label: 'Zeitraum' },
					{ key: 'mean', label: 'Mitteltemperatur (°C)', align: 'right', format: (v) => formatNumber(v, 1) },
					{ key: 'anomaly', label: period ? `Abweichung vom Ø ${period[0]}–${period[1]} (°C)` : 'Abweichung (°C)', align: 'right', format: (v) => formatNumber(v, 1) }
				],
				tableRows: [...values].reverse(),
				filename: `temperaturabweichung-${resolution}`,
				placeholders: {
					headline,
					latestPeriod: latest?.label ?? '',
					latestAnomaly: latest ? fmtAnomaly(latest.anomaly!) : '',
					referencePeriod: period ? `${period[0]}–${period[1]}` : '',
					referenceMean: result.reference != null ? formatNumber(result.reference, 1) : ''
				}
			})
		);
	}
</script>

<StationScope {region} {regionLoading} bind:station bind:rows onError={() => onChartData?.(null)}>
	<svelte:fragment slot="controls">
		<Switch
			label="Zeitraum"
			views={[
				{ key: 'year', label: 'Jahr' },
				{ key: 'season', label: 'Jahreszeit' },
				{ key: 'month', label: 'Monat' }
			]}
			activeView={resolution}
			on:itemClick={(e) => (resolution = e.detail)}
		/>
		{#if resolution === 'season'}
			<Select label="Jahreszeit" bind:value={seasonChoice} options={SEASONS.map((s) => ({ value: String(s.key), label: s.label }))} small hideLabel />
		{:else if resolution === 'month'}
			<Select
				label="Monat"
				value={String(part)}
				options={MONTH_NAMES.map((m, i) => ({ value: String(i + 1), label: m }))}
				small
				hideLabel
				on:change={(e) => (monthChoice = e.detail)}
			/>
		{/if}
		{#if periodOptions.length > 1}
			<Select label="Referenzzeitraum" value={period ? `${period[0]}-${period[1]}` : ''} options={periodOptions} small hideLabel on:change={(e) => (periodChoice = e.detail)} />
		{/if}
	</svelte:fragment>

	{#if !period}
		<p class="py-8 text-center text-gray-600 dark:text-gray-400">
			Die Messungen dieser Station decken keinen der Referenzzeiträume (1961–1990 bis 1991–2020) vollständig ab.
		</p>
	{:else if !bars.length}
		<p class="py-8 text-center text-gray-600 dark:text-gray-400">Für diese Auswahl gibt es keine vollständigen Messungen.</p>
	{:else}
		{#if headline && !chart?.content?.heading}
			<p class="text-lg md:text-xl mb-3 text-balance">{headline}</p>
		{/if}

		<div bind:clientWidth={width}>
			<Chart data={bars} x="year" y="anomaly" xType="band" padding={0.12} height={300} yMin={-extent} yMax={extent} {margin}>
				<svelte:fragment let:xScale let:yScale let:xDomain let:innerWidth let:innerHeight let:hover>
					<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
					{#each bars as b (b.year)}
						{@const r = barRect(xScale, yScale, b)}
						<rect
							x={r.x}
							y={r.y}
							width={r.width}
							height={r.height}
							fill={color(b.anomaly ?? 0)}
							opacity={hover.x !== null && hover.x !== b.year ? 0.4 : 1}
							stroke-width="1"
							style={graphicVars(color(b.anomaly ?? 0))}
							class="stroke-[color:var(--graphic-outline)] dark:stroke-[color:var(--graphic-outline-dark)]"
						/>
					{/each}
					<RuleY y={0} {yScale} {innerWidth} stroke="currentColor" opacity={0.5} />
					<AxisX {xScale} xDomain={yearTicks} {innerWidth} {innerHeight} tickCount={yearTicks.length} />
					<AxisY mode="labels" {yScale} {innerWidth} {innerHeight} format={(v) => (v === 0 ? 'Ø' : `${v > 0 ? '+' : ''}${formatNumber(v, 1)}`)} unit="°C" />
				</svelte:fragment>

				<svelte:fragment slot="tooltip" let:hover>
					{#if hover.x !== null}
						{@const b = values.find((v) => v.year === hover.x)}
						{#if b && b.anomaly != null}
							<Tooltip
								visible
								x={hover.clientX}
								y={hover.clientY}
								title={b.label}
								items={[
									{ label: 'Mitteltemperatur', value: `${formatNumber(b.mean ?? 0, 1)} °C` },
									{ label: `Abweichung vom Ø ${period?.[0]}–${period?.[1]}`, value: fmtAnomaly(b.anomaly), color: color(b.anomaly) },
									...(result.reference != null ? [{ label: `Ø ${period?.[0]}–${period?.[1]}`, value: `${formatNumber(result.reference, 1)} °C` }] : [])
								]}
							/>
						{/if}
					{/if}
				</svelte:fragment>
			</Chart>
		</div>

		<div class="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-sm text-gray-700 dark:text-gray-300">
			<span class="inline-flex items-center gap-1.5">
				<span class="h-3 w-16 rounded-sm" style="background: linear-gradient(90deg, #08306b, #4292c6, #d1d5db, #ef3b2c, #67000d)" aria-hidden="true"></span>
				kühler / wärmer als Ø {period[0]}–{period[1]}{resolution !== 'year' ? ` (jeweils ${partLabel})` : ''}
			</span>
		</div>
	{/if}
</StationScope>

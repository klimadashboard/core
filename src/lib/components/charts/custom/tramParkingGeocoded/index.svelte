<script lang="ts">
	import { onMount } from 'svelte';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import { Chart, AxisX, AxisY, Tooltip } from '$lib/components/charts/primitives';
	import { Select } from '$lib/components/ui';
	import { formatNumber, formatPercent } from '$lib/utils/formatters';
	import {
		loadIncidents,
		buildShares,
		buildLineOptions,
		buildChartData,
		MIN_INCIDENTS,
		type Incident
	} from './config';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	let loading = true;
	let error: string | null = null;
	let incidents: Incident[] = [];
	let selectedLine = '';
	let containerWidth = 0;

	const COLOR = '#2171b5';
	const CURRENT_YEAR = Number(
		new Intl.DateTimeFormat('en', { timeZone: 'Europe/Vienna', year: 'numeric' }).format(new Date())
	);

	$: allRows = buildShares(incidents);
	$: data = selectedLine ? buildShares(incidents, selectedLine) : allRows;
	$: lineOptions = buildLineOptions(incidents);
	$: hasFewIncidents = data.some((d) => d.total > 0 && d.total < MIN_INCIDENTS);
	$: hasEmptyYears = data.some((d) => d.total === 0);

	$: isMobile = containerWidth > 0 && containerWidth < 500;
	$: margin = { top: 20, right: isMobile ? 8 : 20, bottom: 30, left: isMobile ? 46 : 55 };

	// Chart's slot props type the scales as a band/linear/null union; this chart
	// always uses a band x scale and a linear y scale.
	function px(scale: any, value: number): number {
		return scale(value);
	}

	// Table and download follow the selected line
	$: if (!loading && !error) onChartData?.(buildChartData(data, allRows, selectedLine));

	onMount(async () => {
		try {
			incidents = await loadIncidents(fetch);
			loading = false;
		} catch (e) {
			console.error('tramParkingGeocoded error:', e);
			error = e instanceof Error ? e.message : String(e);
			loading = false;
			onChartData?.(null);
		}
	});
</script>

{#if loading}
	<div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
{:else if !data.length}
	<div class="h-[300px] flex items-center justify-center t-small">Keine Daten verfügbar</div>
{:else}
	<ChartSettings>
		<Select label="Linie" hideLabel bind:value={selectedLine} options={lineOptions} />
	</ChartSettings>

	<div bind:clientWidth={containerWidth}>
		<Chart {data} x="year" y="share" xType="band" height={300} {margin} yMin={0} yMax={100}>
			<svelte:fragment let:xScale let:yScale let:xDomain let:innerWidth let:innerHeight let:hover>
				<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />

				<!-- bars + value labels drawn here instead of <BarY>: BarY computes its x
				     position in a non-reactive helper and keeps stale positions on resize -->
				{#if xScale && yScale}
					{#each data as d (d.year)}
						{#if d.share != null}
							<rect
								x={px(xScale, d.year)}
								y={px(yScale, d.share)}
								width={(xScale as any).bandwidth()}
								height={px(yScale, 0) - px(yScale, d.share)}
								fill={COLOR}
								fill-opacity={d.total < MIN_INCIDENTS ? 0.45 : 1}
								opacity={hover.x != null && hover.x !== d.year ? 0.4 : 1}
								class="transition-opacity duration-100"
							/>
						{/if}
						<text
							x={px(xScale, d.year) + (xScale as any).bandwidth() / 2}
							y={px(yScale, d.share ?? 0) - 5}
							text-anchor="middle"
							class="t-meta fill-gray-700 dark:fill-gray-300"
							>{d.share == null
								? '–'
								: `${formatNumber(d.share, 0)}${isMobile ? '' : '\u202F%'}`}</text
						>
					{/each}
				{/if}

				<AxisX
					{xScale}
					{xDomain}
					{innerWidth}
					{innerHeight}
					tickCount={data.length}
					format={(v) => (v === CURRENT_YEAR ? `${v}*` : String(v))}
				/>
				<!-- "%" on every tick instead of `unit`: beside the top tick it would cover
				     the first bar when that reaches 100 % -->
				<AxisY
					mode="labels"
					{yScale}
					{innerWidth}
					{innerHeight}
					format={(v) => formatPercent(v, 0)}
				/>
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover>
				{@const d = data.find((r) => r.year === hover.x)}
				<Tooltip
					visible={!!d}
					x={hover.clientX}
					y={hover.clientY}
					title={d
						? `${selectedLine ? `Linie ${selectedLine}, ` : ''}${d.year}${d.year === CURRENT_YEAR ? ' (bis heute)' : ''}`
						: ''}
					items={!d
						? []
						: d.share == null
							? [{ label: 'Vorfälle', value: 'keine' }]
							: [
									{ label: 'Anteil verortet', value: formatPercent(d.share, 1), color: COLOR },
									{
										label: 'Verortet',
										value: `${formatNumber(d.geocoded, 0)} von ${formatNumber(d.total, 0)} Vorfällen`
									}
								]}
				/>
			</svelte:fragment>
		</Chart>
	</div>
	<div class="mt-2 t-meta">
		{#if data.some((d) => d.year === CURRENT_YEAR)}
			<p>* {CURRENT_YEAR}: laufendes Jahr</p>
		{/if}
		{#if hasFewIncidents}
			<p>Helle Balken: weniger als {MIN_INCIDENTS} Vorfälle im Jahr, der Anteil ist wenig aussagekräftig.</p>
		{/if}
		{#if hasEmptyYears}
			<p>–: keine Vorfälle auf dieser Linie gemeldet</p>
		{/if}
	</div>
{/if}

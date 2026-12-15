<!-- Days per year meeting a climate index (Hitzetage, Frosttage, …) at the selected weather station -->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import { Select } from '$lib/components/ui';
	import { formatNumber } from '$lib/utils/formatters';
	import StationScope from '$lib/components/weather/StationScope.svelte';
	import DaysPerYearChart from '$lib/components/weather/DaysPerYearChart.svelte';
	import { CLIMATE_INDICES, getIndex, type YearCount } from '$lib/weather/analysis';
	import { monthlyStats, referencePeriods } from '$lib/weather/climateNormals';
	import { weatherChartData } from '$lib/weather/chartData';
	import type { DailyRow, Station } from '$lib/weather/types';

	export let chart: any = null;
	export let region: Region | null = null;
	export let regionLoading = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	let station: Station | null = null;
	let rows: DailyRow[] = [];
	let indexKey = 'heatDay';
	let periodChoice = '';
	let mode: 'full' | 'ytd' = 'full';
	let years: YearCount[] = [];
	let reference: { start: number; end: number; value: number } | null = null;

	$: index = getIndex(indexKey);
	$: indexOptions = CLIMATE_INDICES.map((i) => ({ value: i.key, label: `${i.label} (${i.description})` }));

	// Reference periods meeting the WMO criteria for the index's field (climateNormals.ts)
	$: stats = monthlyStats(rows);
	$: periods = referencePeriods(stats, [index.field]);
	$: period = periods.find(([s, e]) => `${s}-${e}` === periodChoice) ?? periods[0] ?? null;
	$: periodOptions = periods.map(([s, e]) => ({ value: `${s}-${e}`, label: `Ø ${s}–${e}` }));

	$: complete = years.filter((r) => !r.gap && !r.current);
	$: recentDecade = complete.slice(-10);
	$: recentAverage = recentDecade.length >= 8 ? recentDecade.reduce((s, r) => s + (r.value ?? 0), 0) / recentDecade.length : null;
	$: headline =
		station && reference && recentAverage != null
			? `${station.name}: In den letzten zehn Jahren gab es im Schnitt ${formatNumber(recentAverage, 1)} ${index.label} pro Jahr – ${reference.start}–${reference.end} waren es ${formatNumber(reference.value, 1)}.`
			: '';

	$: if (station && rows.length && years.length && onChartData) {
		onChartData(
			weatherChartData(station, rows, {
				raw: years,
				columns: [
					{ key: 'year', label: 'Jahr' },
					{ key: 'value', label: index.label, align: 'right', format: (v) => formatNumber(v) },
					{ key: 'missing', label: 'Fehlende Messtage', align: 'right', format: (v) => formatNumber(v) },
					{ key: 'note', label: 'Hinweis' }
				],
				tableRows: [...years].reverse().map((r) => ({ ...r, note: r.gap ? 'Datenlücke, nicht gezählt' : r.current ? 'läuft noch' : '' })),
				filename: `${index.key}-pro-jahr`,
				placeholders: {
					headline,
					indexLabel: index.label,
					referencePeriod: reference ? `${reference.start}–${reference.end}` : '',
					referenceAverage: reference ? formatNumber(reference.value, 1) : '',
					recentAverage: recentAverage != null ? formatNumber(recentAverage, 1) : ''
				},
				note: 'Durchschnitt nach WMO-Richtlinie (Anteil der gemessenen Tage je Monat; Monate mit 11 oder mehr bzw. 5 aufeinanderfolgenden fehlenden Messtagen zählen nicht, mindestens 24 von 30 Jahren je Monat).' + ' Jahre mit mehr als 5 fehlenden Messtagen gelten als Datenlücke und werden nicht gezählt.'
			})
		);
	}
</script>

<StationScope {region} {regionLoading} bind:station bind:rows onError={() => onChartData?.(null)}>
	<svelte:fragment slot="controls">
		<Select label="Kenntag" bind:value={indexKey} options={indexOptions} small hideLabel />
		{#if periodOptions.length > 1}
			<Select
				label="Referenzzeitraum"
				value={period ? `${period[0]}-${period[1]}` : ''}
				options={periodOptions}
				small
				hideLabel
				on:change={(e) => (periodChoice = e.detail)}
			/>
		{/if}
	</svelte:fragment>

	{#if headline && !chart?.content?.heading}
		<p class="text-lg md:text-xl mb-3 text-balance">{headline}</p>
	{/if}
	<DaysPerYearChart {rows} {index} {stats} {period} bind:mode bind:years bind:reference />
</StationScope>

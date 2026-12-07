<!-- Snow on 24–26 December per year at the selected snow station -->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import StationScope from '$lib/components/weather/StationScope.svelte';
	import type { DailyRow, Station } from '$lib/weather/types';
	import Chart from './Chart.svelte';

	export let region: Region | null = null;
	export let regionLoading = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	let station: Station | null = null;
	let rows: DailyRow[] = [];

	// Snow height on 24, 25 and 26 December, from the first full decade with measurements
	$: years = (() => {
		const byYear = new Map<number, Record<number, number | null>>();
		for (const d of rows) {
			if (d.month !== 12 || d.snow == null) continue;
			const day = +d.date.slice(8, 10);
			if (day < 24 || day > 26) continue;
			const e = byYear.get(d.year) ?? { 24: null, 25: null, 26: null };
			e[day] = d.snow;
			byYear.set(d.year, e);
		}
		if (!byYear.size) return [];
		const start = Math.ceil(Math.min(...byYear.keys()) / 10) * 10;
		const end = rows[rows.length - 1].year;
		const result = [];
		for (let year = start; year <= end; year++) {
			const e = byYear.get(year);
			const hasData = !!e && (e[24] != null || e[25] != null || e[26] != null);
			result.push({
				year,
				sh24: hasData ? (e![24] ?? 0) : null,
				sh25: hasData ? (e![25] ?? 0) : null,
				sh26: hasData ? (e![26] ?? 0) : null,
				hasData
			});
		}
		return result;
	})();

	$: if (station && rows.length && onChartData) {
		onChartData({
			raw: years,
			hasData: years.length > 0,
			table: {
				columns: [
					{ key: 'year', label: 'Jahr' },
					{ key: 'sh24', label: '24.12. (cm)', align: 'right' },
					{ key: 'sh25', label: '25.12. (cm)', align: 'right' },
					{ key: 'sh26', label: '26.12. (cm)', align: 'right' }
				],
				rows: [...years].reverse(),
				filename: `weisse-weihnachten-${station.id}`
			},
			placeholders: { stationName: station.name },
			meta: {}
		});
	}
</script>

<StationScope {region} {regionLoading} snowOnly bind:station bind:rows onError={() => onChartData?.(null)}>
	{#if station && years.length}
		{#key station.id}
			<Chart data={years} selectedStation={station} />
		{/key}
	{:else}
		<p class="py-8 text-center text-gray-600 dark:text-gray-400">Für diese Station gibt es keine Schneemessungen zu Weihnachten.</p>
	{/if}
</StationScope>

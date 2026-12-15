<!--
	Wraps a weather chart: resolves the page-wide station, loads its daily data and renders
	the station dropdown (plus the chart's own controls) in the Card's settings area
	(<ChartSettings>; outside a Card above the chart).

	<StationScope {region} {regionLoading} bind:station bind:rows>
		<svelte:fragment slot="controls"> …chart-specific controls… </svelte:fragment>
		…chart…
	</StationScope>

	With `snowOnly`, the chart only offers stations with snow measurements; if the page's
	station has none, the nearest snow station is used instead (and said so).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import type { Region } from '$lib/utils/getRegion';
	import { formatNumber } from '$lib/utils/formatters';
	import StationSelect from './StationSelect.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import { initStation, stationSelection } from '$lib/weather/station';
	import { isSnowStation, loadStationRows, loadStations, stationsByDistance } from '$lib/weather/data';
	import { SNOW_COVERAGE_MIN } from '$lib/weather/config';
	import type { DailyRow, Station } from '$lib/weather/types';

	export let region: Region | null = null;
	export let regionLoading = false;
	export let snowOnly = false;
	export let height = 300;
	/** Called with null when loading fails, so the card can react */
	export let onError: (() => void) | undefined = undefined;

	/** Station the chart shows (bindable, read-only for the chart) */
	export let station: Station | null = null;
	/** Daily data of `station` (bindable, read-only for the chart) */
	export let rows: DailyRow[] = [];

	let stations: Station[] = [];
	let loading = true;
	let error = '';
	let mounted = false;

	onMount(() => {
		mounted = true;
		loadStations()
			.then((s) => (stations = s))
			.catch(() => {
				error = 'Die Wetterstationen konnten nicht geladen werden.';
				loading = false;
				onError?.();
			});
	});

	// Region dashboards pass their region via page data, embeds via the region prop
	$: center = region?.center ?? (page.data?.regionConfig ? page.data?.page?.center : null);
	$: if (mounted && !regionLoading) {
		initStation(center).catch(() => {
			error = 'Die Wetterstationen konnten nicht geladen werden.';
			loading = false;
			onError?.();
		});
	}

	$: choices = snowOnly ? stations.filter((s) => isSnowStation(s, SNOW_COVERAGE_MIN)) : stations;
	$: selected = $stationSelection?.station ?? null;
	// Snow charts fall back to the nearest snow station
	$: substitute =
		snowOnly && selected && choices.length && !choices.some((s) => s.id === selected!.id)
			? stationsByDistance(choices, selected.latitude, selected.longitude)[0]
			: null;
	$: station = substitute?.station ?? selected;

	let requested: string | null = null;
	$: if (station && station.id !== requested) load(station.id);

	async function load(id: string) {
		requested = id;
		loading = true;
		error = '';
		try {
			const data = await loadStationRows(id);
			if (requested !== id) return; // another station was picked meanwhile
			rows = data;
		} catch {
			if (requested !== id) return;
			rows = [];
			error = 'Die Wetterdaten konnten nicht geladen werden.';
			onError?.();
		} finally {
			if (requested === id) loading = false;
		}
	}

	$: reasonNote =
		$stationSelection?.reason === 'region' && $stationSelection.km != null && !substitute
			? `Nächstgelegene Station, ${formatNumber($stationSelection.km)} km vom Zentrum entfernt`
			: $stationSelection?.reason === 'location' && $stationSelection.km != null && !substitute
				? `Nächstgelegene Station, ${formatNumber($stationSelection.km)} km von deinem Standort`
				: '';
</script>

<!-- Station dropdown and the chart's own controls go to the Card's settings area (rendered in
     place outside a Card): left-aligned, wrapping -->
<ChartSettings>
	<StationSelect stations={choices} value={station} />
	<slot name="controls" {station} {rows} />
	{#if substitute && selected}
		<p class="order-last basis-full text-xs text-gray-600 dark:text-gray-400">
			{selected.name} hat keine durchgehenden Schneemessungen – gezeigt wird die nächstgelegene Station mit
			Schneedaten ({formatNumber(substitute.km)} km entfernt).
		</p>
	{:else if reasonNote}
		<p class="order-last basis-full text-xs text-gray-600 dark:text-gray-400">{reasonNote}</p>
	{/if}
</ChartSettings>

{#if error}
	<div class="flex items-center justify-center text-red-700 dark:text-red-400" style="height: {height}px">{error}</div>
{:else if loading || !station}
	<div class="bg-gray-100 dark:bg-gray-800 rounded animate-pulse" style="height: {height}px" aria-busy="true"></div>
{:else if !rows.length}
	<div class="flex items-center justify-center text-gray-500 dark:text-gray-400" style="height: {height}px">
		Keine Daten verfügbar
	</div>
{:else}
	<slot {station} {rows} />
{/if}

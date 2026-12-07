<!--
	Standalone weather station picker (no chart card): dropdown, quick picks and map.
	Sets the station for all weather charts on the page. Used as
	- chart "weatherStationPicker" in a chart block with "hide wrapper" (e.g. /auswirkungen/temperatur)
	- section block "weatherStation" on region dashboards
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { Button } from '$lib/components/ui';
	import StationSelect from './StationSelect.svelte';
	import StationMap from './StationMap.svelte';
	import { initStation, parseCenter, selectStation, stationSelection } from '$lib/weather/station';
	import { loadStations, stationsByDistance } from '$lib/weather/data';
	import { SUGGESTED_STATION_IDS } from '$lib/weather/config';
	import { formatNumber } from '$lib/utils/formatters';
	import type { Station } from '$lib/weather/types';

	/** Center of the region the page is about ([lng, lat]); defaults to the region dashboard's */
	export let center: unknown = null;
	export let showMap = true;

	let stations: Station[] = [];
	let error = '';

	$: regionCenter = center ?? (page.data?.regionConfig ? page.data?.page?.center : null);

	onMount(() => {
		loadStations()
			.then((s) => (stations = s))
			.catch(() => (error = 'Die Wetterstationen konnten nicht geladen werden.'));
		initStation(regionCenter).catch(() => {});
	});

	$: selected = $stationSelection?.station ?? null;
	$: point = parseCenter(regionCenter);
	$: suggestions = (
		point
			? stationsByDistance(stations, point.lat, point.lng)
					.slice(0, 5)
					.map((d) => d.station)
			: SUGGESTED_STATION_IDS.map((id) => stations.find((s) => s.id === id)).filter((s): s is Station => !!s)
	)
		.filter((s) => s.id !== selected?.id)
		.slice(0, 4);

	const year = (date: string | null) => (date ? date.slice(0, 4) : null);
</script>

<section class="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start" aria-labelledby="station-picker-title">
	<div class="flex flex-col gap-3">
		<div>
			<h2 id="station-picker-title" class="text-xl md:text-2xl text-balance">Wetterstation wählen</h2>
			<p class="text-gray-700 dark:text-gray-300 mt-1 text-balance">
				Alle Grafiken zu Temperatur und Schnee auf dieser Seite zeigen die Messungen der gewählten Station.
			</p>
		</div>

		{#if error}
			<p class="text-red-700 dark:text-red-400">{error}</p>
		{:else}
			<StationSelect {stations} value={selected} small={false} hideLabel={false} />

			{#if selected}
				<dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm text-gray-700 dark:text-gray-300">
					<dt class="text-gray-500 dark:text-gray-400">Seehöhe</dt>
					<dd>{formatNumber(selected.height)} m</dd>
					{#if selected.state}
						<dt class="text-gray-500 dark:text-gray-400">Bundesland</dt>
						<dd>{selected.state}</dd>
					{/if}
					{#if year(selected.start)}
						<dt class="text-gray-500 dark:text-gray-400">Messungen seit</dt>
						<dd>{year(selected.start)}</dd>
					{/if}
					{#if $stationSelection?.km != null}
						<dt class="text-gray-500 dark:text-gray-400">Entfernung</dt>
						<dd>
							{formatNumber($stationSelection.km)} km {$stationSelection.reason === 'location'
								? 'von deinem Standort'
								: 'vom Zentrum der Region'}
						</dd>
					{/if}
				</dl>
			{/if}

			{#if suggestions.length}
				<div>
					<p class="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
						{point ? 'Weitere Stationen in der Nähe' : 'Beliebte Stationen'}
					</p>
					<div class="flex flex-wrap gap-1.5">
						{#each suggestions as s (s.id)}
							<Button size="sm" on:click={() => selectStation(s)}>{s.name}</Button>
						{/each}
					</div>
				</div>
			{/if}
		{/if}
	</div>

	{#if showMap && !error}
		<StationMap {stations} {selected} height={360} />
	{/if}
</section>

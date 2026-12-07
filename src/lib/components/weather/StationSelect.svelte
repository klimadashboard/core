<!--
	Compact station dropdown (grouped by Bundesland) plus a "nearest to me" button.
	Used inside the weather charts and in the standalone StationPicker; changing it
	updates the station for every weather chart on the page.
-->
<script lang="ts">
	import { Button, Select } from '$lib/components/ui';
	import { selectStation } from '$lib/weather/station';
	import { stationsByDistance } from '$lib/weather/data';
	import type { Station } from '$lib/weather/types';

	export let stations: Station[] = [];
	export let value: Station | null = null;
	export let small = true;
	export let label = 'Wetterstation';
	export let hideLabel = true;

	let locating = false;
	let locateError = '';

	$: options = [...stations]
		.sort((a, b) => a.state.localeCompare(b.state, 'de') || a.name.localeCompare(b.name, 'de'))
		.map((s) => ({ value: s.id, label: `${s.name} (${s.height} m)`, group: s.state || 'Sonstige' }));

	function handleChange(e: CustomEvent<string>) {
		const station = stations.find((s) => s.id === e.detail);
		if (station) selectStation(station);
	}

	function locate() {
		if (!('geolocation' in navigator)) {
			locateError = 'Standortbestimmung wird von diesem Browser nicht unterstützt.';
			return;
		}
		locating = true;
		locateError = '';
		navigator.geolocation.getCurrentPosition(
			(pos) => {
				locating = false;
				const [nearest] = stationsByDistance(stations, pos.coords.latitude, pos.coords.longitude);
				if (nearest) selectStation(nearest.station, 'location', nearest.km);
			},
			() => {
				locating = false;
				locateError = 'Standort konnte nicht bestimmt werden.';
			},
			{ maximumAge: 600000, timeout: 10000 }
		);
	}
</script>

<div class="flex flex-col gap-1">
	<div class="flex items-end gap-1.5">
		<div class="min-w-0 max-w-full w-72">
			<Select {label} {hideLabel} {small} value={value?.id ?? ''} {options} on:change={handleChange} />
		</div>
		<Button
			size={small ? 'sm' : 'md'}
			class="shrink-0 {small ? 'h-[30px]' : 'h-[38px]'}"
			aria-label="Nächstgelegene Wetterstation zu meinem Standort wählen"
			title="Nächstgelegene Station"
			disabled={locating || !stations.length}
			on:click={locate}
		>
			<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class:animate-pulse={locating}>
				<circle cx="12" cy="12" r="3" />
				<circle cx="12" cy="12" r="8" />
				<path d="M12 2v2M12 20v2M20 12h2M2 12h2" />
			</svg>
		</Button>
	</div>
	{#if locateError}
		<p class="text-xs text-red-700 dark:text-red-400" role="status">{locateError}</p>
	{/if}
</div>

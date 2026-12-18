<!--
	Neuzulassungen: one card with a menu Pkw / Lkw / Busse (large icon tiles), so the page does not need three long charts.
	Only the selected explorer is mounted (and loads its data).
	- Pkw:   CarExplorer     (collection `vehicle_registrations`, passenger cars)
	- Lkw:   VehicleExplorer (collection `vehicle_registrations`, mode "truck")
	- Busse: VehicleExplorer (collection `vehicle_registrations`, mode "bus")
	- Zweiräder: VehicleExplorer (mode "twowheeler": mopeds + motorcycles)
	- Traktoren: VehicleExplorer (mode "tractor": agricultural tractors)
	Lkw, Busse, Zweiräder and Traktoren have a federal state dropdown (Pkw: Austria only, the states have no plug-in split).
	Data sources: docs/data-sources-mobility.md
	CMS option `{"view": "truck"}` sets the initial view.
	Placeholder {{vehicleType}} = "Autos" / "Lkw" / "Busse" for the selected view, e.g. CMS heading
	"Wie viele neue {{vehicleType}} fahren elektrisch?"
	Text placeholders for all three vehicle types (car…, truck…, bus…): see config.ts
-->
<script lang="ts">
	import Switch from '$lib/components/Switch.svelte';
	import { onMount } from 'svelte';
	import type { ChartData } from '../../types';
	import { loadTextPlaceholders, AUSTRIA } from './config';
	import type { Region } from '$lib/utils/getRegion';
	import CarExplorer from './CarExplorer.svelte';
	import VehicleExplorer from './VehicleExplorer.svelte';
	// same icon set as the rest of the site (e.g. IconCar in the emissions charts)
	import { IconCar, IconTruck, IconBus, IconMoped, IconTractor } from '@tabler/icons-svelte-runes';

	export let chart: any = undefined;
	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	const VIEWS = [
		{ value: 'car', label: 'Pkw', icon: IconCar, vehicleType: 'Autos' },
		{ value: 'truck', label: 'Lkw', icon: IconTruck, vehicleType: 'Lkw' },
		{ value: 'bus', label: 'Busse', icon: IconBus, vehicleType: 'Busse' },
		{ value: 'twowheeler', label: 'Zweiräder', icon: IconMoped, vehicleType: 'Zweiräder' },
		{ value: 'tractor', label: 'Traktoren', icon: IconTractor, vehicleType: 'Traktoren' }
	] as const;
	let view: string = VIEWS.some((v) => v.value === chart?.options?.view) ? chart.options.view : 'car';

	// Pass the explorer's data on, plus
	// - {{vehicleType}} of the selected view (used in the CMS heading)
	// - the text placeholders for Pkw, Lkw and Busse (config.ts), loaded once, independent of the selected view,
	//   because the CMS text has one paragraph per vehicle type
	let regionId = AUSTRIA; // federal state dropdown of the Lkw / Busse / Zweiräder / Traktoren views
	$: explorerMode =view as 'truck' | 'bus' | 'twowheeler' | 'tractor';
	$: vehicleType = VIEWS.find((v) => v.value === view)?.vehicleType ?? '';
	let textPlaceholders: Record<string, string> = {};
	let lastData: ChartData | null = null;
	onMount(async () => {
		try {
			textPlaceholders = await loadTextPlaceholders();
			if (lastData) send(lastData); // fill the text once the values have arrived
		} catch {
			textPlaceholders = {};
		}
	});
	function send(data: ChartData) {
		onChartData?.({ ...data, placeholders: { ...(data.placeholders ?? {}), ...textPlaceholders, vehicleType } });
	}
	// plain function (not reactive): a new function on every update would make the explorer report again → endless loop.
	// The view switch remounts the explorer ({#key view}), which reports again with the new vehicleType.
	function forwardChartData(data: ChartData | null) {
		lastData = data;
		if (!data) return onChartData?.(data);
		send(data);
	}
</script>

<div class="flex flex-col gap-4">
	<Switch
		label="Fahrzeugart"
		views={VIEWS.map((v) => ({ key: v.value, label: v.label, iconComponent: v.icon }))}
		activeView={view}
		on:itemClick={(e) => (view = e.detail)}
	/>

	{#key view}
		{#if view === 'car'}
			<CarExplorer onChartData={forwardChartData} />
		{:else}
			<VehicleExplorer onChartData={forwardChartData} mode={explorerMode} bind:regionId />
		{/if}
	{/key}
</div>

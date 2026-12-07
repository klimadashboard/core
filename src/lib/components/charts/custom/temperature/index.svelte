<!--
	Legacy "temperature" chart: the station picker and all temperature charts in one card.
	Kept so existing placements keep working. New pages should place the single charts
	(temperatureDays, temperatureDaysHistory, temperatureAnomaly, temperatureAnnual, temperatureRecords, …) and the
	weatherStationPicker (chart block with "hide wrapper") instead.
-->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import StationPicker from '$lib/components/weather/StationPicker.svelte';
	import TemperatureDays from '../temperatureDays/index.svelte';
	import TemperatureDaysHistory from '../temperatureDaysHistory/index.svelte';
	import TemperatureAnomaly from '../temperatureAnomaly/index.svelte';
	import TemperatureRecords from '../temperatureRecords/index.svelte';

	export let region: Region | null = null;
	export let regionLoading = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;
</script>

<div class="space-y-10">
	<StationPicker center={region?.center ?? null} />
	<section>
		<h3 class="text-xl md:text-2xl mb-3">Kenntage</h3>
		<TemperatureDays {region} {regionLoading} {onChartData} />
	</section>
	<section>
		<h3 class="text-xl md:text-2xl mb-3">Kenntage pro Jahr</h3>
		<TemperatureDaysHistory {region} {regionLoading} />
	</section>
	<section>
		<h3 class="text-xl md:text-2xl mb-3">Abweichung vom langjährigen Mittel</h3>
		<TemperatureAnomaly {region} {regionLoading} />
	</section>
	<section>
		<h3 class="text-xl md:text-2xl mb-3">Rekorde</h3>
		<TemperatureRecords {region} {regionLoading} />
	</section>
</div>

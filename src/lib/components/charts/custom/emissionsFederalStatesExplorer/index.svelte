<!--
	Bundesländer-Emissionsexplorer (AT): emissions of the nine federal states,
	as trend, index (selectable start year) and share.
	CMS option `sector` sets the initial sector, either as KSG key ("traffic")
	or as BLI category label ("Verkehr"); without it the explorer starts with "Gesamt".
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { Select } from '$lib/components/ui';
	import type { ChartData } from '../../types';
	import type { Region } from '$lib/utils/getRegion';
	import Explorer from './Explorer.svelte';
	import { SECTORS, loadStatesData, buildChartData, type StatesData } from './config';

	export let chart: any = undefined;
	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	const option = chart?.options?.sector;
	let sector = SECTORS.find((s) => s.value === option || s.key === option)?.value ?? 'Gesamt';

	let loading = true;
	let error: string | null = null;
	let states: StatesData = { data: {}, years: [], population: {} };

	onMount(async () => {
		try {
			states = await loadStatesData(fetch);
		} catch (e) {
			error = (e as Error).message;
			onChartData?.(null);
		} finally {
			loading = false;
		}
	});

	$: series = Object.entries(states.data[sector] ?? {}).map(([name, values]) => ({ name, values }));
	$: sectorOptions = SECTORS.filter((s) => states.data[s.value]).map((s) => ({ value: s.value, label: s.label }));
	$: if (series.length) onChartData?.(buildChartData(states, sector));
</script>

{#if loading}
	<div class="h-[440px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-[440px] flex items-center justify-center text-red-500">{error}</div>
{:else if !series.length}
	<div class="h-[440px] flex items-center justify-center text-gray-500 dark:text-gray-400">Keine Daten verfügbar</div>
{:else}
	<div class="flex flex-col gap-3">
		<div class="w-56">
			<Select label="Sektor" hideLabel bind:value={sector} options={sectorOptions} small />
		</div>
		<Explorer {series} years={states.years} population={states.population} />
	</div>
{/if}

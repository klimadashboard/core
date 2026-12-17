<!-- $lib/components/charts/custom/renewablesJobs/index.svelte
	Gross employment in renewable energies (GWS 2026): ranking of the states, development by
	technology in one region (switch in "Grafik"; any state or Germany, preset to the page
	region's state), and a map of the change per state in
	the Card's own "Karte" tab (<ChartMap>). -->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import ChartMap from '$lib/components/charts/ChartMap.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import { Select } from '$lib/components/ui';
	import Ranking from './Ranking.svelte';
	import StateLines from './StateLines.svelte';
	import ChangeMap from './ChangeMap.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import { loadJobs, buildChartData, baseYear, type JobsData } from './config';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;
	export let chart: { config?: Record<string, any> | null } | null = null;

	let data: JobsData | null = null;
	let loading = true;
	let error: string | null = null;
	let view: 'ranking' | 'state' = 'state';
	let year = '';
	let lineId = '';

	$: load(region?.id ?? null);
	let request = 0;
	async function load(id: string | null) {
		// a slower answer for a previous region must not overwrite the current one
		const current = ++request;
		loading = true;
		error = null;
		try {
			const result = await loadJobs(fetch, id, chart?.config?.csv);
			if (current !== request) return;
			data = result;
			if (data) {
				year = String(data.years.at(-1));
				lineId = data.focus.id;
			} else {
				onChartData?.(null);
			}
		} catch (e) {
			if (current !== request) return;
			console.error('[renewablesJobs]', e);
			error = 'Die Daten konnten nicht geladen werden.';
			data = null;
			onChartData?.(null);
		} finally {
			if (current === request) loading = false;
		}
	}

	$: last = data?.years.at(-1) ?? 0;
	$: from = data ? baseYear(data.years) : 2021;
	$: lineOptions = data
		? [
				{ id: data.germany.id, name: data.germany.name },
				...data.states.map((s) => ({ id: s.id, name: s.name, layer_label: 'Bundesland' }))
			]
		: [];
	$: lineSeries = data
		? ([data.germany, ...data.states].find((s) => s.id === lineId) ?? data.focus)
		: null;
	// the heading ({{stateName}}, {{stateJobs}}, …) follows the region picked in the line view
	$: if (data && lineSeries) onChartData?.(buildChartData(data, lineSeries));
	$: yearOptions = (data?.years ?? []).slice().reverse().map((y) => ({ value: String(y), label: String(y) }));
</script>

{#if loading}
	<div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
{:else if !data}
	<div class="h-[300px] flex items-center justify-center text-gray-500 dark:text-gray-400">Keine Daten verfügbar</div>
{:else}
	<ChartSettings>
		<Switch
			label="Ansicht"
			views={[
				{ key: 'state', label: 'Zeitverlauf' },
				{ key: 'ranking', label: 'Bundesländer' }
			]}
			activeView={view}
			on:itemClick={(e) => (view = e.detail)}
		/>
		{#if view === 'ranking'}
			<Select label="Jahr" hideLabel bind:value={year} options={yearOptions} small />
		{:else}
			<RegionDrilldown
				region={null}
				options={lineOptions}
				activeId={lineId}
				onSelect={(r) => (lineId = r.id)}
			/>
		{/if}
	</ChartSettings>

	{#if view === 'ranking'}
		<Ranking {data} year={Number(year)} {from} />
	{:else if lineSeries}
		<StateLines series={lineSeries} years={data.years.filter((y) => y >= from)} {from} />
	{/if}

	<ChartMap>
		<p class="mb-3 text-sm text-gray-700 dark:text-gray-300">
			Prozentuale Veränderung der Beschäftigung in den erneuerbaren Energien {from} bis {last}
		</p>
		<ChangeMap {data} {from} to={last} />
	</ChartMap>
{/if}

<script>
	import { RangeSlider } from '$lib/components/ui';
	import getDirectusInstance from '$lib/utils/directus';
	import { readItems } from '@directus/sdk';
	import { PUBLIC_VERSION } from '$env/static/public';
	import { findMatchingRegion } from '$lib/utils/findMatchingRegion';
	import { page } from '$app/state';
	import { getRegions } from '$lib/utils/regions';
	import Map from './Map.svelte';
	import Loader from '$lib/components/Loader.svelte';
	import Inspector from './Inspector.svelte';

	let selectedRegion = null;

	$: getData = async () => {
		const directus = getDirectusInstance(fetch);
		const data = await directus.request(
			readItems('urban_sprawl', {
				/*
                filter: {
                    country: {
                        _eq: PUBLIC_VERSION
                    }
                },
                */
				sort: ['period'],
				limit: -1
			})
		);

		const regions = await getRegions().then((r) =>
			r.filter((r) => r.layer === 'district' && r.country == 'AT')
		);

		const foundRegionCode = findMatchingRegion(page.data.page, regions);

		if (foundRegionCode) {
			selectedRegion = foundRegionCode;
		}

		return { data, regions };
	};

	$: promise = getData();

	$: selectedPeriod = 2020;
	$: selectedVariable = 'pop3';

	let selectedView = 'change';
</script>

<div class="min-h-[80vh]">
	{#await promise}
		<Loader />
	{:then { data, regions }}
		<div class="h-[500px] relative">
			<Map
				{data}
				{regions}
				{selectedView}
				{selectedPeriod}
				{selectedVariable}
				bind:selectedRegion
			/>
			<div class="absolute top-2 left-2 p-2 rounded-2xl bg-white dark:bg-gray-950 flex flex-wrap items-end gap-2">
				<select bind:value={selectedView} class="input input-sm">
					<option value="change">change</option>
					<option value="absolute">absolute</option>
				</select>

				{#if selectedView !== 'change'}
					<select bind:value={selectedVariable} class="input input-sm">
						<option value="pop3">pop3</option>
						<option value="pop2">pop2</option>
						<option value="pop1">pop1</option>
					</select>

					<div class="w-48">
						<RangeSlider label="Zeitraum" bind:value={selectedPeriod} min={1975} max={2020} step={5} ticks small />
					</div>
				{/if}
			</div>
		</div>
		<div
			class="bg-white dark:bg-gray-900 border border-current/10 shadow p-3 rounded-2xl -mt-10 z-30 relative max-w-3xl mx-auto"
		>
			<Inspector bind:selectedRegion {data} {regions} {selectedPeriod} />
		</div>
	{/await}
</div>

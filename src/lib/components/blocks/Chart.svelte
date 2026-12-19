<!--
	Chart block. One chart: its card. Several charts: one card at a time with a switch above it,
	as in the rows of the region pages; charts without data drop out of the switch. Cards sit in
	the chart column of the region pages (max-w-4xl, centred).
	"Hide wrapper": the charts without card and container (e.g. the weather station picker).
-->
<script>
	import Chart from '$lib/components/charts/index.svelte';
	import Switch from '$lib/components/Switch.svelte';

	/** Directus block_chart: { id, hidewrapper, charts: [{ chart }] } */
	/** @type {any} */
	export let block;
	/** @type {Record<string, any>} */
	export let chartSnapshots = {};

	/** @type {string[]} */
	$: ids = (block.charts || [])
		.map((/** @type {{ chart: string }} */ c) => c.chart)
		.filter(Boolean);

	// Whether a chart has data: undefined = not yet known
	/** @type {Record<string, boolean | undefined>} */
	let hasData = {};
	$: shown = ids.filter((/** @type {string} */ id) => hasData[id] !== false);

	/** @type {string | undefined} */
	let selected;
	$: active = selected && shown.includes(selected) ? selected : shown[0];

	const label = (/** @type {string} */ id, /** @type {number} */ i) =>
		chartSnapshots?.[id]?.title || `${i + 1}`;
</script>

{#if block.hidewrapper}
	{#each ids as id}
		<Chart
			{id}
			type="card"
			snapshot={chartSnapshots[id]}
			hideWrapper={true}
			options={undefined}
			span={undefined}
		/>
	{/each}
{:else if ids.length > 1}
	<div class="my-4 container">
		<div class="max-w-4xl mx-auto flex flex-col gap-3">
			{#if shown.length > 1}
				<div class="flex justify-center">
					<!-- Same switch as in the rows of the region pages -->
					<Switch
						accent="#1d7a64"
						label={shown.map((/** @type {string} */ id) => label(id, ids.indexOf(id))).join(' / ')}
						views={shown.map((/** @type {string} */ id) => ({
							key: id,
							label: label(id, ids.indexOf(id))
						}))}
						activeView={active}
						panelPrefix="block-{block.id}"
						on:itemClick={(e) => (selected = e.detail)}
					/>
				</div>
			{/if}
			{#each ids as id (id)}
				{#if hasData[id] !== false}
					<!-- Inactive charts stay mounted (hidden), so they can report whether they have data -->
					<div
						class={id === active ? 'block' : 'hidden'}
						id={shown.length > 1 ? `tabpanel-block-${block.id}-${id}` : undefined}
						role={shown.length > 1 ? 'tabpanel' : undefined}
						aria-labelledby={shown.length > 1 ? `tab-block-${block.id}-${id}` : undefined}
					>
						<Chart
							{id}
							type="card"
							snapshot={chartSnapshots[id]}
							options={undefined}
							span={undefined}
							on:dataAvailable={(e) => (hasData[id] = e.detail.hasData)}
						/>
					</div>
				{/if}
			{/each}
		</div>
	</div>
{:else}
	<div class="my-4 container">
		<div class="max-w-4xl mx-auto space-y-4">
			{#each ids as id}
				<Chart
					{id}
					type="card"
					snapshot={chartSnapshots[id]}
					options={undefined}
					span={undefined}
				/>
			{/each}
		</div>
	</div>
{/if}

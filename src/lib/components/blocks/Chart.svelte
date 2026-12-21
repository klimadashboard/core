<!--
	Chart block: its charts as cards, one below the other, in the chart column of the region pages
	(max-w-4xl, centred). "Hide wrapper": the charts without card and container (e.g. the weather
	station picker).
-->
<script>
	import Chart from '$lib/components/charts/index.svelte';

	/** Directus block_chart: { hidewrapper, charts: [{ chart }] } */
	/** @type {any} */
	export let block;
	/** @type {Record<string, any>} */
	export let chartSnapshots = {};
</script>

{#if block.hidewrapper}
	{#each block.charts as chart}
		<Chart
			id={chart.chart}
			type="card"
			snapshot={chartSnapshots[chart.chart]}
			hideWrapper={true}
			options={undefined}
			span={undefined}
		/>
	{/each}
{:else}
	<div class="my-4 container">
		<div class="max-w-4xl mx-auto space-y-4">
			{#each block.charts as chart}
				<Chart
					id={chart.chart}
					type="card"
					snapshot={chartSnapshots[chart.chart]}
					options={undefined}
					span={undefined}
				/>
			{/each}
		</div>
	</div>
{/if}

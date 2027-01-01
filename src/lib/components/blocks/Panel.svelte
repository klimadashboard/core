<script>
	import formatNumber from '$lib/stores/formatNumber';
	import Chart from '$lib/components/charts/index.svelte';
	import GasUsage from '$lib/components/charts/small/gasUsage.svelte';
	import GasStorage from '$lib/components/charts/small/gasStorage.svelte';
	import Emissions from '$lib/components/charts/small/emissions.svelte';
	import Co2Concentration from '$lib/components/charts/small/co2Concentration.svelte';
	export let block;

	let customCharts = [
		{
			key: 'gasUsage',
			component: GasUsage
		},
		{
			key: 'gasStorage',
			component: GasStorage
		},
		{
			key: 'emissions',
			component: Emissions
		},
		{
			key: 'co2Concentration',
			component: Co2Concentration
		}
	];
</script>

{#if block.link}
	<a
		class="p-3 h-full group hover:opacity-90 relative leading-tight flex flex-col break-words hyphens-auto transition"
		style="background: {block.colorBackground}; color: {block.colorText}"
		href={block.link}
	>
		{@render content()}
	</a>
{:else}
	<div
		class="p-3 h-full relative leading-tight flex flex-col break-words hyphens-auto transition"
		style="background: {block.colorBackground}; color: {block.colorText}"
	>
		{@render content()}
	</div>
{/if}

{#snippet content()}
	{#if block.title}
		<div class="flex justify-between t-label border-b border-current pb-1">
			<h3>
				{block.title} <span class="opacity-0 group-hover:opacity-100 transition">&rarr;</span>
			</h3>
			{#if block.icon}
				{@html block.icon}
			{/if}
		</div>
	{/if}
	<div>
		<div class="flex items-end gap-2 mt-1">
			<p class="t-display">
				{!isNaN(Number(block.number)) ? formatNumber(block.number) : block.number}
				<span class="t-display-sm">{block.unit}</span>
			</p>
		</div>
		<div class="t-small text-balance">{@html block.subtitle}</div>
		{#if block.chart}
			<div class="h-20">
				<Chart id={block.chart} type="small" />
			</div>
		{/if}
		{#if block.chart_custom}
			<svelte:component this={customCharts.find((d) => d.key == block.chart_custom).component} />
		{/if}
	</div>
	{#if block.list}
		<ul class="card-list">
			{#each block.list as item}
				<li>{@html item.text}</li>
			{/each}
		</ul>
	{/if}
	{#if block.source}
		<div class="t-meta mt-auto pt-2">{block.source}</div>
	{/if}
{/snippet}

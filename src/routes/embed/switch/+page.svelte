<!--
	Several charts in one embed with a switch above them, as in a row of charts on the region
	pages. All charts stay mounted (the inactive ones hidden), so each can report whether it has
	data for the region; charts without data drop out of the switch.
-->
<script>
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import Chart from '$lib/components/charts/index.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import { reportEmbedHeight } from '$lib/utils/embedResize';

	export let data;

	const bgColor = $page.url.searchParams.get('bgcolor');
	const isAuto = $page.url.searchParams.get('auto') === 'true';

	let selected = data.active;

	// chart id → whether it has data (undefined while loading)
	/** @type {Record<string, boolean>} */
	let hasData = {};

	// Charts without data leave the switch, unless none has any
	$: available = data.charts.filter((c) => hasData[c.id] !== false);
	$: shown = available.length > 0 ? available : data.charts;
	$: active = shown.find((c) => c.id === selected) || shown[0];

	/** @type {HTMLElement} */
	let root;

	onMount(() => {
		if (!isAuto) return;
		// Switch and active card together, so the switch is never cut off
		return reportEmbedHeight(
			() => root?.getBoundingClientRect().height ?? 0,
			() => active?.id ?? data.id
		);
	});
</script>

<main
	bind:this={root}
	style={bgColor ? `background: #${bgColor}` : undefined}
	class="embed-switch flex flex-col gap-3 {isAuto ? 'w-full' : 'fixed-embed'}"
>
	{#if shown.length > 1}
		<div class="flex justify-center pt-1">
			<Switch
				accent="var(--kd-accent, #1d7a64)"
				label={shown.map((c) => c.title).join(' / ')}
				views={shown.map((c) => ({ key: c.id, label: c.title }))}
				activeView={active.id}
				panelPrefix="embed-switch"
				on:itemClick={(e) => (selected = e.detail)}
			/>
		</div>
	{/if}
	{#each data.charts as chart (chart.id)}
		{@const inGroup = shown.length > 1}
		<div
			class="panel {chart.id === active?.id ? 'block' : 'hidden'}"
			id={inGroup ? `tabpanel-embed-switch-${chart.id}` : undefined}
			role={inGroup ? 'tabpanel' : undefined}
			aria-labelledby={inGroup ? `tab-embed-switch-${chart.id}` : undefined}
		>
			<Chart
				id={chart.id}
				type="card"
				snapshot={chart.snapshot}
				on:dataAvailable={(e) => (hasData = { ...hasData, [chart.id]: e.detail.hasData })}
			/>
		</div>
	{/each}
</main>

<style>
	.fixed-embed {
		height: 100vh;
		width: 100%;
	}

	.fixed-embed .panel.block {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	.fixed-embed :global(.chart-card) {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	/* Content area scrolls */
	.fixed-embed :global(.chart-card > div:first-child) {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}
</style>

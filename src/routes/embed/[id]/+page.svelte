<script>
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import Chart from '$lib/components/charts/index.svelte';
	import { reportEmbedHeight, documentHeight } from '$lib/utils/embedResize';

	const bgColor = $page.url.searchParams.get('bgcolor');
	const showText = $page.url.searchParams.get('showtext');
	const isAuto = $page.url.searchParams.get('auto') === 'true';

	// Report height changes to parent window for auto-resizing embeds
	onMount(() => {
		if (!isAuto) return; // Only report height for auto-resize embeds
		return reportEmbedHeight(
			() =>
				document.querySelector('.chart-card')?.getBoundingClientRect().height ?? documentHeight(),
			() => $page.data.id
		);
	});
</script>

<main style="background: #{bgColor}" class={isAuto ? 'w-full' : 'fixed-embed'}>
	<Chart
		id={$page.data.id}
		showText={showText == 'false' ? false : true}
		type="card"
		snapshot={$page.data.chartSnapshot}
	/>
</main>

<style>
	.fixed-embed {
		height: 100vh;
		width: 100%;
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

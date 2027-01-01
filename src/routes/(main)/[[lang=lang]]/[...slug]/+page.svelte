<script>
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Blocks from '$lib/components/blocks/index.svelte';
	import ChapterNav from '$lib/components/ChapterNav.svelte';

	export let data;

	$: hasToggleBlocks = data.page.blocks?.some((b) => b.collection === 'block_toggle');

	// chapter menu: built from <h2 id="…"> headings in rich-text blocks (see ChapterNav.svelte)
	let blocksRoot;
</script>

{#if data.page.draftStatus}
	<!-- Local draft preview only (see +page.server.js) -->
	<p
		class="sticky top-0 z-50 border-b-2 border-amber-500 bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-950 dark:bg-amber-900 dark:text-amber-50"
		role="status"
	>
		Entwurfs-Vorschau (nur lokal): Diese Seite ist nicht veröffentlicht – Status „{data.page
			.draftStatus === 'draft'
			? 'In Planung'
			: data.page.draftStatus}“.
	</p>
{/if}
<PageHeader />
<div bind:this={blocksRoot}>
	{#if hasToggleBlocks}
		<div itemscope itemtype="https://schema.org/FAQPage">
			<Blocks data={data.page.blocks} chartSnapshots={data.chartSnapshots} />
		</div>
	{:else}
		<Blocks data={data.page.blocks} chartSnapshots={data.chartSnapshots} />
	{/if}
</div>
<ChapterNav root={blocksRoot} />

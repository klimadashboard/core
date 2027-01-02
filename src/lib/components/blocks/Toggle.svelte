<!--
	Toggle block (question + answer, FAQ). Looks and behaves like a folded chart on the region
	pages: a card with the question and a round arrow; the answer unfolds inside the card.
	schema.org Question/Answer microdata for the FAQPage wrapper of the page.
-->
<script>
	import FoldButton from '$lib/components/fold/FoldButton.svelte';
	import FoldPanel from '$lib/components/fold/FoldPanel.svelte';
	import { splitSources } from '$lib/utils/splitSources';

	/** @type {{ block: { question: string, answer: string } }} */
	let { block } = $props();

	const uid = $props.id();
	let open = $state(false);
	let sourcesOpen = $state(false);
	const answer = $derived(splitSources(block.answer));
</script>

<div class="my-6 container">
	<div class="max-w-2xl mx-auto px-4">
		<div
			itemscope
			itemprop="mainEntity"
			itemtype="https://schema.org/Question"
			class="rounded-xl border border-gray-200 bg-white transition-colors motion-reduce:transition-none has-[>button:hover]:border-gray-400 dark:bg-gray-900 dark:border-gray-800 dark:has-[>button:hover]:border-gray-600"
		>
			<FoldButton
				id="toggle-{uid}"
				controls="toggle-panel-{uid}"
				expanded={open}
				inCard
				onclick={() => (open = !open)}
			>
				<span itemprop="name">{block.question}</span>
			</FoldButton>
			<FoldPanel id="toggle-panel-{uid}" {open}>
				<div
					itemscope
					itemprop="acceptedAnswer"
					itemtype="https://schema.org/Answer"
					class="text t-lead px-4 pb-5 sm:px-5"
				>
					<!-- Some answers in Directus carry pasted page wrappers (container, my-8): flatten them -->
					<div
						itemprop="text"
						class="[&_.container]:px-0 [&_.container]:my-0 [&_.container]:max-w-none [&>:first-child]:mt-0 [&>:last-child]:mb-0"
					>
						{@html answer.text}
					</div>
					<!-- Numbered sources at the end of the answer: small and folded -->
					{#if answer.sources.length}
						<details bind:open={sourcesOpen} class="t-small mt-4">
							<summary>
								{answer.sources.length === 1 ? 'Quelle' : `${answer.sources.length} Quellen`}
								{sourcesOpen ? 'ausblenden' : 'anzeigen'}
							</summary>
							<ol class="t-meta mt-2 list-decimal space-y-1 pl-5 [&_a]:border-b-0!">
								{#each answer.sources as source, i (i)}
									<li>{@html source}</li>
								{/each}
							</ol>
						</details>
					{/if}
				</div>
			</FoldPanel>
		</div>
	</div>
</div>

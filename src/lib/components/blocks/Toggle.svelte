<!--
	Toggle block (question + answer, FAQ). Looks and behaves like a folded chart on the region
	pages: a card with the question and a round arrow; the answer unfolds inside the card.
	schema.org Question/Answer microdata for the FAQPage wrapper of the page.
-->
<script>
	import FoldButton from '$lib/components/fold/FoldButton.svelte';
	import FoldPanel from '$lib/components/fold/FoldPanel.svelte';

	/** @type {{ block: { question: string, answer: string } }} */
	let { block } = $props();

	const uid = $props.id();
	let open = $state(false);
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
					class="text text-lg px-4 pb-5 sm:px-5 text-gray-800 dark:text-gray-200"
				>
					<!-- Some answers in Directus carry pasted page wrappers (container, my-8): flatten them -->
					<div
						itemprop="text"
						class="[&_.container]:px-0 [&_.container]:my-0 [&_.container]:max-w-none [&>:first-child]:mt-0 [&>:last-child]:mb-0"
					>
						{@html block.answer}
					</div>
				</div>
			</FoldPanel>
		</div>
	</div>
</div>

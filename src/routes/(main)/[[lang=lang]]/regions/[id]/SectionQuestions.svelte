<!--
	Overview of the main topics (sections) as questions, shown under the intro tiles.
	One item per section: its icon, its question (page_layout, keyword in **bold**) or else its
	title in bold, and a link that jumps to the section.
-->
<script>
	import { page } from '$app/stores';
	import { tf } from '$lib/utils/t';
	import { fillRegionName } from '$lib/utils/regionPhrase';

	/** @type {Array<{ id: string, title: string, icon: string | null, question?: string }>} */
	export let sections = [];
	export let regionName = '';
	/** Directus layer / layer_label of the region, for "im Landkreis Fürth" */
	export let regionLayer = '';
	export let regionLayerLabel = '';

	/** "Wie viele **Treibhausgase** stoßen wir aus?" → ['Wie viele ', 'Treibhausgase', ' stoßen wir aus?'] */
	const parts = (/** @type {string} */ text) => {
		const match = text.match(/^(.*?)\*\*(.+?)\*\*(.*)$/);
		return match ? [match[1], match[2], match[3]] : ['', text, ''];
	};

	// "Klimawende in der Metropolregion Nürnberg" (tf leaves {regionName} for fillRegionName)
	$: heading = fillRegionName(
		tf($page.data.translations, 'ui.region.questionsHeading', {}, 'Klimawende in {regionName}'),
		{ name: regionName, layer: regionLayer, layer_label: regionLayerLabel },
		$page.data.language?.code
	);
	$: items = sections.map((s) => ({ ...s, question: parts(s.question || s.title) }));
</script>

{#if items.length}
	<!-- Compact, minimal: small line icon, short question, a small arrow; one row on desktop -->
	<section class="container my-8 text-gray-900 dark:text-white" aria-labelledby="section-questions">
		<h2 id="section-questions" class="text-lg font-semibold text-center mb-4">{heading}</h2>
		<ul class="flex flex-wrap justify-center gap-x-1 gap-y-3">
			{#each items as item}
				<li class="w-28 flex">
					<a
						href="#{item.id}"
						class="group flex flex-col items-center w-full h-full text-center gap-1.5 rounded-lg px-1 py-2 text-sm text-gray-600 dark:text-gray-400 transition-colors hover:text-gray-900 dark:hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400"
					>
						{#if item.icon}
							<span
								class="block w-7 h-7 text-gray-900 dark:text-white [&>svg]:w-full [&>svg]:h-full"
								aria-hidden="true"
							>
								{@html item.icon}
							</span>
						{/if}
						<span class="leading-snug text-balance">
							{item.question[0]}<strong class="font-semibold text-gray-900 dark:text-white"
								>{item.question[1]}</strong
							>{item.question[2]}
						</span>
						<svg
							viewBox="0 0 24 24"
							class="mt-auto w-4 h-4 opacity-50 transition group-hover:opacity-100 group-hover:translate-y-0.5 motion-reduce:transition-none"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M12 5v14" /><path d="m19 12-7 7-7-7" />
						</svg>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

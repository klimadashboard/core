<!--
	Staging: overview of the main topics (sections) as questions, shown under the intro tiles.
	One item per section: its icon (from Directus), a question with the keyword in bold,
	and a button that jumps to the section.
-->
<script>
	/** @type {Array<{ id: string, title: string, icon: string | null }>} */
	export let sections = [];
	export let lang = 'de';

	// Question per section id: [before, keyword (bold), after]. Sections without an entry
	// (or other languages) show their title in bold.
	/** @type {Record<string, [string, string, string]>} */
	const QUESTIONS_DE = {
		emissions: ['Wie viele ', 'Treibhausgase', ' stoßen wir aus?'],
		energy: ['Wie schnell wachsen die ', 'Erneuerbaren', '?'],
		mobility: ["Wie steht's um die ", 'Verkehrswende', '?'],
		heating: ['Wie heizen wir unsere ', 'Gebäude', '?'],
		land: ['Wie viel ', 'Fläche', ' verbrauchen wir?'],
		climate: ['Wie verändert sich unser ', 'Klima', '?'],
		economy: ['Wie ', 'klimafreundlich', ' ist die Wirtschaft?']
	};

	$: heading = lang === 'de' ? 'Fragen zur Klimawende' : 'Questions on climate action';
	$: items = sections.map((s) => ({
		...s,
		question: (lang === 'de' && QUESTIONS_DE[s.id]) || ['', s.title, '']
	}));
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

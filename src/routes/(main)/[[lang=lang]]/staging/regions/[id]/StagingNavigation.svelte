<!--
	Staging navigation.
	- Desktop (xl and up, where it fits next to the charts): menu on the left with all section headings, the current one highlighted.
	  Shown once the first section is reached, so it does not cover the intro tiles.
	- Smaller screens: the floating bar at the bottom, as on the live page.
	The map button opens the same map overlay as on the live page.
-->
<script>
	import { onMount } from 'svelte';
	import { slide } from 'svelte/transition';
	import { page } from '$app/state';
	import MapOverlay from '../../../regions/[id]/MapOverlay.svelte';

	/** @type {Array<{ id: string, title: string, icon: string | null, items?: Array<{ id: string, anchor: string, title: string, shown: boolean }> }>} */
	export let sections = [];
	/** Called with a chart item when it is picked in the menu */
	export let onChart = (item) => {};

	let mapOverlayOpen = false;
	let showSidebar = false;
	/** Section in view: the last one whose top has passed 40% of the viewport height */
	let activeId = null;
	/** Chart row in view, by the same rule */
	let activeAnchor = null;
	let reduceMotion = false;

	onMount(() => {
		const update = () => {
			const first = sections[0] && document.getElementById(sections[0].id);
			// Shown from the first section down to the end of the page (credits and regions are as
			// narrow as the charts on staging, so the menu does not cover them)
			showSidebar = !!first && first.getBoundingClientRect().top < window.innerHeight * 0.6;
			const line = window.innerHeight * 0.4;
			let current = null;
			for (const s of sections) {
				const el = document.getElementById(s.id);
				if (el && el.getBoundingClientRect().top <= line) current = s.id;
			}
			activeId = current;
			let row = null;
			for (const item of sections.find((s) => s.id === current)?.items || []) {
				const el = document.getElementById(item.anchor);
				// Rows behind a closed "Weitere Grafiken" stay in the DOM at zero height: skip them
				if (!item.closed && el && el.offsetParent && el.getBoundingClientRect().top <= line)
					row = item.anchor;
			}
			activeAnchor = row;
		};
		reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		update();
		window.addEventListener('scroll', update, { passive: true });
		window.addEventListener('resize', update);
		return () => {
			window.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
		};
	});

	const mapIcon =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" /><path d="M9 3v15" /><path d="M15 6v15" /></svg>';
</script>

<!-- Desktop: left menu -->
<nav
	aria-label="Abschnitte"
	class="hidden xl:block fixed left-8 top-1/2 -translate-y-1/2 z-40 w-56 transition-opacity duration-300 motion-reduce:transition-none {showSidebar
		? 'opacity-100'
		: 'opacity-0 pointer-events-none'}"
	inert={!showSidebar}
>
	<!--
		One accent colour: the Klimadashboard green marks where you are (bar, icon, current chart);
		titles stay neutral. #1d7a64 / #a3d58a meet AA contrast on white / dark backgrounds.
	-->
	<ul
		class="flex flex-col gap-0.5 border-l border-gray-200 dark:border-gray-800 max-h-[85vh] overflow-y-auto no-scrollbar"
	>
		{#each sections as section}
			{@const active = section.id === activeId}
			<li>
				<a
					href="#{section.id}"
					aria-current={active ? 'location' : undefined}
					class="-ml-px flex items-center gap-2 border-l-2 pl-3 pr-2 py-1.5 text-sm leading-snug transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#28a889] rounded-r {active
						? 'border-[#1d7a64] text-gray-900 font-semibold dark:border-[#a3d58a]! dark:text-white!'
						: 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300 dark:text-gray-400! dark:hover:text-white! dark:hover:border-gray-600!'}"
				>
					{#if section.icon}
						<span
							class="shrink-0 w-4 h-4 [&>svg]:w-full [&>svg]:h-full {active
								? 'text-[#1d7a64] dark:text-[#a3d58a]!'
								: ''}"
							aria-hidden="true">{@html section.icon}</span
						>
					{/if}
					<span class="min-w-0 text-balance">{section.title}</span>
				</a>
				<!--
					Charts of the section in view, unfolded below its heading. Their own thin rail starts
					under the section icon; the chart in view marks it in green.
				-->
				{#if active && section.items?.length}
					<ul
						class="mt-1 mb-3 ml-5 flex flex-col border-l border-gray-200 dark:border-gray-700"
						transition:slide={{ duration: reduceMotion ? 0 : 200 }}
					>
						{#each section.items as item (item.id)}
							{@const current = item.shown && item.anchor === activeAnchor}
							<li>
								<a
									href="#{item.anchor}"
									aria-current={current ? 'location' : undefined}
									class="-ml-px block border-l-2 pl-3 pr-2 py-1 text-[13px] leading-snug rounded-r transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#28a889] {current
										? 'border-[#1d7a64] text-[#1d7a64] font-semibold dark:border-[#a3d58a]! dark:text-[#a3d58a]!'
										: 'border-transparent text-gray-600 hover:text-gray-900 hover:border-gray-300 dark:text-gray-400! dark:hover:text-white! dark:hover:border-gray-600!'}"
									onclick={(e) => {
										e.preventDefault();
										onChart(item);
									}}
								>
									{item.title}
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</li>
		{/each}
	</ul>
	<button
		type="button"
		class="mt-4 ml-3 flex items-center gap-1.5 text-sm font-medium text-[#1d7a64] hover:underline dark:text-[#a3d58a]! focus:outline-none focus-visible:ring-2 focus-visible:ring-[#28a889] rounded"
		onclick={() => (mapOverlayOpen = true)}
	>
		{@html mapIcon}
		<span>Karte öffnen</span>
	</button>
</nav>

<!-- Mobile / tablet: floating bar at the bottom (as on the live page) -->
<nav
	aria-label="Abschnitte"
	class="xl:hidden fixed left-1/2 -translate-x-1/2 bottom-4 z-50 flex items-center text-sm md:text-base font-medium"
>
	<ul
		class="max-w-[60vw] overflow-scroll no-scrollbar px-2 py-1 rounded-full border border-current/10 bg-white/80 dark:bg-black/60 backdrop-blur shadow-sm flex items-center"
	>
		{#each sections as section}
			<li>
				<a
					href="#{section.id}"
					aria-current={section.id === activeId ? 'location' : undefined}
					class="flex gap-1 items-center px-3 py-1 rounded-full transition hover:bg-black hover:text-white dark:hover:text-black dark:hover:bg-white {section.id ===
					activeId
						? 'bg-black text-white dark:bg-white dark:text-black'
						: ''}"
				>
					{@html section.icon}
					<span class="whitespace-nowrap">{section.title}</span>
				</a>
			</li>
		{/each}
	</ul>
	<button
		class="bg-blue-600 hover:bg-blue-700 text-white rounded-full flex items-center px-3 py-2 ml-2 gap-1 shadow-sm"
		onclick={() => (mapOverlayOpen = true)}
		aria-label="Karte öffnen"
	>
		{@html mapIcon}
		<span>Karte</span>
	</button>
</nav>

{#if mapOverlayOpen}
	<MapOverlay
		regionId={page.data.page.id}
		regionName={page.data.page.name}
		on:close={() => (mapOverlayOpen = false)}
	/>
{/if}

<!--
	Staging navigation.
	- Desktop (xl and up, where it fits next to the charts): menu on the left with all section headings, the current one highlighted.
	  Shown on the whole page; at the end the footer pushes it up, so it never covers the footer.
	  Centred in the viewport, but never above the intro tiles (#intro-tiles), so at the top of the
	  page it sits below the welcome card instead of covering it.
	- Smaller screens: the floating bar at the bottom, as on the live page.
	The map button opens the same map overlay as on the live page.
-->
<script>
	import { onMount, tick } from 'svelte';
	import { slide } from 'svelte/transition';
	import { page } from '$app/state';
	import MapOverlay from '../../../regions/[id]/MapOverlay.svelte';

	/** @typedef {{ id: string, anchor: string, title: string, shown: boolean, closed?: boolean }} NavItem */
	/** @type {Array<{ id: string, title: string, icon: string | null, items?: NavItem[] }>} */
	export let sections = [];
	/** Called with a chart item (as given in sections) when it is picked in the menu */
	export let onChart = (/** @type {any} */ item) => {};

	// "Intro" entry: the top of the page (welcome card and intro tiles), in view until the first section
	const INTRO_ID = 'intro';
	const introIcon =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M5 12l-2 0l9 -9l9 9l-2 0"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7"/><path d="M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6"/></svg>';

	// Entries after the topics: credits and related regions (#credits, #regions on this page) and
	// the FAQ of the shared footer, which has no id: it is found by its heading. Tabler icons.
	$: faqTitle = page.data.translations?.questionsAndAnswers || 'Fragen und Antworten';
	$: endSections = [
		{
			id: 'credits',
			title: 'Credits',
			icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"/><path d="M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><path d="M21 21v-2a4 4 0 0 0 -3 -3.85"/></svg>'
		},
		{
			id: 'regions',
			title: 'Entdecke weitere Regionen',
			icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M8 16l2 -6l6 -2l-2 6l-6 2"/><path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"/></svg>'
		},
		...(page.data.site?.content?.faq?.length
			? [
					{
						id: 'faq',
						title: faqTitle,
						icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"/><path d="M12 16v.01"/><path d="M12 13a2 2 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483"/></svg>'
					}
				]
			: [])
	].map((s) => ({ ...s, items: [], end: true }));
	$: navSections = [
		{ id: INTRO_ID, title: 'Intro', icon: introIcon, items: [], end: false },
		...sections.map((s) => ({ ...s, end: false })),
		...endSections
	];

	/** Element an end entry jumps to @param {string} id @returns {HTMLElement | null} */
	function endTarget(id) {
		if (id !== 'faq') return document.getElementById(id);
		const heading = [...document.querySelectorAll('footer h2')].find(
			(h) => h.textContent?.trim() === faqTitle
		);
		return heading?.parentElement ?? null;
	}

	/** Space for the sticky header and staging banner above an end entry it jumps to */
	const END_OFFSET = 96;
	/** End entry picked in the menu: stays marked while the page scrolls there */
	/** @type {string | null} */
	let pinnedId = null;

	/** @param {MouseEvent} e @param {string} id */
	async function goTo(e, id) {
		const behavior = reduceMotion ? 'auto' : 'smooth';
		if (id === INTRO_ID) {
			e.preventDefault();
			window.scrollTo({ top: 0, behavior });
			return;
		}
		if (!endSections.some((s) => s.id === id)) return;
		const el = endTarget(id);
		if (!el) return;
		e.preventDefault();
		// The picked entry stays marked until the reader scrolls on their own (see update)
		pinnedId = id;
		activeId = id;
		const OFFSET = END_OFFSET;
		window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - OFFSET, behavior });
		// Charts above load while the page scrolls and push the target down: once the page has
		// settled, jump to its final position. Up to ~8 s, as charts keep loading on the way down;
		// done once it stays in place twice in a row, or when the reader scrolls themself.
		let settled = 0;
		for (let i = 0; i < 13 && settled < 2; i++) {
			await new Promise((resolve) => setTimeout(resolve, i === 0 ? 900 : 600));
			if (pinnedId !== id) break;
			const top = el.getBoundingClientRect().top;
			if (Math.abs(top - OFFSET) < 8) {
				settled++;
				continue;
			}
			settled = 0;
			window.scrollTo({ top: top + window.scrollY - OFFSET, behavior: 'auto' });
		}
	}

	let mapOverlayOpen = false;
	/** @type {number | null} */
	let tilesTop = null;
	let sidebarHeight = 0;
	/** @type {HTMLElement | null} */
	let sidebar = null;
	let innerHeight = 0;
	/** Top of the page footer in the viewport */
	let footerTop = Infinity;
	$: sidebarTop =
		tilesTop === null
			? null
			: Math.min(
					Math.max((innerHeight - sidebarHeight) / 2, tilesTop),
					footerTop - sidebarHeight - 24
				);
	/** Section in view: the last one whose top has passed 40% of the viewport height */
	let activeId = INTRO_ID;
	/** Chart row in view, by the same rule */
	/** @type {string | null} */
	let activeAnchor = null;
	let reduceMotion = false;
	/** @type {HTMLUListElement | null} */
	let mobileBar = null;

	/** Green indicator of the bottom bar (as in ChartSwitch): slides to the section in view */
	/** @type {{ left: number, width: number } | null} */
	let indicator = null;

	/** @param {string | null} id */
	async function showActive(id) {
		// Measure after the update: the selected label turns bold and gets wider
		await tick();
		const pill = /** @type {HTMLElement | null} */ (
			id ? mobileBar?.querySelector(`[data-section="${id}"]`) : null
		);
		if (!mobileBar || !pill || !pill.offsetWidth) {
			indicator = null;
			return;
		}
		indicator = { left: pill.offsetLeft, width: pill.offsetWidth };
		// Keep it visible: scroll the bar itself (not the page) so the pill is centred
		const left = pill.offsetLeft - (mobileBar.clientWidth - pill.offsetWidth) / 2;
		mobileBar.scrollTo({ left, behavior: reduceMotion ? 'auto' : 'smooth' });
	}

	$: if (mobileBar) showActive(activeId);

	onMount(() => {
		// Label widths change when the web font loads or the window is resized
		const observer = new ResizeObserver(() => showActive(activeId));
		if (mobileBar) observer.observe(mobileBar);
		return () => observer.disconnect();
	});

	onMount(() => {
		const update = () => {
			const tiles = document.getElementById('intro-tiles');
			tilesTop = tiles ? tiles.getBoundingClientRect().top : 0;
			footerTop = document.querySelector('footer')?.getBoundingClientRect().top ?? Infinity;
			// Height changes when the section in view unfolds its charts: measure after that update
			tick().then(() => (sidebarHeight = sidebar?.offsetHeight || 0));
			const line = window.innerHeight * 0.4;
			let current = null;
			for (const s of sections) {
				const el = document.getElementById(s.id);
				if (el && el.getBoundingClientRect().top <= line) current = s.id;
			}
			// The entries after the topics are short (credits): they count once their top reaches the
			// header, not the 40% line, else the next one is marked while the previous fills the view.
			// At the very bottom, where the last one cannot scroll up that far, the last one counts.
			for (const s of endSections) {
				const el = endTarget(s.id);
				if (el && el.getBoundingClientRect().top <= END_OFFSET + 24) current = s.id;
			}
			const atBottom =
				window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
			if (atBottom && endSections.length) current = endSections[endSections.length - 1].id;
			activeId = pinnedId ?? current ?? INTRO_ID;
			/** @type {string | null} */
			let row = null;
			for (const item of sections.find((s) => s.id === current)?.items || []) {
				const el = document.getElementById(item.anchor);
				// Rows behind a closed "Weitere Grafiken" stay in the DOM at zero height: skip them
				if (!item.closed && el && el.offsetParent && el.getBoundingClientRect().top <= line)
					row = item.anchor;
			}
			activeAnchor = row;
		};
		// Scrolling by the reader (not by a jump from the menu) ends the pinned entry
		const unpin = () => {
			if (pinnedId === null) return;
			pinnedId = null;
			update();
		};
		const USER_SCROLL = ['wheel', 'touchstart', 'keydown', 'mousedown'];
		reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		update();
		window.addEventListener('scroll', update, { passive: true });
		window.addEventListener('resize', update);
		for (const type of USER_SCROLL) window.addEventListener(type, unpin, { passive: true });
		return () => {
			window.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
			for (const type of USER_SCROLL) window.removeEventListener(type, unpin);
		};
	});

	const mapIcon =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" /><path d="M9 3v15" /><path d="M15 6v15" /></svg>';
</script>

<svelte:window bind:innerHeight />

<!-- Desktop: left menu -->
<nav
	aria-label="Abschnitte"
	bind:this={sidebar}
	bind:clientHeight={sidebarHeight}
	class="hidden xl:block fixed left-8 z-40 w-56 {sidebarTop === null
		? 'top-1/2 -translate-y-1/2'
		: ''}"
	style={sidebarTop === null ? undefined : `top: ${sidebarTop}px`}
>
	<!--
		One accent colour: the Klimadashboard green marks where you are (bar, icon, current chart);
		titles stay neutral. #1d7a64 / #a3d58a meet AA contrast on white / dark backgrounds.
	-->
	<ul
		class="flex flex-col gap-0.5 border-l border-gray-200 dark:border-gray-800 max-h-[85vh] overflow-y-auto no-scrollbar"
	>
		{#each navSections as section, i}
			{@const active = section.id === activeId}
			<!-- A little space between the topics and the entries after them -->
			<li class={section.end && !navSections[i - 1]?.end ? 'mt-3' : ''}>
				<a
					href="#{section.id}"
					onclick={(e) => goTo(e, section.id)}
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
		bind:this={mobileBar}
		class="relative isolate max-w-[60vw] overflow-scroll no-scrollbar px-2 py-1 rounded-full border border-current/10 bg-white/80 dark:bg-black/60 backdrop-blur shadow-sm flex items-center"
	>
		{#if indicator}
			<li
				aria-hidden="true"
				class="absolute top-1 bottom-1 left-0 -z-10 rounded-full bg-[#1d7a64] transition-[transform,width] duration-[350ms] ease-[cubic-bezier(0.3,1.1,0.6,1)] motion-reduce:duration-150 motion-reduce:ease-out"
				style="width: {indicator.width}px; transform: translateX({indicator.left}px);"
			></li>
		{/if}
		{#each navSections as section}
			<li data-section={section.id}>
				<a
					href="#{section.id}"
					onclick={(e) => goTo(e, section.id)}
					aria-current={section.id === activeId ? 'location' : undefined}
					class="flex gap-1 items-center px-3 py-1 rounded-full transition-colors duration-300 motion-reduce:duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#28a889] {section.id ===
					activeId
						? `text-white font-semibold dark:text-white! ${indicator ? '' : 'bg-[#1d7a64]'}`
						: 'text-gray-700 hover:text-black dark:text-gray-300! dark:hover:text-white!'}"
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

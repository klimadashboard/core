<!--
	Section navigation of the region page.
	- Desktop (xl and up, where it fits next to the charts): a floating card on the left with all
	  sections, in the look of the bottom bar of the live page (white, blurred, hairline border; the
	  current entry as a black pill). Centred in the viewport, but never above the end of the intro
	  grid (#intro-grid), so it does not cover the tiles; at the end the footer pushes it up.
	- Smaller screens: the floating bar at the bottom, as on the live page.
	The map button opens the same map overlay as on the live page.
-->
<script>
	import { onMount, tick } from 'svelte';
	import { slide } from 'svelte/transition';
	import { page } from '$app/state';
	import MapOverlay from './MapOverlay.svelte';
	import { t } from '$lib/utils/t';
	import { scrollToSettled } from '$lib/utils/scrollToSettled';

	/** @typedef {{ id: string, anchor: string, title: string, shown: boolean, closed?: boolean }} NavItem */
	/** @type {Array<{ id: string, title: string, icon: string | null, items?: NavItem[] }>} */
	export let sections = [];
	/** Called with a chart item (as given in sections) when it is picked in the menu */
	export let onChart = (/** @type {any} */ item) => {};
	/** Called with the id of the entry in view (a section, 'intro' or an end entry) when it changes */
	export let onSection = (/** @type {string} */ id) => {};

	// "Intro" entry: the top of the page (welcome card and intro tiles), in view until the first section
	const INTRO_ID = 'intro';
	const introIcon =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M5 12l-2 0l9 -9l9 9l-2 0"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7"/><path d="M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6"/></svg>';

	// Entries after the topics: credits and related regions (#credits, #regions on this page) and
	// the FAQ of the shared footer, which has no id: it is found by its heading. Tabler icons.
	$: tr = page.data.translations;
	$: faqTitle = tr?.questionsAndAnswers || 'Fragen und Antworten';
	$: endSections = [
		{
			id: 'credits',
			title: t(tr, 'ui.region.credits'),
			icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"/><path d="M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><path d="M21 21v-2a4 4 0 0 0 -3 -3.85"/></svg>'
		},
		{
			id: 'regions',
			title: t(tr, 'ui.region.moreRegions'),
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
		{ id: INTRO_ID, title: t(tr, 'ui.region.navIntro'), icon: introIcon, items: [], end: false },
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

	/** Space for the sticky header above an end entry it jumps to */
	const END_OFFSET = 96;
	/**
	 * Entry picked in the menu (section, and chart row if a chart was picked): stays marked while
	 * the page scrolls there and charts load on the way, until the reader scrolls themself
	 */
	/** @type {string | null} */
	let pinnedId = null;
	/** @type {string | null} */
	let pinnedAnchor = null;

	/** Entry last reported to the page (onSection), for the URL hash */
	let reported = INTRO_ID;
	/** @param {string} id */
	function report(id) {
		if (id === reported) return;
		reported = id;
		onSection(id);
	}

	/** @param {string} id @param {string | null} [anchor] */
	function pin(id, anchor = null) {
		pinnedId = id;
		pinnedAnchor = anchor;
		activeId = id;
		activeAnchor = anchor;
		// A picked chart gets its own hash, so the address leads back to it
		report(anchor ?? id);
	}

	/** @param {MouseEvent} e @param {string} id */
	function goTo(e, id) {
		if (id === INTRO_ID) {
			e.preventDefault();
			window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
			return;
		}
		if (jumpTo(id)) e.preventDefault();
	}

	/** Mark a section in the menu and scroll to it; false if it is not on the page @param {string} id */
	function jumpTo(id) {
		const end = endSections.some((s) => s.id === id);
		const el = end ? endTarget(id) : document.getElementById(id);
		if (!el) return false;
		pin(id);
		scrollToSettled(el, {
			offset: end ? END_OFFSET : undefined,
			cancelled: () => pinnedId !== id || pinnedAnchor !== null
		});
		return true;
	}

	/** Chart picked in the menu: the page opens and scrolls to it (onChart) @param {string} sectionId @param {any} item */
	function goToItem(sectionId, item) {
		pin(sectionId, item.anchor);
		onChart(item);
	}

	let mapOverlayOpen = false;
	/** @type {number | null} */
	let introBottom = null;
	let sidebarHeight = 0;
	/** @type {HTMLElement | null} */
	let sidebar = null;
	let innerHeight = 0;
	/** Top of the page footer in the viewport */
	let footerTop = Infinity;
	$: sidebarTop =
		introBottom === null
			? null
			: Math.min(
					Math.max((innerHeight - sidebarHeight) / 2, introBottom + 24),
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

	/** Black pill of the bottom bar (as on the live page): slides to the section in view */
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
			const intro = document.getElementById('intro-grid');
			introBottom = intro ? intro.getBoundingClientRect().bottom : 0;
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
				// Folded rows that are closed stay in the DOM at zero height: skip them
				if (!item.closed && el && el.offsetParent && el.getBoundingClientRect().top <= line)
					row = item.anchor;
			}
			activeAnchor = pinnedAnchor ?? row;
		};
		// Scrolling by the reader (not by a jump from the menu) ends the pinned entry
		const unpin = () => {
			if (pinnedId === null) return;
			pinnedId = null;
			pinnedAnchor = null;
			update();
			report(activeId);
		};
		const USER_SCROLL = ['wheel', 'touchstart', 'keydown', 'mousedown'];
		reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		update();
		// Report the entry in view when it changes by scrolling or by charts loading above it (not
		// on load: the intro counts as reported, else a #hash would be undone before the router
		// has scrolled to it)
		reported = activeId;
		// Opened with a #hash: the router's jump would end up too high once the charts above the
		// target load, so take it over like a pick in the menu
		const hash = decodeURIComponent(window.location.hash.slice(1));
		const owner = sections.find((s) => s.items?.some((item) => item.anchor === hash));
		if (owner) goToItem(owner.id, owner.items.find((item) => item.anchor === hash));
		else if (hash && hash !== INTRO_ID) jumpTo(hash);
		const onScroll = () => {
			update();
			report(pinnedAnchor ?? activeId);
		};
		// The intro grid grows when its tiles arrive (streamed) and charts load: measure again then
		const resize = new ResizeObserver(() => onScroll());
		resize.observe(document.body);
		window.addEventListener('scroll', onScroll, { passive: true });
		window.addEventListener('resize', update);
		for (const type of USER_SCROLL) window.addEventListener(type, unpin, { passive: true });
		return () => {
			resize.disconnect();
			window.removeEventListener('scroll', onScroll);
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
	aria-label={t(tr, 'ui.region.sections')}
	bind:this={sidebar}
	bind:clientHeight={sidebarHeight}
	class="hidden xl:block fixed left-4 2xl:left-8 z-40 w-60 {sidebarTop === null
		? 'top-1/2 -translate-y-1/2'
		: ''}"
	style={sidebarTop === null ? undefined : `top: ${sidebarTop}px`}
>
	<div
		class="p-1.5 rounded-3xl border border-current/10 bg-white/80 dark:bg-black/60 backdrop-blur shadow-sm"
	>
		<ul class="flex flex-col gap-0.5 max-h-[75vh] overflow-y-auto no-scrollbar text-sm font-medium">
			{#each navSections as section, i}
				{@const active = section.id === activeId}
				<!-- A rule between the topics and the entries after them -->
				<li
					class={section.end && !navSections[i - 1]?.end
						? 'mt-1 pt-1 border-t border-gray-200 dark:border-gray-800'
						: ''}
				>
					<a
						href="#{section.id}"
						onclick={(e) => goTo(e, section.id)}
						aria-current={active ? 'location' : undefined}
						class="flex items-center gap-2 px-3 py-1.5 rounded-full leading-snug transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {active
							? 'bg-black text-white dark:bg-white dark:text-black'
							: 'text-gray-700 hover:bg-gray-100 hover:text-black dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white'}"
					>
						{#if section.icon}
							<span class="shrink-0 w-4 h-4 [&>svg]:w-full [&>svg]:h-full" aria-hidden="true"
								>{@html section.icon}</span
							>
						{/if}
						<span class="min-w-0 text-balance">{section.title}</span>
					</a>
					<!-- Charts of the section in view, unfolded below it; the chart in view in a grey pill -->
					{#if active && section.items?.length}
						<ul
							class="mt-0.5 mb-1 ml-5 flex flex-col gap-px"
							transition:slide={{ duration: reduceMotion ? 0 : 200 }}
						>
							{#each section.items as item (item.id)}
								{@const current = item.shown && item.anchor === activeAnchor}
								<li>
									<a
										href="#{item.anchor}"
										aria-current={current ? 'location' : undefined}
										class="block px-3 py-1 rounded-xl text-[13px] leading-snug transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {current
											? 'bg-gray-100 text-black font-semibold dark:bg-gray-800 dark:text-white'
											: 'font-normal text-gray-600 hover:bg-gray-100 hover:text-black dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white'}"
										onclick={(e) => {
											e.preventDefault();
											goToItem(section.id, item);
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
		<!-- Map button as in the bottom bar of the live page -->
		<button
			type="button"
			class="mt-1.5 w-full flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500"
			onclick={() => (mapOverlayOpen = true)}
		>
			{@html mapIcon}
			<span>{t(tr, 'ui.region.openMap')}</span>
		</button>
	</div>
</nav>

<!-- Mobile / tablet: floating bar at the bottom (as on the live page) -->
<nav
	aria-label={t(tr, 'ui.region.sections')}
	class="xl:hidden fixed left-1/2 -translate-x-1/2 bottom-4 z-50 flex items-center text-sm md:text-base font-medium"
>
	<ul
		bind:this={mobileBar}
		class="relative isolate max-w-[60vw] overflow-scroll no-scrollbar px-2 py-1 rounded-full border border-current/10 bg-white/80 dark:bg-black/60 backdrop-blur shadow-sm flex items-center"
	>
		{#if indicator}
			<li
				aria-hidden="true"
				class="absolute top-1 bottom-1 left-0 -z-10 rounded-full bg-black dark:bg-white transition-[transform,width] duration-[350ms] ease-[cubic-bezier(0.3,1.1,0.6,1)] motion-reduce:duration-150 motion-reduce:ease-out"
				style="width: {indicator.width}px; transform: translateX({indicator.left}px);"
			></li>
		{/if}
		{#each navSections as section}
			<li data-section={section.id}>
				<a
					href="#{section.id}"
					onclick={(e) => goTo(e, section.id)}
					aria-current={section.id === activeId ? 'location' : undefined}
					class="flex gap-1 items-center px-3 py-1 rounded-full transition-colors duration-300 motion-reduce:duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {section.id ===
					activeId
						? `text-white dark:text-black ${indicator ? '' : 'bg-black dark:bg-white'}`
						: 'text-gray-700 hover:text-black dark:text-gray-300 dark:hover:text-white'}"
				>
					{#if section.icon}
						<span class="shrink-0 w-4 h-4 [&>svg]:w-full [&>svg]:h-full" aria-hidden="true"
							>{@html section.icon}</span
						>
					{/if}
					<span class="whitespace-nowrap">{section.title}</span>
				</a>
			</li>
		{/each}
	</ul>
	<button
		class="bg-blue-600 hover:bg-blue-700 text-white rounded-full flex items-center px-3 py-2 ml-2 gap-1 shadow-sm"
		onclick={() => (mapOverlayOpen = true)}
		aria-label={t(tr, 'ui.region.openMap')}
	>
		{@html mapIcon}
		<span>{t(tr, 'ui.card.map')}</span>
	</button>
</nav>

{#if mapOverlayOpen}
	<MapOverlay
		regionId={page.data.page.id}
		regionName={page.data.page.name}
		on:close={() => (mapOverlayOpen = false)}
	/>
{/if}

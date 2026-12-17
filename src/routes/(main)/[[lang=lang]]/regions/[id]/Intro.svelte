<!--
	Intro of the region page: one grid for the top of the page, with as little empty space as possible.
	The welcome tile is two cells wide and one row high; the illustration slider (if the region has
	matching illustrations) and the key-figure tiles (IntroTiles) fill the other cells.
	The illustrations are portrait 2:3 (2000 × 3000). On phones they keep that shape, full width and
	last. From md the illustration is a column on the right, two rows high, and takes the height of
	those rows (all rows are equal, auto-rows-fr) — so it always ends exactly where the tiles beside
	it end, and the picture itself is cropped to that height (object-cover). The height of a row is
	the height the tallest tile needs, nothing else. Columns (with illustration / without):
	- below 768 px: 2 / 2: welcome tile, tiles two by two, the illustration last, full width (2:3)
	- 768–1023 px: 1 + illustration / 2: welcome tile over the full width, then tiles beside it
	- 1024–1199 px: 2 + illustration / 2
	- 1200–1399 px: 3 + illustration / 3
	- from 1400 px: 4 + illustration / 4: with six tiles exactly two rows
	An incomplete last row is closed by widening its tiles (computed per breakpoint).
-->
<script>
	import { withLayerLabel } from '$lib/utils/getRegion';
	// Track and slides as plain divs: Splide gives each slide role="tabpanel", which is not
	// allowed on the <li> that SplideSlide renders (WCAG 4.1.2)
	import { Splide } from '@splidejs/svelte-splide';
	import { fillRegionName } from '$lib/utils/regionPhrase';
	import { page } from '$app/stores';
	import '@splidejs/svelte-splide/css/core';
	import IntroIllustration from './IntroIllustration.svelte';
	import IntroWelcome from './IntroWelcome.svelte';
	import IntroTiles from './IntroTiles.svelte';
	import { t } from '$lib/utils/t';

	export let data;
	/** Key figures (streamed) and their links to the charts, passed on to IntroTiles */
	/** @type {Promise<any[]> | any[]} */
	export let tiles = [];
	export let chartHref = (/** @type {string} */ id) => /** @type {string | null} */ (null);
	export let onChart = (/** @type {string} */ id) => {};
	export let sectionOf = (/** @type {string} */ id) => /** @type {string | null} */ (null);
	export let onSection = (/** @type {string} */ id) => {};

	$: regionConfig = data.regionConfig;
	$: displayName = withLayerLabel(data.page.name, data.page.layer_label);
	$: introText = fillRegionName(
		regionConfig.intro_text,
		{ name: displayName, layer: data.page.layer, layer_label: data.page.layer_label },
		$page.data.language?.code
	);

	/** Illustrations matching the region (from the page load) */
	$: illustrations = data.illustrations || [];
	// A region without a matching illustration gets no column for it
	$: noIllustration = illustrations.length === 0;

	// Tailwind needs literal class names: spans per breakpoint (768, 1024, 1200, 1400 px). All as min-[…]:
	// Tailwind sorts arbitrary breakpoints before md:, so a md: class would win over them
	/** @type {Record<string, Record<number, string>>} */
	const SPAN = {
		base: { 1: 'col-span-1', 2: 'col-span-2' },
		md: { 1: 'min-[768px]:col-span-1', 2: 'min-[768px]:col-span-2' },
		lg: {
			1: 'min-[1024px]:col-span-1',
			2: 'min-[1024px]:col-span-2',
			3: 'min-[1024px]:col-span-3'
		},
		l: {
			1: 'min-[1200px]:col-span-1',
			2: 'min-[1200px]:col-span-2',
			3: 'min-[1200px]:col-span-3',
			4: 'min-[1200px]:col-span-4'
		},
		xl: {
			1: 'min-[1400px]:col-span-1',
			2: 'min-[1400px]:col-span-2',
			3: 'min-[1400px]:col-span-3',
			4: 'min-[1400px]:col-span-4',
			5: 'min-[1400px]:col-span-5'
		}
	};

	/**
	 * Grid placement of tile i of n. The first `beside` tiles fill the cells next to the welcome
	 * tile and the illustration; below the illustration the rows have `cols` columns. The tiles of
	 * an incomplete last row share it: each spans cols / left, the last one the rest.
	 * @param {number} i @param {number} n
	 */
	function tileCell(i, n) {
		const ill = !noIllustration;
		/** @param {number} beside @param {number} cols */
		const span = (beside, cols) => {
			const rest = n - beside;
			const left = rest > 0 ? rest % cols : 0;
			if (!left || i < n - left) return 1;
			const each = Math.floor(cols / left);
			return i === n - 1 ? cols - each * (left - 1) : each;
		};
		// beside: free cells in the rows that hold the welcome tile and the illustration
		const spans = ill
			? { base: span(0, 2), md: span(2, 2), lg: span(2, 3), l: span(4, 4), xl: span(6, 5) }
			: { base: span(0, 2), md: span(0, 2), lg: span(0, 2), l: span(1, 3), xl: span(2, 4) };
		/** @type {string[]} */
		const classes = [];
		let previous = 1;
		for (const [bp, value] of Object.entries(spans)) {
			if (value !== previous) classes.push(SPAN[bp][value]);
			previous = value;
		}
		return classes.join(' ');
	}

	/** Number of tiles: 6 while they load (as many as the skeleton shows) */
	let tileCount = 6;
	$: Promise.resolve(tiles).then((list) => (tileCount = list?.length || 0));

	/**
	 * Rows of the grid per breakpoint: all equal (1fr, the height the tallest tile needs), except an
	 * incomplete last row below the illustration, whose widened tiles have room enough to be lower:
	 * that row takes only the height its tiles need (auto).
	 * @param {number} n @param {boolean} noIll
	 */
	function gridRows(n, noIll) {
		const ill = !noIll;
		// Columns per breakpoint, and the last row the illustration reaches
		const layouts = ill
			? { md: [2, 3], lg: [3, 2], l: [4, 2], xl: [5, 2] }
			: { md: [2, 0], lg: [2, 0], l: [3, 0], xl: [4, 0] };
		return Object.entries(layouts)
			.map(([bp, [cols, illEnd]]) => {
				const cells = 2 + (ill ? 2 : 0) + n;
				const rows = Math.ceil(cells / cols);
				const lowLast = cells % cols !== 0 && rows > illEnd;
				const value = lowLast
					? `repeat(${rows - 1}, 1fr) auto`
					: `repeat(${rows}, 1fr)`;
				return `--rows-${bp}: ${value}`;
			})
			.join('; ');
	}

	// German labels for the slider's buttons and live region (Splide's own are English)
	const SLIDER_I18N_DE = {
		prev: 'Vorherige Illustration',
		next: 'Nächste Illustration',
		first: 'Zur ersten Illustration',
		last: 'Zur letzten Illustration',
		slideX: 'Zu Illustration %s',
		pageX: 'Zu Illustration %s',
		play: 'Automatisches Weiterblättern starten',
		pause: 'Automatisches Weiterblättern anhalten',
		carousel: 'Illustrationen',
		select: 'Illustration auswählen',
		slide: 'Illustration',
		slideLabel: '%s von %s'
	};

	$: sliderOptions = {
		type: 'loop',
		height: '100%',
		autoplay: true,
		pagination: true,
		arrows: false,
		pauseOnHover: true,
		pauseOnFocus: true,
		interval: 7500,
		label: (data.language?.code || 'de').startsWith('de') ? 'Illustrationen' : 'Illustrations',
		...((data.language?.code || 'de').startsWith('de') ? { i18n: SLIDER_I18N_DE } : {})
	};
</script>

<div
	id="intro-grid"
	class="grid grid-cols-2 {noIllustration
		? 'min-[1200px]:grid-cols-3 min-[1400px]:grid-cols-4'
		: 'min-[768px]:grid-cols-[minmax(0,1fr)_1.4fr] min-[1024px]:grid-cols-[repeat(2,minmax(0,1fr))_1.45fr] min-[1200px]:grid-cols-[repeat(3,minmax(0,1fr))_1.5fr] min-[1400px]:grid-cols-[repeat(4,minmax(0,1fr))_1.6fr]'} min-[768px]:[grid-template-rows:var(--rows-md)] min-[1024px]:[grid-template-rows:var(--rows-lg)] min-[1200px]:[grid-template-rows:var(--rows-l)] min-[1400px]:[grid-template-rows:var(--rows-xl)] gap-1 p-1"
	style={gridRows(tileCount, noIllustration)}
>
	<!-- Welcome tile: two cells wide, one row high; outline beside the text from md, below it on phones -->
	<div class="col-span-2">
		<IntroWelcome name={data.page.name} {introText} outline={data.page.outline} />
	</div>

	{#if !noIllustration}
		<!-- One slider for all sizes: 2:3 and full width last on phones; from md the right column, two
		     rows high, as tall as the tiles beside it -->
		<div
			class="intro-illustration order-last min-[768px]:order-none col-span-2 aspect-[2/3] min-[768px]:aspect-auto min-[768px]:col-span-1 min-[768px]:col-start-2 min-[768px]:row-start-2 min-[768px]:row-span-2 min-[1024px]:col-start-3 min-[1024px]:row-start-1 min-[1200px]:col-start-4 min-[1200px]:row-start-1 min-[1400px]:col-start-5 min-h-0 rounded-xl overflow-hidden relative bg-gray-100 dark:bg-gray-800"
		>
			<Splide hasTrack={false} options={sliderOptions}>
				<div class="splide__track h-full"><div class="splide__list h-full">
					{#each illustrations as illustration}
						<div class="splide__slide h-full">
							<IntroIllustration
								data={illustration}
								howWouldItBeBetterLabel={regionConfig.how_would_it_be_better_label}
							/>
						</div>
					{/each}
				</div></div>
				<!-- Pause/play for the autoplay (WCAG 2.2.2); Splide sets its label and state -->
				<button
					type="button"
					class="splide__toggle absolute left-3 bottom-2.5 z-10 flex items-center justify-center w-7 h-7 rounded-full bg-black/60 text-white hover:bg-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
				>
					<svg
						class="splide__toggle__play"
						width="14"
						height="14"
						viewBox="0 0 24 24"
						fill="currentColor"
						aria-hidden="true"><path d="M7 4v16l13 -8z" /></svg
					>
					<svg
						class="splide__toggle__pause"
						width="14"
						height="14"
						viewBox="0 0 24 24"
						fill="currentColor"
						aria-hidden="true"><path d="M6 5h4v14h-4z M14 5h4v14h-4z" /></svg
					>
				</button>
				<div class="splide__pagination"></div>
			</Splide>
		</div>
	{/if}

	<!-- Key figures: cells of this grid (display: contents keeps the region for screen readers) -->
	<section class="contents" aria-label={t(data.translations, 'ui.region.keyFigures')}>
		<IntroTiles
			{tiles}
			{chartHref}
			{onChart}
			{sectionOf}
			{onSection}
			regionName={displayName}
			cellClass={tileCell}
		/>
	</section>
</div>

<style>
	/* Slider of the illustration cell: fills the cell, page dots at the bottom right */
	.intro-illustration :global(.reg-card),
	.intro-illustration :global(.splide),
	.intro-illustration :global(.splide__track),
	.intro-illustration :global(.splide__list),
	.intro-illustration :global(.splide__slide) {
		width: 100%;
		height: 100%;
	}

	.intro-illustration :global(.splide__pagination) {
		position: absolute;
		right: 0.5rem;
		bottom: 0;
		display: flex;
		padding: 1rem 0;
	}

	/* 8 px dots with an invisible 24 px hit area (padding outside the painted content box) */
	.intro-illustration :global(.splide__pagination__page) {
		box-sizing: content-box;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.5);
		background-clip: content-box;
		border: none;
		padding: 8px;
		margin: -8px 0;
		transition: all 0.3s;
		cursor: pointer;
	}

	.intro-illustration :global(.splide__pagination__page.is-active) {
		background: white;
		background-clip: content-box;
		width: 24px;
		border-radius: 12px;
	}

	.intro-illustration :global(.splide__pagination__page:focus-visible) {
		outline: 2px solid white;
		outline-offset: -4px;
	}

	/* Play icon while paused, pause icon while playing */
	.intro-illustration :global(.splide__toggle .splide__toggle__pause),
	.intro-illustration :global(.splide__toggle.is-active .splide__toggle__play) {
		display: none;
	}
	.intro-illustration :global(.splide__toggle.is-active .splide__toggle__pause) {
		display: block;
	}
</style>

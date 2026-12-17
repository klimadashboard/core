<!--
	Key figures, placed as cells of the intro grid (Intro.svelte); this component
	renders the tiles only (no wrapper), so they share one grid with the welcome tile and illustrations.
	Each tile is a neutral card, like the chart cards and the panels of the home page: white in light
	mode, gray-900 in dark mode, with a hairline border. Its colour is the colour of the chart it
	links to: the picture uses that chart's own values (introTiles.server.ts reads them from the
	charts' configs), and the icon and the number take a readable shade of the same colour. The only
	coloured cells of the intro are the welcome card and the illustration.
	Each tile: title with icon, one big number with its unit and a small picture, and as the last
	line the source — for a weather tile with the station its values come from, so that the numbers
	of a row stay at one height. A caption only where it says what the number means, not what the
	picture shows. The pictures are decoration (aria-hidden); the values they show are also in the
	text or in the chart the tile links to.
	Data: introTiles.server.ts (streamed, so the tiles show a skeleton until it arrives).
	Each tile links to its chart further down: the title is the link and covers the whole tile.
-->
<script>
	import { page } from '$app/stores';
	import { t, tf } from '$lib/utils/t';
	/** @type {Promise<any[]> | any[]} */
	export let tiles = [];
	/** Anchor of a chart on this page, or null when the chart is not shown */
	export let chartHref = (/** @type {string} */ id) => /** @type {string | null} */ (null);
	/** Name of the region of the page: a tile's place is only shown when it differs */
	export let regionName = '';
	/** @param {string | undefined} place */
	const showPlace = (place) =>
		!!place && place.trim().toLowerCase() !== regionName.trim().toLowerCase();
	/** Called when a tile is picked: selects and scrolls to the chart */
	export let onChart = (/** @type {string} */ id) => {};
	/** Section (id) a station tile links to: the one showing its chart, else the one with the station picker */
	export let sectionOf = (/** @type {string} */ id) => /** @type {string | null} */ (null);
	/** Called when a weather-station tile is picked: scrolls to the start of the section */
	export let onSection = (/** @type {string} */ id) => {};

	/** Link of a tile: the start of the section for station tiles, else the chart */
	/** @param {any} tile */
	const tileHref = (tile) => {
		const section = tile.station ? sectionOf(tile.chart) : null;
		return section ? `#${section}` : chartHref(tile.chart);
	};
	/** @param {any} tile */
	const pick = (tile) => {
		const section = tile.station ? sectionOf(tile.chart) : null;
		if (section) onSection(section);
		else onChart(tile.chart);
	};

	/** Kind of the tile whose station note is open */
	/** @type {string | null} */
	let helpOpen = null;
	/** @param {KeyboardEvent} e */
	const onKey = (e) => {
		if (e.key === 'Escape') helpOpen = null;
	};
	/** Extra classes for a tile (grid placement), from its index and the number of tiles */
	export let cellClass = (/** @type {number} */ i, /** @type {number} */ n) => '';

	// Tabler icons (outline, MIT, https://tabler.io/icons)
	/** @type {Record<string, string>} */
	const ICONS = {
		emissions:
			'<path d="M12 18.004h-5.343c-2.572 -.004 -4.657 -2.011 -4.657 -4.487c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.38 0 2.573 .813 3.13 1.99"/><path d="M19 16v6"/><path d="M22 19l-3 3l-3 -3"/>',
		heat: '<path d="M4 13.5a4 4 0 1 0 4 0v-8.5a2 2 0 1 0 -4 0v8.5"/><path d="M4 9h4"/><path d="M13 16a4 4 0 1 0 0 -8a4.07 4.07 0 0 0 -1 .124"/><path d="M13 3v1"/><path d="M21 12h1"/><path d="M13 20v1"/><path d="M19.4 5.6l-.7 .7"/><path d="M18.7 17.7l.7 .7"/>',
		summer: '<path d="M10 13.5a4 4 0 1 0 4 0v-8.5a2 2 0 0 0 -4 0v8.5"/><path d="M10 9l4 0"/>',
		solar:
			'<path d="M4.28 14h15.44a1 1 0 0 0 .97 -1.243l-1.5 -6a1 1 0 0 0 -.97 -.757h-12.44a1 1 0 0 0 -.97 .757l-1.5 6a1 1 0 0 0 .97 1.243z"/><path d="M4 10h16"/><path d="M10 6l-1 8"/><path d="M14 6l1 8"/><path d="M12 14v4"/><path d="M7 18h10"/>',
		cars: '<path d="M18 7l-1 1"/><path d="M14 11h1a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0v-7l-3 -3"/><path d="M4 20v-14a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v14"/><path d="M9 11.5l-1.5 2.5h3l-1.5 2.5"/><path d="M3 20l12 0"/><path d="M4 8l10 0"/>',
		modal:
			'<path d="M3 19a2 2 0 1 0 4 0a2 2 0 0 0 -4 0"/><path d="M19 7a2 2 0 1 0 0 -4a2 2 0 0 0 0 4z"/><path d="M11 19h5.5a3.5 3.5 0 0 0 0 -7h-8a3.5 3.5 0 0 1 0 -7h4.5"/>',
		// Backup tiles: the other climate indices of the same weather station
		tropicalNights:
			'<path d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z"/><path d="M17 4a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2"/>',
		summerDays:
			'<path d="M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"/><path d="M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7"/>',
		frostDays:
			'<path d="M10 4l2 1l2 -1"/><path d="M12 2v6.5l3 1.72"/><path d="M17.928 6.268l.134 2.232l1.866 1.232"/><path d="M20.66 7l-5.629 3.25l.01 3.458"/><path d="M19.928 14.268l-1.866 1.232l-.134 2.232"/><path d="M20.66 17l-5.629 -3.25l-2.99 1.738"/><path d="M14 20l-2 -1l-2 1"/><path d="M12 22v-6.5l-3 -1.72"/><path d="M6.072 17.732l-.134 -2.232l-1.866 -1.232"/><path d="M3.34 17l5.629 -3.25l-.01 -3.458"/><path d="M4.072 9.732l1.866 -1.232l.134 -2.232"/><path d="M3.34 7l5.629 3.25l2.99 -1.738"/>',
		snowDays:
			'<path d="M12 4a4 4 0 0 1 4 4a4.5 4.5 0 0 1 1 8.5"/><path d="M12 4a4 4 0 0 0 -4 4a4.5 4.5 0 0 0 -1 8.5"/><path d="M8 20l.01 0"/><path d="M12 18l.01 0"/><path d="M16 20l.01 0"/><path d="M12 22l.01 0"/>',
		iceDays:
			'<path d="M4 13.5a4 4 0 1 0 4 0v-8.5a2 2 0 1 0 -4 0v8.5"/><path d="M4 9h4"/><path d="M14 8l2 2l2 -2"/><path d="M16 4v10"/>'
	};
	/**
	 * Accent of a tile, set as the text colour so the icon, the number and the marks of its picture
	 * (fill-current / bg-current / stroke-current) share it. Each one is the colour its chart gives
	 * that figure, in the shade of that colour which still reads as text (4.5:1 on white and on
	 * gray-900): the chart's own value wherever it is dark or light enough, else the next step of
	 * the same ramp.
	 */
	/** @type {Record<string, string>} */
	const ACCENT = {
		// Stacked by sector in the chart, so there is no one colour for it: the lead figure is neutral
		emissions: 'text-gray-900 dark:text-gray-100',
		// Solar yellow of the renewables chart (#E0A906), darkened for light mode
		solar: 'text-[#8f6500] dark:text-[#E0A906]',
		// "Elektro" green of the cars charts (#10B981), darkened for light mode
		cars: 'text-[#047857] dark:text-[#10B981]',
		// Green the modal-split chart gives the Umweltverbund
		modal: 'text-[#047857] dark:text-[#34d399]',
		// Warm end of the temperature ramp (ColorBrewer Reds, as in the anomaly chart)
		heat: 'text-[#a50f15] dark:text-[#f0503f]',
		summer: 'text-[#a50f15] dark:text-[#f0503f]',
		// Backup tiles: the colour the climate charts give each index (CLIMATE_INDICES in
		// $lib/weather/analysis), lightened for dark mode so the title keeps its 4.5:1
		tropicalNights: 'text-[#B33965] dark:text-[#C26184]',
		summerDays: 'text-[#AD5A1C] dark:text-[#B9733E]',
		frostDays: 'text-[#237886] dark:text-[#448C98]',
		snowDays: 'text-[#3F72A3] dark:text-[#5C87B1]',
		iceDays: 'text-[#004989] dark:text-[#5989B2]'
	};
	/** @param {string} kind */
	const accent = (kind) => ACCENT[kind] || 'text-gray-900 dark:text-gray-100';

	/** @type {Record<string, string>} */
	const MODE_ICONS = {
		on_foot:
			'<path d="M12 4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"/><path d="M7 21l3 -4"/><path d="M16 21l-2 -4l-3 -3l1 -6"/><path d="M6 12l2 -3l4 -1l3 3l3 1"/>',
		bicycle:
			'<path d="M2 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"/><path d="M16 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"/><path d="M12 19l0 -4l-3 -3l5 -4l2 3l3 0"/><path d="M16 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"/>',
		public_transport:
			'<path d="M4 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M16 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M4 17h-2v-11a1 1 0 0 1 1 -1h14a5 7 0 0 1 5 7v5h-2m-4 0h-8"/><path d="M16 5l1.5 7l4.5 0"/><path d="M2 10l15 0"/><path d="M7 5l0 5"/><path d="M12 5l0 5"/>',
		car_passenger:
			'<path d="M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M5 17h-2v-6l2 -5h9l4 5h1a2 2 0 0 1 2 2v4h-2m-4 0h-6m-6 -6h15m-6 0v-5"/>',
		car_driver:
			'<path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"/><path d="M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M12 14l0 7"/><path d="M10 12l-6.75 -2"/><path d="M14 12l6.75 -2"/>'
	};
	const pin =
		'<svg class="shrink-0" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';
	/** @type {(body: string, size: number, width?: number) => string} */
	const svg = (body, size, width = 1.8) =>
		`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

	// Colours of the stripes: the ramp of the temperature-anomaly chart (−3 °C … +3 °C)
	/** @type {Array<[number, string]>} */
	const TEMP_STOPS = [
		[0, '#08306b'],
		[0.25, '#4292c6'],
		[0.5, '#d1d5db'],
		[0.75, '#ef3b2c'],
		[1, '#67000d']
	];
	/** Position of an anomaly on the scale −max … +max, from 0 to 1 */
	/** @type {(anomaly: number, max: number) => number} */
	const scalePos = (anomaly, max) => (Math.max(-max, Math.min(max, anomaly)) + max) / (2 * max);
	/** @type {(anomaly: number, max: number) => string} */
	const tempColor = (anomaly, max) => {
		const t = scalePos(anomaly, max);
		const i = Math.max(
			1,
			TEMP_STOPS.findIndex(([o]) => o >= t)
		);
		const [o0, c0] = TEMP_STOPS[i - 1];
		const [o1, c1] = TEMP_STOPS[i];
		const f = (t - o0) / (o1 - o0 || 1);
		/** @type {(c: string, k: number) => number} */
		const ch = (c, k) => parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16);
		return `rgb(${[0, 1, 2].map((k) => Math.round(ch(c0, k) + (ch(c1, k) - ch(c0, k)) * f)).join(',')})`;
	};

	// Car lines: share 0–1 to y (0 % on the baseline at 132)
	/** @param {number} share */
	const carY = (share) => 104 - share * 140;
	// Rendered size of the car drawing: the year labels are sized against its scale so they come out
	// at 12px (text-xs), like the years under the other pictures
	let carW = 245;
	let carH = 122;
	$: carYearSize = 12 / (Math.min(carW / 245, carH / 122) || 1);

	const ink = 'text-gray-900 dark:text-gray-100';
	const muted = 'text-gray-600 dark:text-gray-400';
	const faint = 'text-gray-500 dark:text-gray-400';
	// Baselines and grid lines of the pictures
	const axis = 'border-gray-200 dark:border-gray-700';

	$: tr = $page.data.translations;
</script>

<svelte:window onkeydown={onKey} />

{#await tiles}
	{#each Array(6) as _, i}
		<div
			class="min-h-[240px] rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse {cellClass(i, 6)}"
		></div>
	{/each}
{:then list}
	{#each list || [] as tile, i (tile.kind)}
		<!-- Card like the chart cards: head, number, caption, then the picture and the source at the bottom -->
		<article
			class="relative flex flex-col min-w-0 p-4 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 transition-all duration-300 has-[a:hover]:shadow-lg has-[a:hover]:border-gray-300 dark:has-[a:hover]:border-gray-700 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-offset-2 has-[a:focus-visible]:ring-blue-700 dark:has-[a:focus-visible]:ring-offset-gray-950 {ink} {cellClass(
				i,
				list.length
			)}"
		>
			<!-- Head: the icon in the colour of the tile and the title, which links to the chart -->
			<h3
				class="m-0 flex w-full items-start gap-2 text-base leading-tight font-bold hyphens-auto {accent(
					tile.kind
				)}"
			>
				<span class="shrink-0 mt-px {accent(tile.kind)}" aria-hidden="true"
					>{@html svg(ICONS[tile.kind], 19, 1.7)}</span
				>
				{#if tileHref(tile)}
					<!-- The link covers the tile (after: overlay); its name is the title -->
					<a
						href={tileHref(tile)}
						class="min-w-0 hyphens-auto text-balance after:absolute after:inset-0 after:content-[''] focus:outline-none hover:underline underline-offset-2"
						onclick={(e) => {
							e.preventDefault();
							pick(tile);
						}}>{tile.title}</a
					>
				{:else}
					{tile.title}
				{/if}
			</h3>

			<!-- Number with its label beside it: the label reads like the title above (same face and
			     size, in the colour of the tile) and may run over two lines, so that no tile needs a
			     row of its own below the number and every picture starts at the same height -->
			<p
				class="min-w-0 mt-3 mb-0 min-h-[3.25rem] flex flex-wrap content-start items-baseline gap-x-2 gap-y-1 leading-none"
			>
				<span
					class="text-4xl sm:text-5xl font-light font-condensed leading-[0.9] {accent(tile.kind)}"
					>{tile.number}</span
				>
				{#if tile.unit || tile.caption}
					<span class="min-w-0 flex-1 basis-[5.5rem] {tile.caption
							? 'self-center'
							: 'self-end'}">
						{#if tile.unit}
							<span class="block text-base leading-tight {accent(tile.kind)}">{tile.unit}</span>
						{/if}
						{#if tile.caption}
							<span class="block mt-0.5 text-xs leading-tight {muted}">{tile.caption}</span>
						{/if}
					</span>
				{/if}
			</p>

			<!-- Picture: it follows the number and grows into the height the row has left over -->
			<div class="mt-3 flex-1 flex flex-col min-h-0 min-w-0">
				{#if tile.kind === 'emissions'}
					{@const b = tile.bars}
					<!-- Bars as a share of the first year, so they fill whatever height they get -->
					<div aria-hidden="true" class="flex-1 min-h-[88px] flex flex-col">
						<div class="flex-1 flex items-stretch gap-3 pt-4 border-b {axis}">
							<div class="flex-1 flex flex-col justify-end items-center min-w-0">
								<div
									class="w-full max-w-[56px] h-full shrink-0 flex justify-center pt-1 text-xs font-bold text-gray-700 dark:text-gray-200 bg-gray-200 dark:bg-gray-700 rounded-t-md"
								>
									100&nbsp;%
								</div>
							</div>
							<div class="flex-1 flex flex-col justify-end items-center min-w-0">
								<div
									class="w-full max-w-[56px] shrink-0 border-[1.5px] border-b-0 border-dashed border-gray-400 dark:border-gray-500 rounded-t-md"
									style="height: {b.reduction}%"
								></div>
								<div
									class="w-full max-w-[56px] shrink-0 flex justify-center pt-1.5 text-xs font-bold text-white dark:text-gray-900 bg-gray-900 dark:bg-gray-100"
									style="height: {b.share}%"
								>
									{#if b.share >= 25}{b.share}&nbsp;%{/if}
								</div>
							</div>
							{#if b.target}
								<!-- Target of the emissions chart: its share of the first year, 0 % when climate-neutral -->
								<div
									class="flex-1 flex flex-col justify-end items-center min-w-0 {accent('cars')}"
								>
									<span class="mb-1 shrink-0 text-xs leading-tight font-bold whitespace-nowrap"
										>{b.target.share}&nbsp;%</span
									>
									<div
										class="w-full max-w-[56px] min-h-[3px] shrink-0 rounded-t-sm bg-current"
										style="height: {b.target.share}%"
									></div>
								</div>
							{/if}
						</div>
						<div class="flex gap-3 mt-0.5 text-xs leading-tight {muted}">
							<span class="flex-1 min-w-0 text-center">{b.firstYear}</span>
							<span class="flex-1 min-w-0 text-center">{b.lastYear}</span>
							{#if b.target}
								<span class="flex-1 min-w-0 text-center"
									>{tf(tr, 'ui.region.tile.target', { year: b.target.year }, 'Ziel {year}')}</span
								>
							{/if}
						</div>
					</div>
				{:else if tile.dots}
					{@const d = tile.dots}
					<!--
						One dot per day: first the days this year and the 1961–1990 average have in
						common, then the difference. Where the days have become more, the common ones
						are the old normal (grey) and the difference is what came on top (in colour);
						where they have become fewer, the common ones are this year's (in colour) and
						the difference are the days that have gone (grey outlines).
					-->
					<div
						aria-hidden="true"
						class="grid gap-2 w-full max-w-[280px] {accent(tile.kind)}"
						style="grid-template-columns: repeat({d.cols}, minmax(0, 1fr))"
					>
						{#each Array(d.common) as _}<div
								class="aspect-square rounded-full {d.fewer
									? 'bg-current'
									: 'bg-gray-300 dark:bg-gray-600'}"
							></div>{/each}
						{#each Array(d.change) as _}<div
								class="aspect-square rounded-full {d.fewer
									? 'border-2 border-gray-300 dark:border-gray-600'
									: 'bg-current'}"
							></div>{/each}
					</div>
					<!-- Key at the bottom of the card, so the dots follow the number -->
					<p class="flex items-center gap-2 mt-auto pt-2 mb-0 text-xs leading-tight {muted}">
						<span
							aria-hidden="true"
							class="shrink-0 w-2.5 h-2.5 rounded-full {d.fewer
								? 'border-2 border-gray-300 dark:border-gray-600'
								: 'bg-gray-300 dark:bg-gray-600'}"
						></span><span>Ø {d.reference}: {d.avg}</span>
					</p>
				{:else if tile.kind === 'summer'}
					{@const s = tile.scale}
					{#if tile.stripes?.length}
						<!-- One stripe per summer, in the colours of the temperature chart -->
						<div aria-hidden="true" class="flex-1 min-h-[44px] flex rounded-sm overflow-hidden">
							{#each tile.stripes as stripe (stripe.year)}
								<div class="flex-1" style="background: {tempColor(stripe.anomaly, s.max)}"></div>
							{/each}
						</div>
						<div aria-hidden="true" class="flex justify-between mt-0.5 text-xs {muted}">
							<span>{tile.stripes[0].year}</span><span
								>{tile.stripes[tile.stripes.length - 1].year}</span
							>
						</div>
					{/if}
				{:else if tile.kind === 'solar'}
					<div
						aria-hidden="true"
						class="flex-1 min-h-[48px] flex items-end gap-0.5 border-b {axis}"
						style="color: {tile.color}"
					>
						{#each tile.bars as bar (bar.year)}
							<div class="flex-1 bg-current" style="height: {Math.max(2, bar.height * 100)}%"></div>
						{/each}
					</div>
					<div aria-hidden="true" class="flex justify-between mt-0.5 text-xs {muted}">
						{#each tile.axis as year}<span>{year}</span>{/each}
					</div>
				{:else if tile.kind === 'cars'}
					{@const l = tile.lines}
					<!-- Scales with the height of the cell, centred when the cell is taller than the drawing -->
					<svg
						viewBox="0 0 245 122"
						preserveAspectRatio="xMinYMid meet"
						aria-hidden="true"
						bind:clientWidth={carW}
						bind:clientHeight={carH}
						class="block w-full flex-1 min-h-[88px] overflow-visible"
					>
						<line
							x1="4"
							y1="104"
							x2="241"
							y2="104"
							class="stroke-gray-200 dark:stroke-gray-700"
							stroke-width="1"
						/>
						{#each l.series as s (s.key)}
							<!-- Colour of the drive type in the Pkw-Antriebsarten chart, with its dark-mode shade -->
							<g
								class="text-[var(--c)] dark:text-[var(--cd)]"
								style="--c: {s.color}; --cd: {s.colorDark || s.color}"
							>
								<path
									d="M16 {carY(s.start)} L142 {carY(s.end)}"
									fill="none"
									class="stroke-current"
									stroke-width={s.strong ? 3 : 2}
									stroke-linecap="round"
								/>
								<circle cx="16" cy={carY(s.start)} r="3" class="fill-current" />
								<circle cx="142" cy={carY(s.end)} r="3" class="fill-current" />
							</g>
							<text
								x="151"
								y={carY(s.end) + 4}
								font-size="12"
								font-weight={s.strong ? 700 : 500}
								class="fill-gray-900 dark:fill-gray-100">{s.label} {s.endLabel}</text
							>
						{/each}
						{#each l.series.filter((/** @type {any} */ s) => s.strong) as s}
							<text
								x="16"
								y={carY(s.start) - 10}
								font-size="12"
								font-weight="600"
								class="fill-gray-900 dark:fill-gray-100">{l.startLabel}</text
							>
						{/each}
						<g font-size={carYearSize} text-anchor="middle" class="fill-gray-600 dark:fill-gray-400">
							<text x="16" y="119">{l.firstYear}</text>
							<text x="142" y="119">{l.lastYear}</text>
						</g>
					</svg>
				{:else if tile.kind === 'modal'}
					<!-- Bracket over the part of the bar the big number counts, named like the number. The
					     label may run past a narrow bracket, never clipped. -->
					<div aria-hidden="true" class="mb-1 shrink-0 text-xs leading-tight" style="width: {tile.ecoShare}%">
						<span class="block whitespace-nowrap font-medium {accent(tile.kind)}">{tile.ecoLabel}</span>
						<div class="mt-0.5 h-1.5 border-[1.5px] border-b-0 border-current {accent(tile.kind)}"></div>
					</div>
					<!-- Segments in the colours of the modal-split chart, each named by its icon -->
					<div
						aria-hidden="true"
						class="flex gap-px flex-1 min-h-[36px] max-h-[72px] rounded overflow-hidden"
					>
						{#each tile.segments as seg (seg.key)}
							<div
								class="min-w-0 flex items-center justify-center bg-current"
								style="flex: {seg.share} 1 0; color: {seg.color}"
								title={seg.label}
							>
								{#if seg.share >= 0.1}
									<span class="text-white">{@html svg(MODE_ICONS[seg.key], 16, 2)}</span>
								{/if}
							</div>
						{/each}
					</div>
				{/if}
			</div>

			<!-- Last line: the source, and for a weather tile the station the values come from -->
			<p
				class="mt-3 mb-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-tight {faint}"
			>
				<span>{t(tr, 'source')}: {tile.source}</span>
				{#if showPlace(tile.place)}
					<span class="inline-flex min-w-0 max-w-full items-center gap-1">
						<span
							class="inline-flex min-w-0 items-center gap-1 text-xs leading-tight font-medium whitespace-nowrap {faint}"
							title={tile.place}>{@html pin}<span class="truncate">{tile.place}</span></span
						>
						{#if tile.station}
							<!-- Above the tile link (z-10): why this station, and where to pick another -->
							<button
								type="button"
								class="relative z-10 shrink-0 inline-flex items-center justify-center w-4 h-4 rounded-full border border-gray-400 dark:border-gray-500 text-[10px] font-bold leading-none text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
								aria-expanded={helpOpen === tile.kind}
								aria-controls="station-help-{tile.kind}"
								aria-label={tf(
									tr,
									'ui.region.tile.station.helpLabel',
									{},
									'Warum diese Wetterstation?'
								)}
								onclick={() => (helpOpen = helpOpen === tile.kind ? null : tile.kind)}>?</button
							>
						{/if}
					</span>
				{/if}
			</p>
			{#if tile.station && helpOpen === tile.kind}
				<p
					id="station-help-{tile.kind}"
					class="absolute inset-x-3 bottom-10 z-20 m-0 p-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 shadow-lg text-xs leading-snug"
				>
					{tf(
						tr,
						'ui.region.tile.station.help',
						{},
						'Die Werte stammen von der nächstgelegenen Wetterstation mit weitgehend vollständigen Messungen seit 1961. Unter »Klimatische Veränderungen« kannst du eine andere Station auswählen.'
					)}
				</p>
			{/if}
		</article>
	{/each}
{/await}

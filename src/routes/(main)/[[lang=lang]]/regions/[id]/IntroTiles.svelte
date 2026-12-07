<!--
	Key figures, placed as cells of the intro grid (Intro.svelte); this component
	renders the tiles only (no wrapper), so they share one grid with the welcome tile and illustrations.
	Each tile has a solid background with white text: bold colours for tiles whose picture has one
	colour (emissions, solar, heat days), muted dark ones for pictures with several colours (cars,
	summer, modal split), whose series get lighter tints here. White text: at least 5:1 on all of them.
	Each tile: title and place, one big number with an icon and its unit, a short caption, a small
	picture of it and the source. The pictures are decoration (aria-hidden); the values they show
	are also in the text or in the chart the tile links to.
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
			'<path d="M3 19a2 2 0 1 0 4 0a2 2 0 0 0 -4 0"/><path d="M19 7a2 2 0 1 0 0 -4a2 2 0 0 0 0 4z"/><path d="M11 19h5.5a3.5 3.5 0 0 0 0 -7h-8a3.5 3.5 0 0 1 0 -7h4.5"/>'
	};
	// Tile backgrounds (same in light and dark mode). White text: 5.4:1 (solar) to 10:1 (summer)
	/** @type {Record<string, string>} */
	const TILE_BG = {
		emissions: '#3F4A8A',
		solar: '#865000',
		heat: '#B42318',
		cars: '#33504A',
		summer: '#4A3D52',
		modal: '#2F4560'
	};
	// Lighter tints of the series colours from introTiles.server.ts, for the dark tiles (≥ 4:1 there)
	/** @type {Record<string, string>} */
	const TINTS = {
		Benzin: '#F6B94D',
		Diesel: '#F49AC9',
		Elektro: '#6EE7B7',
		on_foot: '#7CC4F2',
		bicycle: '#9BE3F0',
		public_transport: '#F5C451',
		car_passenger: '#C4B0FA',
		car_driver: '#F58FB0'
	};
	/** @type {(key: string, color: string) => string} */
	const tint = (key, color) => TINTS[key] || color;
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

	// Colours of the summer scale (blue = colder, red = warmer), shared by the stripes
	/** @type {Array<[number, string]>} */
	const TEMP_STOPS = [
		[0, '#14284f'],
		[0.22, '#5b7fae'],
		[0.4, '#c9d3e3'],
		[0.5, '#eeeaea'],
		[0.6, '#d9aaae'],
		[0.78, '#a8323f'],
		[1, '#5a0b17']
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
	const carY = (share) => 132 - share * 175;

	const muted = 'text-white/85';
	const ink = 'text-white';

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
			style="background-color: {TILE_BG[tile.kind] || '#374151'}"
			class="relative flex flex-col min-w-0 p-4 rounded-xl transition-[filter] has-[a:hover]:brightness-110 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-offset-2 has-[a:focus-visible]:ring-blue-500 dark:has-[a:focus-visible]:ring-offset-gray-950 {ink} {cellClass(
				i,
				list.length
			)}"
		>
			<!--
						Head: the title, and below it the place the figure is from, only when that differs
						from the region of the page (e.g. a weather station)
					-->
			<div class="flex flex-col items-start gap-0.5">
				<h3 class="m-0 text-base leading-tight font-bold text-balance">
					{#if tileHref(tile)}
						<!-- The link covers the tile (after: overlay); its name is the title -->
						<a
							href={tileHref(tile)}
							class="after:absolute after:inset-0 after:content-[''] focus:outline-none hover:underline underline-offset-2"
							onclick={(e) => {
								e.preventDefault();
								pick(tile);
							}}>{tile.title}</a
						>
					{:else}
						{tile.title}
					{/if}
				</h3>
				{#if showPlace(tile.place)}
					<span class="inline-flex min-w-0 max-w-full items-center gap-1">
						<span
							class="inline-flex min-w-0 items-center gap-1 text-[11px] sm:text-xs leading-snug font-medium whitespace-nowrap {muted}"
							title={tile.place}>{@html pin}<span class="truncate">{tile.place}</span></span
						>
						{#if tile.station}
							<!-- Above the tile link (z-10): why this station, and where to pick another -->
							<button
								type="button"
								class="relative z-10 shrink-0 inline-flex items-center justify-center w-4 h-4 rounded-full border border-white/70 text-[10px] font-bold leading-none text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
								aria-expanded={helpOpen === tile.kind}
								aria-controls="station-help-{tile.kind}"
								aria-label={tf(tr, 'ui.region.tile.station.helpLabel', {}, 'Warum diese Wetterstation?')}
								onclick={() => (helpOpen = helpOpen === tile.kind ? null : tile.kind)}>?</button
							>
						{/if}
					</span>
					{#if tile.station && helpOpen === tile.kind}
						<p
							id="station-help-{tile.kind}"
							class="absolute inset-x-3 top-[4.25rem] z-20 m-0 p-3 rounded-lg border border-gray-200 bg-white text-gray-800 text-xs leading-snug"
						>
							{tf(
								tr,
								'ui.region.tile.station.help',
								{},
								'Die Werte stammen von der nächstgelegenen Wetterstation mit weitgehend vollständigen Messungen seit 1961. Unter »Klimatische Veränderungen« kannst du eine andere Station auswählen.'
							)}
						</p>
					{/if}
				{/if}
			</div>

			<!-- Number with icon and unit -->
			<div class="mt-3">
				<div class="flex items-center gap-2">
					<span class="shrink-0 text-white" aria-hidden="true"
						>{@html svg(ICONS[tile.kind], 26, 1.6)}</span
					>
					<!-- Number and unit in one line; the unit wraps below only when the column is too narrow -->
					<p class="min-w-0 m-0 flex flex-wrap items-baseline gap-x-1.5 leading-none">
						<span class="text-3xl sm:text-4xl font-light tracking-[-0.01em] text-white"
							>{tile.number}</span
						>
						{#if tile.unit}
							<span class="text-sm leading-tight {muted}">{tile.unit}</span>
						{/if}
					</p>
				</div>
			</div>
			<!-- Caption row: empty (no height) when the tile has none, so it adds no gap -->
			{#if tile.caption}
				<p class="mt-1.5 mb-0 text-sm leading-snug {muted}">{tile.caption}</p>
			{/if}

			<!-- Picture, at the bottom of the card so the baselines of a row line up -->
			<div class="mt-auto pt-4 flex flex-col justify-end min-w-0">
				{#if tile.kind === 'emissions'}
					{@const b = tile.bars}
					<div aria-hidden="true" class="relative flex items-end gap-3 mt-1.5">
						<!-- x-axis: baseline under the bars (they are h-20 = 80 px high), as in the solar tile -->
						<div class="absolute inset-x-0 top-20 border-t border-white/40"></div>
						<div class="flex-1 flex flex-col items-center min-w-0">
							<div class="flex flex-col justify-end items-center w-full h-20">
								<div
									class="w-full max-w-[56px] h-[70px] flex justify-center pt-1 text-[11px] font-bold text-[#3F4A8A] bg-white rounded-t-md"
								>
									100&nbsp;%
								</div>
							</div>
							<span class="mt-0.5 text-[11px] leading-snug {muted}">{b.firstYear}</span>
						</div>
						<div class="flex-1 flex flex-col items-center min-w-0">
							<div class="flex flex-col justify-end items-center w-full h-20">
								<div
									class="w-full max-w-[56px] flex items-center justify-center border-[1.5px] border-b-0 border-dashed border-white/70 rounded-t-md text-xs font-bold"
									style="height: {b.reduction * 0.7}px"
								>
									{#if b.reduction >= 20}−{b.reduction}&nbsp;%{/if}
								</div>
								<div
									class="w-full max-w-[56px] flex justify-center pt-1.5 text-xs font-bold text-[#3F4A8A] bg-white"
									style="height: {b.share * 0.7}px"
								>
									{#if b.share >= 25}{b.share}&nbsp;%{/if}
								</div>
							</div>
							<span class="mt-0.5 text-[11px] leading-snug {muted}">{b.lastYear}</span>
						</div>
						{#if b.target}
							<!-- Target of the emissions chart: its share of the first year, 0 % when climate-neutral -->
							<div class="flex-1 flex flex-col items-center min-w-0">
								<div class="flex flex-col justify-end items-center w-full h-20">
									<span
										class="mb-1 text-xs leading-tight font-bold text-[#86EFAC] whitespace-nowrap"
										>{b.target.share}&nbsp;%</span
									>
									<div
										class="w-full max-w-[56px] min-h-[3px] rounded-t-sm bg-[#86EFAC]"
										style="height: {b.target.share * 0.7}px"
									></div>
								</div>
								<span class="mt-0.5 text-[11px] leading-snug {muted}"
									>{tf(tr, 'ui.region.tile.target', { year: b.target.year }, 'Ziel {year}')}</span
								>
							</div>
						{/if}
					</div>
				{:else if tile.kind === 'heat'}
					{@const d = tile.dots}
					<div aria-hidden="true" class="grid grid-cols-11 gap-[3px] mt-1.5 max-w-[180px]">
						{#each Array(d.base) as _}<div
								class="aspect-square rounded-full bg-white/40"
							></div>{/each}
						{#each Array(d.extra) as _}<div
								class="aspect-square rounded-full bg-white"
							></div>{/each}
					</div>
					<div class="flex flex-col gap-0.5 mt-1.5 text-[11px] leading-snug {muted}">
						<span class="flex items-center gap-2"
							><span aria-hidden="true" class="shrink-0 w-2.5 h-2.5 rounded-full bg-white/40"
							></span><span>Ø {d.reference}: {d.avg}</span></span
						>
						{#if d.extra > 0}
							<span class="flex items-center gap-2"
								><span aria-hidden="true" class="shrink-0 w-2.5 h-2.5 rounded-full bg-white"
								></span><span>+{d.extra} in {d.year}</span></span
							>
						{/if}
					</div>
				{:else if tile.kind === 'summer'}
					{@const s = tile.scale}
					{#if tile.stripes?.length}
						<div aria-hidden="true" class="flex h-11 mt-1.5 rounded-sm overflow-hidden">
							{#each tile.stripes as stripe (stripe.year)}
								<div class="flex-1" style="background: {tempColor(stripe.anomaly, s.max)}"></div>
							{/each}
						</div>
						<div aria-hidden="true" class="flex justify-between mt-0.5 mb-1.5 text-[11px] {muted}">
							<span>{tile.stripes[0].year}</span><span
								>{tile.stripes[tile.stripes.length - 1].year}</span
							>
						</div>
					{/if}
					<!-- Colour key of the stripes, with a marker at this summer (as in the draft) -->
					{@const at = scalePos(s.anomaly, s.max) * 100}
					<div aria-hidden="true" class="relative mt-3">
						<div
							class="h-2 rounded-full"
							style="background: linear-gradient(to right, {TEMP_STOPS.map(
								([o, c]) => `${c} ${o * 100}%`
							).join(', ')})"
						></div>
						<div
							class="absolute -top-2 -bottom-1 flex flex-col items-center -translate-x-1/2"
							style="left: {at}%"
						>
							<span
								class="w-0 h-0 border-x-[5px] border-x-transparent border-t-[6px] border-t-white"
							></span>
							<span class="flex-1 w-[2px] bg-white outline outline-2 outline-[#4A3D52]"></span>
						</div>
					</div>
					<div aria-hidden="true" class="flex justify-between mt-0.5 text-[11px] {muted}">
						<span>−{s.max}&nbsp;°C</span><span>Ø {s.reference}</span><span>+{s.max}&nbsp;°C</span>
					</div>
				{:else if tile.kind === 'solar'}
					<div
						aria-hidden="true"
						class="flex items-end gap-0.5 h-[64px] mt-1.5 border-b border-white/40"
					>
						{#each tile.bars as bar (bar.year)}
							<div
								class="flex-1 bg-white/90"
								style="height: {Math.max(1, bar.height * 64)}px"
							></div>
						{/each}
					</div>
					<div aria-hidden="true" class="flex justify-between mt-0.5 text-[11px] {muted}">
						{#each tile.axis as year}<span>{year}</span>{/each}
					</div>
				{:else if tile.kind === 'cars'}
					{@const l = tile.lines}
					<!-- Capped height, so this picture does not set the height of the whole tile row -->
					<svg
						viewBox="0 0 245 150"
						width="100%"
						preserveAspectRatio="xMinYMax meet"
						aria-hidden="true"
						class="block mt-1.5 max-h-[110px] overflow-visible"
					>
						<line x1="4" y1="132" x2="241" y2="132" class="stroke-white/40" stroke-width="1" />
						{#each l.series as s (s.key)}
							<path
								d="M16 {carY(s.start)} L142 {carY(s.end)}"
								fill="none"
								stroke={tint(s.key, s.color)}
								stroke-width={s.strong ? 3 : 2}
								stroke-linecap="round"
							/>
							<circle
								cx="142"
								cy={carY(s.end)}
								r={s.strong ? 4.5 : 3}
								fill={tint(s.key, s.color)}
							/>
							<text
								x="151"
								y={carY(s.end) + 4}
								font-size="12"
								font-weight={s.strong ? 700 : 500}
								class="fill-white">{s.label} {s.endLabel}</text
							>
						{/each}
						{#each l.series.filter((/** @type {any} */ s) => s.strong) as s}
							<circle cx="16" cy={carY(s.start)} r="4.5" fill={tint(s.key, s.color)} />
							<text
								x="16"
								y={carY(s.start) - 10}
								font-size="12"
								font-weight="600"
								class="fill-white">{l.startLabel}</text
							>
						{/each}
						<g font-size="12" text-anchor="middle" class="fill-white/85">
							<text x="16" y="147">{l.firstYear}</text>
							<text x="142" y="147">{l.lastYear}</text>
						</g>
					</svg>
				{:else if tile.kind === 'modal'}
					<div aria-hidden="true" class="flex gap-px h-8 mt-1.5 rounded overflow-hidden">
						{#each tile.segments as seg (seg.key)}
							<div
								class="min-w-0"
								style="flex: {seg.share} 1 0; background: {tint(seg.key, seg.color)}"
							></div>
						{/each}
					</div>
					<div
						aria-hidden="true"
						class="h-1.5 mt-1 border-[1.5px] border-t-0 border-white"
						style="width: {tile.ecoShare}%"
					></div>
					<div class="flex flex-col gap-1 mt-2 text-[11px] leading-tight {muted}">
						{#each [['eco', t(tr, 'ui.region.tile.modal.noCar')], ['car', t(tr, 'ui.region.tile.modal.motorised')]] as [group, label]}
							<div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
								<span>{label}</span>
								{#each tile.segments.filter((/** @type {any} */ s) => s.group === group) as seg (seg.key)}
									<span class="flex items-center gap-1 sm:whitespace-nowrap"
										><span class="shrink-0" style="color: {tint(seg.key, seg.color)}"
											>{@html svg(MODE_ICONS[seg.key], 13, 2)}</span
										>{seg.label}</span
									>
								{/each}
							</div>
						{/each}
					</div>
				{/if}
			</div>

			<!-- Source, as in the chart cards -->
			<p class="mt-3 mb-0 text-xs leading-tight text-balance {muted}">
				{t(tr, 'source')}: {tile.source}
			</p>
		</article>
	{/each}
{/await}

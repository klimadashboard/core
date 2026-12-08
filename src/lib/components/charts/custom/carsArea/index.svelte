<!-- $lib/components/charts/custom/carsArea/index.svelte -->
<!--
	Parking area vs. living space in three stages, from one stall to the whole region:
	1 stall ≈ children's room · 8 stalls ≈ 1 apartment · all cars ≈ a square over a real town.
	Drawings: ./scene.ts. Wide card: three columns; narrow: stages stacked.
-->
<script lang="ts">
	import { formatNumber } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import { theme } from '$lib/stores/theme';
	import { page } from '$app/state';
	import { t } from '$lib/utils/t';
	import {
		fetchData,
		fetchReferenceCity,
		cityShare,
		buildChartData,
		getColor,
		SQM_PER_CAR,
		SQM_PER_APARTMENT,
		STALLS_PER_APARTMENT,
		type CarDensityData,
		type ReferenceCity
	} from './config';
	import { buildStages, buildCityMap, KIDS_AREA } from './scene';
	import { getLatestData } from '$lib/components/charts/custom/carsDensity/config';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import { fetchRegion } from '$lib/utils/getRegion';
	import type { ContextRegion } from '$lib/utils/regionContext';

	// Props from Card slot
	export let region: Region | null = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	// State
	let loading = true;
	let error: string | null = null;
	let data: CarDensityData | null = null;
	let city: ReferenceCity | null = null;
	let cityLoading = false;

	// Theme-aware colors
	$: isDark = $theme === 'dark';
	$: carsColor = getColor('cars', isDark);

	// Region shown in the chart: the card's region, a Kreis inside it or a larger region
	// around it (Bundesland, Deutschland), picked in the RegionDrilldown (as in modalSplit)
	let switchedRegion: Region | null = null;
	let switchedFor: string | null = null;
	$: if (region?.id !== switchedFor) {
		switchedFor = region?.id ?? null;
		switchedRegion = null;
	}
	$: activeRegion = switchedRegion ?? region;

	async function selectRegion(r: ContextRegion) {
		if (r.id === region?.id) switchedRegion = null;
		else switchedRegion = (await fetchRegion(r.id)) ?? switchedRegion;
	}

	// Load data when the shown region changes
	$: if (!regionLoading) {
		loadData(activeRegion);
	}

	let loadToken = 0;
	async function loadData(target: Region | null) {
		const token = ++loadToken;
		loading = true;
		shown = false; // replay the entrance for the new region (without a flash of the old state)
		landed = false;
		error = null;

		try {
			const result = await fetchData(fetch, target);
			if (token !== loadToken) return; // a newer region was picked meanwhile
			data = result;

			if (onChartData && data) {
				const privacyNote = t(page.data.translations, 'ui.card.privacyNote');
				onChartData(buildChartData(data, target, privacyNote));
			}
			loadCity(target, token);
		} catch (e) {
			if (token !== loadToken) return;
			console.error('[CarsArea] Error loading data:', e);
			error = e instanceof Error ? e.message : t(page.data.translations, 'status.error');
			data = null;
			onChartData?.(null);
		} finally {
			if (token === loadToken) loading = false;
		}
	}

	// Town for stage 3, loaded after the numbers so the first two stages don't wait for it
	async function loadCity(target: Region | null, token: number) {
		city = null;
		cityLoading = true;
		const cars = data ? (getLatestData(data.region, data.periods).cars ?? 0) : 0;
		try {
			const result = await fetchReferenceCity(fetch, target, (cars * SQM_PER_CAR) / 1_000_000);
			if (token !== loadToken) return;
			city = result;
			// again with the town, for the {{cityName}} / {{cityShare}} placeholders of the heading
			if (onChartData && data && result) {
				const privacyNote = t(page.data.translations, 'ui.card.privacyNote');
				onChartData(buildChartData(data, target, privacyNote, result));
			}
		} catch (e) {
			console.error('[CarsArea] Error loading reference town:', e);
		} finally {
			if (token === loadToken) cityLoading = false;
		}
	}

	// Derived data
	$: latestData = data ? getLatestData(data.region, data.periods) : null;
	$: totalCars = latestData?.cars ?? 0;
	$: parkingAreaSqm = totalCars * SQM_PER_CAR;
	$: parkingKm2 = parkingAreaSqm / 1_000_000;
	$: apartments = parkingAreaSqm / SQM_PER_APARTMENT;

	// ---------------------------------------------------------------------------
	// Three stages: 1 stall ≈ children's room · 8 stalls ≈ 1 apartment · all cars as a lot on a
	// town. Desktop/tablet window: stages 1 and 2 stacked in the left half (parking and living side
	// by side), stage 3 in the right half; compact gutters and type when the card itself is narrow.
	// Phone: all stages stacked, the map across the full width.
	// ---------------------------------------------------------------------------
	let innerWidth = 1024;
	let containerWidth = 600;
	// measured width; 0 while the chart is hidden (switch, folded row): keep the last layout then,
	// so the drawings are not rebuilt (and the entrance not delayed) when it is shown again
	let measuredWidth = 0;
	$: if (measuredWidth > 0) containerWidth = measuredWidth;
	$: wide = innerWidth >= 768;
	$: compact = wide && containerWidth < 720;
	$: gutter = compact ? 12 : 24;
	// width of each half on wide cards (left: gutter on the right; right: gutter on both sides)
	$: halfW = Math.floor(containerWidth / 2);
	// two drawings per stage with a "≈" (about 24 px) between them
	$: boxW = Math.floor(((wide ? halfW - gutter : containerWidth) - 32) / 2);
	$: boxH = Math.round(boxW * 0.74);
	$: mapW = wide ? halfW - 2 * gutter : containerWidth;
	// wide: about the height of stages 1 and 2 together (two titles, drawings and labels)
	$: mapH = wide ? 2 * boxH + 60 : Math.round(containerWidth * 0.62);

	$: drawings = buildStages(boxW, boxH, isDark, carsColor);
	$: cityMap = city ? buildCityMap(mapW, mapH, isDark, carsColor, city, parkingKm2) : null;

	$: apts = formatNumber(Math.round(apartments));
	$: area = `${formatNumber(parkingKm2, parkingKm2 >= 1 ? 1 : parkingKm2 >= 0.1 ? 2 : 3)} km²`;
	$: side = !cityMap
		? ''
		: cityMap.label.km >= 1
			? `${formatNumber(cityMap.label.km, 1)} km`
			: `${formatNumber(Math.round(cityMap.label.km * 100) * 10)} m`;
	// The area goes onto the lot when it fits, otherwise above it (or to its right when there
	// is no room above). Font size from the lot's width: "26,1 km²" is about 4.4 em wide and
	// only the middle half of the rhombus is usable.
	$: boxFont = cityMap ? Math.min(18, (cityMap.label.width * 0.75) / 4.4) : 0;
	$: areaInBox = boxFont >= 10;
	$: labelAbove = !!cityMap && cityMap.label.top >= 18;
	$: share = city ? cityShare(parkingKm2, city) : null;

	// Entrance: stage 1, then 2, then 3 fade in one after the other (STEP apart); after that the
	// lot grows on the town and its area appears. It plays when the chart first scrolls into view,
	// and again after a new region was picked (the content is rebuilt while loading) or when the
	// chart is shown again after being hidden (the switch between PKW-Dichte and
	// PKW-Flächenverbrauch keeps the inactive chart mounted with display: none). Scrolling out
	// and back in does not replay it.
	// Deliberately also with prefers-reduced-motion: short one-off fades and a scale-up, no loop
	// or parallax. Without IntersectionObserver everything is simply there.
	const STEP = 600;
	const LOT_DELAY = 2 * STEP + 200; // the lot starts growing once stage 3 is in
	let shown = false;
	let landed = false;
	/**
	 * Calls `set(true)` when the node is in view, `set(false)` to reset. A new `key` (another
	 * region or town) replays it even when the node itself stays (data from the cache arrives
	 * before the loading state is ever rendered).
	 */
	function onView(node: Element, params: { set: (v: boolean) => void; key: string }) {
		let { set, key } = params;
		if (typeof IntersectionObserver === 'undefined') {
			set(true);
			return { update: (p: typeof params) => p.set(true) };
		}
		let frame = 0;
		let visible = false;
		// two frames later, so the start state is painted before the transition
		// (with one frame, something already in view skips straight to the end)
		const play = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => set(true))));
		};
		const reset = () => {
			cancelAnimationFrame(frame);
			set(false);
		};
		reset(); // new content: start from the beginning
		const io = new IntersectionObserver(
			(entries) => {
				const e = entries[entries.length - 1];
				visible = e.isIntersecting;
				if (visible) play();
				else if (e.boundingClientRect.width === 0 && e.boundingClientRect.height === 0) {
					// hidden (display: none), e.g. the other chart of the switch is active: reset, so it
					// plays again when shown; a chart merely scrolled out of view keeps its end state
					reset();
				}
			},
			{ threshold: 0.3 }
		);
		io.observe(node);
		return {
			update(p: typeof params) {
				set = p.set;
				if (p.key === key) return;
				key = p.key;
				reset();
				if (visible) play();
			},
			destroy() {
				cancelAnimationFrame(frame);
				io.disconnect();
			}
		};
	}
	/** Fade-in style for stage k (0, 1, 2) */
	$: reveal = (k: number) =>
		`opacity: ${shown ? 1 : 0}; transform: translateY(${shown ? 0 : 12}px); transition: opacity 600ms ease-out ${
			k * STEP
		}ms, transform 600ms ease-out ${k * STEP}ms`;

	// Stages 1 and 2 have no title: each drawing is named below ("Stellplatz (11,5 m²)"), a "≈"
	// between them. Stage 3, the punchline, gets a white title and a grey line with the numbers.
	// No colour in the text: red means parking in the drawings already.
	$: punchClass = `font-semibold text-gray-900 dark:text-gray-100 ${compact ? 'text-base' : 'text-lg'} leading-snug`;
	$: numbersClass = `mb-2 tabular-nums text-gray-500 dark:text-gray-400 ${compact ? 'text-xs' : 'text-sm'}`;

	$: stages = [
		{
			top: { n: 1, name: 'Stellplatz', value: `${formatNumber(SQM_PER_CAR, 1)} m²`, aria: 'Ein Pkw-Stellplatz mit Auto' },
			bottom: { n: 1, name: 'Kinderzimmer', value: `${formatNumber(KIDS_AREA)} m²`, aria: 'Ein möbliertes Kinderzimmer' }
		},
		{
			top: {
				n: STALLS_PER_APARTMENT,
				name: 'Stellplatz',
				value: `${formatNumber(STALLS_PER_APARTMENT * SQM_PER_CAR)} m²`,
				aria: `${STALLS_PER_APARTMENT} Pkw-Stellplätze mit Autos`
			},
			bottom: {
				n: 1,
				name: 'Durchschnittswohnung',
				value: `${formatNumber(SQM_PER_APARTMENT, 1)} m²`,
				aria: 'Eine möblierte Durchschnittswohnung'
			}
		}
	];
</script>

<!-- Region: Kreise of the card's region plus Bundesland / Deutschland; outside the loading
     state so focus stays on the dropdown while data reloads -->
{#if !regionLoading && region && region.layer !== 'country'}
	<ChartSettings>
		<div class="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-2">
			<RegionDrilldown
				{region}
				activeId={activeRegion?.id ?? null}
				onSelect={selectRegion}
				depth="districts"
				levelsAbove
			/>
		</div>
	</ChartSettings>
{/if}

<svelte:window bind:innerWidth />

{#if loading || regionLoading}
	<div class="h-48 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-48 flex items-center justify-center text-red-500">{error}</div>
{:else if !data || !latestData?.cars}
	<p class="text-lg leading-snug">
		{t(page.data.translations, 'domain.transport.selectRegionArea')}
	</p>
{:else}
	<div class="flex flex-col gap-4" bind:clientWidth={measuredWidth} use:onView={{ set: (v) => (shown = v), key: data?.region?.code ?? '' }}>
		<div class={wide ? 'grid grid-cols-2' : 'flex flex-col gap-4'}>
			<!-- stages 1 and 2: stacked, parking and living side by side -->
			<div class="flex flex-col gap-4" style={wide ? `padding-right: ${gutter}px` : undefined}>
			{#each stages as stage, i}
				<section
					class="flex flex-col border-gray-200 dark:border-gray-700 {i > 0 ? 'pt-4 border-t' : ''}"
					style={reveal(i)}
				>
					<!-- parking ≈ living, each drawing named below with its size in brackets -->
					<div class="grid grid-cols-[1fr_auto_1fr] items-center gap-x-1">
						{#each [{ side: stage.top, faces: drawings[i].top }, { side: stage.bottom, faces: drawings[i].bottom }] as item, k}
							{#if k > 0}
								<span class="text-xl text-gray-500 dark:text-gray-400" aria-hidden="true">≈</span>
							{/if}
							<figure class="flex flex-col">
								<svg
									viewBox="0 0 {boxW} {boxH}"
									width={boxW}
									height={boxH}
									class="w-full"
									style="height: {boxH}px"
									role="img"
									aria-label={item.side.aria}
								>
									{#each item.faces as f}
										<polygon
											points={f.p}
											fill={f.fill}
											fill-opacity={f.opacity}
											stroke={f.stroke}
											stroke-width={f.sw}
											stroke-linejoin="round"
										/>
									{/each}
								</svg>
								<figcaption class="text-center {compact ? 'text-xs' : 'text-sm'}">
									<span class="text-gray-900 dark:text-gray-100"
										>{item.side.n > 1 ? `${item.side.n}× ` : ''}{item.side.name}</span
									>
									<span class="tabular-nums text-gray-500 dark:text-gray-400">({item.side.value})</span>
								</figcaption>
							</figure>
						{/each}
					</div>
				</section>
			{/each}
			</div>

			<!-- Stage 3, the punchline: all parking stalls of the region as one lot on a real town,
			     the right half of wide cards -->
			<section
				class="relative flex flex-col border-gray-200 dark:border-gray-700 {wide
					? 'border-l'
					: 'pt-4 border-t'}"
				style="{wide ? `padding-left: ${gutter}px; padding-right: ${gutter}px; ` : ''}{reveal(2)}"
			>
				<h3 class={punchClass}>Alle Stellplätze{share ? ` ≈ ${share.short}` : ''}</h3>
				<p class={numbersClass}>
					{cityMap ? '' : `${area} · `}{formatNumber(totalCars)} Stellplätze ≈ {apts} Wohnungen
				</p>
				{#if cityMap && city}
					<div class="flex flex-1 items-center">
					<svg
						use:onView={{ set: (v) => (landed = v), key: `${data?.region?.code ?? ''}|${city.name}` }}
						viewBox="0 0 {mapW} {cityMap.height}"
						width={mapW}
						height={cityMap.height}
						class="w-full h-auto"
						role="img"
						aria-label="{city.name} mit einem Parkplatz von {side} Seitenlänge: so viel Fläche nehmen alle Stellplätze der Region ein"
					>
						{#each cityMap.faces as f}
							<polygon
								points={f.p}
								fill={f.fill}
								fill-opacity={f.opacity}
								stroke={f.stroke}
								stroke-width={f.sw}
								stroke-linejoin="round"
							/>
						{/each}
						<!-- once the map scrolls into view, the lot (with its shadow) grows from its centre
						     to full size, then the area fades in -->
						<g
							style="transform-box: view-box; transform-origin: {cityMap.label.cx}px {cityMap.label
								.cy}px; transform: scale({landed ? 1 : 0.04}); opacity: {landed
								? 1
								: 0}; transition: transform 1260ms cubic-bezier(0.16, 1, 0.3, 1) {LOT_DELAY}ms, opacity 210ms ease-out {LOT_DELAY}ms"
						>
							{#each cityMap.shadow as f}
								<polygon points={f.p} fill={f.fill} fill-opacity={f.opacity} />
							{/each}
							{#each cityMap.lot as f}
								<polygon
									points={f.p}
									fill={f.fill}
									fill-opacity={f.opacity}
									stroke={f.stroke}
									stroke-width={f.sw}
									stroke-linejoin="round"
									stroke-linecap="round"
								/>
							{/each}
						</g>
						<g style="opacity: {landed ? 1 : 0}; transition: opacity 525ms ease-out {landed ? `${LOT_DELAY + 1050}ms` : '0ms'}">
						{#if areaInBox}
							<!-- light: white on dark red; dark: near-black on the light pink -->
							<text
								x={cityMap.label.cx}
								y={cityMap.label.cy}
								text-anchor="middle"
								dominant-baseline="central"
								font-size={boxFont.toFixed(1)}
								class="fill-white dark:fill-gray-950 font-bold">{area}</text
							>
						{:else}
							<text
								x={labelAbove
									? Math.min(Math.max(cityMap.label.cx, 30), mapW - 30)
									: cityMap.label.cx + cityMap.label.width / 2 + 5}
								y={labelAbove ? cityMap.label.top - 6 : cityMap.label.cy}
								text-anchor={labelAbove ? 'middle' : 'start'}
								dominant-baseline={labelAbove ? 'auto' : 'central'}
								font-size="12"
								class="fill-gray-700 dark:fill-gray-200 font-semibold">{area}</text
							>
						{/if}
						</g>
						<text
							x={Math.min(Math.max(cityMap.name.x, 40), mapW - 40)}
							y={cityMap.name.y}
							text-anchor="middle"
							dominant-baseline="central"
							font-size="11"
							class="fill-gray-600 dark:fill-gray-300 font-semibold uppercase tracking-wide"
							>{city.name}</text
						>
					</svg>
					</div>
				{:else if cityLoading}
					<div
						class="w-full bg-gray-100 dark:bg-gray-800 rounded animate-pulse"
						style="aspect-ratio: {mapW} / {Math.round(mapH * 0.6)}"
					></div>
				{/if}
			</section>
		</div>

		<p class="text-xs text-gray-500 dark:text-gray-400">
			Alle Vergleiche maßstabsgetreu{city ? `; der Parkplatz liegt mittig über ${city.name}` : ''}.
			Reiner Flächenvergleich, keine Aussage über Bebaubarkeit; Stellplätze ohne Fahrgassen gerechnet.
		</p>
	</div>
{/if}

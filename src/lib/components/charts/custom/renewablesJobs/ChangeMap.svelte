<!-- Choropleth of the states: relative change of renewables jobs between two years, in steps of
	10 %. Drawn with MapLibre on our own vector tiles (districts-de, no basemap, no glyphs): every
	district takes its state's colour (state = first two digits of the AGS); state borders are
	drawn on top from the state outlines in germany.json (land only, dissolved
	from the districts-de tiles at zoom 4, so coastal waters get no outline). Every state carries its value as a label (not colour alone); Hamburg,
	Bremen, Berlin and the Saarland get a small pill set off from the city (dot) by a short leader,
	so Berlin's value is not read as Brandenburg's. The legend names the negative step and marks
	the German average. The states with the largest and the smallest change
	are named in notes beside the map (as on the share maps), with arched leaders to their labels. Screen readers get the values as a list. -->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import { geoCentroid } from 'd3-geo';
	import { scaleLinear } from 'd3-scale';
	import { interpolateLab } from 'd3-interpolate';
	import * as maplibregl from '$lib/utils/maplibre';
	import { createChartMap, onThemeChange, pageIsDark } from '$lib/utils/chartMap';
	import 'maplibre-gl/dist/maplibre-gl.css';
	import { Tooltip } from '$lib/components/charts/primitives';
	import geo from './germany.json';
	import { change, fmtChange, fmtJobs, type JobsData } from './config';

	export let data: JobsData;
	export let from: number;
	export let to: number;

	// continuous scale: −10 % pink → 0 % near white → +50 % dark green (ColorBrewer PiYG/Greens
	// stops, interpolated in Lab), clamped outside −10 … +50 %
	const STOPS: Array<[number, string]> = [
		[-0.1, '#F1B6DA'],
		[0, '#F7F7F7'],
		[0.1, '#C7E9C0'],
		[0.2, '#A1D99B'],
		[0.3, '#74C476'],
		[0.4, '#41AB5D'],
		[0.5, '#238B45']
	];
	const DOMAIN: [number, number] = [STOPS[0][0], STOPS.at(-1)![0]];
	const colorScale = scaleLinear<string>()
		.domain(STOPS.map((d) => d[0]))
		.range(STOPS.map((d) => d[1]))
		.interpolate(interpolateLab)
		.clamp(true);
	const NO_DATA = '#CCCCCC';
	const step = (v: number | null) =>
		v == null ? null : { color: colorScale(v), text: v >= 0.45 ? 'white' : 'black' };
	/** position (0–1) of a value on the legend bar */
	const legendPos = (v: number) => Math.min(Math.max((v - DOMAIN[0]) / (DOMAIN[1] - DOMAIN[0]), 0), 1);
	const GRADIENT = `linear-gradient(to right, ${STOPS.map(([v, c]) => `${c} ${legendPos(v) * 100}%`).join(', ')})`;
	const TICKS = [-0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5];

	/** AGS state key (first two digits of a district's AGS) */
	const AGS: Record<string, string> = {
		'Schleswig-Holstein': '01',
		Hamburg: '02',
		Niedersachsen: '03',
		Bremen: '04',
		'Nordrhein-Westfalen': '05',
		Hessen: '06',
		'Rheinland-Pfalz': '07',
		'Baden-Württemberg': '08',
		Bayern: '09',
		Saarland: '10',
		Berlin: '11',
		Brandenburg: '12',
		'Mecklenburg-Vorpommern': '13',
		Sachsen: '14',
		'Sachsen-Anhalt': '15',
		Thüringen: '16'
	};
	/** Hand-placed label positions [lon, lat]: inside the state, clear of its borders and of the
	 *  city-state pills (centroids of the irregular shapes land on borders or outside) */
	const LABEL_AT: Record<string, [number, number]> = {
		'Schleswig-Holstein': [9.55, 54.3],
		Hamburg: [10.75, 53.25],
		Niedersachsen: [9.45, 52.6],
		Bremen: [7.95, 53.45],
		'Nordrhein-Westfalen': [7.45, 51.45],
		Hessen: [9.05, 50.55],
		'Rheinland-Pfalz': [7.45, 50.0],
		'Baden-Württemberg': [9.05, 48.55],
		Bayern: [11.5, 48.95],
		Saarland: [6.5, 48.98],
		Berlin: [14.2, 52.22],
		Brandenburg: [12.95, 53.0],
		'Mecklenburg-Vorpommern': [12.4, 53.75],
		Sachsen: [13.25, 51.05],
		'Sachsen-Anhalt': [11.7, 52.0],
		Thüringen: [11.0, 50.85]
	};
	/** City states (and the small Saarland): the pill sits at LABEL_AT, a dot at the place itself */
	const CITY_AT: Record<string, [number, number]> = {
		Hamburg: [10.0, 53.55],
		Bremen: [8.8, 53.08],
		Berlin: [13.4, 52.52],
		Saarland: [6.95, 49.38]
	};
	const PILL = new Set(Object.keys(CITY_AT));
	const pillGeo = {
		type: 'FeatureCollection',
		features: Object.entries(CITY_AT).flatMap(([name, city]) => [
			{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [city, LABEL_AT[name]] } },
			{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: city } }
		])
	};
	const GERMANY: [[number, number], [number, number]] = [
		[5.87, 47.27],
		[15.04, 55.06]
	];

	let width = 0;
	$: height = Math.round(Math.min(width || 360, 360) * 1.25);

	$: byId = new Map(data.states.map((s) => [s.id, s]));
	$: states = (geo as any).features.map((f: any) => {
		const name = f.properties.name as string;
		const s = byId.get(f.properties.id);
		const value = s ? change(s, from, to) : null;
		const [lon, lat] = geoCentroid(f);

		return {
			id: f.properties.id as string,
			name,
			ags: AGS[name],
			state: s,
			value,
			step: step(value),
			label: fmtChange(value),
			at: LABEL_AT[name] ?? ([lon, lat] as [number, number]),
			pill: PILL.has(name)
		};
	});
	$: byAgs = new Map(states.map((s: any) => [s.ags, s]));
	type StateItem = (typeof states)[number];

	// Notes on the states with the largest and the smallest change, in the style of the share maps:
	// plain text beside the map (largest left, smallest right) with an arched double-line leader
	// to the state's label. On narrow screens (no room beside the map) one line above the map.
	$: ranked = states
		.filter((s: StateItem) => s.value != null)
		.sort((a: StateItem, b: StateItem) => b.value - a.value) as StateItem[];
	$: best = ranked[0]?.value > 0 ? ranked[0] : undefined;
	$: worst = ranked.length > 1 ? ranked[ranked.length - 1] : undefined;
	$: worstTitle = worst && worst.value < 0 ? 'Stärkster Rückgang' : 'Geringster Zuwachs';
	$: mapW = Math.min(width || 360, 360);
	$: ox = Math.max(0, (width - mapW) / 2); // map's left edge inside the full-width wrapper
	// notes go beside the map when their measured width fits next to it (they are always rendered,
	// invisibly when they don't fit, so their size is known)
	$: outside = bestW || worstW ? ox - 10 >= Math.max(bestW, worstW) : ox >= 145;
	const PAD = 8;
	// Measured note sizes, projected label points (wrapper coordinates)
	let bestW = 0,
		bestH = 0,
		worstW = 0,
		worstH = 0;
	let bestAt: { x: number; y: number } | null = null;
	let worstAt: { x: number; y: number } | null = null;

	function project(s: StateItem | undefined) {
		if (!map || !s) return null;
		const p = map.project(s.at);
		return { x: p.x + ox, y: p.y };
	}
	function placeNote() {
		bestAt = project(best);
		worstAt = project(worst);
	}
	$: if (loaded && (best || worst)) placeNote();
	$: if (loaded && height && ox >= 0) placeNote();

	const noteTop = (t: { y: number } | null, h: number) =>
		t ? Math.min(Math.max(PAD, t.y - h + 6), height - h - PAD) : PAD;

	type Slot = { style: string; path: string };
	/** Beside the map (wide): best on the left, worst on the right, bottom aligned with the label.
	 *  On the map (narrow): in the corner of the label's quadrant, over the sea / neighbouring
	 *  countries, with an arched leader to the label. */
	function slot(t: { x: number; y: number } | null, w: number, h: number, side: 'left' | 'right', avoid?: string): Slot & { corner: string; end: { x: number; y: number } | null } {
		if (!t || !w) return { style: '', path: '', corner: '', end: null };
		if (outside) {
			const y = noteTop(t, h);
			return side === 'left'
				? { style: `right: ${width - ox + 6}px; top: ${y}px;`, path: leader(ox - 2, y + 8, t.x, t.y), corner: '', end: t }
				: { style: `left: ${ox + mapW + 6}px; top: ${y}px;`, path: leader(ox + mapW + 2, y + 8, t.x, t.y), corner: '', end: t };
		}
		const left = t.x < ox + mapW / 2;
		let top = t.y < height / 2;
		if (avoid === `${left}-${top}`) top = !top;
		const y = top ? PAD : height - h - PAD;
		const x = left ? ox + 4 : ox + mapW - 4 - w;
		// leaves the note's edge facing the map and swings in an S onto the state
		const sx = x + (left ? 6 : w - 6);
		const sy = top ? y + h + 2 : y - 2;
		const my = (sy + t.y) / 2;
		return {
			style: `left: ${x}px; top: ${y}px;`,
			path: `M${sx},${sy} C${sx},${my} ${t.x},${my} ${t.x},${t.y}`,
			corner: `${left}-${top}`,
			end: t
		};
	}
	$: bestSlot = slot(bestAt, bestW, bestH, 'left');
	$: worstSlot = slot(worstAt, worstW, worstH, 'right', bestSlot.corner);
	function leader(sx: number, sy: number, ex: number, ey: number): string {
		// leaves the note horizontally and eases onto the state
		const mx = (sx + ex) / 2;
		return `M${sx},${sy} C${mx},${sy} ${mx},${ey} ${ex},${ey}`;
	}

	let mapContainer: HTMLDivElement;
	let map: maplibregl.Map | null = null;
	let loaded = false;
	let markers: maplibregl.Marker[] = [];
	let stopThemeWatch: (() => void) | null = null;
	let hovered: StateItem | null = null;
	let hx = 0;
	let hy = 0;


	function fillColor(items: StateItem[]): any {
		const pairs = items.flatMap((s) => [s.ags, s.step?.color ?? NO_DATA]);
		return ['match', ['slice', ['get', 'AGS'], 0, 2], ...pairs, NO_DATA];
	}

	function applyTheme() {
		if (!map || !loaded) return;
		const dark = pageIsDark();
		map.setPaintProperty('borders', 'line-color', dark ? '#111827' : '#6B7280');
		map.setPaintProperty('pill-lines', 'line-color', dark ? '#E5E7EB' : '#374151');
		map.setPaintProperty('pill-dots', 'circle-color', dark ? '#E5E7EB' : '#374151');
		map.setPaintProperty('hover', 'line-color', dark ? '#ffffff' : '#000000');
	}

	function paint(items: StateItem[]) {
		if (!map || !loaded) return;
		map.setPaintProperty('fill', 'fill-color', fillColor(items));
		map.setPaintProperty('fill', 'fill-outline-color', fillColor(items));
		markers.forEach((m) => m.remove());
		// the two extremes carry their value in the annotation, not on the map
		const annotated = new Set([best?.id, worst?.id].filter(Boolean));
		markers = items.filter((s) => !annotated.has(s.id)).map((s) => {
			const el = document.createElement('div');
			el.setAttribute('aria-hidden', 'true');
			el.className = `pointer-events-none select-none whitespace-nowrap tabular-nums text-[11px] sm:text-xs font-semibold ${s.pill ? 'rounded-full px-1.5 leading-4 ring-1 ring-white dark:ring-gray-900' : ''}`;
			el.style.color = s.step?.text ?? 'black';
			if (s.pill) el.style.background = s.step?.color ?? NO_DATA;
			el.textContent = s.label;
			return new maplibregl.Marker({ element: el }).setLngLat(s.at).addTo(map!);
		});
	}

	function initMap() {
		if (map || !mapContainer) return;
		map = createChartMap(
			{
				container: mapContainer,
				style: { version: 8, sources: {}, layers: [] },
				bounds: GERMANY,
				fitBoundsOptions: { padding: 8 }
			},
			{ zoomButtons: false }
		);

		map.on('load', () => {
			if (!map) return;
			map.addSource('districts', {
				type: 'vector',
				tiles: ['https://tiles.klimadashboard.org/data/districts-de/{z}/{x}/{y}.pbf'],
				minzoom: 4,
				maxzoom: 12
			});
			map.addSource('states', { type: 'geojson', data: geo as any });
			// fill outline in the fill colour hides the district seams within a state
			map.addLayer({
				id: 'fill',
				type: 'fill',
				source: 'districts',
				'source-layer': 'districts',
				paint: { 'fill-color': NO_DATA }
			});
			const line = (id: string, width: number, filter?: any) =>
				map!.addLayer({
					id,
					type: 'line',
					source: 'states',
					...(filter ? { filter } : {}),
					paint: { 'line-color': '#ffffff', 'line-width': width },
					layout: { 'line-join': 'round' }
				});
			line('borders', 0.75);
			line('hover', 2.5, ['==', ['get', 'id'], '']);
			map.addSource('pills', { type: 'geojson', data: pillGeo as any });
			map.addLayer({
				id: 'pill-lines',
				type: 'line',
				source: 'pills',
				filter: ['==', ['geometry-type'], 'LineString'],
				paint: { 'line-color': '#374151', 'line-width': 1.25, 'line-opacity': 0.9 }
			});
			map.addLayer({
				id: 'pill-dots',
				type: 'circle',
				source: 'pills',
				filter: ['==', ['geometry-type'], 'Point'],
				paint: { 'circle-color': '#374151', 'circle-radius': 2, 'circle-opacity': 0.9 }
			});
			loaded = true;
			map!.on('move', placeNote);
			applyTheme();
			paint(states);

			map.on('mousemove', 'fill', (e) => {
				const ags = String(e.features?.[0]?.properties?.AGS ?? '').slice(0, 2);
				const s: StateItem | null = byAgs.get(ags) ?? null;
				hovered = s;
				hx = e.originalEvent.clientX;
				hy = e.originalEvent.clientY;
				map?.setFilter('hover', ['==', ['get', 'id'], s?.id ?? '']);
			});
			map.on('mouseleave', 'fill', () => {
				hovered = null;
				map?.setFilter('hover', ['==', ['get', 'id'], '']);
			});
		});

		stopThemeWatch = onThemeChange(applyTheme);
	}

	$: if (mapContainer && width) initMap();
	$: if (map && height) map.resize();
	// data or years changed after load: recolour and relabel
	$: if (loaded) paint(states), best, worst;

	onDestroy(() => {
		stopThemeWatch?.();
		markers.forEach((m) => m.remove());
		map?.remove();
		map = null;
	});

	// German average on the legend's scale
	$: deValue = change(data.germany, from, to);
	$: dePos = deValue == null ? null : legendPos(deValue);

	function absChange(st: NonNullable<StateItem['state']>): string {
		const a = st.years.get(from)?.total;
		const b = st.years.get(to)?.total;
		if (a == null || b == null) return '–';
		return `${b - a >= 0 ? '+' : '−'}${fmtJobs(Math.abs(b - a))}`;
	}

	const pct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))} %`;
</script>

<div class="mb-4" aria-hidden="true">
	<!-- German average: label above the bar, one thin rule from the label down through the bar -->
	<div class="relative h-6 max-w-md text-xs text-gray-700 dark:text-gray-300">
		{#if dePos != null}
			<!-- near the ends the label aligns with the bar edge instead of hanging over it -->
			<span
				class="absolute bottom-1.5 whitespace-nowrap {dePos < 0.2
					? ''
					: dePos > 0.8
						? '-translate-x-full'
						: '-translate-x-1/2'}"
				style="left: {dePos < 0.2 ? 0 : dePos > 0.8 ? 100 : dePos * 100}%;"
			>
				Ø Deutschland <span class="font-bold text-gray-900 dark:text-gray-100">{fmtChange(deValue)}</span>
			</span>
			<span
				class="absolute bottom-0 h-1 w-0.5 -translate-x-1/2 bg-gray-900 dark:bg-gray-100"
				style="left: {dePos * 100}%;"
			></span>
		{/if}
	</div>
	<div class="relative max-w-md text-xs text-gray-700 dark:text-gray-300">
		<div class="relative h-3" style="background: {GRADIENT};">
			{#if dePos != null}
				<span
					class="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-gray-900 dark:bg-gray-100"
					style="left: {dePos * 100}%;"
				></span>
			{/if}
		</div>
		<div class="relative h-5">
			{#each TICKS as v, i}
				<!-- the two ends align with the bar's edges instead of hanging over them -->
				<div
					class="absolute top-0 flex flex-col {i === 0
						? 'items-start'
						: i === TICKS.length - 1
							? '-translate-x-full items-end'
							: '-translate-x-1/2 items-center'}"
					style="left: {legendPos(v) * 100}%;"
				>
					<span class="h-1 w-px bg-gray-500 dark:bg-gray-400"></span>
					<span class="tabular-nums whitespace-nowrap">{pct(v)}</span>
				</div>
			{/each}
		</div>
		<!-- bracket naming the negative range (−10 … 0 %) -->
		<div class="relative mt-0.5 h-6">
			<div
				class="absolute top-0 flex flex-col items-center"
				style="left: {legendPos(DOMAIN[0]) * 100}%; width: {(legendPos(0) - legendPos(DOMAIN[0])) * 100}%;"
			>
				<span class="h-1.5 w-full border-x border-b border-gray-500 dark:border-gray-400"></span>
				<span class="whitespace-nowrap">Rückgang</span>
			</div>
		</div>
	</div>
</div>

<div bind:clientWidth={width} class="relative flex justify-center">
	<div
		bind:this={mapContainer}
		class="w-full max-w-[360px] overflow-hidden"
		style="height: {height}px;"
		role="img"
		aria-label="Karte: Veränderung der Beschäftigten in den erneuerbaren Energien {from} bis {to} nach Bundesland.{best
			? ` Größter Zuwachs seit ${from}: ${best.name} ${best.label}.`
			: ''}{worst ? ` ${worstTitle}: ${worst.name} ${worst.label}.` : ''}"
	></div>

	<!-- Notes beside the map, arched double-line leaders (dark edge, light core) to the labels -->
	{#if bestSlot.path || worstSlot.path}
		<svg class="absolute inset-0 pointer-events-none overflow-visible" {width} {height} aria-hidden="true">
			{#each [bestSlot, worstSlot].filter((s) => s.path && s.end) as sl}
				<!-- halo keeps the line apart from fills and pills it crosses -->
				<path d={sl.path} fill="none" stroke-width="3.5" stroke-linecap="round" class="stroke-white/70 dark:stroke-gray-900/70" />
				<path d={sl.path} fill="none" stroke-width="1.25" stroke-linecap="round" class="stroke-gray-800 dark:stroke-gray-100" />
				<circle cx={sl.end?.x} cy={sl.end?.y} r="3" stroke-width="1.5" class="fill-gray-800 stroke-white dark:fill-gray-100 dark:stroke-gray-900" />
			{/each}
		</svg>
	{/if}
	{#if best && bestAt}
		<div
			class="absolute pointer-events-none whitespace-nowrap text-xs leading-tight text-gray-800 sm:text-[13px] dark:text-gray-200 [text-shadow:0_0_3px_#fff,0_0_3px_#fff] dark:[text-shadow:0_0_3px_#111827,0_0_3px_#111827] {outside ? 'text-right' : ''}"
			style={bestSlot.style || 'left: 0; top: 0; visibility: hidden;'}
			bind:clientWidth={bestW}
			bind:clientHeight={bestH}
			aria-hidden="true"
		>
			<span class="text-gray-500 dark:text-gray-400">Größter Zuwachs</span><br />{best.name} <span class="font-semibold tabular-nums">{best.label}</span>
		</div>
	{/if}
	{#if worst && worstAt}
		<div
			class="absolute pointer-events-none whitespace-nowrap text-xs leading-tight text-gray-800 sm:text-[13px] dark:text-gray-200 [text-shadow:0_0_3px_#fff,0_0_3px_#fff] dark:[text-shadow:0_0_3px_#111827,0_0_3px_#111827]"
			style={worstSlot.style || 'left: 0; top: 0; visibility: hidden;'}
			bind:clientWidth={worstW}
			bind:clientHeight={worstH}
			aria-hidden="true"
		>
			<span class="text-gray-500 dark:text-gray-400">{worstTitle}</span><br />{worst.name} <span class="font-semibold tabular-nums">{worst.label}</span>
		</div>
	{/if}
</div>

<ul class="sr-only">
	{#each states as s (s.id)}
		<li>{s.name}: {s.label}{s.state ? ` (${absChange(s.state)} Beschäftigte)` : ''}</li>
	{/each}
</ul>

<Tooltip
	visible={!!hovered}
	x={hx}
	y={hy}
	title={hovered?.name ?? ''}
	items={hovered?.state
		? [
				{ label: `Veränderung ${from}–${to}`, value: fmtChange(hovered.value), color: hovered.step?.color },
				{ label: `Beschäftigte ${from}`, value: fmtJobs(hovered.state.years.get(from)?.total ?? 0) },
				{ label: `Beschäftigte ${to}`, value: fmtJobs(hovered.state.years.get(to)?.total ?? 0) },
				{ label: 'Veränderung absolut', value: absChange(hovered.state) }
			]
		: []}
/>

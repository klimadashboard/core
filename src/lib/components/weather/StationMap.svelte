<!--
	Map of all weather stations; clicking a station selects it for every weather chart.
	Follows the page-wide station selection (highlight + fly to).
-->
<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import type { Map as MaplibreMap } from 'maplibre-gl';
	import { IS_DE } from '$lib/weather/config';
	import { selectStation } from '$lib/weather/station';
	import type { Station } from '$lib/weather/types';

	export let stations: Station[] = [];
	export let selected: Station | null = null;
	export let height = 384;

	const OUTLINE_URL = IS_DE
		? 'https://data.klimadashboard.org/de/germany.json'
		: 'https://data.klimadashboard.org/at/austria.json';
	const SELECTED_COLOR = '#C7495C';

	let container: HTMLDivElement;
	let map: MaplibreMap | null = null;
	let loaded = false;
	let observer: MutationObserver | null = null;

	const isDark = () =>
		document.documentElement.classList.contains('dark') || document.body.classList.contains('dark');
	const labelPaint = (dark: boolean) => ({
		'text-color': dark ? '#E5E7EB' : '#374151',
		'text-halo-color': dark ? '#111827' : '#ffffff',
		'text-halo-width': 1.5
	});

	$: features = {
		type: 'FeatureCollection' as const,
		features: stations.map((s) => ({
			type: 'Feature' as const,
			properties: { id: s.id, name: s.name, height: s.height },
			geometry: { type: 'Point' as const, coordinates: [s.longitude, s.latitude] }
		}))
	};

	onMount(async () => {
		const maplibregl = await import('$lib/utils/maplibre');
		const { cartoRasterSource } = await import('$lib/utils/cartoBasemap');
		if (!container) return;
		const basemapSource = (dark: boolean) =>
			cartoRasterSource(dark ? 'darkNoLabels' : 'lightNoLabels', {
				attribution: '© <a href="https://carto.com/attributions">CARTO</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
			});

		map = new maplibregl.Map({
			container,
			// Keep the WebGL buffer readable for the PNG/JPEG card export
			canvasContextAttributes: { preserveDrawingBuffer: true },
			style: {
				version: 8,
				glyphs: 'https://api.maptiler.com/fonts/{fontstack}/{range}.pbf?key=C9NLXahOLRDRQl9OB6yH',
				sources: { basemap: basemapSource(isDark()) },
				layers: [{ id: 'basemap', type: 'raster', source: 'basemap' }]
			},
			center: IS_DE ? [10.5, 51.2] : [13.5, 47.6],
			zoom: IS_DE ? 4.6 : 5.9,
			minZoom: 4,
			maxZoom: 11,
			cooperativeGestures: true
		});
		map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

		map.on('load', () => {
			if (!map) return;
			map.addSource('outline', { type: 'geojson', data: OUTLINE_URL });
			map.addLayer({
				id: 'outline',
				type: 'line',
				source: 'outline',
				paint: { 'line-color': '#6B7280', 'line-width': 1, 'line-opacity': 0.6 }
			});

			map.addSource('stations', { type: 'geojson', data: features });
			map.addLayer({
				id: 'stations',
				type: 'circle',
				source: 'stations',
				paint: {
					'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 3.5, 9, 7],
					'circle-color': ['interpolate', ['linear'], ['get', 'height'], 0, '#209857', 1500, '#C9B52E', 3000, '#8A6BBE'],
					'circle-stroke-color': '#ffffff',
					'circle-stroke-width': 1
				}
			});
			map.addLayer({
				id: 'station-labels',
				type: 'symbol',
				source: 'stations',
				minzoom: 7,
				layout: {
					'text-field': ['concat', ['get', 'name'], ' (', ['get', 'height'], ' m)'],
					'text-font': ['Noto Sans Regular'],
					'text-size': 12,
					'text-offset': [0, 0.8],
					'text-anchor': 'top'
				},
				paint: labelPaint(isDark())
			});
			map.addLayer({
				id: 'selected',
				type: 'circle',
				source: 'stations',
				filter: ['==', ['get', 'id'], ''],
				paint: {
					'circle-radius': 8,
					'circle-color': SELECTED_COLOR,
					'circle-stroke-color': '#ffffff',
					'circle-stroke-width': 2
				}
			});
			map.addLayer({
				id: 'selected-label',
				type: 'symbol',
				source: 'stations',
				filter: ['==', ['get', 'id'], ''],
				layout: {
					'text-field': ['concat', ['get', 'name'], ' (', ['get', 'height'], ' m)'],
					'text-font': ['Noto Sans Bold'],
					'text-size': 13,
					'text-offset': [0, 0.9],
					'text-anchor': 'top',
					'text-allow-overlap': true
				},
				paint: { 'text-color': SELECTED_COLOR, 'text-halo-color': '#ffffff', 'text-halo-width': 2 }
			});

			for (const layer of ['stations', 'station-labels']) {
				map.on('click', layer, (e) => {
					const id = e.features?.[0]?.properties?.id;
					const station = stations.find((s) => s.id === String(id));
					if (station) selectStation(station);
				});
				map.on('mouseenter', layer, () => map && (map.getCanvas().style.cursor = 'pointer'));
				map.on('mouseleave', layer, () => map && (map.getCanvas().style.cursor = ''));
			}
			loaded = true;
		});

		let theme = isDark();
		observer = new MutationObserver(() => {
			if (!map || isDark() === theme) return;
			theme = isDark();
			(map.getSource('basemap') as any)?.setTiles(basemapSource(theme).tiles);
			for (const [k, v] of Object.entries(labelPaint(theme))) map.setPaintProperty('station-labels', k as any, v);
		});
		observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
		observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
	});

	onDestroy(() => {
		observer?.disconnect();
		map?.remove();
		map = null;
	});

	$: if (loaded && map) (map.getSource('stations') as any)?.setData(features);

	let shownId: string | null = null;
	$: if (loaded && map && selected && selected.id !== shownId) {
		shownId = selected.id;
		const filter = ['==', ['get', 'id'], selected.id] as any;
		map.setFilter('selected', filter);
		map.setFilter('selected-label', filter);
		map.flyTo({ center: [selected.longitude, selected.latitude], zoom: Math.max(map.getZoom(), 7.5), essential: true });
	}
</script>

<div class="relative w-full rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-800" style="height: {height}px">
	<!-- Explicit height: maplibre's CSS makes the map container position: relative -->
	<div bind:this={container} class="w-full" style="height: {height}px" role="region" aria-label="Karte der Wetterstationen"></div>
	<div
		class="absolute top-2 left-2 z-10 flex items-center gap-1.5 rounded-full bg-white/90 dark:bg-gray-900/90 px-2 py-1 text-xs text-gray-700 dark:text-gray-300"
	>
		<span>Seehöhe 0 m</span>
		<span class="h-2.5 w-10 rounded-full" style="background: linear-gradient(90deg, #209857, #C9B52E, #8A6BBE)" aria-hidden="true"></span>
		<span>3.000 m</span>
	</div>
</div>

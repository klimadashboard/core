// What every chart map shares: MapLibre settings, controls and the page's light/dark mode.
import { get } from 'svelte/store';
import * as maplibregl from '$lib/utils/maplibre';
import { theme } from '$lib/stores/theme';
import { labelMapCanvas, mapLocale } from '$lib/utils/mapLocale';

type MapOptions = ConstructorParameters<typeof maplibregl.Map>[0];

/**
 * A map with the chart defaults: no rotation, Ctrl/⌘ + scroll to zoom, page-language controls and
 * a kept drawing buffer (so the Card's PNG export captures it). `options` may override any of them.
 */
export function createChartMap(
	options: MapOptions,
	{
		label = '',
		zoomButtons = true,
		osmAttribution = false
	}: {
		/** Name of the map canvas for screen readers, e.g. "Karte: Ladepunkte in Fürth" */
		label?: string;
		zoomButtons?: boolean;
		/** Credit OpenStreetMap (maps with a basemap), collapsed behind the ⓘ button */
		osmAttribution?: boolean;
	} = {}
): maplibregl.Map {
	const map = new maplibregl.Map({
		minZoom: 4,
		attributionControl: false,
		dragRotate: false,
		pitchWithRotate: false,
		cooperativeGestures: true,
		locale: mapLocale(document.documentElement.lang),
		canvasContextAttributes: { preserveDrawingBuffer: true },
		...options
	});
	map.touchZoomRotate.disableRotation();
	if (zoomButtons) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
	if (label) labelMapCanvas(map, label);
	if (osmAttribution) {
		map.addControl(
			new maplibregl.AttributionControl({ compact: true, customAttribution: '© OpenStreetMap-Mitwirkende' })
		);
		map.once('load', () =>
			map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
		);
	}
	return map;
}

/** Whether the page is in dark mode */
export const pageIsDark = (): boolean => get(theme) === 'dark';

/** Calls `fn` on every switch between light and dark (not for the current mode); returns the unsubscribe */
export function onThemeChange(fn: (dark: boolean) => void): () => void {
	let current = pageIsDark();
	return theme.subscribe((value) => {
		const dark = value === 'dark';
		if (dark !== current) fn((current = dark));
	});
}

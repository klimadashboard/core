<!--
	All public charging stations (Ladesäulenregister, Directus endpoint get-charging-locations) in the Card's "Karte" tab.
	Nearby stations are combined into bubbles labelled with their number of charging points; clicking
	or zooming in splits them up until the single stations show at their exact location.
	The current region is outlined (aggregate regions: their member districts).
	"Ladepunkte in meiner Nähe" locates the viewer (in the browser only) and shows the locations within
	1 km plus the distance to the closest one.
	Only the region's locations are loaded up front (a Gemeinde: its Kreis); all of Germany (~0.9 MB)
	only for "in meiner Nähe" and for a Gemeinde without a station, which zooms out to the closest ones.
-->
<script lang="ts">
	import { createChartMap, onThemeChange, pageIsDark } from '$lib/utils/chartMap';
	import { regionPhrases } from '$lib/utils/regionPhrase';
	import { onDestroy, onMount, tick } from 'svelte';
	import * as maplibregl from '$lib/utils/maplibre';
	import 'maplibre-gl/dist/maplibre-gl.css';
	import {
		basemapMapOptions,
		basemapLabelsBeforeId,
		setBasemap,
		type BasemapTheme
	} from '$lib/utils/basemap';
	import { formatNumber, formatDate } from '$lib/utils/formatters';
	import { getAggregateCodes, isAggregateRegion } from '$lib/utils/regionAggregation';
	import { CHARGING_CLASSES, LOCATIONS_ENDPOINT } from './config';
	import { IconCurrentLocation, IconLoader2, IconShieldCheckFilled, IconX } from '@tabler/icons-svelte-runes';

	/** "In meiner Nähe": radius around the viewer's position */
	const NEARBY_RADIUS_M = 1000;
	const NEARBY_COLOR = '#2563EB';

	/** Pin per location by its highest class of charging point (index = topClass from the endpoint) */
	const PIN_TYPES = [
		{ image: 'pin-nlp', color: CHARGING_CLASSES[0].color, label: 'Standort mit Normalladepunkten' },
		{ image: 'pin-slp', color: CHARGING_CLASSES[1].color, label: 'Standort mit Schnellladepunkten' },
		{ image: 'pin-hpc', color: CHARGING_CLASSES[2].color, label: 'Standort mit HPC-Ladepunkten' }
	];
	/** MapLibre expression: a value per topClass (0 NLP, 1 SLP, 2 HPC) */
	const byClass = (values: [unknown, unknown, unknown]): any => [
		'match',
		['get', 'top'],
		2,
		values[2],
		1,
		values[1],
		values[0]
	];

	export let region: any = null;
	export let height = 420;

	const BUBBLE = '#1FB5C9';

	// Station pin (40×48 box): white drop with a soft shadow, a light disc in the series colour and
	// the Tabler "bolt" icon in that colour. Same paths for the map icon (canvas) and the legend (SVG).
	const PIN = {
		width: 40,
		height: 48,
		drop: 'M20 44 L15.6 36.4 A17 17 0 1 1 24.4 36.4 Z',
		disc: { cx: 20, cy: 20, r: 13 },
		// Tabler bolt (24×24) scaled to 0.75 and centred on the disc
		bolt: 'M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11',
		boltTransform: { scale: 0.75, x: 11, y: 11 }
	};
	const PIN_RATIO = 2;

	function pinImage(color: string): ImageData {
		const canvas = document.createElement('canvas');
		canvas.width = PIN.width * PIN_RATIO;
		canvas.height = PIN.height * PIN_RATIO;
		const ctx = canvas.getContext('2d')!;
		ctx.scale(PIN_RATIO, PIN_RATIO);
		ctx.shadowColor = 'rgba(0,0,0,0.28)';
		ctx.shadowBlur = 5;
		ctx.shadowOffsetY = 1;
		ctx.fillStyle = '#FFFFFF';
		ctx.fill(new Path2D(PIN.drop));
		ctx.shadowColor = 'transparent';
		ctx.globalAlpha = 0.2;
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.arc(PIN.disc.cx, PIN.disc.cy, PIN.disc.r, 0, Math.PI * 2);
		ctx.fill();
		ctx.globalAlpha = 1;
		const { scale, x, y } = PIN.boltTransform;
		ctx.translate(x, y);
		ctx.scale(scale, scale);
		ctx.strokeStyle = color;
		ctx.lineWidth = 2;
		ctx.lineJoin = 'round';
		ctx.lineCap = 'round';
		ctx.stroke(new Path2D(PIN.bolt));
		return ctx.getImageData(0, 0, canvas.width, canvas.height);
	}
	const TILE_LAYER: Record<string, string> = { state: 'states', district: 'districts', municipality: 'municipalities' };
	const ZOOM: Record<string, number> = { state: 6.4, district: 8.6, municipality: 10.5 };

	interface Locations {
		updateDate: string | null;
		count: number;
		stride: number;
		points: number[];
	}
	/** All stations (Ladeeinrichtungen) at one coordinate, see get-charging-locations */
	interface Station {
		id: number;
		stations: number;
		points: number;
		/** Charging points by class: [NLP, SLP, HPC] */
		classes: [number, number, number];
		kw: number;
		maxKw: number;
		operators: string[];
		since: string;
		street: string;
		zip: string;
		city: string;
	}

	// One request per selection; repeat requests come from the browser cache (the endpoint sends max-age)
	const locationRequests = new Map<string, Promise<Locations>>();
	function loadLocations(query = ''): Promise<Locations> {
		let request = locationRequests.get(query);
		if (!request) {
			request = fetch(`${LOCATIONS_ENDPOINT}${query ? `?${query}` : ''}`).then((r) => {
				if (!r.ok) throw new Error(`Standorte konnten nicht geladen werden (${r.status})`);
				return r.json();
			});
			locationRequests.set(query, request);
			request.catch(() => locationRequests.delete(query));
		}
		return request;
	}

	/**
	 * The endpoint's selection for the region: an aggregate region its member Kreise, a state its
	 * AGS prefix, a Kreis or Gemeinde its Kreis (a Gemeinde's neighbours stay visible). Germany: all.
	 */
	function scopeQuery(members: string | null): string {
		if (!region || region.layer === 'country') return '';
		if (members) {
			const districts = [...new Set(members.split(',').map((c) => c.trim().slice(0, 5)))].filter((c) => /^\d{5}$/.test(c));
			if (districts.length) return `districts=${districts.join(',')}`;
		}
		const c = String(region.code || '');
		if (region.layer === 'state' && /^\d{2}/.test(c)) return `state=${c.slice(0, 2)}`;
		if (/^\d{5}/.test(c)) return `districts=${c.slice(0, 5)}`;
		return '';
	}

	/** All of Germany, for "in meiner Nähe" and the surroundings of a Gemeinde without a station */
	let allData: Locations | null = null;
	async function loadAll(): Promise<Locations> {
		if (!allData) allData = data && !scope ? data : await loadLocations();
		return allData;
	}
	/** Member codes of an aggregate region (its Kreise), for the selection and the outline */
	let members: string | null = null;
	let scope = '';

	let width = 0;
	let loading = true;
	let error: string | null = null;
	let data: Locations | null = null;
	let mapContainer: HTMLDivElement;
	let map: maplibregl.Map | null = null;
	let stopThemeWatch: (() => void) | null = null;
	let tip:
		| { x: number; y: number; kind: 'cluster'; points: number; stations: number }
		| { x: number; y: number; kind: 'station'; id: number; station: Station | null }
		| null = null;

	$: code = region ? String(region.codeShort || region.code_short || region.code || '') : '';
	$: layer = !region || region.layer === 'country' ? null : isAggregateRegion(region) ? 'district' : region.layer;
	$: tileLayer = layer ? TILE_LAYER[layer] : null;

	// Browser only: never load the ~3 MB of locations during SSR
	onMount(() => {
		// A Gemeinde's own count comes with the chart's series: the locations only carry their Kreis.
		// Loaded before the map, which needs it to decide whether to show the surroundings.
		const membersRequest: Promise<string | null> = isAggregateRegion(region)
			? getAggregateCodes(region).catch(() => null)
			: Promise.resolve(null);
		membersRequest
			.then((m) => {
				members = m;
				scope = scopeQuery(m);
				return Promise.all([loadLocations(scope), loadMunicipalityStations()]);
			})
			.then(([d, n]) => {
				municipalityStations = n;
				data = d;
			})
			.catch((e) => (error = e.message))
			.finally(() => (loading = false));
	});

	const themeOf = (): BasemapTheme => (pageIsDark() ? 'dark' : 'light');
	let basemapTheme: BasemapTheme = 'light';

	$: isMunicipality = region?.layer === 'municipality';
	/** Stations (Ladeeinrichtungen) in the Gemeinde, from the register series; null if unknown */
	let municipalityStations: number | null = null;
	async function loadMunicipalityStations(): Promise<number | null> {
		if (region?.layer !== 'municipality' || !region.id) return null;
		try {
			const res = await fetch(
				`https://base.klimadashboard.org/get-charging-growth?group=year&region=${encodeURIComponent(region.id)}`
			);
			if (!res.ok) return null;
			const body = await res.json();
			return body.by_period?.at(-1)?.stations ?? 0;
		} catch {
			return null;
		}
	}

	/**
	 * Which locations belong to the region, by the district (Kreis AGS as a number) the endpoint
	 * assigned them: an aggregate region its member districts, a state its districts, a district
	 * its own. Germany (or no region): all, so null. A Gemeinde: all as well, since the locations
	 * only carry their Kreis; its outline marks the Gemeinde and the neighbours' stations stay visible.
	 */
	function regionFilter(members: string | null): ((district: number) => boolean) | null {
		if (!region || region.layer === 'country' || region.layer === 'municipality') return null;
		if (members) {
			const set = new Set(members.split(',').map((c) => parseInt(c.slice(0, 5), 10)));
			return (d) => set.has(d);
		}
		const c = String(region.code || '');
		if (region.layer === 'state' && /^\d{2}/.test(c)) {
			const state = parseInt(c.slice(0, 2), 10);
			return (d) => Math.floor(d / 1000) === state;
		}
		if (/^\d{5}/.test(c)) {
			const district = parseInt(c.slice(0, 5), 10);
			return (d) => d === district;
		}
		return null;
	}

	/** Stations (Ladeeinrichtungen) shown, for the legend */
	let shownStations: number | null = null;

	const feature = (p: number[], i: number) => ({
		type: 'Feature',
		geometry: { type: 'Point', coordinates: [p[i + 1], p[i + 2]] },
		properties: { id: p[i], points: p[i + 3], stations: p[i + 4], top: p[i + 5] }
	});
	const collection = (features: any[]): any => ({ type: 'FeatureCollection', features });

	/** The region's locations, as features of the clustered source */
	let regionFeatures: any[] = [];

	function features(d: Locations, keep: ((district: number) => boolean) | null): any {
		const out = [];
		const p = d.points;
		let stations = 0;
		for (let i = 0; i < p.length; i += d.stride) {
			if (keep && !keep(p[i + 6])) continue;
			stations += p[i + 4];
			out.push(feature(p, i));
		}
		shownStations = stations;
		regionFeatures = out;
		return collection(out);
	}

	// ---- "In meiner Nähe": all locations within NEARBY_RADIUS_M of the viewer ----

	interface Nearby {
		/** Locations and their charging points within the radius */
		locations: number;
		points: number;
		/** Locations within the radius with HPC charging points */
		hpcLocations: number;
		/** Closest location (anywhere, also beyond the radius): distance in metres and its charging points */
		nearest: { distance: number; points: number } | null;
	}
	let nearby: Nearby | null = null;
	let locating = false;
	/** Sources and layers exist (map "load" done) */
	let mapReady = false;
	let locateError: string | null = null;

	const EARTH_M = 6_371_008.8;
	const rad = (deg: number) => (deg * Math.PI) / 180;
	function distanceM(lon1: number, lat1: number, lon2: number, lat2: number) {
		const a =
			Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
		return 2 * EARTH_M * Math.asin(Math.sqrt(a));
	}
	/** 40 m, 850 m, 1,4 km, 23 km */
	const formatDistance = (m: number) =>
		m < 1000
			? `${formatNumber(Math.max(10, Math.round(m / 10) * 10))} m`
			: `${formatNumber(m / 1000, m < 10000 ? 1 : 0)} km`;

	/** A distance in metres as degrees of latitude and longitude at `lat` */
	function degrees(r: number, lat: number) {
		const dLat = (r / EARTH_M) * (180 / Math.PI);
		return { dLat, dLon: dLat / Math.cos(rad(lat)) };
	}
	/** Circle as a polygon (geodesic enough for 1 km) */
	function circle(lon: number, lat: number, r: number, steps = 96) {
		const { dLat, dLon } = degrees(r, lat);
		const ring = [];
		for (let k = 0; k <= steps; k++) {
			const t = (k / steps) * 2 * Math.PI;
			ring.push([lon + dLon * Math.cos(t), lat + dLat * Math.sin(t)]);
		}
		return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: {} };
	}

	/**
	 * Shows the radius around a position with its locations (also outside the region) and a line to
	 * the closest location
	 */
	function showNearby(all: Locations, lon: number, lat: number) {
		if (!map || !mapReady) return;
		const p = all.points;
		const { dLat, dLon } = degrees(NEARBY_RADIUS_M, lat);
		const inside: any[] = [];
		const ids = new Set<number>();
		let points = 0;
		let hpcLocations = 0;
		// Closest location over all of Germany: squared equirectangular distance is enough to compare
		const kx = Math.cos(rad(lat));
		let nearestI = -1;
		let nearestD2 = Infinity;
		for (let i = 0; i < p.length; i += all.stride) {
			const x = p[i + 1];
			const y = p[i + 2];
			const d2 = ((x - lon) * kx) ** 2 + (y - lat) ** 2;
			if (d2 < nearestD2) {
				nearestD2 = d2;
				nearestI = i;
			}
			if (Math.abs(x - lon) > dLon || Math.abs(y - lat) > dLat) continue;
			if (distanceM(lon, lat, x, y) > NEARBY_RADIUS_M) continue;
			inside.push(feature(p, i));
			ids.add(p[i]);
			points += p[i + 3];
			if (p[i + 5] === 2) hpcLocations += 1;
		}
		const locations = inside.length;
		const nearest =
			nearestI < 0
				? null
				: {
						lon: p[nearestI + 1],
						lat: p[nearestI + 2],
						distance: distanceM(lon, lat, p[nearestI + 1], p[nearestI + 2]),
						points: p[nearestI + 3]
					};
		// Beyond the radius the closest location still shows as a pin
		if (nearest && !ids.has(p[nearestI])) {
			inside.push(feature(p, nearestI));
			ids.add(p[nearestI]);
		}
		nearby = {
			locations,
			points,
			hpcLocations,
			nearest: nearest && { distance: nearest.distance, points: nearest.points }
		};

		const area: any[] = [circle(lon, lat, NEARBY_RADIUS_M)];
		// Dotted line to the closest location
		if (nearest)
			area.push({
				type: 'Feature',
				geometry: {
					type: 'LineString',
					coordinates: [
						[lon, lat],
						[nearest.lon, nearest.lat]
					]
				},
				properties: {}
			});
		area.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: {} });
		(map.getSource('nearby-area') as any)?.setData(collection(area));
		(map.getSource('nearby-stations') as any)?.setData(collection(inside));
		// Out of the region's bubbles, so these never cover the locations inside the circle
		(map.getSource('stations') as any)?.setData(collection(regionFeatures.filter((f) => !ids.has(f.properties.id))));
		dimOutside(true);
		// The circle, and the closest location if it lies beyond it
		const far = nearest && nearest.distance > NEARBY_RADIUS_M ? nearest : null;
		map.fitBounds(
			[
				[Math.min(lon - dLon, far?.lon ?? Infinity), Math.min(lat - dLat, far?.lat ?? Infinity)],
				[Math.max(lon + dLon, far?.lon ?? -Infinity), Math.max(lat + dLat, far?.lat ?? -Infinity)]
			],
			{ padding: { top: 48, bottom: 24, left: 24, right: 24 }, maxZoom: 16, duration: 900 }
		);
	}

	/** Closest locations a Gemeinde without its own station zooms out to */
	const SURROUNDING_LOCATIONS = 3;
	/**
	 * A Gemeinde without a station: widen the view from its centre to its closest locations,
	 * so the map shows where the next charging points are instead of an empty outline
	 */
	function showSurroundings(all: Locations) {
		if (!map) return;
		const [lon, lat] = center();
		const p = all.points;
		const kx = Math.cos(rad(lat));
		const closest: Array<{ d2: number; lon: number; lat: number }> = [];
		for (let i = 0; i < p.length; i += all.stride) {
			const d2 = ((p[i + 1] - lon) * kx) ** 2 + (p[i + 2] - lat) ** 2;
			if (closest.length < SURROUNDING_LOCATIONS || d2 < closest[closest.length - 1].d2) {
				closest.push({ d2, lon: p[i + 1], lat: p[i + 2] });
				closest.sort((a, b) => a.d2 - b.d2);
				if (closest.length > SURROUNDING_LOCATIONS) closest.pop();
			}
		}
		if (!closest.length) return;
		// Symmetric around the centre, so the Gemeinde stays in the middle
		const dLon = Math.max(...closest.map((c) => Math.abs(c.lon - lon)));
		const dLat = Math.max(...closest.map((c) => Math.abs(c.lat - lat)));
		map.fitBounds(
			[
				[lon - dLon, lat - dLat],
				[lon + dLon, lat + dLat]
			],
			{ padding: 40, maxZoom: ZOOM.municipality, duration: 0 }
		);
	}

	/** Everything outside the circle fades back while it is shown */
	function dimOutside(dim: boolean) {
		if (!map || !mapReady) return;
		const o = dim ? 0.35 : 1;
		map.setPaintProperty('stations', 'icon-opacity', o);
		map.setPaintProperty('station-count', 'text-opacity', o);
		map.setPaintProperty('clusters', 'circle-opacity', dim ? 0.35 : 0.9);
		map.setPaintProperty('cluster-halo', 'circle-opacity', dim ? 0.1 : 0.25);
		map.setPaintProperty('cluster-count', 'text-opacity', o);
	}

	function clearNearby() {
		nearby = null;
		locateError = null;
		if (!map || !mapReady) return;
		dimOutside(false);
		(map.getSource('nearby-area') as any)?.setData(collection([]));
		(map.getSource('nearby-stations') as any)?.setData(collection([]));
		(map.getSource('stations') as any)?.setData(collection(regionFeatures));
	}

	function locate() {
		locateError = null;
		if (!('geolocation' in navigator)) {
			locateError = 'Dein Browser kann den Standort nicht ermitteln.';
			return;
		}
		locating = true;
		// The position and all of Germany's locations (nearby ones may lie outside the region) in parallel
		const position = new Promise<GeolocationPosition>((resolve, reject) =>
			navigator.geolocation.getCurrentPosition(resolve, reject, {
				enableHighAccuracy: true,
				timeout: 10000,
				maximumAge: 60000
			})
		);
		Promise.all([position, loadAll()])
			.then(([pos, all]) => showNearby(all, pos.coords.longitude, pos.coords.latitude))
			.catch((err) => {
				locateError =
					err?.code === 1
						? 'Standortzugriff wurde nicht erlaubt.'
						: err?.code
							? 'Standort konnte nicht ermittelt werden.'
							: 'Ladepunkte konnten nicht geladen werden.';
			})
			.finally(() => (locating = false));
	}

	function center(): [number, number] {
		const c = region?.center;
		const lon = Array.isArray(c) ? parseFloat(c[0]) : NaN;
		const lat = Array.isArray(c) ? parseFloat(c[1]) : NaN;
		return Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] : [10.45, 51.16];
	}

	function initMap() {
		if (map || !mapContainer || !data) return;
		const zoom =
			(!region || region.layer === 'country' ? 5 : isAggregateRegion(region) ? 7 : (ZOOM[region.layer] ?? 8)) -
			(width < 500 ? 0.7 : 0);
		map = createChartMap(
			{
				container: mapContainer,
				// Basemap labels above the region outline, below bubbles and pins
				...basemapMapOptions((basemapTheme = themeOf()), { labels: 'top' }),
				center: center(),
				zoom
			},
			{ label: `Karte: Ladepunkte${region?.name ? ` in ${region.name}` : ''}`, osmAttribution: true }
		);

		map.on('load', () => {
			if (!map || !data) return;
			const dark = pageIsDark();
			const labelsId = basemapLabelsBeforeId(map);

			// Outline of the current region (members of an aggregate region), below the bubbles
			if (tileLayer && (code || members)) {
				map.addSource('regions', {
					type: 'vector',
					tiles: [`https://tiles.klimadashboard.org/data/${tileLayer}-${String(region.country || 'DE').toLowerCase()}/{z}/{x}/{y}.pbf`],
					minzoom: 4,
					maxzoom: 12
				});
				const filter: any = members ? ['in', ['get', 'AGS'], ['literal', members.split(',')]] : ['==', ['get', 'AGS'], code];
				map.addLayer(
					{
						id: 'region-fill',
						type: 'fill',
						source: 'regions',
						'source-layer': tileLayer,
						filter,
						paint: { 'fill-color': BUBBLE, 'fill-opacity': 0.06 }
					},
					labelsId
				);
				map.addLayer(
					{
						id: 'region-line',
						type: 'line',
						source: 'regions',
						'source-layer': tileLayer,
						filter,
						paint: { 'line-color': dark ? '#F4F4F5' : '#18181B', 'line-width': 1.2, 'line-opacity': 0.6 }
					},
					labelsId
				);
			}

			map.addSource('stations', {
				type: 'geojson',
				// Only the region's stations: no bubbles from neighbouring districts
				data: features(data, regionFilter(members)),
				cluster: true,
				// Wide enough apart that even the largest bubbles (radius 30 plus halo) hardly touch
				clusterRadius: 64,
				clusterMaxZoom: 14,
				clusterProperties: { points: ['+', ['get', 'points']] }
			});

			// "In meiner Nähe": the 1 km circle around the viewer, below bubbles and pins
			map.addSource('nearby-area', { type: 'geojson', data: collection([]) });
			map.addLayer({
				id: 'nearby-fill',
				type: 'fill',
				source: 'nearby-area',
				filter: ['==', ['geometry-type'], 'Polygon'],
				paint: { 'fill-color': NEARBY_COLOR, 'fill-opacity': 0.14 }
			});
			map.addLayer({
				id: 'nearby-line',
				type: 'line',
				source: 'nearby-area',
				filter: ['==', ['geometry-type'], 'Polygon'],
				paint: { 'line-color': NEARBY_COLOR, 'line-width': 2, 'line-opacity': 0.8 }
			});
			map.addLayer({
				id: 'nearby-nearest',
				type: 'line',
				source: 'nearby-area',
				filter: ['==', ['geometry-type'], 'LineString'],
				layout: { 'line-cap': 'round' },
				paint: { 'line-color': NEARBY_COLOR, 'line-width': 2, 'line-dasharray': [0.1, 2.2] }
			});
			map.addLayer({
				id: 'nearby-position',
				type: 'circle',
				source: 'nearby-area',
				filter: ['==', ['geometry-type'], 'Point'],
				paint: {
					'circle-color': NEARBY_COLOR,
					'circle-radius': 7,
					'circle-stroke-color': '#FFFFFF',
					'circle-stroke-width': 2.5
				}
			});

			// Bubbles: size grows with the charging points but levels off, so country-wide bubbles of tens of
			// thousands do not swallow each other; a soft halo like a ripple
			const radius: any = ['interpolate', ['linear'], ['log10', ['get', 'points']], 0, 9, 1, 12, 2, 16, 3, 21, 4, 26, 5, 30];
			map.addLayer({
				id: 'cluster-halo',
				type: 'circle',
				source: 'stations',
				filter: ['has', 'point_count'],
				paint: { 'circle-color': BUBBLE, 'circle-opacity': 0.25, 'circle-radius': ['+', radius, 4] }
			});
			map.addLayer({
				id: 'clusters',
				type: 'circle',
				source: 'stations',
				filter: ['has', 'point_count'],
				paint: {
					'circle-color': BUBBLE,
					'circle-opacity': 0.9,
					'circle-radius': radius,
					'circle-stroke-color': '#FFFFFF',
					'circle-stroke-width': 1,
					'circle-stroke-opacity': 0.6
				}
			});
			map.addLayer({
				id: 'cluster-count',
				type: 'symbol',
				source: 'stations',
				filter: ['has', 'point_count'],
				layout: {
					'text-field': [
						'case',
						['>=', ['get', 'points'], 10000],
						// rounded first: number-format alone keeps the decimals ("34,887 Tsd")
							['concat', ['number-format', ['round', ['/', ['get', 'points'], 1000]], { locale: 'de' }], ' Tsd'],
						['number-format', ['get', 'points'], { locale: 'de' }]
					],
					'text-font': ['Noto Sans Bold'],
					'text-size': ['interpolate', ['linear'], ['get', 'points'], 10, 11, 1000, 12, 10000, 13],
					'text-allow-overlap': true
				},
				paint: { 'text-color': '#FFFFFF', 'text-halo-color': 'rgba(0,0,0,0.25)', 'text-halo-width': 1 }
			});

			// Locations at their exact position as pins in the colour of their highest class (as in the
			// bar chart: NLP teal, SLP yellow, HPC red); from 3 charging points their number sits next to it
			for (const t of PIN_TYPES) map.addImage(t.image, pinImage(t.color), { pixelRatio: PIN_RATIO });
			map.addLayer({
				id: 'stations',
				type: 'symbol',
				source: 'stations',
				filter: ['!', ['has', 'point_count']],
				layout: {
					'icon-image': byClass([PIN_TYPES[0].image, PIN_TYPES[1].image, PIN_TYPES[2].image]),
					'icon-anchor': 'bottom',
					'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.55, 16, 0.85],
					'icon-allow-overlap': true,
					'icon-ignore-placement': true,
					// larger locations drawn on top
					'symbol-sort-key': ['-', 0, ['get', 'points']]
				}
			});
			map.addLayer({
				id: 'station-count',
				type: 'symbol',
				source: 'stations',
				filter: ['all', ['!', ['has', 'point_count']], ['>=', ['get', 'points'], 3]],
				minzoom: 13,
				layout: {
					'text-field': ['number-format', ['get', 'points'], { locale: 'de' }],
					'text-font': ['Noto Sans Bold'],
					'text-size': 11,
					'text-anchor': 'left',
					// right of the pin's head (the icon is anchored at its tip)
					'text-offset': [1.45, -2.2],
					'text-allow-overlap': true
				},
				paint: {
					// Yellow is too light for text: a dark amber for SLP keeps it readable
					'text-color': byClass([PIN_TYPES[0].color, '#8A6200', PIN_TYPES[2].color]),
					'text-halo-color': '#FFFFFF',
					'text-halo-width': 1.5
				}
			});

			// Locations inside the circle: pins with their number of charging points. Pins that would
			// overlap merge into small bubbles (split up on click or zoom); labels that collide are left out.
			map.addSource('nearby-stations', {
				type: 'geojson',
				data: collection([]),
				cluster: true,
				clusterRadius: 28,
				clusterMaxZoom: 17,
				clusterProperties: { points: ['+', ['get', 'points']] }
			});
			const nearbyRadius: any = ['interpolate', ['linear'], ['sqrt', ['get', 'points']], 1, 10, 5, 13, 15, 19];
			map.addLayer({
				id: 'nearby-clusters',
				type: 'circle',
				source: 'nearby-stations',
				filter: ['has', 'point_count'],
				paint: {
					'circle-color': BUBBLE,
					'circle-radius': nearbyRadius,
					'circle-stroke-color': '#FFFFFF',
					'circle-stroke-width': 1.5
				}
			});
			map.addLayer({
				id: 'nearby-cluster-count',
				type: 'symbol',
				source: 'nearby-stations',
				filter: ['has', 'point_count'],
				layout: {
					'text-field': ['number-format', ['get', 'points'], { locale: 'de' }],
					'text-font': ['Noto Sans Bold'],
					'text-size': 11,
					'text-allow-overlap': true
				},
				paint: { 'text-color': '#FFFFFF' }
			});
			map.addLayer({
				id: 'nearby-pins',
				type: 'symbol',
				source: 'nearby-stations',
				filter: ['!', ['has', 'point_count']],
				layout: {
					'icon-image': byClass([PIN_TYPES[0].image, PIN_TYPES[1].image, PIN_TYPES[2].image]),
					'icon-anchor': 'bottom',
					'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.55, 16, 0.8],
					'icon-allow-overlap': true,
					'icon-ignore-placement': true,
					'symbol-sort-key': ['-', 0, ['get', 'points']]
				}
			});
			map.addLayer({
				id: 'nearby-count',
				type: 'symbol',
				source: 'nearby-stations',
				filter: ['all', ['!', ['has', 'point_count']], ['>=', ['get', 'points'], 2]],
				layout: {
					'text-field': ['number-format', ['get', 'points'], { locale: 'de' }],
					'text-font': ['Noto Sans Bold'],
					'text-size': 11,
					'text-anchor': 'left',
					'text-offset': [1.3, -2],
					'text-allow-overlap': false,
					'symbol-sort-key': ['-', 0, ['get', 'points']]
				},
				paint: {
					'text-color': byClass([PIN_TYPES[0].color, '#8A6200', PIN_TYPES[2].color]),
					'text-halo-color': '#FFFFFF',
					'text-halo-width': 1.5
				}
			});

			for (const [layerId, sourceId] of [
				['clusters', 'stations'],
				['nearby-clusters', 'nearby-stations']
			] as const) {
				map.on('click', layerId, async (e: any) => {
					const f = e.features?.[0];
					if (!f || !map) return;
					const src = map.getSource(sourceId) as any;
					const zoomTo = await src.getClusterExpansionZoom(f.properties.cluster_id);
					map.easeTo({ center: f.geometry.coordinates, zoom: zoomTo });
				});
				map.on('mousemove', layerId, (e: any) => {
					const f = e.features?.[0];
					if (!f || !map) return;
					map.getCanvas().style.cursor = 'pointer';
					tip = { x: e.point.x, y: e.point.y, kind: 'cluster', points: f.properties.points, stations: f.properties.point_count };
				});
			}
			const stationTip = (e: any) => {
				const f = e.features?.[0];
				if (!f || !map) return;
				map.getCanvas().style.cursor = 'pointer';
				const id = Number(f.properties.id);
				if (tip?.kind === 'station' && tip.id === id) {
					tip = { ...tip, x: e.point.x, y: e.point.y };
					return;
				}
				tip = { x: e.point.x, y: e.point.y, kind: 'station', id, station: null };
				fetch(`${LOCATIONS_ENDPOINT}?id=${id}`)
					.then((r) => (r.ok ? r.json() : null))
					.then((s) => {
						if (tip?.kind === 'station' && tip.id === id) tip = { ...tip, station: s };
					})
					// No details: close the tooltip instead of leaving "Lade Details…"
					.catch(() => {
						if (tip?.kind === 'station' && tip.id === id) tip = null;
					});
			};
			map.on('mousemove', 'stations', stationTip);
			map.on('mousemove', 'nearby-pins', stationTip);
			// Each layer only closes its own tooltip: leaving a bubble may fire after entering a station
			for (const [id, kind] of [
				['clusters', 'cluster'],
				['nearby-clusters', 'cluster'],
				['stations', 'station'],
				['nearby-pins', 'station']
			] as const)
				map.on('mouseleave', id, () => {
					if (map) map.getCanvas().style.cursor = '';
					if (tip?.kind === kind) tip = null;
				});

			mapReady = true;
			if (isMunicipality && municipalityStations === 0)
				loadAll()
					.then(showSurroundings)
					.catch((e) => console.error('[ChargingMap] surroundings', e));
		});

		stopThemeWatch = onThemeChange((dark) => {
			if (map && themeOf() !== basemapTheme) {
				basemapTheme = themeOf();
				setBasemap(map, basemapTheme).catch((e) => console.error('Basemap:', e));
			}
			if (map?.getLayer('region-line')) map.setPaintProperty('region-line', 'line-color', dark ? '#F4F4F5' : '#18181B');
		});
	}

	$: if (data && mapContainer && !map) tick().then(initMap);
	$: if (width && map) map.resize();

	onDestroy(() => {
		stopThemeWatch?.();
		map?.remove();
	});

	$: mapHeight = width < 500 ? 340 : height;
</script>

<div class="w-full" bind:clientWidth={width}>
	{#if loading}
		<div class="animate-pulse rounded bg-gray-100 dark:bg-gray-800" style="height: {mapHeight}px"></div>
	{:else if error}
		<div class="flex items-center justify-center text-red-500" style="height: {mapHeight}px">{error}</div>
	{:else}
		<!-- "In meiner Nähe": same pill as the region selector -->
		<div class="mb-2">
			<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
				<div
					class="inline-flex max-w-full items-center rounded-full border t-small shadow-xs transition-colors {nearby
						? 'border-blue-600 bg-blue-50 text-gray-900 dark:border-blue-400 dark:bg-blue-950/50 dark:text-gray-100'
						: 'border-gray-300 bg-white text-gray-900 hover:border-gray-400 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 dark:hover:border-gray-500'}"
				>
					<button
						type="button"
						class="inline-flex min-w-0 cursor-pointer items-center gap-2 rounded-full py-1.5 pl-3 {nearby
							? 'pr-1'
							: 'pr-3.5'} focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-wait"
						on:click={locate}
						disabled={locating || !mapReady}
						title={nearby ? 'Standort neu ermitteln' : 'Ladepunkte im Umkreis von 1 km um meinen Standort anzeigen'}
					>
						<span class={nearby ? 'text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400'} aria-hidden="true">
							{#if locating}
								<IconLoader2 size={16} class="animate-spin" />
							{:else}
								<IconCurrentLocation size={16} />
							{/if}
						</span>
						{#if locating}
							<span class="font-semibold">Standort wird ermittelt …</span>
						{:else if nearby}
							<span class="shrink-0 font-semibold">
								{nearby.points ? `${formatNumber(nearby.points)} Ladepunkte` : 'Keine Ladepunkte'}
							</span>
							<span class="truncate t-meta">
								{nearby.locations ? `an ${formatNumber(nearby.locations)} Standorten ` : ''}im Umkreis von 1 km
							</span>
						{:else}
							<span class="truncate font-semibold">Ladepunkte in meiner Nähe</span>
							<span class="hidden t-meta sm:inline">Umkreis 1 km</span>
						{/if}
					</button>
					{#if nearby}
						<button
							type="button"
							class="mr-1 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-gray-600 hover:bg-blue-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-300 dark:hover:bg-blue-900 dark:hover:text-white"
							on:click={clearNearby}
							aria-label="Umkreis ausblenden"
							title="Umkreis ausblenden"
						>
							<IconX size={15} />
						</button>
					{/if}
				</div>
				<!-- Before locating the privacy note sits right of the pill, afterwards it closes the details -->
				{#if !nearby}
					<span class="inline-flex shrink-0 items-center gap-1.5 t-meta whitespace-nowrap">
						<IconShieldCheckFilled size={15} class="shrink-0 text-green-600 dark:text-green-500" aria-hidden="true" />
						Deine Koordinaten werden nicht gespeichert.
					</span>
				{/if}
			</div>

			<!-- Details, one per line; their icons line up under the pill's location icon. Always in the
			     DOM so screen readers announce what appears in it. -->
			<ul
				class="space-y-0.5 pl-[13px] t-meta {nearby || locateError ? 'mt-1' : ''}"
				aria-live="polite"
			>
				{#if nearby?.nearest}
					{@const n = nearby.nearest}
					<li class="flex items-center gap-2">
						<span class="flex w-4 shrink-0 justify-center" aria-hidden="true">
							<svg width="16" height="4">
								<line x1="2" y1="2" x2="15" y2="2" stroke={NEARBY_COLOR} stroke-width="2" stroke-linecap="round" stroke-dasharray="0.1 4" />
							</svg>
						</span>
						<span>
							Nächster Ladepunkt
							<strong class="font-semibold text-gray-900 dark:text-white">{formatDistance(n.distance)}</strong>
							Luftlinie entfernt ({formatNumber(n.points)}
							{n.points === 1 ? 'Ladepunkt' : 'Ladepunkte'})
						</span>
					</li>
				{/if}
				{#if nearby?.hpcLocations}
					<li class="flex items-center gap-2">
						<span class="flex w-4 shrink-0 justify-center" aria-hidden="true">
							<svg width="12" height="14" viewBox="0 0 {PIN.width} {PIN.height}">
								<path d={PIN.drop} fill={PIN_TYPES[2].color} />
							</svg>
						</span>
						<span>
							{formatNumber(nearby.hpcLocations)}
							{nearby.hpcLocations === 1 ? 'Standort' : 'Standorte'} mit HPC-Ladepunkten im Umkreis
						</span>
					</li>
				{/if}
				{#if locateError}
					<li class="flex items-center gap-2 text-red-600 dark:text-red-400">
						<span class="w-4 shrink-0"></span>{locateError}
					</li>
				{/if}
				{#if nearby}
					<li class="flex items-center gap-2">
						<span class="flex w-4 shrink-0 justify-center" aria-hidden="true">
							<IconShieldCheckFilled size={15} class="text-green-600 dark:text-green-500" />
						</span>
						Deine Koordinaten werden nicht gespeichert.
					</li>
				{/if}
			</ul>
		</div>

		<div class="relative overflow-hidden rounded bg-gray-50 dark:bg-gray-900" style="height: {mapHeight}px">
			<div
				bind:this={mapContainer}
				class="h-full w-full"
				role="img"
				aria-label="Karte der {formatNumber((isMunicipality ? municipalityStations : shownStations) ?? data?.count ?? 0)} öffentlichen Ladeeinrichtungen {regionPhrases(region?.name ? region : 'Deutschland').inRegion}, zu Bubbles mit der Zahl ihrer Ladepunkte zusammengefasst"
			></div>

			{#if tip}
				<div
					class="kd-tooltip pointer-events-none absolute z-10 min-w-[11rem] max-w-[16rem] rounded border border-gray-200 bg-white px-3 py-2 t-small shadow-lg dark:border-gray-700 dark:bg-gray-800"
					style="left: {Math.min(tip.x + 12, width - 270)}px; top: {Math.max(tip.y - 12, 0)}px"
				>
					{#if tip.kind === 'cluster'}
						<div class="font-semibold">{formatNumber(tip.points)} Ladepunkte</div>
						<div class="t-meta">
							an {formatNumber(tip.stations)} Standorten | Klicken zum Vergrößern
						</div>
					{:else if !tip.station}
						<div class="t-meta">Lade Details…</div>
					{:else}
						{@const s = tip.station}
						{@const many = s.stations > 1}
						<div class="font-semibold">
							{s.operators.slice(0, 2).join(', ')}{s.operators.length > 2 ? ` und ${s.operators.length - 2} weitere` : ''}
						</div>
						<div class="t-meta">{s.street}, {s.zip} {s.city}</div>
						<dl class="mt-1 grid grid-cols-[auto_1fr] gap-x-2 t-meta text-current">
							<dt>Ladepunkte</dt>
							<dd>{formatNumber(s.points)}</dd>
							<!-- By class, only the ones present; a single class as its type -->
							{#each CHARGING_CLASSES as cls, k}
								{#if s.classes[k] && s.classes[k] < s.points}
									<dt class="pl-2">davon {cls.short}</dt>
									<dd>{formatNumber(s.classes[k])}</dd>
								{:else if s.classes[k]}
									<dt class="pl-2">Typ</dt>
									<dd>{cls.short}</dd>
								{/if}
							{/each}
							{#if many}<dt>Ladeeinrichtungen</dt><dd>{formatNumber(s.stations)}</dd>{/if}
							<dt>Leistung</dt>
							<dd>{many ? `${formatNumber(s.kw)} kW gesamt, bis ${formatNumber(s.maxKw)} kW` : `${formatNumber(s.kw)} kW`}</dd>
							{#if !many && s.since}<dt>In Betrieb seit</dt><dd>{s.since}</dd>{/if}
						</dl>
					{/if}
				</div>
			{/if}
		</div>

		<!-- Legend: bubbles carry their number as text; the pins match the map icons (colour plus label) -->
		<div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 t-small">
			<span class="inline-flex items-center gap-1.5">
				<span class="inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-semibold text-white" style="background: {BUBBLE}">12</span>
				Ladepunkte in der Umgebung
			</span>
			{#each PIN_TYPES as item}
				<span class="inline-flex items-center gap-1">
					<svg width="17" height="20" viewBox="0 0 {PIN.width} {PIN.height}" aria-hidden="true" class="shrink-0 drop-shadow">
						<path d={PIN.drop} fill="#FFFFFF" />
						<circle cx={PIN.disc.cx} cy={PIN.disc.cy} r={PIN.disc.r} fill={item.color} fill-opacity="0.2" />
						<path
							d={PIN.bolt}
							transform="translate({PIN.boltTransform.x} {PIN.boltTransform.y}) scale({PIN.boltTransform.scale})"
							fill="none"
							stroke={item.color}
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>
					{item.label}
				</span>
			{/each}
			<!-- Count of the region's stations: only once the map has filtered them -->
			{#if isMunicipality}
				<!-- The map shows all locations around a Gemeinde: the count is its own, from the register series -->
				{#if municipalityStations !== null}
					<span class="t-meta">
						{municipalityStations === 0
							? `Keine Ladeeinrichtung in Betrieb ${regionPhrases(region).inRegion}, die Karte zeigt die nächstgelegenen`
							: `${formatNumber(municipalityStations)} ${municipalityStations === 1 ? 'Ladeeinrichtung' : 'Ladeeinrichtungen'} in Betrieb ${regionPhrases(region).inRegion}`}{data?.updateDate
							? `, Stand ${formatDate(data.updateDate)}`
							: ''}
					</span>
				{/if}
			{:else if shownStations !== null}
				<span class="t-meta">
					{formatNumber(shownStations)} Ladeeinrichtungen in Betrieb{region?.name && region.layer !== 'country'
						? ` ${regionPhrases(region).inRegion}`
						: ''}{data?.updateDate ? `, Stand ${formatDate(data.updateDate)}` : ''}
				</span>
			{/if}
		</div>
	{/if}
</div>

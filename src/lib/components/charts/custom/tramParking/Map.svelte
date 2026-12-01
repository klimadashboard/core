<script>
	import { onMount, onDestroy, createEventDispatcher } from 'svelte';
	import * as maplibregl from '$lib/utils/maplibre';
	import { browser } from '$app/environment';
	import { basemapMapOptions, setBasemap } from '$lib/utils/basemap';

	export let incidents = [];
	export let selectedDistrict = null;
	export let selectedHotspot = null;
	export let tramLines = null;
	export let tramStops = null;
	export let busLines = null;
	export let busStops = null;
	export let nightbusLines = null;
	export let nightbusStops = null;
	export let districts = null;
	// Single-line filter: route of the selected line (FeatureCollection) and the ids
	// of incidents shown because they lie on that route but WL named another line.
	export let highlightRoute = null;
	export let highlightLine = '';
	export let sharedIds = new Set();

	const dispatch = createEventDispatcher();

	let mapContainer;
	let map;
	let mapLoaded = false;
	let hoveredDistrict = null;
	let tooltip = { show: false, x: 0, y: 0, type: '', data: {} };
	// legend open on desktop, collapsed on phones (set in onMount)
	let legendOpen = true;
	onMount(() => {
		legendOpen = window.matchMedia('(min-width: 640px)').matches;
	});

	function formatTooltipDate(dateStr) {
		if (!dateStr) return null;
		// dateStr is YYYY-MM-DD
		const [y, m, d] = dateStr.split('-');
		return `${d}.${m}.${y}`;
	}
	let clickedIncident = false;

	const VIENNA_CENTER = [16.37, 48.21];
	const VIENNA_ZOOM = 11;

	const STOP_COLOR_LIGHT = 'rgba(120,120,120,0.6)';
	const STOP_COLOR_DARK = 'rgba(180,180,180,0.7)';

	// --- Density-colored line helpers ---
	const SEGMENT_LEN = 50;
	const DENSITY_RADIUS = 50;
	const GRID_CELL = 0.001;

	function haversineD(a, b) {
		const R = 6371000;
		const toRad = (d) => (d * Math.PI) / 180;
		const dLat = toRad(b[1] - a[1]);
		const dLon = toRad(b[0] - a[0]);
		const lat1 = toRad(a[1]);
		const lat2 = toRad(b[1]);
		const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
		return 2 * R * Math.asin(Math.sqrt(s));
	}

	function segmentLineCoords(coords, maxLen) {
		if (coords.length < 2) return [];
		const segments = [];
		let seg = [coords[0]];
		let segLen = 0;
		for (let i = 1; i < coords.length; i++) {
			const d = haversineD(coords[i - 1], coords[i]);
			segLen += d;
			seg.push(coords[i]);
			if (segLen >= maxLen && i < coords.length - 1) {
				segments.push(seg);
				seg = [coords[i]];
				segLen = 0;
			}
		}
		if (seg.length >= 2) segments.push(seg);
		else if (segments.length > 0 && seg.length === 1) {
			segments[segments.length - 1].push(seg[0]);
		}
		return segments;
	}

	function buildSpatialGrid(incs) {
		const grid = new Map();
		for (const inc of incs) {
			if (inc.lat == null || inc.lon == null) continue;
			const key = `${Math.floor(inc.lon / GRID_CELL)},${Math.floor(inc.lat / GRID_CELL)}`;
			if (!grid.has(key)) grid.set(key, []);
			grid.get(key).push(inc);
		}
		return grid;
	}

	function countNearbyIncidents(grid, lon, lat, radius) {
		const cx = Math.floor(lon / GRID_CELL);
		const cy = Math.floor(lat / GRID_CELL);
		let count = 0;
		for (let dx = -1; dx <= 1; dx++) {
			for (let dy = -1; dy <= 1; dy++) {
				const cell = grid.get(`${cx + dx},${cy + dy}`);
				if (!cell) continue;
				for (const inc of cell) {
					if (haversineD([lon, lat], [inc.lon, inc.lat]) <= radius) count++;
				}
			}
		}
		return count;
	}

	function buildDensityGeoJSON(lineGeoJSON, grid) {
		if (!lineGeoJSON?.features) return null;
		const features = [];
		for (const feat of lineGeoJSON.features) {
			const geom = feat.geometry;
			const lineArrays = geom.type === 'MultiLineString' ? geom.coordinates : [geom.coordinates];
			for (const coords of lineArrays) {
				const segments = segmentLineCoords(coords, SEGMENT_LEN);
				for (const segCoords of segments) {
					const midIdx = Math.floor(segCoords.length / 2);
					const mid = segCoords[midIdx];
					const density = countNearbyIncidents(grid, mid[0], mid[1], DENSITY_RADIUS);
					features.push({
						type: 'Feature',
						geometry: { type: 'LineString', coordinates: segCoords },
						properties: { density }
					});
				}
			}
		}
		return features;
	}

	function createDiamondImage(map) {
		const size = 16;
		const canvas = document.createElement('canvas');
		canvas.width = size;
		canvas.height = size;
		const ctx = canvas.getContext('2d');
		ctx.beginPath();
		ctx.moveTo(size / 2, 0);
		ctx.lineTo(size, size / 2);
		ctx.lineTo(size / 2, size);
		ctx.lineTo(0, size / 2);
		ctx.closePath();
		ctx.fillStyle = 'white';
		ctx.fill();
		const data = ctx.getImageData(0, 0, size, size);
		map.addImage('diamond', data, { sdf: true });
	}

	onMount(() => {
		if (!browser) return;
		createMap();
		return () => {
			if (map) map.remove();
		};
	});

	function isDark() {
		return document.body.classList.contains('dark');
	}

	/** @returns {'dark' | 'light'} */
	function basemapTheme() {
		return isDark() ? 'dark' : 'light';
	}

	function createMap() {
		map = new maplibregl.Map({
			container: mapContainer,
			// Keep the WebGL drawing buffer readable so the PNG/JPEG card export
			// (snapdom -> canvas.toDataURL in Card.svelte) captures the map, not a blank image.
			canvasContextAttributes: { preserveDrawingBuffer: true },
			interactive: true,
			// Faded basemap with its labels below the data layers – context without obscuring lines
			...basemapMapOptions(basemapTheme(), { opacity: 0.55 }),
			center: VIENNA_CENTER,
			zoom: VIENNA_ZOOM,
			minZoom: 10,
			maxZoom: 18
		});

		map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-left');

		map.on('load', () => {
			mapLoaded = true;
			createDiamondImage(map);
			addLayers();
		});

		let theme = basemapTheme();
		const observer = new MutationObserver(() => {
			if (!map || basemapTheme() === theme) return;
			theme = basemapTheme();
			if (map.getLayer('line-highlight-casing')) {
				map.setPaintProperty('line-highlight-casing', 'line-color', isDark() ? '#e5e7eb' : '#1f2937');
			}
			setBasemap(map, theme).catch((e) => console.error('Basemap:', e));
		});
		observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
	}

	function addLayers() {
		if (!map || !mapLoaded) return;

		// Districts layer
		if (districts) {
			if (map.getSource('districts')) return;

			map.addSource('districts', { type: 'geojson', data: districts });

			map.addLayer({
				id: 'districts-fill',
				type: 'fill',
				source: 'districts',
				paint: {
					'fill-color': [
						'case',
						['==', ['get', 'number'], selectedDistrict || -1],
						isDark() ? 'rgba(59,130,246,0.2)' : 'rgba(59,130,246,0.12)',
						'transparent'
					],
					'fill-opacity': 0.8
				}
			});

			map.addLayer({
				id: 'districts-outline',
				type: 'line',
				source: 'districts',
				paint: {
					'line-color': isDark() ? 'rgba(96,165,250,0.5)' : 'rgba(37,99,235,0.4)',
					'line-width': ['case', ['==', ['get', 'number'], selectedDistrict || -1], 2.5, 1],
					'line-dasharray': [4, 3]
				}
			});

			map.addLayer({
				id: 'districts-hover',
				type: 'line',
				source: 'districts',
				paint: {
					'line-color': '#3b82f6',
					'line-width': 2.5
				},
				filter: ['==', ['get', 'number'], -1]
			});

			map.on('click', 'districts-fill', (e) => {
				if (clickedIncident) return;
				if (!e.features?.length) return;
				const num = e.features[0].properties.number;
				dispatch('selectDistrict', num === selectedDistrict ? null : num);
			});

			map.on('mousemove', 'districts-fill', (e) => {
				if (!e.features?.length) return;
				const num = e.features[0].properties.number;
				if (hoveredDistrict !== num) {
					hoveredDistrict = num;
					map.setFilter('districts-hover', ['==', ['get', 'number'], num]);
					map.getCanvas().style.cursor = 'pointer';
				}
				tooltip = {
					show: true,
					x: e.point.x,
					y: e.point.y,
					type: 'district',
					data: { label: e.features[0].properties.label }
				};
			});

			map.on('mouseleave', 'districts-fill', () => {
				hoveredDistrict = null;
				map.setFilter('districts-hover', ['==', ['get', 'number'], -1]);
				map.getCanvas().style.cursor = '';
				tooltip = { ...tooltip, show: false };
			});
		}

		// Incident points (topmost data layer)
		updateIncidentsLayer();

		// Transit layers (below incident points)
		updateTransitLayers();
	}

	/** Density-driven line paint — opaque colors, no alpha stacking issues */
	const DENSITY_LINE_PAINT = {
		'line-color': [
			'interpolate',
			['linear'],
			['get', 'density'],
			0,
			'#c0c4cc',
			1,
			'#fb923c',
			3,
			'#f97316',
			6,
			'#ea580c',
			10,
			'#dc2626',
			20,
			'#b91c1c',
			35,
			'#7f1d1d'
		],
		'line-width': ['interpolate', ['linear'], ['get', 'density'], 0, 1.5, 3, 2.5, 10, 3.5, 25, 4.5],
		'line-opacity': ['interpolate', ['linear'], ['get', 'density'], 0, 0.7, 1, 1]
	};

	/** Add or remove a stop layer */
	function setStopLayer(stopId, stopData) {
		if (!map || !mapLoaded) return;
		if (stopData) {
			if (!map.getSource(stopId)) {
				map.addSource(stopId, { type: 'geojson', data: stopData });
				map.addLayer(
					{
						id: stopId,
						type: 'symbol',
						source: stopId,
						minzoom: 14,
						layout: {
							'icon-image': 'diamond',
							'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.35, 17, 0.8],
							'icon-allow-overlap': true
						},
						paint: {
							'icon-color': isDark() ? STOP_COLOR_DARK : STOP_COLOR_LIGHT,
							'icon-opacity': 0.7
						}
					},
					'incidents-points'
				);

				map.on('mousemove', stopId, (e) => {
					if (!e.features?.length) return;
					const p = e.features[0].properties;
					tooltip = {
						show: true,
						x: e.point.x,
						y: e.point.y,
						type: 'stop',
						data: { name: p.name || null, lines: p.lines || null }
					};
				});
				map.on('mouseleave', stopId, () => {
					tooltip = { ...tooltip, show: false };
				});
			}
		} else {
			if (map.getLayer(stopId)) map.removeLayer(stopId);
			if (map.getSource(stopId)) map.removeSource(stopId);
		}
	}

	function updateTransitLayers() {
		if (!map || !mapLoaded) return;
		// Ensure incidents layer exists so we can insert before it
		if (!map.getLayer('incidents-points')) {
			updateIncidentsLayer();
		}

		// Build spatial grid once for all line types
		const grid = buildSpatialGrid(incidents);

		// Merge all active line types into one set of density features
		const allFeatures = [];
		for (const lineData of [tramLines, busLines, nightbusLines]) {
			if (!lineData) continue;
			const features = buildDensityGeoJSON(lineData, grid);
			if (features) allFeatures.push(...features);
		}

		// Sort ascending: gray segments first (bottom), colored on top
		allFeatures.sort((a, b) => a.properties.density - b.properties.density);

		const merged = { type: 'FeatureCollection', features: allFeatures };

		if (map.getSource('transit-lines')) {
			map.getSource('transit-lines').setData(merged);
		} else if (allFeatures.length > 0) {
			map.addSource('transit-lines', { type: 'geojson', data: merged });
			map.addLayer(
				{
					id: 'transit-lines',
					type: 'line',
					source: 'transit-lines',
					layout: { 'line-cap': 'round', 'line-join': 'round' },
					paint: DENSITY_LINE_PAINT
				},
				'incidents-points'
			);
		}

		// Stops: separate layers per type
		setStopLayer('tram-stops', tramStops);
		setStopLayer('bus-stops', busStops);
		setStopLayer('nightbus-stops', nightbusStops);

		updateHighlightLayer();
	}

	const EMPTY_FC = { type: 'FeatureCollection', features: [] };

	/** Selected line: casing along the whole route + density colouring of just that
	 *  route on top; the rest of the network is dimmed. */
	function updateHighlightLayer() {
		if (!map || !mapLoaded || !map.getLayer('incidents-points')) return;
		const active = !!highlightRoute;
		const route = active ? highlightRoute : EMPTY_FC;
		const density = active
			? { type: 'FeatureCollection', features: buildDensityGeoJSON(route, buildSpatialGrid(incidents)) || [] }
			: EMPTY_FC;

		if (map.getSource('line-highlight')) {
			map.getSource('line-highlight').setData(route);
			map.getSource('line-highlight-density').setData(density);
		} else {
			map.addSource('line-highlight', { type: 'geojson', data: route });
			map.addSource('line-highlight-density', { type: 'geojson', data: density });
			map.addLayer(
				{
					id: 'line-highlight-casing',
					type: 'line',
					source: 'line-highlight',
					layout: { 'line-cap': 'round', 'line-join': 'round' },
					paint: {
						'line-color': isDark() ? '#e5e7eb' : '#1f2937',
						'line-width': ['interpolate', ['linear'], ['zoom'], 11, 5, 15, 9],
						'line-opacity': 0.35
					}
				},
				'incidents-points'
			);
			map.addLayer(
				{
					id: 'line-highlight-density',
					type: 'line',
					source: 'line-highlight-density',
					layout: { 'line-cap': 'round', 'line-join': 'round' },
					paint: {
						...DENSITY_LINE_PAINT,
						'line-width': ['interpolate', ['linear'], ['get', 'density'], 0, 2.5, 3, 3.5, 10, 4.5, 25, 5.5],
						'line-opacity': 1
					}
				},
				'incidents-points'
			);

			map.on('mousemove', 'line-highlight-casing', (e) => {
				if (!e.features?.length || !highlightLine) return;
				// an incident point under the cursor keeps its own tooltip
				if (map.queryRenderedFeatures(e.point, { layers: ['incidents-points'] }).length) return;
				const p = e.features[0].properties || {};
				const sectionLines = String(p.lines || p.name || '')
					.split(',')
					.map((l) => l.trim())
					.filter(Boolean);
				tooltip = {
					show: true,
					x: e.point.x,
					y: e.point.y,
					type: 'route',
					data: { line: highlightLine, section: sectionLines.length > 1 ? sectionLines.join(', ') : null }
				};
			});
			map.on('mouseleave', 'line-highlight-casing', () => {
				if (tooltip.type === 'route') tooltip = { ...tooltip, show: false };
			});
		}
		// keep the highlight above the (re-added) network layer
		map.moveLayer('line-highlight-casing', 'incidents-points');
		map.moveLayer('line-highlight-density', 'incidents-points');

		if (map.getLayer('transit-lines')) {
			map.setPaintProperty(
				'transit-lines',
				'line-opacity',
				active ? 0.2 : DENSITY_LINE_PAINT['line-opacity']
			);
		}
	}

	export function fitToGeoJSON(fc) {
		if (!map || !fc?.features?.length) return;
		let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
		for (const f of fc.features) {
			const g = f.geometry;
			const parts = g.type === 'MultiLineString' ? g.coordinates : [g.coordinates];
			for (const coords of parts) {
				for (const [lon, lat] of coords) {
					if (lon < minLon) minLon = lon;
					if (lon > maxLon) maxLon = lon;
					if (lat < minLat) minLat = lat;
					if (lat > maxLat) maxLat = lat;
				}
			}
		}
		map.fitBounds(
			[
				[minLon, minLat],
				[maxLon, maxLat]
			],
			{ padding: 40, duration: 800, maxZoom: 15 }
		);
	}

	function incidentsToGeoJSON(incs) {
		const geocoded = incs.filter((i) => i.lat != null && i.lon != null);

		const coordIndices = new Map();
		const coordCounts = new Map();
		for (const i of geocoded) {
			const key = `${i.lon},${i.lat}`;
			coordCounts.set(key, (coordCounts.get(key) || 0) + 1);
		}

		return {
			type: 'FeatureCollection',
			features: geocoded.map((i) => {
				const key = `${i.lon},${i.lat}`;
				const count = coordCounts.get(key);
				let coords = [i.lon, i.lat];
				if (count > 1) {
					const idx = coordIndices.get(key) || 0;
					coordIndices.set(key, idx + 1);
					const angle = (idx / count) * 2 * Math.PI;
					const dist = 0.00004;
					coords = [i.lon + Math.cos(angle) * dist, i.lat + Math.sin(angle) * dist];
				}
				return {
					type: 'Feature',
					geometry: { type: 'Point', coordinates: coords },
					properties: {
						id: i.id,
						address: i.address || '',
						lines: i.lines || '',
						date: i.date_start?.slice(0, 10) || '',
						district: i.district,
						shared: sharedIds.has(i.id)
					}
				};
			})
		};
	}

	function updateIncidentsLayer() {
		if (!map || !mapLoaded) return;

		const geojson = incidentsToGeoJSON(incidents);

		if (map.getSource('incidents')) {
			map.getSource('incidents').setData(geojson);
		} else {
			map.addSource('incidents', { type: 'geojson', data: geojson });

			map.addLayer({
				id: 'incidents-points',
				type: 'circle',
				source: 'incidents',
				minzoom: 12,
				paint: {
					'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 2, 14, 4, 17, 7],
					// incidents of other lines on the selected line's route: hollow ring
					'circle-color': '#e11d48',
					// zoom interpolation must be the outermost expression in MapLibre
					'circle-stroke-width': [
						'interpolate',
						['linear'],
						['zoom'],
						12,
						['case', ['get', 'shared'], 1, 0.5],
						15,
						['case', ['get', 'shared'], 2, 1]
					],
					'circle-stroke-color': ['case', ['get', 'shared'], '#e11d48', 'white'],
					// shared-route incidents: no fill at all, so the ring reads as hollow on
					// light and dark basemaps alike (a white fill looked solid in dark mode)
					'circle-opacity': [
						'interpolate',
						['linear'],
						['zoom'],
						12,
						['case', ['get', 'shared'], 0, 0.4],
						14,
						['case', ['get', 'shared'], 0, 0.7],
						16,
						['case', ['get', 'shared'], 0, 0.9]
					]
				}
			});

			map.on('click', 'incidents-points', (e) => {
				if (!e.features?.length) return;
				clickedIncident = true;
				setTimeout(() => (clickedIncident = false), 100);
				const id = e.features[0].properties.id;
				const inc = incidents.find((i) => i.id === id);
				if (inc) {
					dispatch('selectIncident', inc);
					const coords = e.features[0].geometry.coordinates;
					map.flyTo({
						center: coords,
						zoom: Math.max(map.getZoom(), 15),
						duration: 600
					});
				}
			});

			map.on('mouseenter', 'incidents-points', () => {
				map.getCanvas().style.cursor = 'pointer';
			});
			map.on('mouseleave', 'incidents-points', () => {
				map.getCanvas().style.cursor = '';
			});

			map.on('mousemove', 'incidents-points', (e) => {
				if (!e.features?.length) return;
				const p = e.features[0].properties;
				tooltip = {
					show: true,
					x: e.point.x,
					y: e.point.y,
					type: 'incident',
					data: {
						address: p.address || null,
						lines: p.lines || null,
						date: p.date || null,
						shared: p.shared === true || p.shared === 'true'
					}
				};
			});
			map.on('mouseleave', 'incidents-points', () => {
				tooltip = { ...tooltip, show: false };
			});
		}
	}

	function updateDistrictHighlight() {
		if (!map || !mapLoaded || !map.getLayer('districts-fill')) return;
		map.setPaintProperty('districts-fill', 'fill-color', [
			'case',
			['==', ['get', 'number'], selectedDistrict || -1],
			isDark() ? 'rgba(59,130,246,0.2)' : 'rgba(59,130,246,0.12)',
			'transparent'
		]);
		map.setPaintProperty('districts-outline', 'line-width', [
			'case',
			['==', ['get', 'number'], selectedDistrict || -1],
			2.5,
			1
		]);
	}

	// Reactivity
	$: if (mapLoaded && incidents) updateIncidentsLayer();
	$: if (mapLoaded) updateDistrictHighlight(selectedDistrict);
	$: if (mapLoaded)
		updateTransitLayers(
			tramLines,
			tramStops,
			busLines,
			busStops,
			nightbusLines,
			nightbusStops,
			incidents,
			highlightRoute
		);
	// sharedIds changes the point styling without changing the incident list length
	$: if (mapLoaded && sharedIds) updateIncidentsLayer();

	// Fly to hotspot when selected
	$: if (mapLoaded && selectedHotspot && map) {
		map.flyTo({ center: selectedHotspot.center, zoom: 15, duration: 800 });
	}

	export function flyToDistrict(districtNumber) {
		if (!map || !districts) return;
		const feat = districts.features.find((f) => f.properties.number === districtNumber);
		if (!feat) return;
		const coords = feat.geometry.coordinates.flat(2);
		const lons = coords.filter((_, i) => i % 2 === 0);
		const lats = coords.filter((_, i) => i % 2 === 1);
		const bounds = [
			[Math.min(...lons), Math.min(...lats)],
			[Math.max(...lons), Math.max(...lats)]
		];
		map.fitBounds(bounds, { padding: 40, duration: 800 });
	}

	export function resetView() {
		if (!map) return;
		map.flyTo({ center: VIENNA_CENTER, zoom: VIENNA_ZOOM, duration: 800 });
	}

	export function invalidateSize() {
		if (map) map.resize();
	}

	export function exportSVG() {
		// Geographic bounds covering Vienna
		const minLon = 16.17, maxLon = 16.60, minLat = 48.09, maxLat = 48.36;

		// Mercator-corrected aspect ratio
		const SVG_W = 1600;
		const centerLat = (minLat + maxLat) / 2;
		const adjustedAspect =
			((maxLon - minLon) * Math.cos((centerLat * Math.PI) / 180)) / (maxLat - minLat);
		const SVG_H = Math.round(SVG_W / adjustedAspect);

		function proj(lon, lat) {
			const x = ((lon - minLon) / (maxLon - minLon)) * SVG_W;
			const y = ((maxLat - lat) / (maxLat - minLat)) * SVG_H;
			return [x, y];
		}

		function coordsToD(coords) {
			if (!coords || coords.length < 2) return '';
			const pts = coords.map(([lon, lat]) => proj(lon, lat));
			return 'M ' + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L ');
		}

		function geomToD(geom) {
			const lineArrays =
				geom.type === 'MultiLineString' ? geom.coordinates : [geom.coordinates];
			return lineArrays
				.map((c) => coordsToD(c))
				.filter(Boolean)
				.join(' ');
		}

		function densityToRgb(density) {
			const stops = [
				[0, [192, 196, 204]],
				[1, [251, 146, 60]],
				[3, [249, 115, 22]],
				[6, [234, 88, 12]],
				[10, [220, 38, 38]],
				[20, [185, 28, 28]],
				[35, [127, 29, 29]]
			];
			if (density <= 0) return stops[0][1];
			for (let i = 1; i < stops.length; i++) {
				if (density <= stops[i][0]) {
					const t = (density - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
					return stops[i - 1][1].map((c, j) => Math.round(c + (stops[i][1][j] - c) * t));
				}
			}
			return stops[stops.length - 1][1];
		}

		const parts = [];
		parts.push(
			`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SVG_W} ${SVG_H}" width="${SVG_W}" height="${SVG_H}">`
		);

		// With a line selected: network dimmed, that line's route outlined and
		// only its segments density-coloured -- same as on the map.
		const highlight = !!highlightRoute?.features?.length;

		// Layer 1: Raw transit network (base)
		parts.push(
			`<g id="layer-lines" fill="none" stroke="#c0c4cc" stroke-width="1.2" opacity="${highlight ? 0.25 : 0.7}">`
		);
		for (const lineData of [tramLines, busLines, nightbusLines]) {
			if (!lineData?.features) continue;
			for (const feat of lineData.features) {
				const d = geomToD(feat.geometry);
				if (d) parts.push(`<path d="${d}"/>`);
			}
		}
		parts.push('</g>');

		if (highlight) {
			parts.push(
				`<g id="layer-route-${highlightLine}" fill="none" stroke="#1f2937" stroke-width="6" stroke-opacity="0.35" stroke-linecap="round" stroke-linejoin="round">`
			);
			for (const feat of highlightRoute.features) {
				const d = geomToD(feat.geometry);
				if (d) parts.push(`<path d="${d}"/>`);
			}
			parts.push('</g>');
		}

		// Layer 2: Density-colored hotspot segments (only where density > 0)
		const grid = buildSpatialGrid(incidents);
		parts.push('<g id="layer-hotspot-segments" fill="none" stroke-linecap="round" stroke-linejoin="round">');
		for (const lineData of highlight ? [highlightRoute] : [tramLines, busLines, nightbusLines]) {
			if (!lineData?.features) continue;
			const features = buildDensityGeoJSON(lineData, grid);
			if (!features) continue;
			for (const feat of features) {
				if (feat.properties.density === 0) continue;
				const d = coordsToD(feat.geometry.coordinates);
				if (!d) continue;
				const [r, g, b] = densityToRgb(feat.properties.density);
				const w = (1.5 + (Math.min(feat.properties.density, 35) / 35) * 3).toFixed(1);
				parts.push(
					`<path d="${d}" stroke="rgb(${r},${g},${b})" stroke-width="${w}"/>`
				);
			}
		}
		parts.push('</g>');

		// Layer 3: Individual incident circles
		parts.push(
			'<g id="layer-incidents" fill="#e11d48" fill-opacity="0.75" stroke="white" stroke-width="0.75">'
		);
		for (const inc of incidents) {
			if (inc.lat == null || inc.lon == null) continue;
			const [x, y] = proj(inc.lon, inc.lat);
			// other lines on the selected route: hollow ring, as on the map
			const shared = sharedIds.has(inc.id)
				? ' fill="none" stroke="#e11d48" stroke-width="1"'
				: '';
			parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2"${shared}/>`);
		}
		parts.push('</g>');

		parts.push('</svg>');

		const blob = new Blob([parts.join('\n')], { type: 'image/svg+xml' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = highlight ? `falschparker-wien-linie-${highlightLine}.svg` : 'falschparker-wien.svg';
		a.click();
		URL.revokeObjectURL(url);
	}
</script>

<div class="relative w-full h-full">
	<div bind:this={mapContainer} class="w-full h-full rounded-xl"></div>

	{#if tooltip.show}
		<div
			class="absolute z-50 pointer-events-none bg-white dark:bg-gray-800 shadow-lg rounded-lg px-3 py-2 text-xs max-w-xs leading-snug"
			style="left: {tooltip.x + 12}px; top: {tooltip.y - 10}px;"
		>
			{#if tooltip.type === 'incident'}
				<div class="font-semibold text-red-600 dark:text-red-400 mb-1">Falschparker-Vorfall</div>
				{#if tooltip.data.address}
					<div class="font-medium">{tooltip.data.address}</div>
				{/if}
				{#if tooltip.data.date}
					<div class="opacity-60 mt-0.5">{formatTooltipDate(tooltip.data.date)}</div>
				{/if}
				{#if tooltip.data.lines}
					<div class="mt-0.5"><span class="opacity-60">Linien: </span>{tooltip.data.lines}</div>
				{/if}
				{#if tooltip.data.shared && highlightLine}
					<div class="mt-0.5 opacity-60">Andere Linie auf der Strecke der {highlightLine}</div>
				{/if}
			{:else if tooltip.type === 'stop'}
				<div class="font-semibold mb-1">Haltestelle</div>
				{#if tooltip.data.name}
					<div class="font-medium">{tooltip.data.name}</div>
				{/if}
				{#if tooltip.data.lines}
					<div class="opacity-60 mt-0.5">{tooltip.data.lines}</div>
				{/if}
			{:else if tooltip.type === 'route'}
				<div class="font-medium">Strecke Linie {tooltip.data.line}</div>
				{#if tooltip.data.section}
					<div class="opacity-60 mt-0.5">Abschnitt mit {tooltip.data.section}</div>
				{/if}
			{:else if tooltip.type === 'district'}
				<div class="font-medium">{tooltip.data.label}</div>
			{/if}
		</div>
	{/if}

	<!-- Legend: collapsible, starts collapsed on phones where it covered half the map -->
	<div
		class="absolute bottom-8 left-2 z-40 pointer-events-none bg-white/90 dark:bg-gray-800/90 shadow rounded-lg px-2.5 py-2 text-xs space-y-1.5"
	>
		<button
			type="button"
			class="pointer-events-auto flex items-center gap-1 font-medium cursor-pointer text-gray-800 dark:text-gray-100"
			aria-expanded={legendOpen}
			aria-controls="tram-parking-legend"
			on:click={() => (legendOpen = !legendOpen)}
		>
			Legende
			<svg
				width="12"
				height="12"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				class="transition-transform {legendOpen ? '' : 'rotate-180'}"
				aria-hidden="true"><polyline points="6 15 12 9 18 15" /></svg
			>
		</button>
		{#if legendOpen}
		<div id="tram-parking-legend" class="space-y-1.5">
		<div class="flex items-center gap-1.5">
			<svg width="12" height="12" viewBox="0 0 12 12"
				><circle cx="6" cy="6" r="5" fill="#e11d48" stroke="white" stroke-width="1.5" /></svg
			>
			<span>Falschparker-Vorfall{highlightLine ? ` (Linie ${highlightLine})` : ''}</span>
		</div>
		{#if highlightLine && sharedIds.size}
			<div class="flex items-center gap-1.5">
				<svg width="12" height="12" viewBox="0 0 12 12"
					><circle cx="6" cy="6" r="4.5" fill="none" stroke="#e11d48" stroke-width="2" /></svg
				>
				<span>Andere Linie, gleiche Strecke</span>
			</div>
		{/if}
		{#if highlightRoute}
			<div class="flex items-center gap-1.5">
				<div class="w-8 h-2 rounded bg-gray-800/40 dark:bg-gray-200/40"></div>
				<span>Strecke Linie {highlightLine}</span>
			</div>
		{/if}
		<div class="flex items-center gap-1.5">
			<svg width="12" height="12" viewBox="0 0 12 12"
				><polygon points="6,0 12,6 6,12 0,6" fill="rgba(140,140,140,0.8)" /></svg
			>
			<span>Haltestelle</span>
		</div>
		<div class="flex items-center gap-1.5">
			<div
				class="w-8 h-1.5 rounded"
				style="background: linear-gradient(to right, #c0c4cc, #f97316, #dc2626, #7f1d1d)"
			></div>
			<span>Hotspots</span>
		</div>
		</div>
		{/if}
	</div>
</div>

<style>
	@reference "tailwindcss/theme";

	:global(.maplibregl-ctrl-group) {
		@apply shadow-lg;
	}
</style>

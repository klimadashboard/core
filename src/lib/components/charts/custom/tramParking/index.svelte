<script>
	import { onMount } from 'svelte';
	import getDirectusInstance from '$lib/utils/directus';
	import { readItems } from '@directus/sdk';
	import Loader from '$lib/components/Loader.svelte';
	import Map from './Map.svelte';
	import Inspector from './Inspector.svelte';
	import DateRangeSlider from './DateRangeSlider.svelte';
	import Select from '$lib/components/ui/Select.svelte';
	import Checkbox from '$lib/components/ui/Checkbox.svelte';
	import { detectHotspots } from './hotspots';

	export let onChartData = undefined;

	let allIncidents = [];
	let tramLines = null;
	let tramStops = null;
	let busLines = null;
	let busStops = null;
	let nightbusLines = null;
	let nightbusStops = null;
	let districts = null;
	let loading = true;
	let error = null;

	let startDate = '2026-01-01';
	let endDate = '2026-12-31';
	let selectedDistrict = null;
	let selectedIncident = null;
	let selectedHotspot = null;

	// Line type filter: controls both map layers AND incident filtering
	let showBim = true;
	let showBus = true;
	let showNachtbus = true;

	/** Classify a transit line name as bim, bus, or nachtbus */
	function classifyLine(line) {
		const l = line.trim();
		if (/^N\d/i.test(l)) return 'nachtbus';
		if (/^\d+[A-Z]$/i.test(l)) return 'bus';
		return 'bim';
	}

	/** Check if an incident has at least one line matching enabled types */
	function incidentMatchesLineFilter(incident) {
		if (!incident.lines) return true; // no line info → always show
		const lines = incident.lines.split(',').map((l) => l.trim()).filter(Boolean);
		if (lines.length === 0) return true;
		return lines.some((l) => {
			const type = classifyLine(l);
			if (type === 'bim' && showBim) return true;
			if (type === 'bus' && showBus) return true;
			if (type === 'nachtbus' && showNachtbus) return true;
			return false;
		});
	}

	let mapComponent;
	let mapWrapper;
	let fullscreen = false;
	// fullscreen overlay with the main filters; can be hidden for a bare map
	let fullscreenControls = true;

	function toggleFullscreen() {
		if (!mapWrapper) return;
		if (!document.fullscreenElement) {
			mapWrapper.requestFullscreen().then(() => {
				fullscreen = true;
				setTimeout(() => mapComponent?.invalidateSize(), 100);
			}).catch(() => {});
		} else {
			document.exitFullscreen().then(() => {
				fullscreen = false;
				setTimeout(() => mapComponent?.invalidateSize(), 100);
			}).catch(() => {});
		}
	}

	function handleFullscreenChange() {
		fullscreen = !!document.fullscreenElement;
		setTimeout(() => mapComponent?.invalidateSize(), 100);
	}

	// --- Single-line filter ---
	// Lines share tracks (40/41 in Währinger Straße, 1/O, ...) and WL often names
	// only one of them, so besides the incidents WL attributes to the selected line
	// we optionally show other lines' incidents lying on its route.
	const SHARED_ROUTE_METERS = 25;
	let selectedLine = '';
	let includeSharedRoute = true;

	function incidentLines(incident) {
		return (incident.lines || '').split(',').map((l) => l.trim()).filter(Boolean);
	}

	function inDateAndDistrict(i) {
		const date = i.date_start?.slice(0, 10);
		if (!date) return false;
		if (date < startDate || date > endDate) return false;
		if (selectedDistrict != null && i.district !== selectedDistrict) return false;
		return true;
	}

	/** Route features of one line from the network GeoJSON matching its type */
	function routeOfLine(line, tram, bus, nightbus) {
		if (!line) return null;
		const type = classifyLine(line);
		const source = type === 'bim' ? tram : type === 'bus' ? bus : nightbus;
		if (!source?.features) return null;
		// shared sections carry several lines in one field: "25, 26, 27" (tram
		// `lines`), "13A, 14A" (bus/nightbus `name`)
		const field = type === 'bim' ? 'lines' : 'name';
		const features = source.features.filter((f) =>
			(f.properties?.[field] || '').split(',').map((l) => l.trim()).includes(line)
		);
		return features.length ? { type: 'FeatureCollection', features } : null;
	}

	/** Flat list of route segments in a local metric projection, for distance checks */
	function routeSegments(route) {
		if (!route) return [];
		const segs = [];
		for (const f of route.features) {
			const g = f.geometry;
			const parts = g.type === 'MultiLineString' ? g.coordinates : [g.coordinates];
			for (const coords of parts) {
				for (let k = 1; k < coords.length; k++) segs.push([coords[k - 1], coords[k]]);
			}
		}
		return segs;
	}

	function distanceToRoute(lon, lat, segs) {
		const mPerDegLat = 111320;
		const mPerDegLon = 111320 * Math.cos((lat * Math.PI) / 180);
		let best = Infinity;
		for (const [a, b] of segs) {
			const ax = (a[0] - lon) * mPerDegLon, ay = (a[1] - lat) * mPerDegLat;
			const bx = (b[0] - lon) * mPerDegLon, by = (b[1] - lat) * mPerDegLat;
			const dx = bx - ax, dy = by - ay;
			const len2 = dx * dx + dy * dy;
			const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
			const d = Math.hypot(ax + t * dx, ay + t * dy);
			if (d < best) best = d;
		}
		return best;
	}

	$: selectedRoute = routeOfLine(selectedLine, tramLines, busLines, nightbusLines);
	$: selectedRouteSegments = routeSegments(selectedRoute);

	// Line dropdown: lines with incidents in the chosen period, most incidents first
	$: lineSelectOptions = (() => {
		const _deps = [startDate, endDate, selectedDistrict]; // read inside inDateAndDistrict
		// plain object, not `new Map()`: `Map` is the imported map component in this file
		const counts = {};
		for (const i of allIncidents) {
			if (!inDateAndDistrict(i)) continue;
			for (const l of incidentLines(i)) counts[l] = (counts[l] || 0) + 1;
		}
		if (selectedLine && !(selectedLine in counts)) counts[selectedLine] = 0;
		const groupLabel = { bim: 'Bim', bus: 'Bus', nachtbus: 'Nachtbus' };
		const lines = Object.entries(counts)
			.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de', { numeric: true }))
			// en space between line and count: a native <select> can't style the
			// count smaller, so at least give it room
			.map(([l, n]) => ({ value: l, label: `${l} (${n})`, group: groupLabel[classifyLine(l)] }));
		return [{ value: '', label: 'Alle Linien', group: 'Übersicht' }, ...lines];
	})();

	// Filter incidents by date range, district, and line type -- or, with a line
	// selected, by that line (the Bim/Bus/Nachtbus checkboxes then don't apply).
	// Reference showBim/showBus/showNachtbus directly so Svelte tracks them
	$: lineIncidents = (() => {
		const _bim = showBim, _bus = showBus, _nacht = showNachtbus;
		const _deps = [startDate, endDate, selectedDistrict]; // read inside inDateAndDistrict
		return allIncidents.filter((i) => {
			if (!inDateAndDistrict(i)) return false;
			if (selectedLine) return incidentLines(i).includes(selectedLine);
			return incidentMatchesLineFilter(i);
		});
	})();

	$: sharedRouteIncidents = (() => {
		const _deps = [startDate, endDate, selectedDistrict]; // read inside inDateAndDistrict
		if (!selectedLine || !includeSharedRoute || !selectedRouteSegments.length) return [];
		return allIncidents.filter(
			(i) =>
				i.lat != null &&
				i.lon != null &&
				inDateAndDistrict(i) &&
				!incidentLines(i).includes(selectedLine) &&
				distanceToRoute(i.lon, i.lat, selectedRouteSegments) <= SHARED_ROUTE_METERS
		);
	})();

	$: sharedIds = new Set(sharedRouteIncidents.map((i) => i.id));
	$: filteredIncidents = [...lineIncidents, ...sharedRouteIncidents];

	function handleLineSelect() {
		selectedIncident = null;
		selectedHotspot = null;
		if (!mapComponent) return;
		const route = routeOfLine(selectedLine, tramLines, busLines, nightbusLines);
		if (route) mapComponent.fitToGeoJSON(route);
		else if (!selectedLine) {
			if (selectedDistrict != null) mapComponent.flyToDistrict(selectedDistrict);
			else mapComponent.resetView();
		}
	}

	// Only geocoded incidents for the map
	$: mapIncidents = filteredIncidents.filter((i) => i.lat != null && i.lon != null);

	// Compute hotspots from filtered geocoded incidents
	$: hotspots = detectHotspots(mapIncidents);

	onMount(async () => {
		try {
			const [incidentsData, linesData, stopsData, districtsData, busLinesData, busStopsData, nightbusLinesData, nightbusStopsData] = await Promise.all([
				fetchIncidents(),
				fetch('https://base.klimadashboard.org/assets/a88d573b-a489-4f70-8d2b-dba1457b1329').then((r) => r.json()),
				fetch('https://base.klimadashboard.org/assets/9255ae4e-7496-4f05-bd8f-26a6394c3494').then((r) => r.json()),
				fetch('https://base.klimadashboard.org/assets/bffb703f-85ba-4c75-b471-833da8f4c3ac').then((r) => r.json()),
				fetch('https://base.klimadashboard.org/assets/50a46351-765e-407f-b0f4-7e4caf557e84').then((r) => r.json()),
				fetch('https://base.klimadashboard.org/assets/252d6371-cd2a-468d-9933-6a59d555232a').then((r) => r.json()),
				fetch('https://base.klimadashboard.org/assets/a9eec122-84d1-4e90-b366-055d8d0da93c').then((r) => r.json()),
				fetch('https://base.klimadashboard.org/assets/415f6188-01fd-4e08-b0c1-29759ce0e14e').then((r) => r.json())
			]);

			allIncidents = incidentsData;
			tramLines = linesData;
			tramStops = stopsData;
			districts = districtsData;
			busLines = busLinesData;
			busStops = busStopsData;
			nightbusLines = nightbusLinesData;
			nightbusStops = nightbusStopsData;
			loading = false;

			if (onChartData) {
				const total = allIncidents.length;
				const geocoded = allIncidents.filter((i) => i.lat != null).length;
				onChartData({
					raw: allIncidents,
					table: {
						columns: [
							{ key: 'date_start', label: 'Datum' },
							{ key: 'address', label: 'Adresse' },
							{ key: 'lines', label: 'Linien' },
							{ key: 'district', label: 'Bezirk' }
						],
						rows: allIncidents,
						filename: 'falschparker-wien'
					},
					placeholders: { total, geocoded },
					meta: {
						source: 'Wiener Linien Störungsmeldungen, f59.at'
					},
					hasData: true,
					allowDataDownload: true
				});
			}
		} catch (e) {
			console.error('Failed to load tram parking data:', e);
			error = e.message;
			loading = false;
			if (onChartData) onChartData(null);
		}
	});

	async function fetchIncidents() {
		const directus = getDirectusInstance(fetch);

		let all = [];
		let page = 1;
		const limit = 5000;
		while (true) {
			const items = await directus.request(
				readItems('mobility_tram_parking', {
					limit,
					page,
					fields: [
						'id',
						'incident_id',
						'title',
						'description',
						'date_start',
						'date_fix',
						'date_end',
						'lines',
						'stops',
						'address',
						'address_category',
						'lat',
						'lon',
						'address_full',
						'district'
					],
					// Wiener Linien's "stoerungkurz" entries (incident_id like "R1620-160")
					// are auto-generated per affected stop with no address text, and the
					// same real incident produces one entry per stop -- exclude them so
					// they never appear as noise/duplicates on the map.
					filter: {
						incident_id: { _nstarts_with: 'R' }
					},
					sort: ['-date_start']
				})
			);
			all = all.concat(items);
			if (items.length < limit) break;
			page++;
		}
		return all;
	}

	function handleDateChange(e) {
		startDate = e.detail.startDate;
		endDate = e.detail.endDate;
		selectedIncident = null;
		selectedHotspot = null;
	}

	function handleSelectDistrict(e) {
		const num = e.detail;
		selectedDistrict = num;
		selectedIncident = null;
		selectedHotspot = null;
		if (num != null && mapComponent) {
			mapComponent.flyToDistrict(num);
		} else if (num == null && mapComponent) {
			mapComponent.resetView();
		}
	}

	function handleSelectIncident(e) {
		selectedIncident = e.detail;
		selectedHotspot = null;
	}

	function handleSelectHotspot(e) {
		selectedHotspot = e.detail;
		selectedIncident = null;
	}

	function handleClearSelection() {
		selectedIncident = null;
		selectedHotspot = null;
	}

	// District dropdown options for Select component
	$: districtSelectOptions = districts
		? [
				{ value: '', label: 'Alle Bezirke' },
				...districts.features
					.map((f) => ({ value: String(f.properties.number), label: f.properties.label }))
					.sort((a, b) => Number(a.value) - Number(b.value))
			]
		: [{ value: '', label: 'Alle Bezirke' }];

	let districtSelectValue = '';

	function handleDistrictSelect(e) {
		const val = e.detail;
		handleSelectDistrict({ detail: val ? parseInt(val) : null });
	}

	// Keep select value in sync with selectedDistrict
	$: districtSelectValue = selectedDistrict != null ? String(selectedDistrict) : '';
</script>

<svelte:document on:fullscreenchange={handleFullscreenChange} />

{#if loading}
	<Loader />
{:else if error}
	<div class="p-8 text-center">
		<p class="text-red-500">Fehler beim Laden: {error}</p>
	</div>
{:else}
	<div class="space-y-4">
		<!-- Controls bar -->
		<div class="flex flex-wrap items-center gap-3">
			<DateRangeSlider {startDate} {endDate} on:change={handleDateChange} />

			<div class="flex items-center gap-3">
				<Checkbox label="Bim" bind:checked={showBim} disabled={!!selectedLine} />
				<Checkbox label="Bus" bind:checked={showBus} disabled={!!selectedLine} />
				<Checkbox label="Nachtbus" bind:checked={showNachtbus} disabled={!!selectedLine} />
			</div>

			<div class="ml-auto flex flex-wrap items-center gap-3">
				<Select
					label="Linie"
					hideLabel
					bind:value={selectedLine}
					options={lineSelectOptions}
					on:change={handleLineSelect}
					small
				/>
				<Select
					label="Bezirk"
					hideLabel
					bind:value={districtSelectValue}
					options={districtSelectOptions}
					on:change={handleDistrictSelect}
					small
				/>
			</div>
		</div>

		{#if selectedLine && selectedRoute}
			<div class="flex justify-end text-sm text-gray-700 dark:text-gray-300">
				<Checkbox label="Andere Linien auf derselben Strecke" bind:checked={includeSharedRoute} />
			</div>
		{/if}

		<!-- Map -->
		<div
			bind:this={mapWrapper}
			class="rounded-xl overflow-hidden border border-current/10 relative transition-all duration-300
				{fullscreen ? 'h-screen bg-white dark:bg-gray-900' : 'h-[40vh]'}"
		>
			<Map
				bind:this={mapComponent}
				incidents={mapIncidents}
				{selectedDistrict}
				{selectedHotspot}
				tramLines={showBim ? tramLines : null}
				tramStops={showBim ? tramStops : null}
				busLines={showBus ? busLines : null}
				busStops={showBus ? busStops : null}
				nightbusLines={showNachtbus ? nightbusLines : null}
				nightbusStops={showNachtbus ? nightbusStops : null}
				{districts}
				highlightRoute={selectedRoute}
				highlightLine={selectedLine}
				{sharedIds}
				on:selectDistrict={handleSelectDistrict}
				on:selectIncident={handleSelectIncident}
				on:selectHotspot={handleSelectHotspot}
			/>
			{#if fullscreen}
				{#if fullscreenControls}
					<div
						class="absolute top-2 left-14 right-24 z-50 flex flex-wrap items-center gap-2 bg-white/90 dark:bg-gray-900/90 text-gray-900 dark:text-gray-100 shadow-lg rounded-lg px-3 py-2"
					>
						<DateRangeSlider compact {startDate} {endDate} on:change={handleDateChange} />
						{#if selectedDistrict != null}
							<button
								type="button"
								class="text-xs px-2 py-1 rounded-full border border-current/15 hover:bg-current/5 cursor-pointer"
								on:click={() => handleSelectDistrict({ detail: null })}
							>
								← Alle Bezirke
							</button>
						{/if}
						<Select
							label="Linie"
							hideLabel
							bind:value={selectedLine}
							options={lineSelectOptions}
							on:change={handleLineSelect}
							small
						/>
						<button
							type="button"
							class="ml-auto p-1 rounded hover:bg-current/10 cursor-pointer"
							title="Optionen ausblenden"
							aria-label="Optionen ausblenden"
							on:click={() => (fullscreenControls = false)}
						>
							<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
						</button>
					</div>
				{:else}
					<button
						type="button"
						class="absolute top-2 left-14 z-50 flex items-center gap-1 text-xs font-medium bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-lg rounded-lg px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
						title="Optionen einblenden"
						on:click={() => (fullscreenControls = true)}
					>
						<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
						Optionen
					</button>
				{/if}
			{/if}
			<button
				class="absolute top-2 right-12 z-50 bg-white dark:bg-gray-800 shadow-lg rounded-lg p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
				on:click={() => mapComponent?.exportSVG()}
				title="Als SVG exportieren"
			>
				<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
					<polyline points="7 10 12 15 17 10"/>
					<line x1="12" y1="15" x2="12" y2="3"/>
				</svg>
			</button>
			<button
				class="absolute top-2 right-2 z-50 bg-white dark:bg-gray-800 shadow-lg rounded-lg p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
				on:click={toggleFullscreen}
				title={fullscreen ? 'Vollbild beenden' : 'Vollbild'}
			>
				<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					{#if fullscreen}
						<path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
					{:else}
						<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
					{/if}
				</svg>
			</button>
		</div>

		<!-- Inspector -->
		<Inspector
			incidents={filteredIncidents}
			{hotspots}
			{selectedDistrict}
			{selectedIncident}
			{selectedHotspot}
			{districts}
			{startDate}
			{endDate}
			{showBim}
			{showBus}
			{showNachtbus}
			{selectedLine}
			sharedCount={sharedRouteIncidents.length}
			on:selectDistrict={handleSelectDistrict}
			on:selectIncident={handleSelectIncident}
			on:selectHotspot={handleSelectHotspot}
			on:clearSelection={handleClearSelection}
		/>
	</div>
{/if}

<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { scaleThreshold } from 'd3-scale';
	import { interpolateRgb } from 'd3-interpolate';
	import { fade } from 'svelte/transition';
	import { PUBLIC_VERSION } from '$env/static/public';
	import { page } from '$app/stores';
	import { t } from '$lib/utils/t';
	import Loader from '$lib/components/Loader.svelte';
	import {
		fetchAllRegions,
		colors,
		getColor,
		type RegionWithData
	} from '$lib/components/charts/custom/carsDensity/config';

	export let map: any; // MapLibre GL map instance from parent
	export const regionId: string | undefined = undefined;
	export const regionName: string | undefined = undefined;
	export let regionCode: string | null = null;
	export let regionCodeShort: string | null = null;
	export let regionLayer: string | null = null; // 'municipality', 'district', etc.
	export let isDarkMode: boolean = false;

	$: translations = $page.data?.translations;

	type LayerPlural = 'municipalities' | 'districts';
	type LayerSingular = 'municipality' | 'district';
	type ViewKey = 'pop' | 'private' | 'company';

	const layers: Array<{ key: LayerPlural; keySingular: LayerSingular; zoom: number }> = [
		{ key: 'municipalities', keySingular: 'municipality', zoom: 9.5 },
		{ key: 'districts', keySingular: 'district', zoom: 7 }
	];

	const views: Array<{ labelKey: string; labelFallback: string; key: ViewKey; unit: string }> = [
		{ labelKey: 'ui.map.total', labelFallback: 'Gesamt', key: 'pop', unit: '' },
		{ labelKey: 'domain.transport.privateCars', labelFallback: 'Privat', key: 'private', unit: '%' },
		{ labelKey: 'domain.transport.companyCars', labelFallback: 'Firmen', key: 'company', unit: '%' }
	];

	function getViewLabel(view: typeof views[0]): string {
		const translated = t(translations, view.labelKey);
		return translated !== view.labelKey ? translated : view.labelFallback;
	}

	// Determine initial layer based on the current region's layer
	function getInitialLayer(): LayerPlural {
		if (regionLayer === 'district') return 'districts';
		// Only AT has municipality-level car data; elsewhere that layer renders empty.
		if (PUBLIC_VERSION !== 'at') return 'districts';
		return 'municipalities';
	}

	// State
	let regions: RegionWithData[] = [];
	let availablePeriods: string[] = [];
	let selectedPeriodIndex = 0;
	let selectedPeriod = '';
	let selectedLayer: LayerPlural = getInitialLayer();
	let selectedView: ViewKey = 'pop';
	let selectedRegion: string | null = null;
	let loading = true;
	let switchingLayer = false;
	let legendSteps: Array<{ color: string; label: string }> = [];
	let idProp = 'AGS';
	let hoveredRegion: {
		name: string;
		code: string;
		value: number;
		totalCars: number | null;
		population: number | null;
		privateShare: number | null;
		companyShare: number | null;
	} | null = null;
	let tooltipX = 0;
	let tooltipY = 0;
	let hoverTimeout: number | null = null;
	let currentRegionCode: string | null = null; // Code of the current page's region for highlighting

	// Load data
	onMount(async () => {
		// Set the current region's code for highlighting from props FIRST
		if (regionCode || regionCodeShort) {
			currentRegionCode = PUBLIC_VERSION === 'at'
				? String(regionCode)
				: String(regionCodeShort ?? regionCode);
			console.log('[MapCarsDensity] Current region code set to:', currentRegionCode, 'from props:', { regionCode, regionCodeShort });
		}

		try {
			const payload = await fetchAllRegions(fetch);
			regions = payload.regions;
			availablePeriods = payload.periods;
			selectedPeriodIndex = availablePeriods.length - 1;
			selectedPeriod = availablePeriods[selectedPeriodIndex];
			loading = false;

			// Install map layers after data loads
			if (map && map.loaded()) {
				installRegionSourceAndLayers();
			}
		} catch (e) {
			console.error('Failed to load mobility data:', e);
			loading = false;
		}
	});

	onDestroy(() => {
		if (map) {
			removeRegionSourceAndLayers();
		}
	});

	$: selectedPeriod = availablePeriods[selectedPeriodIndex];

	// Color scale helpers
	function getInterpolatedColors(start: string, end: string, steps: number): string[] {
		const interp = interpolateRgb(start, end);
		return Array.from({ length: steps }, (_, i) => interp(i / (steps - 1)));
	}

	// Fixed thresholds and color ranges per view for a clear visual spread
	const fixedScales: Record<ViewKey, { thresholds: number[]; startColor: string; endColor: string }> = {
		pop: {
			thresholds: [300, 400, 450, 500, 550, 600],
			startColor: isDarkMode ? '#3d0a14' : '#fde8ed',
			endColor: isDarkMode ? '#E85A7A' : '#84112E'
		},
		private: {
			thresholds: [75, 80, 84, 87, 90, 93],
			startColor: isDarkMode ? '#3a1a0c' : '#fde8dc',
			endColor: isDarkMode ? '#E8844D' : '#B04C21'
		},
		company: {
			thresholds: [5, 8, 11, 14, 18, 23],
			startColor: isDarkMode ? '#3a2c10' : '#fef5e0',
			endColor: isDarkMode ? '#F5C563' : '#DA9B34'
		}
	};

	// Re-derive scales when dark mode changes
	$: {
		fixedScales.pop.startColor = isDarkMode ? '#3d0a14' : '#fde8ed';
		fixedScales.pop.endColor = isDarkMode ? '#E85A7A' : '#84112E';
		fixedScales.private.startColor = isDarkMode ? '#3a1a0c' : '#fde8dc';
		fixedScales.private.endColor = isDarkMode ? '#E8844D' : '#B04C21';
		fixedScales.company.startColor = isDarkMode ? '#3a2c10' : '#fef5e0';
		fixedScales.company.endColor = isDarkMode ? '#F5C563' : '#DA9B34';
	}

	function createColorScale(_data: Array<{ region: string; value: number }>) {
		const cfg = fixedScales[selectedView];
		const steps = cfg.thresholds.length + 1;
		const colorRange = getInterpolatedColors(cfg.startColor, cfg.endColor, steps);
		const scale = scaleThreshold<number, string>().domain(cfg.thresholds).range(colorRange);

		return { scale, range: colorRange, thresholds: cfg.thresholds };
	}

	// Map layer helpers
	function tilesURLForLayer(layer: LayerPlural): string {
		const cc = PUBLIC_VERSION.toLowerCase();
		return `https://tiles.klimadashboard.org/data/${layer}-${cc}/{z}/{x}/{y}.pbf`;
	}

	function fillLayerId(layer: LayerPlural): string {
		return `cars-${layer}-fill`;
	}

	function outlineLayerId(layer: LayerPlural): string {
		return `cars-${layer}-outline`;
	}

	function detectIdProp(): void {
		try {
			const feats = map?.querySourceFeatures('cars-regions') || [];
			const f = feats.find(Boolean);
			if (f?.properties) {
				const candidates = ['AGS', 'RS', 'GKZ', 'code', 'code_short', 'ID'];
				const found = candidates.find((k) => k in f.properties);
				if (found) idProp = found;
			}
		} catch {
			/* ignore */
		}
	}

	function buildDataForPeriod(): Array<{ region: string; value: number }> {
		const regionsForMap = regions.filter((d) =>
			selectedLayer === 'districts' ? d.layer === 'district' : d.layer === 'municipality'
		);

		// Keyed by region code so a code never appears twice: the colour scale is
		// applied as a MapLibre `match` expression, and duplicate branch labels make
		// MapLibre reject the expression outright, leaving the whole map unstyled.
		const byCode = new Map<string, number>();

		for (const d of regionsForMap) {
			const code = PUBLIC_VERSION === 'at' ? String(d.code) : String(d.code_short ?? d.code);
			const dataArr =
				selectedView === 'pop'
					? d.carsPer1000Inhabitants
					: selectedView === 'private'
						? d.carsPrivateShare
						: d.carsCompanyShare;
			const hit = dataArr.find((row) => String(row.period) === String(selectedPeriod));
			if (hit?.value != null) byCode.set(code, hit.value);
		}

		return Array.from(byCode, ([region, value]) => ({ region, value }));
	}

	function applyColorsToActiveLayer(): void {
		if (!map || loading) return;
		const entries = buildDataForPeriod();
		if (!entries.length) return;

		const { scale, range, thresholds } = createColorScale(entries);

		const matchExpression: any[] = ['match', ['get', idProp]];
		for (const { region, value } of entries) {
			matchExpression.push(region, scale(value));
		}
		matchExpression.push('#F2F2F2');

		const fid = fillLayerId(selectedLayer);
		if (map.getLayer(fid)) {
			map.setPaintProperty(fid, 'fill-color', matchExpression);
		}

		legendSteps = range.map((color, i) => {
			const lower = i === 0 ? 0 : thresholds[i - 1];
			const upper = thresholds[i];
			const label =
				upper !== undefined
					? `${Math.round(lower)}–${Math.round(upper)}`
					: `> ${Math.round(lower)}`;
			return { color, label };
		});
	}

	function handleMouseMove(e: any): void {
		if (!e.features || e.features.length === 0) return;

		const feature = e.features[0];
		const regionCode = String(feature.properties?.[idProp]);

		// Find the region data
		const regionData = regions.find((r) => {
			const code = PUBLIC_VERSION === 'at' ? String(r.code) : String(r.code_short ?? r.code);
			return code === regionCode;
		});

		if (!regionData) {
			hoveredRegion = null;
			return;
		}

		// Prefer name from API data, fall back to tile properties
		const regionName = regionData.name || feature.properties?.GEN || feature.properties?.name || feature.properties?.NAME || regionCode;

		const dataArr =
			selectedView === 'pop'
				? regionData.carsPer1000Inhabitants
				: selectedView === 'private'
					? regionData.carsPrivateShare
					: regionData.carsCompanyShare;

		const hit = dataArr.find((row) => String(row.period) === String(selectedPeriod));
		const value = hit?.value ?? 0;

		// Get additional data for tooltip
		const totalCarsHit = regionData.cars.find((row) => String(row.period) === String(selectedPeriod));
		const privateShareHit = regionData.carsPrivateShare.find((row) => String(row.period) === String(selectedPeriod));
		const companyShareHit = regionData.carsCompanyShare.find((row) => String(row.period) === String(selectedPeriod));

		hoveredRegion = {
			name: regionName,
			code: regionCode,
			value,
			totalCars: totalCarsHit?.value ?? null,
			population: regionData.population ?? null,
			privateShare: privateShareHit?.value ?? null,
			companyShare: companyShareHit?.value ?? null
		};

		tooltipX = e.point.x;
		tooltipY = e.point.y;

		// Debounce highlight updates
		if (hoverTimeout) clearTimeout(hoverTimeout);
		hoverTimeout = window.setTimeout(() => {
			if (map.getLayer('cars-highlight-outline')) {
				map.setFilter('cars-highlight-outline', ['==', idProp, regionCode]);
			}
		}, 50);
	}

	function handleMouseLeave(): void {
		hoveredRegion = null;

		// Clear timeout and highlight
		if (hoverTimeout) {
			clearTimeout(hoverTimeout);
			hoverTimeout = null;
		}

		if (map.getLayer('cars-highlight-outline')) {
			map.setFilter('cars-highlight-outline', ['==', idProp, '']);
		}
	}

	function removeRegionSourceAndLayers(): void {
		(['municipalities', 'districts'] as const).forEach((lyr) => {
			const f = fillLayerId(lyr);
			const o = outlineLayerId(lyr);
			if (map.getLayer(f)) map.removeLayer(f);
			if (map.getLayer(o)) map.removeLayer(o);
		});
		if (map.getLayer('cars-highlight-outline')) map.removeLayer('cars-highlight-outline');
		if (map.getLayer('cars-current-region-outline')) map.removeLayer('cars-current-region-outline');
		if (map.getSource('cars-regions')) map.removeSource('cars-regions');
	}

	function installRegionSourceAndLayers(): void {
		if (!map) return;
		switchingLayer = true;

		const tileURL = tilesURLForLayer(selectedLayer);
		const srcLayer = selectedLayer;

		map.addSource('cars-regions', {
			type: 'vector',
			tiles: [tileURL],
			minzoom: 4,
			maxzoom: 12
		});

		map.addLayer(
			{
				id: fillLayerId(selectedLayer),
				type: 'fill',
				source: 'cars-regions',
				'source-layer': srcLayer,
				paint: {
					'fill-color': '#ccc',
					'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 1, 8, 0.85, 10, 0.6]
				}
			},
			map.getLayer('city-labels') ? 'city-labels' : undefined
		);

		map.addLayer(
			{
				id: outlineLayerId(selectedLayer),
				type: 'line',
				source: 'cars-regions',
				'source-layer': srcLayer,
				paint: { 'line-color': '#fff', 'line-width': 0.08 }
			},
			map.getLayer('city-labels') ? 'city-labels' : undefined
		);

		map.addLayer(
			{
				id: 'cars-highlight-outline',
				type: 'line',
				source: 'cars-regions',
				'source-layer': srcLayer,
				paint: { 'line-color': '#000', 'line-width': 2 },
				filter: ['==', idProp, '']
			},
			map.getLayer('city-labels') ? 'city-labels' : undefined
		);

		// Add a persistent highlight layer for the current page's region
		map.addLayer(
			{
				id: 'cars-current-region-outline',
				type: 'line',
				source: 'cars-regions',
				'source-layer': srcLayer,
				paint: {
					'line-color': '#3b82f6', // Blue color to indicate current region
					'line-width': 3
				},
				filter: currentRegionCode ? ['==', idProp, currentRegionCode] : ['==', idProp, '']
			},
			map.getLayer('city-labels') ? 'city-labels' : undefined
		);

		map.on('click', fillLayerId(selectedLayer), (e: any) => {
			const feature = e.features?.[0];
			if (feature) {
				const regionCode = String(feature.properties?.[idProp]);
				selectedRegion = regionCode;
			}
		});

		map.on('mousemove', fillLayerId(selectedLayer), handleMouseMove);
		map.on('mouseleave', fillLayerId(selectedLayer), handleMouseLeave);
		map.on(
			'mouseenter',
			fillLayerId(selectedLayer),
			() => (map.getCanvas().style.cursor = 'pointer')
		);
		map.on('mouseleave', fillLayerId(selectedLayer), () => (map.getCanvas().style.cursor = ''));

		const onData = (ev: any) => {
			if (ev.sourceId === 'cars-regions' && ev.isSourceLoaded) {
				map.off('sourcedata', onData);
				detectIdProp();
				switchingLayer = false;
				applyColorsToActiveLayer();

				// Update the current region highlight filter with the correct idProp
				if (currentRegionCode && map.getLayer('cars-current-region-outline')) {
					console.log('[MapCarsDensity] Setting filter with idProp:', idProp, 'currentRegionCode:', currentRegionCode);
					map.setFilter('cars-current-region-outline', ['==', idProp, currentRegionCode]);
				}
			}
		};
		map.on('sourcedata', onData);
	}

	// Reactivity
	$: if (!loading && map && selectedLayer) {
		removeRegionSourceAndLayers();
		idProp = 'AGS';
		installRegionSourceAndLayers();
	}

	$: if (!loading && map && regions && selectedPeriod && selectedView) {
		applyColorsToActiveLayer();
	}

	// Re-apply colors when dark mode changes
	$: if (!loading && map && isDarkMode !== undefined) {
		applyColorsToActiveLayer();
	}

	$: selectedUnit = views.find((v) => v.key === selectedView)?.unit || '';
</script>

<!-- Controls positioned absolutely over map - top left -->
<div class="absolute top-4 left-4 z-10 flex flex-col gap-2 pointer-events-auto max-w-[calc(100%-120px)]">
	<!-- Layer Selector -->
	<div class="bg-white dark:bg-gray-800 rounded-full shadow-lg py-1.5 px-3 border border-gray-200 dark:border-gray-700">
		<select bind:value={selectedLayer} class="appearance-none text-sm bg-transparent cursor-pointer">
			{#each layers as layer}
				<option value={layer.key}>
					{t(translations, layer.key) !== layer.key ? t(translations, layer.key) : (layer.key === 'municipalities' ? 'Gemeinden' : 'Kreise')}
				</option>
			{/each}
		</select>
	</div>

	<!-- View Switcher -->
	<div class="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-2 border border-gray-200 dark:border-gray-700">
		<div class="flex gap-1 flex-wrap">
			{#each views as view}
				<button
					class="px-3 py-1 text-xs rounded transition-colors {selectedView === view.key
						? 'bg-blue-600 text-white'
						: 'bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600'}"
					on:click={() => (selectedView = view.key)}
				>
					{getViewLabel(view)}
				</button>
			{/each}
		</div>
	</div>

	<!-- Period Slider (Austria only) -->
	{#if PUBLIC_VERSION === 'at' && availablePeriods.length > 1}
		<div class="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-2 border border-gray-200 dark:border-gray-700">
			<div class="flex gap-2 items-center">
				<input
					type="range"
					class="w-24"
					min={0}
					max={availablePeriods.length - 1}
					step={1}
					bind:value={selectedPeriodIndex}
				/>
				<span class="text-xs font-medium">{selectedPeriod}</span>
			</div>
		</div>
	{/if}

	<!-- Legend - positioned below controls -->
	{#if legendSteps.length && !loading}
		<div
			class="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-3 text-xs border border-gray-200 dark:border-gray-700"
			transition:fade
		>
			<div class="font-semibold mb-2">
				{getViewLabel(views.find((v) => v.key === selectedView)!)}
				{#if selectedUnit}({selectedUnit}){/if}
			</div>
			{#each legendSteps as step}
				<div class="flex items-center gap-2 mb-1">
					<span class="inline-block w-4 h-4 rounded" style="background-color: {step.color}"></span>
					<span>{step.label}</span>
				</div>
			{/each}
		</div>
	{/if}

	<!-- Loading Indicator -->
	{#if loading || switchingLayer}
		<div class="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-2 border border-gray-200 dark:border-gray-700">
			<Loader />
		</div>
	{/if}
</div>

<!-- Tooltip -->
{#if hoveredRegion}
	<div
		class="absolute z-50 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl p-3 text-sm pointer-events-none min-w-48"
		style="left: {tooltipX + 10}px; top: {tooltipY + 10}px;"
	>
		<div class="font-bold mb-2 text-base">{hoveredRegion.name}</div>
		<div class="space-y-1.5">
			{#if selectedView === 'pop'}
				<!-- Cars per 1000 inhabitants view -->
				<div class="flex justify-between gap-4">
					<span class="text-gray-600 dark:text-gray-400">Pkw-Dichte:</span>
					<span class="font-semibold">{Math.round(hoveredRegion.value)} pro 1.000 EW</span>
				</div>
				{#if hoveredRegion.totalCars != null}
					<div class="flex justify-between gap-4">
						<span class="text-gray-600 dark:text-gray-400">Pkw gesamt:</span>
						<span class="font-semibold">{hoveredRegion.totalCars.toLocaleString('de-DE')}</span>
					</div>
				{/if}
				{#if hoveredRegion.population != null}
					<div class="flex justify-between gap-4">
						<span class="text-gray-600 dark:text-gray-400">Einwohner:</span>
						<span class="font-semibold">{hoveredRegion.population.toLocaleString('de-DE')}</span>
					</div>
				{/if}
			{:else if selectedView === 'private'}
				<!-- Private cars share view -->
				<div class="flex justify-between gap-4">
					<span class="text-gray-600 dark:text-gray-400">Anteil privat:</span>
					<span class="font-semibold">{hoveredRegion.value.toFixed(1)} %</span>
				</div>
				{#if hoveredRegion.totalCars != null && hoveredRegion.privateShare != null}
					<div class="flex justify-between gap-4">
						<span class="text-gray-600 dark:text-gray-400">Private Pkw:</span>
						<span class="font-semibold">{Math.round(hoveredRegion.totalCars * hoveredRegion.privateShare / 100).toLocaleString('de-DE')}</span>
					</div>
				{/if}
				{#if hoveredRegion.totalCars != null}
					<div class="flex justify-between gap-4">
						<span class="text-gray-600 dark:text-gray-400">Pkw gesamt:</span>
						<span class="font-semibold">{hoveredRegion.totalCars.toLocaleString('de-DE')}</span>
					</div>
				{/if}
			{:else}
				<!-- Company cars share view -->
				<div class="flex justify-between gap-4">
					<span class="text-gray-600 dark:text-gray-400">Anteil Firmen:</span>
					<span class="font-semibold">{hoveredRegion.value.toFixed(1)} %</span>
				</div>
				{#if hoveredRegion.totalCars != null && hoveredRegion.companyShare != null}
					<div class="flex justify-between gap-4">
						<span class="text-gray-600 dark:text-gray-400">Firmenwagen:</span>
						<span class="font-semibold">{Math.round(hoveredRegion.totalCars * hoveredRegion.companyShare / 100).toLocaleString('de-DE')}</span>
					</div>
				{/if}
				{#if hoveredRegion.totalCars != null}
					<div class="flex justify-between gap-4">
						<span class="text-gray-600 dark:text-gray-400">Pkw gesamt:</span>
						<span class="font-semibold">{hoveredRegion.totalCars.toLocaleString('de-DE')}</span>
					</div>
				{/if}
			{/if}
		</div>
	</div>
{/if}

<!-- $lib/components/charts/custom/vehicleRegistrations/index.svelte -->
<script lang="ts">
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import { page } from '$app/state';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import Chart from '$lib/components/charts/primitives/Chart.svelte';
	import AxisX from '$lib/components/charts/primitives/axes/AxisX.svelte';
	import AxisY from '$lib/components/charts/primitives/axes/AxisY.svelte';
	import Line from '$lib/components/charts/primitives/marks/Line.svelte';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import { t } from '$lib/utils/t';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import { fetchRegion } from '$lib/utils/getRegion';
	import type { ContextRegion } from '$lib/utils/regionContext';
	import { PUBLIC_VERSION } from '$env/static/public';
	import { formatNumber } from '$lib/utils/formatters';
	import {
		fetchDataWithFallback,
		buildChartData,
		buildSeriesConfigs,
		checkDataAvailabilityWithFallback,
		type VehicleRawData,
		type SeriesConfig,
		type DataMode,
		type FetchResult
	} from './config';

	// Props from Card slot
	export let region: Region | null = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;
	export let mode: DataMode | undefined = undefined;

	// Preset from URL (data-mode embed attribute) or prop — only affects initial selection,
	// never hides available modes from the switch.
	$: presetMode = (page.url?.searchParams?.get('mode') as DataMode | null) ?? mode ?? null;

	// State
	let data: VehicleRawData[] = [];
	let categories: string[] = [];
	let seriesConfigs: SeriesConfig[] = [];
	let loading = true;
	let error: string | null = null;
	let containerEl: HTMLElement;
	let hoveredSeries: string | null = null;
	let containerWidth = 0;

	// Responsive margins based on container width
	$: isMobile = containerWidth < 500;
	$: chartMargin = {
		top: 20,
		right: isMobile ? 100 : 140,
		bottom: 40,
		left: isMobile ? 35 : 50
	};

	// Default highlighted series (electric cars)
	const defaultHighlight = 'Elektro';

	// Active highlight: hovered series takes precedence, otherwise default
	$: activeHighlight = hoveredSeries ?? defaultHighlight;

	// Data availability state
	let hasBestand = false;
	let hasNeuzulassungen = false;
	let availabilityChecked = false;
	let bestandRegion: { id: string; name: string } | null = null;
	let neuzulassungenRegion: { id: string; name: string } | null = null;

	// Mode switch
	let activeMode: DataMode = 'neuzulassungen';

	// Region shown in the chart: the card's region, a Kreis (AT: also Gemeinde) inside it or a
	// larger region around it, picked in the RegionDrilldown (as in carsArea / carsTypes)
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

	// Drive types exist per Kreis in DE (Gemeinden only have Privat/Firmen), per Gemeinde in AT
	const drilldownDepth: 'all' | 'districts' = PUBLIC_VERSION === 'at' ? 'all' : 'districts';
	$: showDrilldown = !regionLoading && !!region?.layer && region.layer !== 'country';

	// Build region candidates from the shown region + parents (for fallback)
	// The API accepts region IDs directly, so we just pass the IDs
	// Only treat as region if it has a valid layer (page content items from RegionProvider don't)
	$: regionCandidates = activeRegion?.layer
		? [
				{
					id: activeRegion.id,
					name: activeRegion.name,
					layer: activeRegion.layer,
					layer_label: activeRegion.layer_label
				},
				...(activeRegion.parents?.map((p: any) => ({
					id: p.id,
					name: p.name || 'Parent region',
					layer: p.layer,
					layer_label: p.layer_label
				})) || [])
			]
		: [];

	// Dynamic mode views based on availability
	$: modeViews = [
		...(hasNeuzulassungen ? [{ key: 'neuzulassungen', label: 'Neuzulassungen' }] : []),
		...(hasBestand ? [{ key: 'bestand', label: 'Bestand' }] : [])
	];

	// Only show switch when both modes are available — single-item switch is meaningless
	$: showSwitch = hasBestand && hasNeuzulassungen;

	// Derived
	$: params = { mode: activeMode };

	// Transform data for Chart component (needs numeric x values)
	$: chartData = data.map((d) => ({
		...d,
		timestamp: d.date.getTime()
	}));

	// Filter out series where all values are 0 or null
	$: visibleSeriesConfigs = seriesConfigs.filter((series) => {
		const values = data.map((d) => d[series.key]).filter((v): v is number => typeof v === 'number');
		return values.some((v) => v > 0);
	});

	// Y domain (0 to max value with some padding)
	$: allValues = data.flatMap((d) =>
		categories.map((cat) => d[cat]).filter((v): v is number => typeof v === 'number')
	);
	$: yMax = Math.max(...allValues, 0.1) * 1.1;

	// X domain
	$: xMin = data.length > 0 ? Math.min(...data.map((d) => d.date.getTime())) : Date.now();
	$: xMax = data.length > 0 ? Math.max(...data.map((d) => d.date.getTime())) : Date.now();

	// Monthly resolution if any data point falls outside January
	$: isMonthlyData = data.some((d) => d.date.getMonth() !== 0);

	// Skip a year's tick when the next year starts within ~3 months (partial leading year)
	const MIN_YEAR_TICK_GAP = 90 * 24 * 60 * 60 * 1000;

	// One tick per year for Bestand (first data point of each calendar year)
	$: yearTicks = (() => {
		const seen = new Set<number>();
		return chartData
			.filter((d) => {
				const year = new Date(d.timestamp).getFullYear();
				if (seen.has(year)) return false;
				seen.add(year);
				return true;
			})
			.map((d) => d.timestamp)
			.filter((ts, i, all) => i === all.length - 1 || all[i + 1] - ts >= MIN_YEAR_TICK_GAP);
	})();

	// End labels data with values (only for visible series)
	$: labelData =
		data.length > 0
			? visibleSeriesConfigs.map((series) => {
					const validRows = data.filter((d) => d[series.key] != null);
					const lastRow = validRows[validRows.length - 1];
					const value = (lastRow?.[series.key] as number) || 0;
					return {
						key: series.key,
						label: series.label,
						color: series.color,
						colorDark: series.colorDark,
						x: lastRow?.date.getTime() || 0,
						y: value,
						displayValue: `${formatNumber(value * 100, 1)} %`
					};
				})
			: [];

	// Resolve label positions to avoid overlaps
	function resolveOverlaps(
		labels: typeof labelData,
		yScale: (v: number) => number,
		minSpacing: number = 18
	): Array<(typeof labelData)[0] & { adjustedY: number }> {
		if (labels.length === 0) return [];

		// Sort by y position (descending value = ascending screen position)
		const sorted = [...labels]
			.map((l) => ({ ...l, adjustedY: yScale(l.y) }))
			.sort((a, b) => a.adjustedY - b.adjustedY);

		// Push overlapping labels apart
		for (let i = 1; i < sorted.length; i++) {
			const prev = sorted[i - 1];
			const curr = sorted[i];
			const overlap = prev.adjustedY + minSpacing - curr.adjustedY;
			if (overlap > 0) {
				curr.adjustedY = prev.adjustedY + minSpacing;
			}
		}

		// If labels went off the bottom, push them back up from below, moving only those that
		// would overlap: labels far above (e.g. Benzin, Diesel) stay next to their line end
		const limit = yScale(0) - 10;
		const last = sorted[sorted.length - 1];
		if (last.adjustedY > limit) last.adjustedY = limit;
		for (let i = sorted.length - 2; i >= 0; i--) {
			const below = sorted[i + 1].adjustedY - minSpacing;
			if (sorted[i].adjustedY > below) sorted[i].adjustedY = below;
		}

		return sorted;
	}

	// Format functions
	function formatDate(timestamp: number): string {
		const date = new Date(timestamp);
		// For Bestand (yearly), show just year; for Neuzulassungen (monthly), show month + year
		if (activeMode === 'bestand') {
			return date.getFullYear().toString();
		}
		return date.toLocaleDateString('de-DE', { month: 'short', year: '2-digit' });
	}

	function formatPercent(value: number): string {
		return `${(value * 100).toFixed(0)}%`;
	}

	// Track region candidates for reactivity (stringified for comparison)
	$: regionCandidatesKey = JSON.stringify(regionCandidates.map(c => c.id));

	// Check availability when region candidates change or region loading completes
	$: if (!regionLoading && regionCandidatesKey !== undefined) {
		checkAvailability();
	}

	async function checkAvailability() {
		loading = true;
		availabilityChecked = false;

		try {
			const availability = await checkDataAvailabilityWithFallback(regionCandidates);
			hasBestand = availability.hasBestand;
			hasNeuzulassungen = availability.hasNeuzulassungen;
			bestandRegion = availability.bestandRegion;
			neuzulassungenRegion = availability.neuzulassungenRegion;
			availabilityChecked = true;

			// If no data is available at all, report hasData: false
			if (!hasBestand && !hasNeuzulassungen) {
				data = [];
				categories = [];
				seriesConfigs = [];
				const emptyChartData = buildChartData([], [], new Date().toISOString(), activeRegion, 'neuzulassungen', false);
				onChartData?.(emptyChartData);
				loading = false;
				return;
			}

			// Apply preset if that mode has data; otherwise default to Neuzulassungen.
			// presetMode is a hint only — modeViews always shows all available modes.
			if (presetMode === 'bestand' && hasBestand) {
				activeMode = 'bestand';
			} else if (presetMode === 'neuzulassungen' && hasNeuzulassungen) {
				activeMode = 'neuzulassungen';
			} else if (hasNeuzulassungen) {
				activeMode = 'neuzulassungen';
			} else {
				activeMode = 'bestand';
			}

			// Note: loadData() will be triggered by the reactive statement when availabilityChecked becomes true
		} catch (e) {
			console.error('[VehicleRegistrations] Error checking availability:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			loading = false;
		}
	}

	// Load data when mode changes (after availability check)
	$: if (availabilityChecked && activeMode) {
		loadData();
	}

	// Current data region (may differ from selected region due to fallback)
	let currentDataRegion: { id: string; name: string } | null = null;

	async function loadData() {
		loading = true;
		error = null;

		try {
			const result = await fetchDataWithFallback(regionCandidates, params);

			if (!result) {
				data = [];
				categories = [];
				seriesConfigs = [];
				currentDataRegion = null;
				const emptyChartData = buildChartData([], [], new Date().toISOString(), activeRegion, activeMode, false);
				onChartData?.(emptyChartData);
				loading = false;
				return;
			}

			data = result.data;
			categories = result.categories;
			seriesConfigs = buildSeriesConfigs(categories);
			currentDataRegion = { id: result.regionId, name: result.regionName };

			// Create a region object for the data source (may be a parent region)
			const matchedCandidate = regionCandidates.find((c) => c.id === result.regionId);
			const dataRegion: Region = {
				id: result.regionId,
				name: result.regionName,
				layer: matchedCandidate?.layer || 'unknown'
			} as Region;

			// Build fallback info if showing data from a different region (compare IDs, not names)
			const fallbackInfo = activeRegion?.layer && result.regionId !== activeRegion.id
				? {
						originalRegionName: activeRegion.name,
						dataRegionName: result.regionName,
						originalLayerLabel: activeRegion.layer_label || '',
						dataLayerLabel: result.regionLayerLabel || '',
						originalLayer: activeRegion.layer,
						dataLayer: regionCandidates.find((c) => c.id === result.regionId)?.layer || ''
					}
				: undefined;

			const privacyNote = t(page.data.translations, 'ui.card.privacyNote');
			const builtChartData = buildChartData(
				data,
				categories,
				result.updateDate,
				dataRegion,
				activeMode,
				true,
				{ hasBestand, hasNeuzulassungen },
				result.source,
				fallbackInfo,
				result.regionLayerLabel,
				result.hasPrivacySuppression,
				privacyNote
			);
			onChartData?.(builtChartData);
		} catch (e) {
			console.error('[VehicleRegistrations] Error:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			data = [];
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}
</script>

<div bind:this={containerEl} bind:clientWidth={containerWidth} class="vehicle-registrations">
	<!-- Settings: mode switch (only when both modes have data) and region drilldown; outside
	     the loading state so focus stays on the dropdown while data reloads -->
	{#if showSwitch || showDrilldown}
		<ChartSettings>
			{#if showSwitch}
				<Switch
					type="small"
					views={modeViews}
					activeView={activeMode}
					on:itemClick={(event) => {
						activeMode = event.detail;
					}}
				/>
			{/if}
			{#if showDrilldown}
				<div class="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-2">
					<RegionDrilldown
						{region}
						activeId={activeRegion?.id ?? null}
						onSelect={selectRegion}
						depth={drilldownDepth}
						levelsAbove
					/>
				</div>
			{/if}
		</ChartSettings>
	{/if}

	{#if loading || regionLoading}
		<div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if error}
		<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
	{:else if data.length === 0}
		<div class="h-[300px] flex items-center justify-center text-gray-500">
			Keine Daten verfügbar
		</div>
	{:else}
		<Chart
			data={chartData}
			x="timestamp"
			y={categories}
			xType="linear"
			height={300}
			yMin={0}
			{yMax}
			margin={chartMargin}
		>
			<svelte:fragment
				slot="default"
				let:xScale
				let:yScale
				let:innerWidth
				let:innerHeight
				let:hover
			>
				<!-- Grid and axes -->
				<AxisY
					{yScale}
					{innerWidth}
					{innerHeight}
					format={formatPercent}
					unit=""
					gridLines={true}
				/>
				<AxisX
					{xScale}
					xDomain={[xMin, xMax]}
					{innerWidth}
					{innerHeight}
					format={formatDate}
					tickCount={activeMode === 'bestand' ? 0 : 6}
					forceTicks={activeMode === 'bestand' ? yearTicks : []}
				/>

				<!-- Lines for each category (non-highlighted first, then highlighted on top) -->
				{@const sortedSeries = [...visibleSeriesConfigs].sort((a, b) => {
					if (a.key === activeHighlight) return 1;
					if (b.key === activeHighlight) return -1;
					return 0;
				})}
				{#each sortedSeries as series}
					{@const seriesData = chartData
						.map((d) => ({
							timestamp: d.timestamp,
							value: d[series.key]
						}))
						.filter((d) => d.value != null)}
					{@const isHighlighted = series.key === activeHighlight}
					<!-- All lines at full strength (3:1 against the card); only hovering another series dims them -->
					{@const isDimmed = hoveredSeries !== null && series.key !== hoveredSeries}

					<g
						class="transition-opacity duration-200 text-[var(--c)] dark:text-[var(--cd)]"
						style="--c: {series.color}; --cd: {series.colorDark || series.color}"
						opacity={isDimmed ? 0.25 : 1}
					>
						<Line
							data={seriesData}
							x="timestamp"
							y="value"
							{xScale}
							{yScale}
							stroke="currentColor"
							strokeWidth={isHighlighted ? 2.5 : 2}
							curve="monotone"
							dotRadius={1.5}
							{hover}
						/>
					</g>
				{/each}

				<!-- End labels with values (resolved to avoid overlap) -->
				{@const resolvedLabels = resolveOverlaps(labelData, yScale, isMobile ? 14 : 18)}
				{#each resolvedLabels as label}
					{@const labelX = xScale(label.x)}
					{@const originalY = yScale(label.y)}
					{@const isHighlighted = label.key === activeHighlight}
					{@const isDimmed = hoveredSeries !== null && label.key !== hoveredSeries}
					{@const isMain = label.key === defaultHighlight}
					{#if labelX != null}
					<!-- Dot, connector and text in the colour of the line, all at full strength;
					     only Elektro in bold -->
					<g
						class="text-[var(--c)] dark:text-[var(--cd)] transition-opacity duration-200"
						style="--c: {label.color}; --cd: {label.colorDark || label.color}"
						opacity={isDimmed ? 0.3 : 1}
					>
						<!-- Connector from the line end to the label, if the label was moved -->
						{#if Math.abs(label.adjustedY - originalY) > 2}
							<line
								x1={labelX}
								y1={originalY}
								x2={labelX + 6}
								y2={label.adjustedY}
								stroke="currentColor"
								stroke-width="1"
							/>
						{/if}
						<!-- Dot at data point -->
						<circle
							cx={labelX}
							cy={originalY}
							r={isHighlighted ? 4 : 3}
							fill="currentColor"
							class="transition-all duration-200"
						/>
						<!-- Label text (interactive): the line colour, lightened in dark mode and darkened in
						     light mode only as far as needed for 4.5:1 text contrast -->
						<!-- Elektro stands out: semibold and 1px larger than the other labels -->
						<text
							x={labelX + 8}
							y={label.adjustedY}
							font-size={(isMobile ? 11 : 13) + (isMain ? 1 : 0)}
							font-weight={isMain ? '600' : '400'}
							dominant-baseline="middle"
							fill="currentColor"
							class="cursor-pointer select-none [fill:oklch(from_var(--c)_min(l,0.5)_c_h)] dark:[fill:oklch(from_var(--cd)_max(l,0.74)_c_h)]"
							on:mouseenter={() => (hoveredSeries = label.key)}
							on:mouseleave={() => (hoveredSeries = null)}
							role="button"
							tabindex="0"
							on:focus={() => (hoveredSeries = label.key)}
							on:blur={() => (hoveredSeries = null)}
						>
							{label.label} ({label.displayValue})
						</text>
					</g>
					{/if}
				{/each}
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover>
				{#if hover.x !== null}
					{@const timestamp = hover.x}
					{@const date = new Date(timestamp)}
					{@const point = chartData.find((d) => d.timestamp === timestamp)}
					{@const items = point
						? visibleSeriesConfigs
								.map((s) => {
									const value = point[s.key];
									return typeof value === 'number'
										? {
												label: s.label,
												value: `${formatNumber(value * 100, 1)} %`,
												color: s.color
											}
										: null;
								})
								.filter(Boolean)
						: []}

					<Tooltip
						visible={true}
						x={hover.clientX}
						y={hover.clientY}
						title={isMonthlyData
							? date.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })
							: date.getFullYear().toString()}
						{items}
						container={containerEl}
					/>
				{/if}
			</svelte:fragment>
		</Chart>
	{/if}
</div>

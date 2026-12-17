<!-- $lib/components/charts/custom/emissionsBySector/index.svelte -->
<script lang="ts">
	import { graphicFillVars } from '$lib/utils/themedColor';
	import { page } from '$app/state';
	import { fade } from 'svelte/transition';
	import { scaleLinear } from 'd3-scale';
	import { onMount } from 'svelte';
	import { PUBLIC_VERSION } from '$env/static/public';
	import { getFallbackParentIds, isForeignAggregate, aggregatesLast } from '$lib/utils/regionAggregation';
	import formatNumber from '$lib/stores/formatNumber';
	import type { ChartData } from '$lib/components/charts/types';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import { t } from '$lib/utils/t';
	import {
		fetchEmissionsData,
		buildChartData,
		computeInfoTextPlaceholders,
		transformForPerCapita,
		transformToDisplayUnit,
		shouldUseMegatons,
		groupAndStack,
		getClimateTargets,
		getDisplayedCategories,
		sortCategoryOrderByFirstYear,
		isNetZeroTarget,
		type RegionResult,
		type YearGroup,
		type PageRegionContext
	} from './config';
	import TargetLabels from './TargetLabels.svelte';
	import {
		getTargetLabels,
		getTargetNote,
		formatReduction,
		hasReduction,
		firstNetZeroYear
	} from './targetLabels';
	import { computeTrend } from './trend';
	import { getSectorIcon } from './sectorIcons';

	// Props from Card slot
	export let region: any = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	// Additional props
	export let v: Record<string, string> = {};

	// Chart configuration
	const height = 320;
	const horizontalHeight = 96;
	const margin = { top: 24, right: 20, bottom: 30, left: 32 };

	// State
	let containerEl: HTMLElement;
	// Space above the bars for target labels that don't fit into the top margin (narrow screens)
	let labelOverflow = 0;
	let sectorLabelOverflow = 0;
	let targetSummary: { year: number; text: string }[] = [];
	let sectorTargetSummary: { year: number; text: string }[] = [];
	// Annotations that would reach far above the plot (narrow screens) become a list below the
	// chart instead of being cut off (WCAG 1.4.10); a little overflow is absorbed by padding
	const MAX_LABEL_PAD = 40;
	$: listTargets = Math.max(labelOverflow, sectorLabelOverflow) > MAX_LABEL_PAD;
	$: labelPad = isHorizontal || listTargets ? 0 : Math.max(labelOverflow, sectorLabelOverflow);
	let width = 0;

	let views: { key: string; label: string }[] = [];
	let activeLayer: string | null = null;
	let results: RegionResult[] = [];
	let loading = true;
	let showPerCapita = false;
	let dataFetched = false;
	let populationByYear: Record<string, Record<number, number>> = {};
	let activeCategory = 'all';
	let infoTextPlaceholders: Record<string, string | number | boolean> = {};

	// Hover state
	let hoveredYear: number | null = null;
	let hoveredSector: string | null = null;
	let hoveredProjection = false;
	let hoverClientX = 0;
	let hoverClientY = 0;

	// Layer hierarchy (smallest/most local first)
	const layerHierarchy = [
		'municipality',
		'gemeinde',
		'district',
		'bezirk',
		'kreis',
		'landkreis',
		'city',
		'stadt',
		'region',
		'regierungsbezirk',
		'bundesland',
		'state',
		'gruppe',
		'country',
		'land'
	];

	// Get priority for a layer (lower = more local = preferred)
	function getLayerPriority(layer: string): number {
		const lowerLayer = layer.toLowerCase();
		const index = layerHierarchy.findIndex((l) => lowerLayer.includes(l));
		return index === -1 ? 999 : index;
	}

	// Region candidates: prioritize region prop (from Card/RegionProvider, which handles URL params),
	// fall back to page context, then default to country-level (AT for Austria, DE for Germany)
	$: regionFromProp = region?.id;
	$: regionParentsFromProp = region?.parents?.map((p: any) => p.id) || [];
	$: currentId = regionFromProp || page.data?.page?.id;
	$: parentIds = regionFromProp
		? regionParentsFromProp
		: page.data?.page?.parents?.map((p: any) => p.id) || [];
	// Default region based on version (AT for Austria, DE for Germany)
	$: defaultRegion = PUBLIC_VERSION === 'at' ? 'AT' : 'DE';
	$: regionCandidates = [currentId, ...parentIds].filter(Boolean);
	// If no region candidates found (e.g., standalone chart page), use default
	$: if (regionCandidates.length === 0) {
		regionCandidates = [defaultRegion];
	}

	// Fetch data when region candidates are available and region is done loading
	$: if (regionCandidates.length > 0 && !dataFetched && !regionLoading) {
		dataFetched = true;
		loadData();
	}

	async function loadData() {
		loading = true;
		try {
			const { results: fetchedResults, populationByYear: fetchedPopulation } =
				await fetchEmissionsData(
					currentId
						? [currentId, ...(await getFallbackParentIds(currentId, parentIds))]
						: regionCandidates
				);

			results = fetchedResults;
			populationByYear = fetchedPopulation;

			// Compute static info-text placeholders once from page region context
			const pageRegionContext: PageRegionContext | null = region
				? { name: region.name, layer: region.layer, parents: region.parents }
				: null;
			infoTextPlaceholders = computeInfoTextPlaceholders(aggregatesLast(results, currentId), pageRegionContext);

			// Sort views by layer hierarchy (smallest/most local first)
			views = results
				.map((r) => ({
					key: r.key,
					label: r.label,
					// aggregate regions of other pages (e.g. a Metropolregion on a member's page) go last
					priority: isForeignAggregate({ id: r.id, layer: r.key }, currentId)
						? 10_000
						: getLayerPriority(r.layer_label)
				}))
				.sort((a, b) => a.priority - b.priority)
				.map(({ key, label }) => ({ key, label }));

			// Select smallest available layer
			activeLayer = filteredViews[0]?.key ?? views[0]?.key ?? null;

			// Signal no data if results are empty
			if (fetchedResults.length === 0) {
				onChartData?.({ raw: [], hasData: false, table: { columns: [], rows: [], filename: '' }, placeholders: {}, meta: {} });
			}
		} catch (error) {
			console.error('Error fetching emissions data:', error);
			results = [];
			onChartData?.({ raw: [], hasData: false, table: { columns: [], rows: [], filename: '' }, placeholders: {}, meta: {} });
		} finally {
			loading = false;
		}
	}

	function updateChartData(
		climateNeutralityText: string | null = null,
		horizontalMode: boolean = false,
		yearForSingleYear: number | null = null
	) {
		if (onChartData && results.length > 0 && activeLayer) {
			const selectedResult = results.find((r) => r.key === activeLayer);
			if (selectedResult) {
				// First apply per-capita if needed
				const perCapitaData = showPerCapita
					? transformForPerCapita(
							selectedResult.data,
							getPopulationForRegion(selectedResult.id),
							selectedResult.population
						)
					: selectedResult.data;
				// Then convert to megatons for display if values are large (only when not per-capita)
				const useMegatons = !showPerCapita && shouldUseMegatons(selectedResult.data);
				const displayData = transformToDisplayUnit(perCapitaData, useMegatons);
				// Get sorted category order for table column sorting
				const categoryOrderForTable = sortCategoryOrderByFirstYear(displayData, selectedResult.categoryOrder);
				const chartData = buildChartData(
					displayData,
					selectedResult,
					showPerCapita,
					useMegatons,
					page.data.translations,
					climateNeutralityText,
					infoTextPlaceholders,
					horizontalMode,
					yearForSingleYear,
					categoryOrderForTable
				);
				onChartData(chartData);
			}
		}
	}

	// Filter views based on current page context (maintains sort order)
	$: filteredViews = (() => {
		if (results.length > 0) {
			const currentRegion = results.find((r) => r.name.includes('Hamburg'));
			if (currentRegion) {
				return views.filter((v) => v.label.includes('Stadtstaaten'));
			}
		}
		return views;
	})();

	// Map pin on the selected region, as in the region picker of the energy charts
	// The regions with data, in the region menu of the other charts
	$: regionOptions = filteredViews.map((v) => ({
		id: v.key,
		name: v.label,
		layer_label: results.find((r) => r.key === v.key)?.layer_label ?? null
	}));

	// Auto-select appropriate view
	$: if (
		filteredViews.length > 0 &&
		(!activeLayer || !filteredViews.find((v) => v.key === activeLayer))
	) {
		activeLayer = filteredViews[0]?.key ?? null;
	}

	// Reset to sectors overview when switching layers (regions)
	$: if (activeLayer) {
		activeCategory = 'all';
	}

	// Helper to get population for a specific region
	function getPopulationForRegion(regionId: string): Record<number, number> {
		return populationByYear[regionId] || {};
	}

	// Current selected region
	$: selectedRegion = results.find((r) => r.key === activeLayer) || null;

	// Determine if we should display in megatons (only when not per-capita and values are large)
	$: useMegatons =
		selectedRegion && !showPerCapita ? shouldUseMegatons(selectedRegion.data) : false;

	// Transformed and processed data for current selection
	$: currentData = selectedRegion
		? (() => {
				const perCapitaData = showPerCapita
					? transformForPerCapita(
							selectedRegion.data,
							getPopulationForRegion(selectedRegion.id),
							selectedRegion.population
						)
					: selectedRegion.data;
				return transformToDisplayUnit(perCapitaData, useMegatons);
			})()
		: [];

	// Sort category order by first-year value (biggest at bottom, uniform across all years)
	$: sortedCategoryOrder = selectedRegion
		? sortCategoryOrderByFirstYear(currentData, selectedRegion.categoryOrder)
		: [];

	$: grouped = selectedRegion ? groupAndStack(currentData, sortedCategoryOrder) : [];
	$: climateTargets = selectedRegion
		? transformToDisplayUnit(
				getClimateTargets(
					selectedRegion.data,
					getPopulationForRegion(selectedRegion.id),
					selectedRegion.population,
					showPerCapita
				),
				useMegatons
			)
		: [];
	// Reduction labels for targets ("−65 % ggü. 1990"), only for target rows that declare a reference year
	$: targetLabels = selectedRegion ? getTargetLabels(selectedRegion.data) : [];
	$: if (!targetLabels.length) labelOverflow = 0;
	$: targetNote = getTargetNote(targetLabels);
	$: displayedCategories = selectedRegion
		? getDisplayedCategories(selectedRegion.data, sortedCategoryOrder)
		: [];

	// Determine chart mode
	$: barData = currentData.filter((d) => d.source !== 'climate-target' && d.category !== 'total');
	$: uniqueYears = new Set(barData.map((d) => d.year));
	$: isHorizontal = uniqueYears.size === 1 && barData.length > 1;
	$: singleYear = isHorizontal ? [...uniqueYears][0] : null;

	// Check if we only have climate targets but no historical data
	$: hasOnlyClimateTargets = selectedRegion && barData.length === 0 && climateTargets.length > 0;

	// Dimensions
	$: innerWidth = Math.max(0, width - margin.left - margin.right);
	$: innerHeight = Math.max(
		0,
		(isHorizontal ? horizontalHeight : height) - margin.top - margin.bottom
	);

	// Years and scales for vertical chart
	$: historicYears = grouped.map((g) => g.year);
	$: allYears = [...new Set([...historicYears, ...climateTargets.map((t) => t.year)])].sort(
		(a, b) => a - b
	);
	$: minYear = allYears.length > 0 ? Math.min(...allYears) : 2000;
	$: maxYear = allYears.length > 0 ? Math.max(...allYears) : 2030;
	$: barWidth =
		innerWidth > 0 ? Math.max(4, Math.round(innerWidth / (maxYear - minYear + 1)) - 4) : 10;

	// Y domain based on active category (include nowcast values in max calculation)
	$: visibleMax = (() => {
		if (activeCategory === 'all') {
			const maxTotal = Math.max(...grouped.map((g) => g.total), 0);
			const maxNowcast = Math.max(...grouped.map((g) => g.nowcast ?? 0), 0);
			return Math.max(maxTotal, maxNowcast) * 1.1;
		} else {
			return (
				Math.max(
					...grouped.map((g) => g.sectors.find((s) => s.sector === activeCategory)?.value ?? 0),
					0
				) * 1.1
			);
		}
	})();

	$: xScale = scaleLinear()
		.domain([minYear, maxYear])
		.range([barWidth / 2 + 8, innerWidth - barWidth / 2]);
	// Use nice() to ensure clean tick values and that the top gridline is above max data
	$: yScale = scaleLinear().domain([0, visibleMax]).nice().range([innerHeight, 0]);

	// Horizontal chart scales
	$: horizontalTotal = barData.reduce((sum, d) => sum + d.value, 0);
	$: horizontalXScale = scaleLinear().domain([0, horizontalTotal]).range([0, width]);
	$: horizontalStackedData = (() => {
		let offset = 0;
		return barData.map((d) => {
			const item = { ...d, xOffset: offset };
			offset += d.value;
			return item;
		});
	})();

	// Unit label
	$: unit = showPerCapita ? 't CO₂eq pro Kopf' : useMegatons ? 'Mt CO₂eq' : 't CO₂eq';

	// Data source and update date (from actual data)
	$: dataSource = currentData.find((d) => d.source !== 'climate-target')?.source || null;
	$: dataUpdate = currentData.find((d) => d.source !== 'climate-target')?.update || null;

	// Latest data
	$: latestYear = historicYears.length > 0 ? Math.max(...historicYears) : null;
	$: latestData = latestYear ? grouped.find((g) => g.year === latestYear) : null;
	$: latestTotal = latestData?.total ?? 0;
	$: lastTarget = climateTargets.length > 0 ? climateTargets[climateTargets.length - 1] : null;
	// Target path: up to the region's own climate-neutrality target, not on to a national one
	$: pathEndYear = firstNetZeroYear(climateTargets);
	$: pathTargets =
		pathEndYear === null ? climateTargets : climateTargets.filter((t) => t.year <= pathEndYear);

	// 5-Jahres-Trend: latest total (or the selected sector's value) continued at the average
	// yearly change of the last 5 years, up to the last climate target
	$: trendSeries =
		activeCategory === 'all'
			? grouped
			: grouped.map((g) => ({
					year: g.year,
					total: g.sectors.find((s) => s.sector === activeCategory)?.value ?? 0
				}));
	$: trend =
		!isHorizontal && lastTarget && latestYear !== null
			? computeTrend(trendSeries, latestYear, lastTarget.year, '5')
			: null;
	// In a single-sector view, the climate-neutrality target is marked at zero
	// ("Klimaneutralität", no percentage — the region's targets are not split by sector)
	$: sectorNeutralLabels =
		activeCategory !== 'all' && !isHorizontal
			? targetLabels
					.filter((l) => l.netZero)
					.map((l) => ({ ...l, reductionPercent: null, baseYear: null }))
			: [];
	$: sectorNeutralTargets = sectorNeutralLabels.map((l) => ({ year: l.year, value: 0 }));
	$: if (!sectorNeutralLabels.length) sectorLabelOverflow = 0;
	$: trendEnd = trend && trend.points.length >= 2 ? trend.points[trend.points.length - 1] : null;
	$: trendReachesZero = !!trend && trend.zeroYear !== null && trend.zeroYear <= trend.targetYear;
	// Trend label at the line's end, right-aligned left of the end point; it may cross the line.
	// y = baseline of its first line, width = rough text width (12px semibold)
	$: trendLabel = trendEnd
		? {
				x: xScale(trendEnd.year) - 8,
				y: yScale(trendEnd.value) - (trendReachesZero ? 24 : 6),
				width: 96
			}
		: null;
	// Pixel y the target annotations must stay above at plot x: the trend line and its label
	$: trendAvoid = trend
		? (x: number) => {
				let top: number | null = null;
				const year = xScale.invert(x);
				if (trendEnd && year >= trend.endYear && year <= trendEnd.year) {
					top = yScale(trend.valueAt(year));
				}
				if (trendLabel && x >= trendLabel.x - trendLabel.width && x <= trendLabel.x + 8) {
					top = Math.min(top ?? Infinity, trendLabel.y - 12);
				}
				return top;
			}
		: null;
	$: unitShort = showPerCapita ? 't' : useMegatons ? 'Mt' : 't';

	// Check if we have any nowcast data
	$: hasNowcast = grouped.some((g) => g.nowcast != null && g.nowcast > 0);

	// Per-capita availability
	$: allowPerCapita = PUBLIC_VERSION === 'de';
	$: canShowPerCapita = results.some(
		(r) => r.population || Object.keys(getPopulationForRegion(r.id)).length > 0
	);

	// Climate neutrality text for dynamic heading placeholder
	$: climateNeutrality =
		lastTarget && activeCategory === 'all' && !isHorizontal && selectedRegion
			? `Bis ${lastTarget.year} möchte ${selectedRegion.name} ${isNetZeroTarget(lastTarget) ? 'Klimaneutralität' : formatNumber(lastTarget.value) + ' ' + unit} erreichen.`
			: null;

	// Update chart data when selection, climateNeutrality, or chart mode changes
	$: if (activeLayer && results.length > 0) {
		if (hasOnlyClimateTargets) {
			// Signal to Card that there's no data to display (only climate targets, no historical data)
			onChartData?.({ raw: [], hasData: false, table: { columns: [], rows: [], filename: '' }, placeholders: {}, meta: {} });
		} else {
			updateChartData(climateNeutrality, isHorizontal, singleYear);
		}
	}

	// Switch options
	// Circle icon for category colors
	const circleIcon =
		'<svg width="8" height="8" viewBox="0 0 8 8"><circle cx="4" cy="4" r="4" fill="currentColor"/></svg>';
	$: switchOptions = [
		{ key: 'all', label: t(page.data.translations, 'domain.sector.sectors') },
		...displayedCategories.map((c) => ({
			...c,
			iconComponent: getSectorIcon(c.key),
			icon: circleIcon // fallback for categories without a Tabler icon
		}))
	];

	// Tooltip data
	$: tooltipData = (() => {
		if (isHorizontal) {
			if (hoveredSector === null) return null;
			const sector = horizontalStackedData.find((d) => d.category === hoveredSector);
			if (!sector) return null;
			return {
				title: sector.category_label || sector.category,
				items: [
					{
						label: String(singleYear),
						value: `${formatNumber(sector.value)} ${unit}`,
						color: sector.category_color
					}
				]
			};
		} else {
			// Handle projection area hover
			if (hoveredProjection && climateTargets.length >= 2) {
				const baseTarget = climateTargets[0];
				const goalTarget = climateTargets[climateTargets.length - 1];
				return {
					title: t(page.data.translations, 'domain.emissions.projectionPath') || 'Zielpfad',
					items: [
						{
							label: `${baseTarget.year}`,
							value: `${formatNumber(baseTarget.value)} ${unit}`,
							color: '#6b7280'
						},
						{
							label: `${goalTarget.year} (${t(page.data.translations, 'domain.emissions.target') || 'Ziel'})`,
							value: goalTarget.value === 0
								? t(page.data.translations, 'domain.emissions.climateNeutral') || 'Klimaneutral'
								: `${formatNumber(goalTarget.value)} ${unit}`,
							color: '#6b7280'
						}
					]
				};
			}

			if (hoveredYear === null) return null;

			// Check if hovering over a climate target year
			const targetData = climateTargets.find((t) => t.year === hoveredYear);
			const yearData = grouped.find((g) => g.year === hoveredYear);

			// If it's only a climate target (no historic data for this year)
			if (targetData && !yearData) {
				const targetLabel = targetLabels.find((l) => l.year === hoveredYear);
				return {
					title: `${hoveredYear} (${t(page.data.translations, 'domain.emissions.target') || 'Ziel'})`,
					items: [
						...(targetLabel && hasReduction(targetLabel)
							? [
									{
										label: targetLabel.netZero ? 'Klimaneutralität' : 'Reduktionsziel',
										value: formatReduction(targetLabel),
										color: '#374151'
									}
								]
							: []),
						{
							label: t(page.data.translations, 'domain.emissions.targetValue') || 'Zielwert',
							value: targetData.value === 0
								? t(page.data.translations, 'domain.emissions.climateNeutral') || 'Klimaneutral'
								: `${formatNumber(targetData.value)} ${unit}`,
							color: '#6b7280'
						},
						...(trend
							? [
									{
										label: '5-Jahres-Trend',
										value: `${formatNumber(trend.valueAt(hoveredYear))} ${unit}`,
										color: '#CB181D'
									}
								]
							: [])
					]
				};
			}

			if (!yearData) return null;

			if (activeCategory === 'all') {
				const sectorItems = yearData.sectors
					.filter((s) => s.value > 0)
					.sort((a, b) => {
						const aIdx = sortedCategoryOrder.indexOf(a.sector);
						const bIdx = sortedCategoryOrder.indexOf(b.sector);
						return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
					})
					.map((s) => ({
						label: s.label,
						value: `${formatNumber(s.value)} ${unit}`,
						color: s.color
					}));

				// Build items array with total first, then sectors, then optional nowcast
				const items = [
					...(yearData.total > 0
						? [
								{
									label: t(page.data.translations, 'table.total'),
									value: `${formatNumber(yearData.total)} ${unit}`,
									color: '#374151'
								}
							]
						: []),
					...sectorItems,
					...(yearData.nowcast != null && yearData.nowcast > 0
						? [
								{
									label: t(page.data.translations, 'domain.emissions.nowcast') || 'Nowcast',
									value: `${formatNumber(yearData.nowcast)} ${unit}`,
									color: '#6b7280'
								}
							]
						: [])
				];

				return {
					title: `${hoveredYear}`,
					items
				};
			} else {
				const sector = yearData.sectors.find((s) => s.sector === activeCategory);
				if (!sector || sector.value === 0) return null;
				return {
					title: `${hoveredYear}`,
					items: [
						{
							label: sector.label,
							value: `${formatNumber(sector.value)} ${unit}`,
							color: sector.color
						}
					]
				};
			}
		}
	})();

	// Mouse handlers
	function handleMouseMove(e: MouseEvent, year: number) {
		hoveredYear = year;
		hoverClientX = e.clientX;
		hoverClientY = e.clientY;
	}

	function handleHorizontalMouseMove(e: MouseEvent, category: string) {
		hoveredSector = category;
		hoverClientX = e.clientX;
		hoverClientY = e.clientY;
	}

	function handleMouseLeave() {
		hoveredYear = null;
		hoveredSector = null;
		hoveredProjection = false;
	}

	function handleProjectionMouseMove(e: MouseEvent) {
		hoveredProjection = true;
		hoveredYear = null;
		hoverClientX = e.clientX;
		hoverClientY = e.clientY;
	}

	// Resize observer
	let ro: ResizeObserver | null = null;

	onMount(() => {
		ro = new ResizeObserver((entries) => {
			for (const entry of entries) {
				const newWidth = entry.contentRect.width;
				if (newWidth > 0) {
					width = newWidth;
				}
			}
		});

		return () => {
			ro?.disconnect();
		};
	});

	// Observe container when it becomes available
	$: if (containerEl && ro) {
		ro.observe(containerEl);
	}
</script>

{#if loading || regionLoading}
	<p class="text-sm text-gray-500">{t(page.data.translations, 'status.loadingEmissions')}</p>
{:else if results.length === 0 || (selectedRegion && hasOnlyClimateTargets)}
	<!-- No data: render nothing, Card/page will hide this chart based on hasData: false -->
{:else if selectedRegion}
	<ChartSettings>
		<!-- Layer switch -->
		{#if filteredViews.length > 1}
			<div class="">
				<RegionDrilldown
					region={null}
					options={regionOptions}
					activeId={activeLayer}
					onSelect={(r) => (activeLayer = r.id)}
				/>
			</div>
		{/if}

		<!-- Per-capita toggle -->
		{#if allowPerCapita && canShowPerCapita}
			<label
				class="flex gap-2 text-sm items-center cursor-pointer {showPerCapita
					? 'text-gray-700 dark:text-gray-300'
					: 'text-gray-600 dark:text-gray-400'}"
				transition:fade
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="h-5 w-5"
					viewBox="0 0 24 24"
					stroke-width="2"
					stroke="currentColor"
					fill="none"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<circle cx="9" cy="7" r="4" /><path d="M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2" /><path
						d="M16 3.13a4 4 0 0 1 0 7.75"
					/><path d="M21 21v-2a4 4 0 0 0 -3 -3.85" />
				</svg>
				<span>{t(page.data.translations, 'ui.emissions.perCapita')}</span>
				<input
					type="checkbox"
					bind:checked={showPerCapita}
					class="ml-1"
				/>
			</label>
		{/if}
	</ChartSettings>

	<!-- Chart container -->
	<div
		bind:this={containerEl}
		class="relative select-none w-full"
		style="height: {(isHorizontal ? horizontalHeight : height) + labelPad}px; padding-top: {labelPad}px;"
	>
		{#if width > 0}
			{#if isHorizontal}
				<!-- Horizontal stacked bar -->
				<svg {width} height={horizontalHeight}>
					{#each horizontalStackedData as d}
						<rect
							x={horizontalXScale(d.xOffset)}
							y={0}
							width={Math.max(0, horizontalXScale(d.value))}
							height={horizontalHeight}
							fill={d.category_color}
							style={graphicFillVars(d.category_color)}
							transform="translate(0,{margin.top})"
							opacity={hoveredSector === null || hoveredSector === d.category ? 1 : 0.4}
							class="transition-opacity cursor-pointer fill-[color:var(--graphic-fill)] dark:fill-[color:var(--graphic-fill-dark)]"
							role="presentation"
								on:mouseenter={(e) => handleHorizontalMouseMove(e, d.category)}
							on:mousemove={(e) => {
								hoverClientX = e.clientX;
								hoverClientY = e.clientY;
							}}
							on:mouseleave={handleMouseLeave}
						/>
					{/each}
				</svg>
			{:else}
				<!-- Vertical stacked bars -->
				<svg {width} {height} class="overflow-visible">
					<!-- X axis -->
					<g transform="translate({margin.left},{margin.top + innerHeight})">
						{#each xScale.ticks(width > 600 ? 10 : 5) as tick}
							<g transform="translate({xScale(tick)}, 0)" class="text-xs">
								<line y2={5} class="stroke-current opacity-10" />
								<text
									y={18}
									text-anchor="middle"
									fill="currentColor"
									stroke-width="3"
									stroke-linejoin="round"
									class="opacity-70 stroke-white [paint-order:stroke] dark:stroke-black"
									>{tick}</text
								>
							</g>
						{/each}
					</g>

					<!-- Y axis -->
					<g transform="translate(0,{margin.top})">
						{#each yScale.ticks() as tick, i}
							{@const isLast = i === yScale.ticks().length - 1}
							<g transform="translate(0, {yScale(tick)})" class="text-xs">
								<!-- Top gridline starts after the unit label to avoid intersection -->
								<line x1={isLast ? margin.left + 70 : margin.left} x2={width} class="stroke-current opacity-10" />
								<text
									x={margin.left - 4}
									dominant-baseline="middle"
									text-anchor="end"
									fill="currentColor"
									stroke-width="3"
									stroke-linejoin="round"
									class="opacity-70 stroke-white [paint-order:stroke] dark:stroke-black"
								>
									{tick}
								</text>
								{#if isLast}
									<text
										x={margin.left + 2}
										dominant-baseline="middle"
										fill="currentColor"
										stroke-width="3"
										stroke-linejoin="round"
										class="opacity-70 stroke-white [paint-order:stroke] dark:stroke-black"
									>
										{unit}
									</text>
								{/if}
							</g>
						{/each}
					</g>

					<!-- Bars -->
					<g transform="translate({margin.left},{margin.top})">
						{#each grouped as yearData}
							<g transform="translate({xScale(yearData.year)}, 0)">
								{#if activeCategory === 'all'}
									{#each yearData.stackedSectors as s}
										{#if s.value > 0}
											<rect
												x={-barWidth / 2}
												y={yScale(s.end)}
												width={barWidth}
												height={Math.max(0, yScale(s.start) - yScale(s.end))}
												fill={s.color}
												style={graphicFillVars(s.color)}
												opacity={hoveredYear === null || hoveredYear === yearData.year ? 1 : 0.4}
												class="transition-opacity cursor-pointer fill-[color:var(--graphic-fill)] dark:fill-[color:var(--graphic-fill-dark)]"
												role="presentation"
								on:mouseenter={(e) => handleMouseMove(e, yearData.year)}
												on:mousemove={(e) => handleMouseMove(e, yearData.year)}
												on:mouseleave={handleMouseLeave}
											/>
										{/if}
									{/each}
								{:else}
									{#each yearData.sectors.filter((s) => s.sector === activeCategory) as s}
										{#if s.value > 0}
											<rect
												x={-barWidth / 2}
												y={yScale(s.value)}
												width={barWidth}
												height={Math.max(0, innerHeight - yScale(s.value))}
												fill={s.color}
												style={graphicFillVars(s.color)}
												opacity={hoveredYear === null || hoveredYear === yearData.year ? 1 : 0.4}
												class="transition-opacity cursor-pointer fill-[color:var(--graphic-fill)] dark:fill-[color:var(--graphic-fill-dark)]"
												role="presentation"
								on:mouseenter={(e) => handleMouseMove(e, yearData.year)}
												on:mousemove={(e) => handleMouseMove(e, yearData.year)}
												on:mouseleave={handleMouseLeave}
											/>
										{/if}
									{/each}
								{/if}
							</g>
						{/each}
					</g>

					<!-- Nowcast/forecast bars (dashed outline showing total forecast) -->
					{#if activeCategory === 'all'}
						<g transform="translate({margin.left},{margin.top})">
							{#each grouped as yearData}
								{#if yearData.nowcast != null && yearData.nowcast > 0}
									{@const nowcastHeight = Math.max(0, innerHeight - yScale(yearData.nowcast))}
									<g transform="translate({xScale(yearData.year)}, 0)">
										<!-- Dashed outline for nowcast -->
										<rect
											x={-barWidth / 2}
											y={yScale(yearData.nowcast)}
											width={barWidth}
											height={nowcastHeight}
											fill="none"
											stroke="currentColor"
											stroke-width="1.5"
											stroke-dasharray="3,2"
											opacity={hoveredYear === null || hoveredYear === yearData.year ? 0.6 : 0.25}
											class="transition-opacity cursor-pointer"
											role="presentation"
								on:mouseenter={(e) => handleMouseMove(e, yearData.year)}
											on:mousemove={(e) => handleMouseMove(e, yearData.year)}
											on:mouseleave={handleMouseLeave}
										/>
									</g>
								{/if}
							{/each}
						</g>
					{/if}

					<!-- Trend projection: latest total continued at the recent average change -->
					{#if trend && trend.points.length >= 2}
						{@const trendD = trend.points
							.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.year)},${yScale(p.value)}`)
							.join(' ')}
						<g
							transform="translate({margin.left},{margin.top})"
							class="pointer-events-none text-xs"
							transition:fade={{ duration: 200 }}
						>
							<path d={trendD} fill="none" stroke-width="5" stroke-linecap="round" class="stroke-white dark:stroke-black" opacity="0.8" />
							<path
								d={trendD}
								fill="none"
								stroke-width="2.5"
								stroke-linecap="round"
								stroke-dasharray="0.5 5"
								class="stroke-red-700 dark:stroke-red-400"
							/>
						</g>
					{/if}
					<!-- Climate targets -->
					{#if climateTargets.length > 0 && activeCategory === 'all'}
						<g transform="translate({margin.left},{margin.top})">
							{#each climateTargets as target}
								<!-- Invisible full-height hover area -->
								<rect
									x={xScale(target.year) - barWidth / 2}
									y={0}
									width={barWidth}
									height={innerHeight}
									fill="transparent"
									class="cursor-pointer"
									role="presentation"
								on:mouseenter={(e) => handleMouseMove(e, target.year)}
									on:mousemove={(e) => handleMouseMove(e, target.year)}
									on:mouseleave={handleMouseLeave}
								/>
								<!-- Visible projection bar -->
								<rect
									x={xScale(target.year) - barWidth / 2}
									y={yScale(target.value)}
									width={barWidth}
									height={Math.max(0, innerHeight - yScale(target.value))}
									fill="currentColor"
									opacity={hoveredYear === null || hoveredYear === target.year ? 0.15 : 0.05}
									class="transition-opacity pointer-events-none"
								/>
							{/each}
							{#if pathTargets.length >= 2}
								{@const pathD = pathTargets.map((t, i) => `${i === 0 ? 'M' : 'L'} ${xScale(t.year)},${yScale(t.value)}`).join(' ')}
								<!-- Dashed projection line (hoverable on stroke only) -->
								<path
									d={pathD}
									fill="none"
									stroke="currentColor"
									stroke-width={8}
									opacity={0}
									class="cursor-pointer"
									role="presentation"
								on:mouseenter={handleProjectionMouseMove}
									on:mousemove={handleProjectionMouseMove}
									on:mouseleave={handleMouseLeave}
								/>
								<path
									d={pathD}
									fill="none"
									stroke="currentColor"
									stroke-width={2}
									stroke-dasharray="4 4"
									opacity={hoveredProjection ? 0.7 : 0.5}
									class="transition-opacity pointer-events-none"
								/>
							{/if}
							{#if targetLabels.length > 0}
								<TargetLabels
									labels={targetLabels}
									targets={climateTargets}
									{xScale}
									{yScale}
									{innerWidth}
									{hoveredYear}
									{latestYear}
									{latestTotal}
									marginRight={margin.right}
									marginTop={margin.top}
									bind:overflowTop={labelOverflow}
									bind:summary={targetSummary}
									listOnly={listTargets}
									avoid={trendAvoid}
								/>
							{/if}
						</g>
					{/if}
					{#if sectorNeutralLabels.length > 0}
						<g transform="translate({margin.left},{margin.top})">
							<TargetLabels
								labels={sectorNeutralLabels}
								targets={sectorNeutralTargets}
								{xScale}
								{yScale}
								{innerWidth}
								{hoveredYear}
								latestYear={null}
								marginRight={margin.right}
								marginTop={margin.top}
								bind:overflowTop={sectorLabelOverflow}
								bind:summary={sectorTargetSummary}
								listOnly={listTargets}
								avoid={trendAvoid}
							/>
						</g>
					{/if}

					<!-- Trend end point and label, on top of the annotations' leader lines -->
					{#if trend && trendEnd && trendLabel}
						<g transform="translate({margin.left},{margin.top})" class="pointer-events-none text-xs">
							<circle
								cx={xScale(trendEnd.year)}
								cy={yScale(trendEnd.value)}
								r="3.5"
								stroke-width="1.5"
								class="fill-red-700 stroke-white dark:fill-red-400 dark:stroke-black"
							/>
							<text
								x={trendLabel.x}
								y={trendLabel.y}
								text-anchor="end"
								stroke-width="4"
								stroke-linejoin="round"
								class="fill-red-800 stroke-white [paint-order:stroke] dark:fill-red-300 dark:stroke-black"
							>
								<tspan x={trendLabel.x} font-weight="600">5-Jahres-Trend</tspan>
								<tspan x={trendLabel.x} dy="14">
									{#if trendReachesZero}
										≈ 0 ab {Math.ceil(trend.zeroYear ?? 0)}
									{:else}
										{trend.targetYear}: {formatNumber(trendEnd.value)} {unitShort}
									{/if}
								</tspan>
							</text>
						</g>
					{/if}

				</svg>
			{/if}

			<!-- Tooltip -->
			{#if tooltipData}
				<Tooltip
					visible={true}
					x={hoverClientX}
					y={hoverClientY}
					title={tooltipData.title}
					items={tooltipData.items}
				/>
			{/if}
		{:else}
			<div class="h-full bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
		{/if}
	</div>

	<!-- Targets as text when the annotations don't fit above the bars (narrow screens) -->
	{#if listTargets && !isHorizontal}
		{@const items = sectorTargetSummary.length ? sectorTargetSummary : targetSummary}
		{#if items.length}
			<ul class="mt-2 space-y-0.5 text-xs text-gray-700 dark:text-gray-300" aria-label="Ziele">
				{#each items as item (item.year)}
					<li><span class="font-semibold tabular-nums">{item.year}:</span> {item.text}</li>
				{/each}
			</ul>
		{/if}
	{/if}

	<!-- Category switch (only for vertical chart) -->
	{#if !isHorizontal}
		<div class="mt-4">
			<Switch
				views={switchOptions}
				compact
				activeView={activeCategory}
				on:itemClick={(e) => (activeCategory = e.detail)}
			/>
			<!-- Below lg the switch shows only icons: spell out which colour is which sector
			     (screen readers get the names from the switch itself) -->
			<ul
				class="lg:hidden flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs text-gray-700 dark:text-gray-300"
				aria-hidden="true"
			>
				{#each displayedCategories as c (c.key)}
					<li class="flex items-center gap-1.5">
						<span
							class="w-2.5 h-2.5 rounded-sm shrink-0 bg-[color:var(--graphic-fill)] dark:bg-[color:var(--graphic-fill-dark)]"
							style={graphicFillVars(c.color)}
						></span>
						{c.label}
					</li>
				{/each}
			</ul>
		</div>

		<!-- 5-Jahres-Trend legend -->
		{#if trend}
			<div class="flex items-start gap-2 mt-3 text-sm text-gray-600 dark:text-gray-400">
				<svg width="20" height="12" class="mt-1 shrink-0" aria-hidden="true">
					<line x1="2" y1="6" x2="18" y2="6" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="0.5 5" class="stroke-red-700 dark:stroke-red-400" />
				</svg>
				<span>
					5-Jahres-Trend: {trend.slope <= 0 ? 'Ø-Rückgang' : 'Ø-Anstieg'}
					{trend.startYear}–{trend.endYear}
					({formatNumber(Math.abs(trend.slope), undefined, showPerCapita ? 2 : 1)} {unitShort}/Jahr) fortgeschrieben.
					{#if trend.zeroYear !== null && trend.zeroYear <= trend.targetYear}
						In diesem Tempo wären die Emissionen um {Math.ceil(trend.zeroYear)} bei null.
					{:else if trend.zeroYear !== null}
						In diesem Tempo wären die Emissionen erst um {Math.ceil(trend.zeroYear)} bei null.
					{:else}
						In diesem Tempo sinken die Emissionen nicht.
					{/if}
				</span>
			</div>
		{/if}

		<!-- Nowcast legend (when nowcast data is present and viewing all sectors) -->
		{#if hasNowcast && activeCategory === 'all'}
			<div class="flex items-center gap-2 mt-3 text-sm text-gray-600 dark:text-gray-400">
				<span
					class="w-4 h-3 border border-dashed border-current rounded-sm"
					style="border-width: 1.5px;"
				></span>
				<span
					>{t(page.data.translations, 'domain.emissions.nowcastLegend') ||
						'Nowcast (Schätzung)'}</span
				>
			</div>
		{/if}
	{:else}
		<!-- Legend for horizontal chart -->
		<div class="flex flex-wrap gap-3 mt-4">
			{#each horizontalStackedData.sort((a, b) => b.value - a.value) as sector}
				<div
					class="flex items-center gap-1.5 text-sm cursor-pointer transition-opacity {hoveredSector !==
						null && hoveredSector !== sector.category
						? 'opacity-40'
						: ''}"
					role="presentation"
								on:mouseenter={(e) => handleHorizontalMouseMove(e, sector.category)}
					on:mouseleave={handleMouseLeave}
				>
					<span class="w-3 h-3 rounded-sm bg-[color:var(--graphic-fill)] dark:bg-[color:var(--graphic-fill-dark)]" style={graphicFillVars(sector.category_color)}></span>
					<span>{sector.category_label}</span>
					<span class="text-gray-500">({formatNumber(sector.value)} {unit})</span>
				</div>
			{/each}
			<!-- Total -->
			<div class="flex items-center gap-1.5 text-sm font-medium">
				<span>{t(page.data.translations, 'table.total')}:</span>
				<span>{formatNumber(horizontalTotal)} {unit}</span>
			</div>
		</div>
	{/if}

	<!-- Source note -->
	<div class="text-sm leading-tight mt-4 opacity-70">
		{#if showPerCapita && Object.keys(getPopulationForRegion(selectedRegion.id)).length > 0}
			<p class="mt-1">{t(page.data.translations, 'ui.emissions.perCapitaNote')}</p>
		{:else if showPerCapita && selectedRegion.population}
			<p class="mt-1">
				{t(page.data.translations, 'ui.emissions.perCapitaNotePopulation')}
				{selectedRegion.population.toLocaleString('de-DE')}.
			</p>
		{/if}
	</div>

	{#if targetNote && !isHorizontal}
		<p class="text-sm mt-3 text-gray-600 dark:text-gray-400">{targetNote}</p>
	{/if}

	{@const noteText = selectedRegion ? v?.[`note.${selectedRegion.id}`] : undefined}
	{#if noteText}
		<p class="text-sm mt-3 text-gray-600 dark:text-gray-400">{@html noteText}</p>
	{/if}
{/if}

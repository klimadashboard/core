<script lang="ts">
	import { createRegionSwitch } from '$lib/utils/regionSwitch';
	import { page } from '$app/state';
	// Track and slides as plain divs: Splide gives each slide role="tabpanel", which is not
	// allowed on the <li> that SplideSlide renders (WCAG 4.1.2)
	import { Splide } from '@splidejs/svelte-splide';
	import { splideA11y } from '$lib/utils/splideI18n';
	import '@splidejs/svelte-splide/css/core';
	import { textColorVars } from '$lib/utils/themedColor';
	import { getRegions } from '$lib/utils/regions';
	import getDirectusInstance from '$lib/utils/directus';
	import { readItems } from '@directus/sdk';
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import HeatingChart from './Chart.svelte';
	import ExchangeRateCards from './PerDay.svelte';
	import ExchangeCard from './ExchangeCard.svelte';
	import ComparisonDonuts from './ComparisonDonuts.svelte';
	import OtherLine from './OtherLine.svelte';
	import TimeSeries from './TimeSeries.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import type { ContextRegion } from '$lib/utils/regionContext';
	import { hasDrilldown } from '$lib/utils/regionTree';
	import {
		fetchHeatingData,
		buildChartData,
		getDataRegion,
		categories,
		FOSSIL_TYPES,
		getExchangeCards,
		getTargetYear,
		type RegionWithDistance,
		type HeatingDataPoint
	} from './config';

	// Props from Card slot
	export let region: Region | null = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;
	export let view: 'full' | 'simple' = 'full';
	export let snapshotData: any = null;

	// Check URL for view parameter (for embeds)
	$: urlView = page.url?.searchParams?.get('view');
	$: effectiveView = urlView === 'simple' ? 'simple' : view;

	// State
	let allRegions: RegionWithDistance[] = [];
	let data: HeatingDataPoint[] = [];
	let loading = true;
	let regionsLoaded = false;
	let usedSnapshot = false;

	// Latest survey (rings) or development over time (lines, Austria only)
	let display: 'latest' | 'history' = 'latest';
	// Chart data of the latest survey; the history only swaps its table
	let latestChartData: ChartData | null = null;

	function report(chartData: ChartData | null) {
		latestChartData = chartData;
		onChartData?.(chartData);
	}

	function setDisplay(next: 'latest' | 'history') {
		display = next;
		if (next === 'latest') onChartData?.(latestChartData);
	}

	function reportHistory(table: ChartData['table']) {
		if (!latestChartData || !table) return;
		onChartData?.({ ...latestChartData, raw: table.rows, table });
	}

	// Load all regions on mount (DE + AT)
	async function loadRegions() {
		const regions = [...(await getRegions())];
		// The AT data is per state: states not launched yet (Wien, Salzburg) are still needed
		const known = new Set(regions.map((r: any) => r.id));
		const states = await getDirectusInstance()
			.request(
				readItems('regions', {
					filter: { layer: { _in: ['state', 'country'] }, country: { _in: ['DE', 'AT'] } },
					fields: ['id', 'name', 'code', 'country', 'center', 'parents', 'layer', 'layer_label'],
					limit: -1
				})
			)
			.catch(() => [] as any[]);
		regions.push(...(states as any[]).filter((r) => !known.has(r.id)));
		allRegions = regions.filter(
			(r: any) =>
				(r.country === 'DE' || r.country === 'AT') &&
				['municipality', 'district', 'state', 'country'].includes(r.layer)
		) as RegionWithDistance[];
		regionsLoaded = true;
	}

	// Initialize regions
	$: if (!regionsLoaded && !regionLoading) {
		loadRegions();
	}

	// Region shown in the chart: the card's region, a Kreis picked in the RegionDrilldown,
	// or a region picked in the comparison (outside the card's region, so no drill-down there)
	const picked = createRegionSwitch();
	let viaComparison = false;
	$: if (picked.follow(region)) viaComparison = false;
	$: selectedRegion = ($picked ?? region) as RegionWithDistance | null;

	// Only offer the dropdown where there is something to drill into (e.g. a Metropolregion)
	let drillable = false;
	$: hasDrilldown(region, 'districts').then((v) => (drillable = v));

	async function selectRegion(r: Pick<ContextRegion, 'id'>, fromComparison = false) {
		const shown = await picked.select(r);
		if (shown !== undefined) viaComparison = !!shown && fromComparison;
	}

	// Use SSR snapshot for initial data if available and matching current region
	$: snapshotRegionId = snapshotData?.meta?.region?.id;
	$: snapshotMatchesRegion = snapshotData?.raw && selectedRegion && snapshotRegionId === selectedRegion.id;

	$: if (snapshotMatchesRegion && !usedSnapshot) {
		useSnapshotData();
	}

	// Load heating data when region changes (skip if snapshot was used for initial load)
	$: if (selectedRegion && regionsLoaded && !regionLoading) {
		if (!usedSnapshot) {
			loadData();
		} else {
			// Snapshot was used for initial data; reset flag so future region changes re-fetch
			usedSnapshot = false;
		}
	}

	function useSnapshotData() {
		data = snapshotData.raw;
		loading = false;
		usedSnapshot = true;
		// Report snapshot data to Card (for placeholders, table, etc.)
		report(snapshotData);
	}

	let loadRequest = 0;
	async function loadData() {
		if (!selectedRegion) return;
		const token = ++loadRequest;
		const target = selectedRegion;
		loading = true;

		try {
			const result = await fetchHeatingData(target, allRegions);
			if (token !== loadRequest) return; // a newer region was picked meanwhile
			data = result.data;
			if (data.length > 0) {
				const chartData = buildChartData(data, target, allRegions, result.dataPeriod);
				report(chartData);
			} else {
				report(null);
			}
		} catch (error) {
			if (token !== loadRequest) return;
			console.error('Error fetching heating data:', error);
			data = [];
			report(null);
		} finally {
			if (token === loadRequest) loading = false;
		}
	}

	$: dataRegion = regionsLoaded ? getDataRegion(selectedRegion, allRegions) : null;
	$: showDataMismatchBanner = dataRegion && selectedRegion && dataRegion.id !== selectedRegion.id;
	$: isAT = selectedRegion?.country === 'AT';
	$: hasHistory = isAT && data.length > 0 && effectiveView === 'full';
	$: targetYear = getTargetYear(selectedRegion?.country);

	// Shared column styles of the desktop layout
	const COLUMN_HEADING = 't-label';
	const COLUMN_FOOTER = 'pt-3 border-t border-gray-200 dark:border-gray-700';

	// Exchange rate cards (mobile slider)
	$: exchangeCards = getExchangeCards(data, selectedRegion?.country);
	const [GAS, OIL] = FOSSIL_TYPES;
</script>

{#snippet calculationNote()}
	<p class="t-meta">
		{#if isAT}
			Berechnung basierend auf Mikrozensus-Daten bis zum Zieljahr {targetYear}.
		{:else}
			Berechnung basierend auf Zensus-Daten vom Mai 2022 bis zum Zieljahr {targetYear}.
		{/if}
	</p>
{/snippet}

{#snippet comparisonNote()}
	<p class="t-meta">
		Ring: Anteil <span class="text-[color:var(--text-color)] dark:text-[color:var(--text-color-dark)]" style={textColorVars(GAS.color)}>{GAS.short}</span> und
		<span class="text-[color:var(--text-color)] dark:text-[color:var(--text-color-dark)]" style={textColorVars(OIL.color)}>{OIL.short}</span>, rechts beide zusammen. Antippen zeigt die Region.
	</p>
{/snippet}

{#snippet comparison(base: Region, perPage = 0)}
	<ComparisonDonuts
		region={base as RegionWithDistance}
		{allRegions}
		{perPage}
		activeId={viaComparison ? (selectedRegion?.id ?? null) : (region?.id ?? null)}
		onSelect={(r) => selectRegion(r, true)}
	/>
{/snippet}

<div class="heating-regions">
	<!-- Spatial level; outside the loading state so focus stays on the dropdown while data reloads -->
	{#if !regionLoading && region && (drillable || (viaComparison && $picked))}
		<ChartSettings>
			<div class="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-2">
				{#if viaComparison && $picked}
					<!-- A comparison region lies outside the card's region: no drill-down, only the way back -->
					<button
						type="button"
						class="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-full border border-gray-300 bg-white py-1.5 pr-2.5 pl-3 t-small text-gray-900 shadow-xs transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 dark:hover:border-gray-500"
						title="Zurück zu {region.name}"
						aria-label="{$picked.name} wird zum Vergleich angezeigt. Zurück zu {region.name}"
						on:click={() => selectRegion(region)}
					>
						<span class="t-meta">Vergleich</span>
						<span class="truncate font-semibold">{$picked.name}</span>
						{#if $picked.layer_label && $picked.layer !== 'country'}
							<span class="hidden truncate t-meta sm:inline">{$picked.layer_label}</span>
						{/if}
						<svg aria-hidden="true" class="ml-0.5 h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
					</button>
				{:else}
					<RegionDrilldown {region} activeId={selectedRegion?.id ?? null} onSelect={selectRegion} depth="districts" />
				{/if}
			</div>
		</ChartSettings>
	{/if}

	{#if hasHistory}
		<ChartSettings>
			<Switch
				label="Darstellung"
				views={[
					{ key: 'latest', label: 'Aktuell' },
					{ key: 'history', label: 'Zeitverlauf' }
				]}
				activeView={display}
				on:itemClick={(e) => setDisplay(e.detail)}
			/>
		</ChartSettings>
	{/if}

	{#if loading || regionLoading || !regionsLoaded}
		<div class="mt-4 space-y-3">
			<div class="h-6 w-16 bg-gray-200 dark:bg-gray-700 rounded animate-pulse"></div>
			<div class="h-8 w-64 bg-gray-200 dark:bg-gray-700 rounded animate-pulse"></div>
			<div class="space-y-2">
				{#each [1, 2, 3, 4] as _}
					<div class="h-16 bg-gray-200 dark:bg-gray-700 rounded animate-pulse"></div>
				{/each}
			</div>
		</div>
	{:else if selectedRegion}
		{#if showDataMismatchBanner}
			<div class="mb-4 px-4 py-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg t-small text-amber-800 dark:text-amber-200">
				Da keine Daten für {selectedRegion.name}{selectedRegion.layer_label && selectedRegion.layer !== 'country' ? ` (${selectedRegion.layer_label})` : ''} verfügbar sind, werden Daten für {dataRegion?.name}{dataRegion?.layer_label && dataRegion?.layer !== 'country' ? ` (${dataRegion.layer_label})` : ''} angezeigt.
			</div>
		{/if}
		{#if data.length > 0}
			{#if effectiveView === 'simple'}
				<!-- Simple view: Full-width chart only -->
				<div class="mt-4">
					<HeatingChart {data} {categories} />
				</div>
			{:else if hasHistory && display === 'history'}
				<TimeSeries {allRegions} dataRegionId={dataRegion?.id ?? null} onTable={reportHistory} />
			{:else}
				<!-- Full view: rings, exchange cards and comparison -->
				<!-- By the width of the card (container queries), not of the window, as the card can be
				     narrower than the page:
				     - from 64rem: three columns sharing heading, content and footer rows (subgrid), so
				       headings, boxes and footnotes line up across columns
				     - 42–64rem: heating types and exchange side by side, the comparison below them
				       over the full width
				     - below 42rem: the stacked view further down -->
				<div class="hidden @2xl:grid @2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @5xl:grid-cols-[minmax(0,5fr)_minmax(0,3fr)_minmax(0,3fr)] grid-rows-[auto_1fr_auto] gap-x-8 mt-4">
					<section class="row-span-3 grid grid-rows-subgrid gap-y-3">
						<h3 class={COLUMN_HEADING}>Heizungsarten</h3>
						<HeatingChart {data} {categories} showOther={false} />
						<div class={COLUMN_FOOTER}><OtherLine {data} /></div>
					</section>
					<section class="row-span-3 grid grid-rows-subgrid gap-y-3">
						<h3 class={COLUMN_HEADING}>Austausch bis {targetYear}</h3>
						<ExchangeRateCards {data} country={selectedRegion?.country} />
						<div class={COLUMN_FOOTER}>{@render calculationNote()}</div>
					</section>
					{#if region}
						<section class="row-span-3 grid grid-rows-subgrid gap-y-3 col-span-2 mt-8 @5xl:col-span-1 @5xl:mt-0">
							<h3 class={COLUMN_HEADING}>Vergleich mit anderen Regionen</h3>
							<div>{@render comparison(region)}</div>
							<div class={COLUMN_FOOTER}>{@render comparisonNote()}</div>
						</section>
					{/if}
				</div>

				<!-- Narrow cards: chart, then the exchange cards as a slider, then the comparison -->
				<div class="@2xl:hidden mt-4">
					<HeatingChart {data} {categories} />

					<!-- Mobile slider for PerDay cards -->
					<div class="mt-6">
						<Splide
							hasTrack={false}
							options={{
								perPage: 1,
								gap: '0.75rem',
								padding: { right: '2rem' },
								pagination: true,
								arrows: false,
								...splideA11y(typeof document === 'undefined' ? 'de' : document.documentElement.lang, {
									label: 'Austausch bis ' + targetYear,
									item: 'Karte'
								})
							}}
						>
							<div class="splide__track"><div class="splide__list">
								{#each exchangeCards as card}
									<div class="splide__slide">
										<ExchangeCard {...card} {targetYear} />
									</div>
								{/each}
							</div></div>
							<div class="splide__pagination mt-2"></div>
						</Splide>
						<div class="mt-3">{@render calculationNote()}</div>
					</div>

					{#if region}
						<section class="mt-8">
							<h3 class="{COLUMN_HEADING} mb-2">Vergleich mit anderen Regionen</h3>
							{@render comparison(region, 2)}
							<div class="mt-3">{@render comparisonNote()}</div>
						</section>
					{/if}
				</div>
			{/if}
		{:else}
			<div
				class="mt-4 p-4 bg-gray-100 dark:bg-gray-800 rounded-xl t-small"
			>
				Keine Daten für die ausgewählte Region verfügbar. Wähle eine andere Region.
			</div>
		{/if}
	{:else}
		<div class="mt-4 p-4 bg-gray-100 dark:bg-gray-800 rounded-xl t-small">
			Bitte eine Region auswählen.
		</div>
	{/if}
</div>

<style>
	:global(.heating-regions .splide__pagination) {
		display: flex;
		justify-content: center;
		gap: 0.375rem;
	}

	:global(.heating-regions .splide__pagination__page) {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: rgba(0, 0, 0, 0.2);
		border: none;
		padding: 0;
		transition: all 0.2s;
		cursor: pointer;
	}

	:global(.dark .heating-regions .splide__pagination__page) {
		background: rgba(255, 255, 255, 0.2);
	}

	:global(.heating-regions .splide__pagination__page.is-active) {
		background: rgba(0, 0, 0, 0.6);
		width: 16px;
		border-radius: 3px;
	}

	:global(.dark .heating-regions .splide__pagination__page.is-active) {
		background: rgba(255, 255, 255, 0.7);
	}
</style>

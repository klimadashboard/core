<!-- $lib/components/charts/custom/vehicleRegistrations/index.svelte -->
<script lang="ts">
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import { page } from '$app/state';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import {
		fetchDataWithFallback,
		buildChartData,
		buildWaffleData,
		checkDataAvailabilityWithFallback,
		categoryConfig,
		type VehicleRawData,
		type VehicleShareData,
		type DataMode
	} from './config';
	import { formatNumber } from '$lib/utils/formatters';
	import Switch from '$lib/components/Switch.svelte';
	import { onDestroy, tick } from 'svelte';
	import { t } from '$lib/utils/t';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import { fetchRegion } from '$lib/utils/getRegion';
	import type { ContextRegion } from '$lib/utils/regionContext';
	import { PUBLIC_VERSION } from '$env/static/public';

	// Props from Card slot
	export let region: Region | null = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;
	export let layer: 'municipality' | 'district' = 'district';
	export let mode: DataMode | undefined = undefined;

	// Preset from URL (data-mode embed attribute) or prop — only affects initial selection,
	// never hides available modes from the switch.
	$: presetMode = (page.url?.searchParams?.get('mode') as DataMode | null) ?? mode ?? null;

	// State
	let data: VehicleRawData | null = null;
	let waffleData: VehicleShareData[] = [];
	let regionName: string = '';
	let loading = true;
	let error: string | null = null;
	let visibleCells = new Set<number>();
	let animationComplete = false;

	// Data availability state
	let hasBestand = false;
	let hasNeuzulassungen = false;
	let availabilityChecked = false;

	// Mode switch
	let activeMode: DataMode = 'bestand';

	// Region shown in the chart: the card's region, a Kreis (AT: also Gemeinde) inside it or a
	// larger region around it, picked in the RegionDrilldown (as in carsArea)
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
	// Only treat as region if it has a valid layer (page content items from RegionProvider don't)
	$: regionCandidates = activeRegion?.layer
		? [
				{ id: activeRegion.id, name: activeRegion.name, layer: activeRegion.layer, layer_label: activeRegion.layer_label },
				...(activeRegion.parents?.map((p: any) => ({
					id: p.id,
					name: p.name || 'Parent region',
					layer: p.layer,
					layer_label: p.layer_label
				})) || [])
			]
		: [];

	// Track region candidates for reactivity (stringified for comparison)
	$: regionCandidatesKey = JSON.stringify(regionCandidates.map(c => c.id));

	// Dynamic mode views based on availability
	$: modeViews = [
		...(hasBestand ? [{ key: 'bestand', label: 'Bestand' }] : []),
		...(hasNeuzulassungen ? [{ key: 'neuzulassungen', label: 'Neuzulassungen' }] : [])
	];

	// Only show switch when both modes are available — single-item switch is meaningless
	$: showSwitch = hasBestand && hasNeuzulassungen;

	// Derived params
	$: params = { layer, mode: activeMode };

	// Front-facing car icon (viewBox 0 0 58 45), used in the grid and the legend
	const CAR_PATH =
		'M54.2941 18.2424C54.255 18.2072 54.2159 18.1721 54.1808 18.1408C53.5948 17.6096 53.0011 17.1135 52.462 16.5431C54.2784 16.715 57.0675 15.9376 57.1495 13.8634C57.1964 11.879 53.9933 10.7892 52.0948 11.2696C51.337 11.4454 50.712 11.9337 50.3839 12.6524C50.3761 12.6719 50.3682 12.6915 50.3565 12.7071C50.1573 12.1524 49.8956 11.4219 49.6221 10.6563C49.13 9.3086 48.5597 7.6875 48.1925 6.7305C47.3448 4.5508 45.8096 2.8555 43.7432 1.7266C39.6065 -0.328099 34.751 0.1016 28.6652 0H26.0441C23.88 0.007813 21.7629 0.0273453 19.6418 0.207031C17.7512 0.363281 15.5794 0.73828 13.9935 1.51173C11.8216 2.56643 10.0676 4.37113 9.17705 6.62893C9.16142 6.66409 9.1458 6.69924 9.13408 6.73831C8.72002 7.82421 8.2083 9.26951 7.77468 10.4766C7.76687 10.5 7.75515 10.5274 7.74343 10.5547C7.49343 11.2579 7.21999 12.0156 7.02468 12.5703C6.65749 11.9258 6.07937 11.5312 5.44658 11.332C3.99738 10.8867 2.01688 11.3867 1.07938 12.1719C-0.303419 13.2539 -0.0222193 15 1.51688 15.8633C2.38407 16.4023 3.74348 16.6289 4.86068 16.5508C3.53258 17.9024 1.93098 19.0039 0.950482 20.6914C0.364542 21.6523 -0.19792 22.8945 0.0676696 24.0703C0.16923 24.6523 0.26689 25.2109 0.34892 25.7812C0.5833 27.3164 0.751261 28.9453 0.841111 30.4531C0.958301 32.2969 0.977832 34.0273 0.985642 35.7578C0.989548 37.0234 1.73564 38.1133 2.80594 38.625V42.5898C2.80594 43.5429 3.50906 44.3125 4.38014 44.3125H9.51684C10.384 44.3125 11.091 43.539 11.091 42.5898V38.9336H12.5519C14.3371 37.543 15.3175 35.332 17.9542 35.3359H39.3682C42.0088 35.3359 42.9854 37.5429 44.7705 38.9336H46.2314V42.5898C46.2314 43.5429 46.9346 44.3125 47.8056 44.3125H52.9423C53.8095 44.3125 54.5165 43.539 54.5165 42.5898V38.625C55.5868 38.1133 56.3329 37.0195 56.3368 35.7578C56.3525 32.164 56.4306 28.5664 57.2626 24.0468C57.6728 21.7656 55.5751 19.414 54.2978 18.246L54.2941 18.2424ZM12.9031 8.34007C14.3328 4.48067 18.4617 4.34007 22.0906 4.16427H22.1218C23.1999 4.12521 24.2702 4.10958 25.3562 4.10177H25.3679C26.4382 4.09787 27.571 4.09787 28.657 4.09787C33.5867 4.15255 39.188 3.88693 41.876 5.37907C44.0322 6.58607 44.3955 8.28927 45.2198 10.5666C45.5323 11.4416 45.8604 12.3361 46.1573 13.1721C38.4698 14.1252 20.2233 14.2502 11.1533 13.1721C11.7158 11.594 12.4971 9.43377 12.8877 8.37517C12.8916 8.36345 12.8955 8.35173 12.8994 8.34392L12.9031 8.34007ZM4.48505 26.4921C4.44599 26.3553 4.41474 26.2108 4.38349 26.0663C4.16865 24.9413 4.05537 23.5429 4.61787 22.5351C5.00849 21.9648 5.47725 22.1132 6.19597 22.1562C7.88347 22.3632 9.99677 22.9452 11.6101 23.4687C12.4304 23.7382 13.1101 23.9999 13.4929 24.2031C13.8366 24.3749 14.0515 24.8593 14.1179 25.3203C14.2312 25.9765 14.1608 26.7969 13.9773 27.4492C13.8679 27.8789 13.6335 28.3984 13.3835 28.5976C12.4148 29.4335 7.8523 29.3554 5.8288 28.328C5.02411 27.9452 4.7429 27.3593 4.4929 26.4921L4.48505 26.4921ZM21.8721 31.5937C21.2392 31.5937 20.7198 31.0859 20.708 30.4531V30.4296V28.9608C20.708 28.3163 21.2314 27.7967 21.8721 27.7967H26.419H35.4501C36.0908 27.7967 36.6143 28.3202 36.6143 28.9608V30.4296C36.6143 31.0703 36.0908 31.5937 35.4501 31.5937H21.8762L21.8721 31.5937ZM43.9421 28.6015C43.1686 27.953 42.6882 24.8749 43.8327 24.2031C44.2155 24 44.8952 23.7421 45.7155 23.4687C46.8913 23.082 48.3483 22.6796 49.6139 22.414C50.4811 22.2421 51.3795 22.0468 52.153 22.1327C53.5749 22.3671 53.278 26.7421 52.153 27.8749C50.3014 29.4608 45.0671 29.4647 43.946 28.5937L43.9421 28.6015Z';

	// Category highlighted via legend or grid hover/focus (null = none)
	let hoveredKey: string | null = null;
	$: isDimmed = (key: string) => hoveredKey !== null && hoveredKey !== key;

	// 100 cars (1 car = 1 %) in a 10 x 10 grid with a legend above it in two rows.
	// Desktop (side): the grid sits centred with cars of a fixed size, the legend splits to its
	// left and right, each category on the side where most of its block lies.
	let containerWidth = 0;
	$: wide = containerWidth >= 560;
	$: side = containerWidth >= 820;
	const rows = 10;
	const cols = 10;
	const CAR_W = 40;
	const GAP = 10;
	// Legend above the grid: two rows of equal columns across the width of the grid
	$: legendColumns = Math.ceil(sortedWaffleData.length / 2);
	// Side legend: a category goes left when the centre of its block is in the left half
	$: sideLegend = (() => {
		const left: VehicleShareData[] = [];
		const right: VehicleShareData[] = [];
		let start = 0;
		for (const c of sortedWaffleData) {
			const centre = (start + c.cells / 2) / rows;
			start += c.cells;
			(centre <= cols / 2 ? left : right).push(c);
		}
		return { left, right };
	})();

	// Snake order: even columns top to bottom, odd columns bottom to top,
	// so each category forms one connected block
	$: cellPosition = (index: number): string => {
		const col = Math.floor(index / rows);
		const row = col % 2 === 0 ? index % rows : rows - 1 - (index % rows);
		return `grid-column: ${col + 1}; grid-row: ${row + 1};`;
	};

	// Light and dark color of a category as CSS variables
	function colorVars(key: string, fallback = '#6B7280'): string {
		const c = categoryConfig[key];
		const light = c?.color || fallback;
		return `--color: ${light}; --color-dark: ${c?.colorDark || light};`;
	}

	// Sort waffle data by configured order (clean to dirty)
	$: sortedWaffleData = [...waffleData].sort((a, b) => {
		const orderA = categoryConfig[a.key]?.order ?? 99;
		const orderB = categoryConfig[b.key]?.order ?? 99;
		return orderA - orderB;
	});

	// Cells in category order (clean to dirty); placed on the grid by cellPosition
	$: columnGrid = buildColumnGrid(sortedWaffleData);

	function buildColumnGrid(data: VehicleShareData[]): { key: string }[] {
		const grid: { key: string }[] = [];

		for (const category of data) {
			for (let i = 0; i < category.cells; i++) {
				grid.push({ key: category.key });
			}
		}

		return grid;
	}

	// Animation effect - animate by column (left to right); a new region restarts it
	let animationTimer: ReturnType<typeof setInterval> | undefined;
	onDestroy(() => clearInterval(animationTimer));
	async function startAnimation() {
		clearInterval(animationTimer);
		visibleCells = new Set();
		animationComplete = false;

		// Wait for reactive updates to complete
		await tick();

		let count = 0;
		const totalCells = columnGrid.length;

		if (totalCells === 0) {
			animationComplete = true;
			return;
		}

		clearInterval(animationTimer);
		animationTimer = setInterval(() => {
			if (count < totalCells) {
				visibleCells.add(count);
				visibleCells = visibleCells; // Trigger reactivity
				count++;
			}
			if (count >= totalCells) {
				clearInterval(animationTimer);
				animationComplete = true;
			}
		}, 25);
	}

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
			availabilityChecked = true;

			// If no data is available at all, report hasData: false
			if (!hasBestand && !hasNeuzulassungen) {
				data = null;
				waffleData = [];
				const emptyChartData = buildChartData(
					{ year: 0, total: 0, categories: {}, shares: {} },
					[],
					new Date().toISOString(),
					'',
					activeRegion,
					'bestand',
					false
				);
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
			console.error('[carsTypes] Error checking availability:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			loading = false;
		}
	}

	// Load data when mode changes (after availability check)
	$: if (availabilityChecked && activeMode) {
		loadData();
	}

	async function loadData() {
		loading = true;
		error = null;

		try {
			const result = await fetchDataWithFallback(regionCandidates, params);

			if (!result) {
				data = null;
				waffleData = [];
				const emptyChartData = buildChartData(
					{ year: 0, total: 0, categories: {}, shares: {} },
					[],
					new Date().toISOString(),
					'',
					activeRegion,
					activeMode,
					false
				);
				onChartData?.(emptyChartData);
				loading = false;
				return;
			}

			data = result.data;
			regionName = result.regionName;
			waffleData = buildWaffleData(result.data, result.categories);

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
				result.data,
				waffleData,
				result.updateDate,
				regionName,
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

			// Start animation after data loads
			startAnimation();
		} catch (e) {
			console.error('[carsTypes] Error:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			data = null;
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}

	// Calculate when each category becomes visible based on cell index
	function isCategoryVisible(categoryKey: string): boolean {
		for (let i = 0; i < columnGrid.length; i++) {
			if (columnGrid[i].key === categoryKey && visibleCells.has(i)) {
				return true;
			}
		}
		return false;
	}
</script>

<div class="vehicle-waffle" bind:clientWidth={containerWidth}>
	<!-- Settings: mode switch (only when both modes have data) and region drilldown; outside
	     the loading state so focus stays on the dropdown while data reloads -->
	{#if showSwitch || showDrilldown}
		<ChartSettings>
			{#if showSwitch}
				<Switch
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
	{:else if !data || columnGrid.length === 0}
		<div class="h-[300px] flex items-center justify-center text-gray-500">
			Keine Daten verfügbar
		</div>
	{:else}
		<div class="waffle-container" class:wide class:side>
			<!-- One legend entry; hover or focus highlights the category -->
			{#snippet legendItem(category: VehicleShareData)}
				<button
					type="button"
					class="legend-item"
					class:visible={isCategoryVisible(category.key)}
					class:dimmed={isDimmed(category.key)}
					style={colorVars(category.key, category.color)}
					on:mouseenter={() => (hoveredKey = category.key)}
					on:mouseleave={() => (hoveredKey = null)}
					on:focus={() => (hoveredKey = category.key)}
					on:blur={() => (hoveredKey = null)}
				>
					<svg viewBox="0 0 58 45" fill="currentColor" class="legend-car" aria-hidden="true">
						<path d={CAR_PATH} />
					</svg>
					<div class="legend-content">
						<span class="legend-label"
							><span class="legend-name">{category.label}</span><span class="legend-sep">{": "}</span><span class="legend-share"
								>{formatNumber(category.share * 100, 1)} %</span
							></span
						>
						{#if category.absolute > 0}
							<span class="legend-value">{formatNumber(category.absolute, 0)}</span>
						{/if}
					</div>
				</button>
			{/snippet}

			{#if side}
				<!-- Desktop: categories whose block lies left of the centre -->
				<div class="side-legend left">
					{#each sideLegend.left as category (category.key)}
						{@render legendItem(category)}
					{/each}
				</div>
			{:else}
				<!-- Mobile and tablet: legend above the grid in two rows (grid order) -->
				<div
					class="waffle-legend"
					style="grid-template-columns: repeat({legendColumns}, minmax(0, 1fr))"
				>
					{#each sortedWaffleData as category (category.key)}
						{@render legendItem(category)}
					{/each}
				</div>
			{/if}

			<!-- Waffle grid: 100 cars, 1 car = 1 % -->
			<div class="waffle-grid-wrap">
				<!-- svelte-ignore a11y-no-static-element-interactions -->
				<div
					class="waffle-grid"
					style="grid-template-columns: {side
						? `repeat(${cols}, ${CAR_W}px); gap: ${GAP}px`
						: `repeat(${cols}, minmax(0, 1fr))`}"
					on:mouseleave={() => (hoveredKey = null)}
				>
					{#each columnGrid as cell, i}
						<!-- svelte-ignore a11y-no-static-element-interactions -->
						<div
							class="waffle-cell"
							class:visible={visibleCells.has(i) || animationComplete}
							class:dimmed={isDimmed(cell.key)}
							style="{colorVars(cell.key)} {cellPosition(i)}"
							on:mouseenter={() => (hoveredKey = cell.key)}
						>
							<svg viewBox="0 0 58 45" fill="currentColor" class="car-icon" aria-hidden="true">
								<path d={CAR_PATH} />
							</svg>
						</div>
					{/each}
				</div>
			</div>

			{#if side}
				<!-- Desktop: categories whose block lies right of the centre -->
				<div class="side-legend right">
					{#each sideLegend.right as category (category.key)}
						{@render legendItem(category)}
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.vehicle-waffle {
		width: 100%;
	}

	.waffle-container {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	/* Narrow view: breathing room to the card edges, the same for legend and grid so they line up */
	.waffle-container:not(.wide) .waffle-grid-wrap {
		padding: 0.25rem 0.5rem;
	}

	.waffle-container:not(.wide) .waffle-legend {
		padding: 0 0.5rem;
	}

	/* Narrow view: two lines per type, name with share and the number of cars, in a smaller size */
	.waffle-container:not(.wide) .legend-item {
		gap: 0.375rem;
	}

	.waffle-container:not(.wide) .legend-car {
		width: 16px;
	}

	.waffle-container:not(.wide) .waffle-legend {
		column-gap: 0.25rem;
	}

	.waffle-container:not(.wide) .legend-label {
		font-size: 0.6875rem;
		white-space: nowrap;
	}

	.waffle-container:not(.wide) .legend-value {
		font-size: 0.6875rem;
	}



	/* Tablet: legend and grid share a moderate width, centred in the card */
	.waffle-container.wide:not(.side) {
		gap: 1.5rem;
		max-width: 640px;
		margin-inline: auto;
	}

	.waffle-container.wide:not(.side) .waffle-legend {
		gap: 1rem 1.5rem;
	}

	/* Tablet: a little larger than the default legend, the same format ("Elektro: 4,1 %", cars below) */
	.waffle-container.wide:not(.side) .legend-item {
		gap: 0.625rem;
	}

	.waffle-container.wide:not(.side) .legend-car {
		width: 24px;
	}

	.waffle-container.wide:not(.side) .legend-label {
		font-size: 0.9375rem;
	}

	.waffle-container.wide:not(.side) .legend-value {
		font-size: 0.8125rem;
	}

	.legend-value {
		font-variant-numeric: tabular-nums;
	}

	/* Desktop: grid centred (car size and gap set inline), legend halves to its left and right */
	.waffle-container.side {
		flex-direction: row;
		align-items: center;
		justify-content: center;
		gap: 2rem;
	}

	.side-legend {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
	}

	/* Left half: entries right-aligned, the car icon next to the grid */
	.side-legend.left {
		align-items: flex-end;
	}

	.side-legend.left .legend-item {
		flex-direction: row-reverse;
		text-align: right;
	}

	.side-legend.right {
		align-items: flex-start;
	}

	.waffle-grid {
		display: grid;
		gap: 10px 14px;
	}

	.waffle-cell {
		color: var(--color);
		display: flex;
		align-items: center;
		justify-content: center;
		opacity: 0;
	}

	.waffle-cell.visible {
		opacity: 1;
		animation: fadeIn 0.3s cubic-bezier(0.4, 0, 0.2, 1) forwards;
	}

	/* Dim on the icon, not the cell: the cell's fadeIn animation holds its opacity */
	.waffle-cell.dimmed .car-icon {
		opacity: 0.15;
	}

	.waffle-cell:hover {
		transform: scale(1.15);
		z-index: 10;
	}

	.car-icon {
		display: block;
		width: 100%;
		height: auto;
		transition: opacity 0.2s ease;
	}

	@keyframes fadeIn {
		0% {
			transform: scale(0.8);
			opacity: 0;
		}
		100% {
			transform: scale(1);
			opacity: 1;
		}
	}

	.waffle-legend {
		display: grid;
		gap: 0.75rem 0.5rem;
	}

	.legend-item {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		text-align: left;
		cursor: default;
		border-radius: 4px;
		opacity: 0.3;
		transition: opacity 0.2s ease;
	}

	.legend-item:focus-visible {
		outline: 2px solid #3b82f6;
		outline-offset: 2px;
	}

	.legend-item.visible {
		opacity: 1;
	}

	.legend-item.visible.dimmed {
		opacity: 0.35;
	}

	.legend-car {
		width: 22px;
		height: auto;
		flex-shrink: 0;
		color: var(--color);
	}

	:global(.dark) .waffle-cell,
	:global(.dark) .legend-car {
		color: var(--color-dark);
	}

	.legend-content {
		display: flex;
		flex-direction: column;
		line-height: 1.2;
	}

	.legend-label {
		font-weight: 600;
		font-size: 0.875rem;
		color: #1f2937;
	}

	.legend-value {
		font-size: 0.75rem;
		color: #6b7280;
	}

	:global(.dark) .legend-label {
		color: #e5e7eb;
	}

	:global(.dark) .legend-value {
		color: #9ca3af;
	}
</style>

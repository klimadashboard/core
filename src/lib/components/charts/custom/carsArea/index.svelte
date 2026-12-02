<!-- $lib/components/charts/custom/carsArea/index.svelte -->
<!--
	Parking area vs. living space in three stages, from one stall to the whole region:
	1 stall ≈ children's room · 8 stalls ≈ 1 apartment · all cars ≈ N apartments (tiles).
	Isometric drawings: ./scene.ts. Wide card: three columns; narrow: stages stacked.
-->
<script lang="ts">
	import { formatNumber } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import { theme } from '$lib/stores/theme';
	import { page } from '$app/state';
	import { t } from '$lib/utils/t';
	import {
		fetchData,
		buildChartData,
		getColor,
		SQM_PER_CAR,
		SQM_PER_APARTMENT,
		STALLS_PER_APARTMENT,
		roundApartments,
		type CarDensityData
	} from './config';
	import { buildStages, tileUnit, KIDS_AREA } from './scene';
	import { getLatestData } from '$lib/components/charts/custom/carsDensity/config';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import { fetchRegion } from '$lib/utils/getRegion';
	import type { ContextRegion } from '$lib/utils/regionContext';

	// Props from Card slot
	export let region: Region | null = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	// State
	let loading = true;
	let error: string | null = null;
	let data: CarDensityData | null = null;

	// Theme-aware colors
	$: isDark = $theme === 'dark';
	$: carsColor = getColor('cars', isDark);

	// Region shown in the chart: the card's region, a Kreis inside it or a larger region
	// around it (Bundesland, Deutschland), picked in the RegionDrilldown (as in modalSplit)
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

	// Load data when the shown region changes
	$: if (!regionLoading) {
		loadData(activeRegion);
	}

	let loadToken = 0;
	async function loadData(target: Region | null) {
		const token = ++loadToken;
		loading = true;
		error = null;

		try {
			const result = await fetchData(fetch, target);
			if (token !== loadToken) return; // a newer region was picked meanwhile
			data = result;

			if (onChartData && data) {
				const privacyNote = t(page.data.translations, 'ui.card.privacyNote');
				onChartData(buildChartData(data, target, privacyNote));
			}
		} catch (e) {
			if (token !== loadToken) return;
			console.error('[CarsArea] Error loading data:', e);
			error = e instanceof Error ? e.message : t(page.data.translations, 'status.error');
			data = null;
			onChartData?.(null);
		} finally {
			if (token === loadToken) loading = false;
		}
	}

	// Derived data
	$: latestData = data ? getLatestData(data.region, data.periods) : null;
	$: totalCars = latestData?.cars ?? 0;
	$: parkingAreaSqm = totalCars * SQM_PER_CAR;
	$: apartments = parkingAreaSqm / SQM_PER_APARTMENT;

	// ---------------------------------------------------------------------------
	// Three stages: 1 stall ≈ children's room · 8 stalls ≈ 1 apartment · all cars ≈ N apartments
	// Desktop/tablet window: three columns side by side (compact gutters and type when the
	// card itself is narrow, e.g. in the two-column grid). Phone: the stages stacked,
	// parking and living side by side.
	// ---------------------------------------------------------------------------
	let innerWidth = 1024;
	let containerWidth = 600;
	$: wide = innerWidth >= 768;
	$: compact = wide && containerWidth < 720;
	$: gutter = compact ? 12 : 24;
	$: boxW = wide ? Math.floor((containerWidth - 4 * gutter) / 3) : Math.floor((containerWidth - 12) / 2);
	$: boxH = Math.round(boxW * (wide ? 0.6 : 0.74));

	$: unit = tileUnit(apartments);
	$: drawings = buildStages(boxW, boxH, isDark, carsColor, unit.tiles);

	$: apts = formatNumber(roundApartments(apartments));
	$: area =
		parkingAreaSqm >= 1_000_000
			? `${formatNumber(parkingAreaSqm / 1_000_000, 1)} km²`
			: `${formatNumber(parkingAreaSqm / 10_000)} ha`;
	$: stages = [
		{
			title: '1 Stellplatz ≈ 1 Kinderzimmer',
			top: { value: `${formatNumber(SQM_PER_CAR, 1)} m²`, label: 'Stellplatz', aria: 'Ein Pkw-Stellplatz mit Auto' },
			bottom: { value: `${formatNumber(KIDS_AREA)} m²`, label: 'Kinderzimmer', aria: 'Ein möbliertes Kinderzimmer' }
		},
		{
			title: `${STALLS_PER_APARTMENT} Stellplätze ≈ 1 Wohnung`,
			top: {
				value: `${formatNumber(STALLS_PER_APARTMENT * SQM_PER_CAR)} m²`,
				label: `${STALLS_PER_APARTMENT} Stellplätze`,
				aria: `${STALLS_PER_APARTMENT} Pkw-Stellplätze mit Autos`
			},
			bottom: {
				value: `${formatNumber(SQM_PER_APARTMENT, 1)} m²`,
				label: wide && !compact ? 'Durchschnittswohnung' : 'Wohnung',
				aria: 'Eine möblierte Durchschnittswohnung'
			}
		},
		{
			title: `${formatNumber(totalCars)} Stellplätze ≈ ${apts} Wohnungen`,
			top: {
				value: area,
				label: 'Parkfläche',
				aria: `Feld aus ${unit.tiles} Kacheln Parkfläche`
			},
			bottom: {
				value: apts,
				label: 'Wohnungen',
				aria: `Feld aus ${unit.tiles} Kacheln Wohnungen`
			}
		}
	];
</script>

<!-- Region: Kreise of the card's region plus Bundesland / Deutschland; outside the loading
     state so focus stays on the dropdown while data reloads -->
{#if !regionLoading && region && region.layer !== 'country'}
	<ChartSettings>
		<div class="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-2">
			<RegionDrilldown
				{region}
				activeId={activeRegion?.id ?? null}
				onSelect={selectRegion}
				depth="districts"
				levelsAbove
			/>
		</div>
	</ChartSettings>
{/if}

<svelte:window bind:innerWidth />

{#if loading || regionLoading}
	<div class="h-48 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-48 flex items-center justify-center text-red-500">{error}</div>
{:else if !data || !latestData?.cars}
	<p class="text-lg leading-snug">
		{t(page.data.translations, 'domain.transport.selectRegionArea')}
	</p>
{:else}
	<div class="flex flex-col gap-4" bind:clientWidth={containerWidth}>
		<div class={wide ? 'grid grid-cols-3' : 'flex flex-col gap-4'}>
			{#each stages as stage, i}
				<section
					class="flex flex-col border-gray-200 dark:border-gray-700 {wide
						? i > 0
							? 'border-l'
							: ''
						: i > 0
							? 'pt-4 border-t'
							: ''}"
					style={wide
						? `padding-left: ${i > 0 ? gutter : 0}px; padding-right: ${i < 2 ? gutter : 0}px`
						: undefined}
				>
					<!-- wide: fixed room for the title, so the drawings of all three columns line up -->
					<h3
						class="mb-2 font-semibold text-gray-900 dark:text-gray-100 {compact
							? 'text-sm min-h-[3.75rem]'
							: wide
								? 'text-base min-h-12'
								: 'text-base'}"
					>
						{stage.title}
					</h3>
					<!-- wide: parking above living; narrow: side by side (two columns) -->
					<div class={wide ? 'flex flex-col' : 'grid grid-flow-col grid-rows-[auto_auto] gap-x-3'}>
						{#each [{ side: stage.top, faces: drawings[i].top, park: true }, { side: stage.bottom, faces: drawings[i].bottom, park: false }] as item}
							<svg
								viewBox="0 0 {boxW} {boxH}"
								width={boxW}
								height={boxH}
								class="w-full h-auto"
								role="img"
								aria-label={item.side.aria}
							>
								{#each item.faces as f}
									<polygon
										points={f.p}
										fill={f.fill}
										fill-opacity={f.opacity}
										stroke={f.stroke}
										stroke-width={f.sw}
										stroke-linejoin="round"
									/>
								{/each}
							</svg>
							<p class="{compact ? 'text-xs' : 'text-sm'} {wide && item.park ? 'mb-4' : ''}">
								<span
									class="font-semibold {item.park ? '' : 'text-gray-900 dark:text-gray-100'}"
									style={item.park ? `color: ${carsColor}` : undefined}>{item.side.value}</span
								>
								<span class="text-gray-500 dark:text-gray-400">{item.side.label}</span>
							</p>
						{/each}
					</div>
					{#if i === 2}
						<p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
							1 Kachel = {formatNumber(unit.unit * STALLS_PER_APARTMENT)} Stellplätze bzw. {formatNumber(unit.unit)}
							{unit.unit === 1 ? 'Wohnung' : 'Wohnungen'}
						</p>
					{/if}
				</section>
			{/each}
		</div>

		<p class="text-xs text-gray-500 dark:text-gray-400">
			{wide ? 'Links und Mitte' : 'Die ersten beiden Vergleiche'} maßstabsgetreu, {wide ? 'rechts' : 'der letzte'} in Kacheln.
			Reiner Flächenvergleich, keine Aussage über Bebaubarkeit; Stellplätze ohne Fahrgassen gerechnet.
		</p>
	</div>
{/if}

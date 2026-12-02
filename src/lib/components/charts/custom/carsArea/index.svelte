<!-- $lib/components/charts/custom/carsArea/index.svelte -->
<!--
	Parking area vs. living space: 8 parking stalls (left) next to a furnished average
	German apartment (right), both drawn in the same isometric projection and metric
	scale (scene geometry: ./scene.ts). Below: the region's total parking area
	expressed as average apartments.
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
	import { buildScene } from './scene';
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

	// Isometric scene (layout, polygons, label positions) for the current width and theme
	let containerWidth = 600;
	$: scene = buildScene(containerWidth, isDark, carsColor);
	$: kidsArea = formatNumber(scene.kids.area);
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

{#if loading || regionLoading}
	<div class="h-48 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-48 flex items-center justify-center text-red-500">{error}</div>
{:else if !data || !latestData?.cars}
	<p class="text-lg leading-snug">
		{t(page.data.translations, 'domain.transport.selectRegionArea')}
	</p>
{:else}
	{@const sb = scene.scaleBar}
	{@const { x: kx, y: ky } = scene.kids}
	<div class="flex flex-col gap-4" bind:clientWidth={containerWidth}>
		<svg
			viewBox="0 0 {containerWidth} {scene.height}"
			width={containerWidth}
			height={scene.height}
			class="w-full text-gray-900 dark:text-gray-100"
			role="img"
			aria-label="{STALLS_PER_APARTMENT} Pkw-Stellplätze mit zusammen {formatNumber(
				STALLS_PER_APARTMENT * SQM_PER_CAR
			)} m² neben einer möblierten Durchschnittswohnung mit {formatNumber(
				SQM_PER_APARTMENT,
				1
			)} m² Wohnfläche, im gleichen Maßstab. Ein Stellplatz ist etwa so groß wie das Kinderzimmer mit {kidsArea} m²."
		>
			<!-- Block labels -->
			<!-- Block labels -->
			{#each [{ ...scene.parkLabel, title: `${STALLS_PER_APARTMENT} Stellplätze`, value: `${formatNumber(STALLS_PER_APARTMENT * SQM_PER_CAR)} m²`, color: carsColor }, { ...scene.aptLabel, title: '1 Wohnung', value: `${formatNumber(SQM_PER_APARTMENT, 1)} m²`, color: 'currentColor' }] as l}
				<text x={l.x} y={l.y - 26} font-size="14" font-weight="600" fill={l.color}>{l.title}</text>
				<text x={l.x} y={l.y - 10} font-size="12" class="fill-gray-500 dark:fill-gray-400">{l.value}</text>
			{/each}

			<!-- Parking lot + cars, then the apartment, back to front -->
			{#each scene.faces as f}
				<polygon
					points={f.p}
					fill={f.fill}
					fill-opacity={f.opacity}
					stroke={f.stroke}
					stroke-width={f.sw}
					stroke-linejoin="round"
				/>
			{/each}

			<!-- Scale bar on the ground in front of the lot -->
			<g class="stroke-gray-500 dark:stroke-gray-400" stroke-width="1">
				<line x1={sb.a[0]} y1={sb.a[1]} x2={sb.b[0]} y2={sb.b[1]} />
				<line x1={sb.a[0]} y1={sb.a[1] - 4} x2={sb.a[0]} y2={sb.a[1] + 4} />
				<line x1={sb.b[0]} y1={sb.b[1] - 4} x2={sb.b[0]} y2={sb.b[1] + 4} />
			</g>
			<text x={sb.b[0] + 6} y={sb.b[1] + 8} font-size="11" class="fill-gray-500 dark:fill-gray-400">
				{sb.m} m
			</text>

			{#if scene.approx}
				<text
					x={scene.approx.x}
					y={scene.approx.y}
					text-anchor="middle"
					font-size="22"
					class="fill-gray-400"
					aria-hidden="true">≈</text
				>
			{/if}

			<!-- Only the children's room is labelled: it is about one parking stall -->
			<text
				x={kx}
				y={ky - 4}
				text-anchor="middle"
				font-size={scene.labelFont}
				font-weight="600"
				letter-spacing="0.06em"
				fill={carsColor}
				stroke-width="3"
				stroke-linejoin="round"
				paint-order="stroke"
				class="stroke-white dark:stroke-gray-900"
			>
				KINDERZIMMER
			</text>
			<text
				x={kx}
				y={ky + scene.labelFont * 1.6}
				text-anchor="middle"
				font-size={scene.labelFont * 1.7}
				font-weight="700"
				fill={carsColor}
				stroke-width="4"
				stroke-linejoin="round"
				paint-order="stroke"
				class="stroke-white dark:stroke-gray-900"
			>
				{kidsArea} m²
			</text>
		</svg>

		<!-- Legend-style key figures (same pattern as PKW-Antriebsarten) -->
		<div class="flex flex-wrap gap-x-8 gap-y-3">
			<div class="flex items-start gap-2">
				<div class="mt-1 w-3 h-3 rounded-sm shrink-0" style="background-color: {carsColor}"></div>
				<div class="flex flex-col leading-tight">
					<span class="text-sm font-semibold" style="color: {carsColor}"
						>{formatNumber(parkingAreaSqm / 1_000_000, 1)} km² Parkfläche</span
					>
					<span class="text-xs text-gray-500 dark:text-gray-400"
						>{formatNumber(totalCars)} Autos × {formatNumber(SQM_PER_CAR, 1)} m²</span
					>
				</div>
			</div>
			<div class="flex items-start gap-2">
				<div
					class="mt-1 w-3 h-3 rounded-sm shrink-0 border-2 border-gray-900 dark:border-gray-100"
				></div>
				<div class="flex flex-col leading-tight">
					<span class="text-sm font-semibold text-gray-900 dark:text-gray-100"
						>≈ {formatNumber(roundApartments(apartments))} Wohnungen</span
					>
					<span class="text-xs text-gray-500 dark:text-gray-400"
						>Ø {formatNumber(SQM_PER_APARTMENT, 1)} m² Wohnfläche</span
					>
				</div>
			</div>
			<div class="flex items-start gap-2">
				<div
					class="mt-1 w-3 h-3 rounded-sm shrink-0 opacity-40"
					style="background-color: {carsColor}"
				></div>
				<div class="flex flex-col leading-tight">
					<span class="text-sm font-semibold text-gray-900 dark:text-gray-100"
						>1 Stellplatz ≈ 1 Kinderzimmer</span
					>
					<span class="text-xs text-gray-500 dark:text-gray-400"
						>{formatNumber(SQM_PER_CAR, 1)} m² zu {kidsArea} m²</span
					>
				</div>
			</div>
		</div>

		<p class="text-xs text-gray-500 dark:text-gray-400">
			Reiner Flächenvergleich, keine Aussage über Bebaubarkeit. Stellplätze ohne Fahrgassen gerechnet.
		</p>
	</div>
{/if}

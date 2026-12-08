<!-- $lib/components/charts/custom/carsDensity/index.svelte -->
<!--
	PKW-Dichte: cars per 1,000 inhabitants over time (all cars, no private/company split —
	the KBA keeps the company count of about a quarter of German municipalities secret).
	Density line of the region against the country average.
-->
<script lang="ts">
	import { formatNumber } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import { theme } from '$lib/stores/theme';
	import { page } from '$app/state';
	import { t } from '$lib/utils/t';
	import { PUBLIC_VERSION } from '$env/static/public';
	import { min, max } from 'd3-array';
	import { area as d3Area, curveMonotoneX } from 'd3-shape';
	import Chart from '$lib/components/charts/primitives/Chart.svelte';
	import AxisX from '$lib/components/charts/primitives/axes/AxisX.svelte';
	import Line from '$lib/components/charts/primitives/marks/Line.svelte';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import { fetchRegion } from '$lib/utils/getRegion';
	import type { ContextRegion } from '$lib/utils/regionContext';
	import {
		fetchData,
		getLatestData,
		buildChartData,
		getColor,
		type CarDensityData
	} from './config';

	// Props from Card slot
	export let region: Region | null = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	// Unique ID for the SVG gradient, so several cards on one page do not collide
	const uid = Math.random().toString(36).slice(2, 8);

	// State
	let loading = true;
	let error: string | null = null;
	let data: CarDensityData | null = null;
	let containerWidth = 0;

	// Theme-aware colors: region in the cars color, the country average in neutral grey
	// (also dashed, so the two lines differ by more than color)
	$: isDark = $theme === 'dark';
	$: carsColor = getColor('cars', isDark);
	// Text colors reach WCAG AAA (≥ 7:1) on white and on the dark card (#1F1F23)
	$: nationalColor = isDark ? '#AEB3BC' : '#4B5563';

	// Region shown in the chart: the card's region, a Kreis inside it or a larger region
	// around it (Bundesland, Deutschland), picked in the RegionDrilldown (as in carsArea)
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
			console.error('[CarDensity] Error loading data:', e);
			error = e instanceof Error ? e.message : t(page.data.translations, 'status.error');
			data = null;
			onChartData?.(null);
		} finally {
			if (token === loadToken) loading = false;
		}
	}

	// Derived data
	$: latestData = data ? getLatestData(data.region, data.periods) : null;

	// ---- Line chart: cars per 1,000 inhabitants over time ----
	// The country itself has no comparison line
	$: showNational = !!data && activeRegion?.layer !== 'country';

	type DensityPoint = { year: number; region: number | null; national: number | null };

	$: densitySeries = (data?.periods ?? [])
		.map(
			(p): DensityPoint => ({
				year: Number(p),
				region: data?.region.carsPer1000Inhabitants.find((d) => d.period === p)?.value ?? null,
				national: data?.national.carsPer1000Inhabitants.find((d) => d.period === p)?.value ?? null
			})
		)
		.filter((d) => d.region != null);

	type LinePoint = { year: number; value: number };
	// densitySeries only keeps years with a region value; the country line skips its gaps
	$: regionLine = densitySeries.map((d): LinePoint => ({ year: d.year, value: d.region as number }));
	$: nationalLine = densitySeries
		.filter((d) => d.national != null)
		.map((d): LinePoint => ({ year: d.year, value: d.national as number }));

	// No y-axis: the domain hugs the data (with some air for the labels), so the change over
	// the years is visible; the values themselves are written at the line ends
	$: shownValues = [
		...regionLine.map((d) => d.value),
		...(showNational ? nationalLine.map((d) => d.value) : [])
	];
	$: dataMin = min(shownValues) ?? 0;
	$: dataMax = max(shownValues) ?? 1;
	$: yPad = Math.max(3, (dataMax - dataMin) * 0.08);
	// …but never zoom in so far that a few percent fill the whole height: the shown range is
	// at least MIN_SPAN_SHARE of the largest value, with the data centered in it
	const MIN_SPAN_SHARE = 0.2;
	$: paddedSpan = dataMax - dataMin + 2 * yPad;
	$: extra = Math.max(0, dataMax * MIN_SPAN_SHARE - paddedSpan) / 2;
	// When the region is the upper line, the change label above its end value already makes room at
	// the top, so the extra span goes below the data instead of between heading and line
	$: yMinValue = Math.max(0, dataMin - yPad - (regionOnTop ? 2 * extra : extra));
	$: yMaxValue = dataMax + (regionOnTop ? 0 : yPad + extra);

	$: xDomain = densitySeries.length
		? [densitySeries[0].year, densitySeries[densitySeries.length - 1].year]
		: [0, 1];
	$: years = densitySeries.map((d) => d.year);

	// German stock figures are taken on 1 January (period YYYY = Stichtag 01.01.YYYY)
	const stichtag = (year: number) => (PUBLIC_VERSION === 'de' ? `01.01.${year}` : String(year));

	// First and last year in full, the ones between as '21, '22 …
	const formatYear = (v: number) =>
		v === xDomain[0] || v === xDomain[1] ? String(v) : `’${String(v).slice(2)}`;

	// Line-end values: region start/end, country start/end, change of the region since the start
	$: regionFirst = regionLine[0];
	$: regionLast = regionLine[regionLine.length - 1];
	$: nationalFirst = nationalLine[0];
	$: nationalLast = nationalLine[nationalLine.length - 1];
	// Relative change of the region's density since the first year, in percent
	$: change =
		regionFirst?.value != null && regionLast?.value != null && regionFirst.value > 0
			? ((regionLast.value - regionFirst.value) / regionFirst.value) * 100
			: 0;
	const pct = (v: number) => `${formatNumber(Math.abs(v), 1)} %`;
	const signedPct = (v: number) => {
		const rounded = Math.round(v * 10) / 10;
		return `${rounded > 0 ? '+' : rounded < 0 ? '−' : '±'}${pct(rounded)}`;
	};
	$: changeLabel = signedPct(change);

	// Gap to the country average in the latest year, in percent of the country value
	// (the story of the chart); `gap` stays absolute for the bracket placement
	$: gap =
		regionLast?.value != null && nationalLast?.value != null && nationalLast.year === regionLast.year
			? regionLast.value - nationalLast.value
			: null;
	$: gapPct = gap != null && nationalLast?.value ? (gap / nationalLast.value) * 100 : null;
	// Number (in the region color) and the rest of the sentence are set apart in the label
	$: gapValueLabel = gapPct == null ? '' : pct(gapPct);
	$: gapRestLabel = gapPct == null ? '' : `${gapPct >= 0 ? 'mehr' : 'weniger'} als ${nationalLabel}`;

	// Area between the region and the country line, drawn behind both (only years with both values)
	const areaBetween = (xScale: any, yScale: any) =>
		d3Area<DensityPoint>()
			.x((d) => xScale(d.year))
			.y0((d) => yScale(d.national as number))
			.y1((d) => yScale(d.region as number))
			.curve(curveMonotoneX)
			.defined((d) => d.region != null && d.national != null)(densitySeries) ?? '';

	/** Keep two label positions (px) at least `minDist` apart, moving both evenly */
	function apart(a: number, b: number, minDist: number): [number, number] {
		if (Math.abs(a - b) >= minDist) return [a, b];
		return b >= a ? [a - minDist / 2, a + minDist / 2] : [a + minDist / 2, a - minDist / 2];
	}

	// Width of the line chart
	$: isMobile = containerWidth < 500;
	// Country average, labelled with the average sign as in print charts ("⌀ Bund")
	const nationalLabel = PUBLIC_VERSION === 'at' ? '⌀ Österreich' : '⌀ Bund';

	// Left margin fits the start values; "⌀ Bund" sits under the country's number
	// Region ends above the country average (or alone): its change label goes above its end value
	$: regionOnTop =
		!showNational || nationalLast?.value == null || (regionLast?.value ?? 0) >= nationalLast.value;
	$: chartMargin = {
		// Room for the two-line change label above the region's end value
		top: regionOnTop ? 42 : 14,
		right: isMobile ? 54 : 62,
		bottom: 24,
		left: showNational ? (PUBLIC_VERSION === 'at' ? 74 : 48) : isMobile ? 34 : 40
	};

	// Background behind the emphasized end points (ring that separates them from the line)
	$: ringColor = isDark ? '#1f1f23' : '#ffffff';

	$: legendItems = data
		? [
				{ key: 'region', label: data.region.name, color: carsColor },
				...(showNational
					? [{ key: 'national', label: nationalLabel, color: nationalColor, dashed: true }]
					: [])
			]
		: [];

	// Unit of the line chart, shown as its heading
	const unitLabel = 'Pkw pro 1.000 Einwohner:innen';
</script>

<!-- Region: Kreise of the card's region plus Bundesland / Deutschland (as in carsArea);
     outside the loading state so focus stays on the dropdown while data reloads -->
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
	<div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
{:else if !data || !latestData?.cars}
	<p class="text-lg leading-snug">
		{t(page.data.translations, 'domain.transport.selectRegionDensity')}
	</p>
{:else}
	<!-- Density over time -->
	{#if regionLine.length > 1}
		<section class="flex min-w-0 flex-col gap-1" bind:clientWidth={containerWidth}>
				<h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">{unitLabel}</h3>

				<Chart
					data={densitySeries}
					x="year"
					y={showNational ? ['region', 'national'] : 'region'}
					height={isMobile ? 180 : 200}
					nice={false}
					yMin={yMinValue}
					yMax={yMaxValue}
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
						<AxisX
							{xScale}
							{xDomain}
							{innerWidth}
							{innerHeight}
							format={formatYear}
							tickCount={years.length}
							forceTicks={[xDomain[0], xDomain[1]]}
							tickClass="text-[11px] fill-gray-600 dark:fill-gray-300"
						/>

						<!-- Gap between region and country average, behind the lines -->
						{#if showNational}
							<!-- Fades from the region line towards the country line -->
							<defs>
								<linearGradient
									id="gap-fill-{uid}"
									x1="0"
									y1={(gap ?? 0) >= 0 ? 0 : 1}
									x2="0"
									y2={(gap ?? 0) >= 0 ? 1 : 0}
								>
									<stop offset="0%" stop-color={carsColor} stop-opacity={isDark ? 0.16 : 0.14} />
									<stop offset="100%" stop-color={carsColor} stop-opacity="0.01" />
								</linearGradient>
							</defs>
							<path d={areaBetween(xScale, yScale)} fill="url(#gap-fill-{uid})" />
						{/if}

						<!-- Country line: thin and quiet; region line: the main mark -->
						{#if showNational}
							<Line
								data={nationalLine}
								x="year"
								y="value"
								{xScale}
								{yScale}
								stroke={nationalColor}
								strokeWidth={1.5}
								strokeDasharray="4 4"
								curve="monotone"
								dots
								dotRadius={2}
								{hover}
							/>
						{/if}
						<Line
							data={regionLine}
							x="year"
							y="value"
							{xScale}
							{yScale}
							stroke={carsColor}
							strokeWidth={3}
							curve="monotone"
							dots
							dotRadius={2.5}
							{hover}
						/>

						<!-- Emphasized end points (latest year), ringed against the background -->
						{#if showNational && nationalLast?.value != null}
							<circle
								cx={xScale(nationalLast.year)}
								cy={yScale(nationalLast.value)}
								r="3.5"
								fill={nationalColor}
								stroke={ringColor}
								stroke-width="1.5"
							/>
						{/if}
						{#if regionLast?.value != null}
							<circle
								cx={xScale(regionLast.year)}
								cy={yScale(regionLast.value)}
								r="5.5"
								fill={carsColor}
								stroke={ringColor}
								stroke-width="2.5"
							/>
						{/if}

						<!-- Values at the line ends instead of a y-axis -->
						{#if regionFirst?.value != null && regionLast?.value != null}
							{@const showNat = showNational && nationalFirst?.value != null && nationalLast?.value != null}
							<!-- The country start value carries its label on a second line ("574" / "⌀ Bund"),
							     so it needs more room when the region value sits right below it -->
							{@const regionBelowNational = showNat && regionFirst.value < nationalFirst.value}
							{@const [yRegionStart, yNationalStart] = apart(
								yScale(regionFirst.value),
								showNat ? yScale(nationalFirst.value) : -999,
								regionBelowNational ? 26 : 14
							)}
							<!-- Label under the number, above it when the plot ends right below -->
							{@const nationalLabelDy = yNationalStart + 14 > innerHeight + 4 ? -12 : 12}
							{@const [yRegionEnd, yNationalEnd] = apart(
								yScale(regionLast.value),
								showNat ? yScale(nationalLast.value) : -999,
								18
							)}
							<!-- Change goes above the value when the region is the upper line (below it, it would
							     sit next to the gap label); otherwise below, unless the country line is right underneath -->
							{@const changeBelow =
								!regionOnTop &&
								yRegionEnd + 30 <= innerHeight &&
								(!showNat || yNationalEnd < yRegionEnd || yNationalEnd - yRegionEnd > 48)}
							{@const xStart = xScale(regionFirst.year) - 8}
							{@const xEnd = xScale(regionLast.year) + 8}

							<g style="font-variant-numeric: tabular-nums">
								<!-- Start values -->
								<text
									x={xStart}
									y={yRegionStart}
									text-anchor="end"
									dominant-baseline="middle"
									font-size="11"
									font-weight="600"
									fill={carsColor}>{formatNumber(regionFirst.value)}</text
								>
								{#if showNat}
									<text
										x={xStart}
										y={yNationalStart}
										text-anchor="end"
										dominant-baseline="middle"
										font-size="11"
										fill={nationalColor}
									>
										<tspan x={xStart}>{formatNumber(nationalFirst.value)}</tspan>
										<tspan x={xStart} dy={nationalLabelDy}>{nationalLabel}</tspan>
									</text>
								{/if}

								<!-- Latest value of the region, big, with the change since the start -->
								<text
									x={xEnd}
									y={yRegionEnd}
									dominant-baseline="middle"
									font-size={isMobile ? 15 : 17}
									font-weight="600"
									fill={carsColor}>{formatNumber(regionLast.value)}</text
								>
								<text
									x={xEnd}
									y={changeBelow ? yRegionEnd + 17 : yRegionEnd - 33}
									dominant-baseline="middle"
									font-size="11"
								>
									<tspan x={xEnd} fill={carsColor} font-weight="600">{changeLabel}</tspan>
									<tspan x={xEnd} dy="12" fill="currentColor" opacity="0.75"
										>seit {regionFirst.year}</tspan
									>
								</text>

								{#if showNat}
									<text
										x={xEnd}
										y={yNationalEnd}
										dominant-baseline="middle"
										font-size="11"
										fill={nationalColor}>{formatNumber(nationalLast.value)}</text
									>
								{/if}

								<!-- Gap to the country average in the latest year: bracket + label inside the
								     plot, left of the end points (only when there is room between the lines) -->
								{#if showNat && gap != null}
									{@const yA = yScale(regionLast.value)}
									{@const yB = yScale(nationalLast.value)}
									{#if Math.abs(yA - yB) > 30}
										{@const xB = xScale(regionLast.year) - 10}
										{@const top = Math.min(yA, yB) + 8}
										{@const bottom = Math.max(yA, yB) - 6}
										<g stroke="currentColor" stroke-opacity="0.45" stroke-width="1" fill="none">
											<path d="M{xB + 3},{top} H{xB} V{bottom} H{xB + 3}" />
										</g>
										<text
											x={xB - 5}
											y={(top + bottom) / 2}
											text-anchor="end"
											dominant-baseline="middle"
											font-size="11"
										>
											<tspan fill={carsColor} font-weight="600">{gapValueLabel}</tspan>
											<tspan fill="currentColor" fill-opacity="0.7">{' ' + gapRestLabel}</tspan>
										</text>
									{/if}
								{/if}
							</g>
						{/if}
					</svelte:fragment>

					<svelte:fragment slot="tooltip" let:hover>
						{#if hover.x !== null}
							{@const point = densitySeries.find((d) => d.year === hover.x)}
							{#if point}
								<Tooltip
									visible={true}
									x={hover.clientX}
									y={hover.clientY}
									title={stichtag(point.year)}
									items={[
										{
											label: data.region.name,
											value: `${formatNumber(point.region ?? 0)} Pkw`,
											color: carsColor
										},
										...(showNational && point.national != null
											? [
													{
														label: nationalLabel,
														value: `${formatNumber(point.national)} Pkw`,
														color: nationalColor
													}
												]
											: [])
									]}
								/>
							{/if}
						{/if}
					</svelte:fragment>
				</Chart>

				<!-- Small legend below the chart; line markers match the marks (solid / dashed) -->
				<div class="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-600 dark:text-gray-300">
					{#each legendItems as item (item.key)}
						<span class="inline-flex items-center gap-1.5">
							<svg width="16" height="4" aria-hidden="true">
								<line
									x1="1"
									y1="2"
									x2="15"
									y2="2"
									stroke={item.color}
									stroke-width={item.dashed ? 1.5 : 3}
									stroke-dasharray={item.dashed ? '3 2' : null}
									stroke-linecap="round"
								/>
							</svg>
							{item.label}
						</span>
					{/each}
				</div>
		</section>
	{/if}
{/if}

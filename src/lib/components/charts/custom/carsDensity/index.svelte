<!-- $lib/components/charts/custom/carsDensity/index.svelte -->
<!--
	PKW-Dichte: cars per 1,000 inhabitants over time. The private/company split is shown for
	Austria only: the KBA keeps the company count of about a quarter of German municipalities secret.
	Pictogram of the latest year as intro, then the density line of the region against the
	country average.
-->
<script lang="ts">
	import { createRegionSwitch } from '$lib/utils/regionSwitch';
	import { formatNumber } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import { theme } from '$lib/stores/theme';
	import { page } from '$app/state';
	import { t } from '$lib/utils/t';
	import { fillRegionName, type RegionPhraseInput } from '$lib/utils/regionPhrase';
	import { PUBLIC_VERSION } from '$env/static/public';
	import { min, max, nice } from 'd3-array';
	import { area as d3Area, curveMonotoneX } from 'd3-shape';
	import Chart from '$lib/components/charts/primitives/Chart.svelte';
	import AxisX from '$lib/components/charts/primitives/axes/AxisX.svelte';
	import AxisY from '$lib/components/charts/primitives/axes/AxisY.svelte';
	import Line from '$lib/components/charts/primitives/marks/Line.svelte';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import { fetchRegion, withLayerLabel } from '$lib/utils/getRegion';
	import {
		fetchData,
		getLatestData,
		getShares,
		buildChartData,
		getColor,
		type CarDensityData
	} from './config';

	// Props from Card slot
	export let region: Region | null = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	// SVG icon paths (Tabler Icons)
	const ICON_VIEWBOX = '0 0 24 24';

	// Tabler: man (filled)
	const MAN_PATH =
		'M15 8c1.628 0 3.2 .787 4.707 2.293a1 1 0 0 1 -1.414 1.414c-.848 -.848 -1.662 -1.369 -2.444 -1.587l-.849 5.944v4.936a1 1 0 0 1 -2 0v-4h-2v4a1 1 0 0 1 -2 0v-4.929l-.85 -5.951c-.781 .218 -1.595 .739 -2.443 1.587a1 1 0 1 1 -1.414 -1.414c1.506 -1.506 3.08 -2.293 4.707 -2.293z';
	// Same head for both figures
	const HEAD_PATH = 'M12 1a3 3 0 1 1 -3 3l.005 -.176a3 3 0 0 1 2.995 -2.824';

	// Tabler: woman (filled)
	const WOMAN_PATH =
		'M14 8c1.91 0 3.79 .752 5.625 2.219a1 1 0 1 1 -1.25 1.562c-1.019 -.815 -2.016 -1.345 -2.997 -1.6l1.584 5.544a1 1 0 0 1 -.962 1.275h-1v4a1 1 0 0 1 -2 0v-4h-2v4a1 1 0 0 1 -2 0v-4h-1a1 1 0 0 1 -.962 -1.275l1.584 -5.545c-.98 .256 -1.978 .786 -2.997 1.601a1 1 0 1 1 -1.25 -1.562c1.733 -1.386 3.506 -2.133 5.307 -2.212l.335 -.007z';

	// Tabler: car (filled, side view)
	const CAR_PATH =
		'M14 5a1 1 0 0 1 .694 .28l.087 .095l3.699 4.625h.52a3 3 0 0 1 2.995 2.824l.005 .176v4a1 1 0 0 1 -1 1h-1.171a3.001 3.001 0 0 1 -5.658 0h-4.342a3.001 3.001 0 0 1 -5.658 0h-1.171a1 1 0 0 1 -1 -1v-6l.007 -.117l.008 -.056l.017 -.078l.012 -.036l.014 -.05l2.014 -5.034a1 1 0 0 1 .928 -.629zm-7 11a1 1 0 1 0 0 2a1 1 0 0 0 0 -2m10 0a1 1 0 1 0 0 2a1 1 0 0 0 0 -2m-6 -9h-5.324l-1.2 3h6.524zm2.52 0h-.52v3h2.92z';

	// Unique ID for SVG clipPaths and the gradient, so several cards on one page do not collide
	const uid = Math.random().toString(36).slice(2, 8);

	// Number of icons in the pictogram row
	const ICON_COUNT = 10;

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
	const picked = createRegionSwitch();
	$: picked.follow(region);
	$: activeRegion = $picked ?? region;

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
			// Gemeinden have stock figures for single years only (KBA): the line shows their Kreis
			lineData = null;
			lineKreis = null;
			const yearsWithValue = result?.region.carsPer1000Inhabitants.filter((d) => d.value != null);
			const kreisId = target?.parents?.find((p) => p.layer === 'district')?.id;
			if (result && (yearsWithValue?.length ?? 0) < 2 && kreisId) {
				const kreis = await fetchRegion(kreisId);
				const kreisData = kreis ? await fetchData(fetch, kreis) : null;
				if (token !== loadToken) return;
				if (kreis && kreisData) {
					lineData = kreisData;
					lineKreis = kreis;
				}
			}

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

	// Data of the line chart: the shown region, or its Kreis when the region has no time series
	let lineData: CarDensityData | null = null;
	let lineKreis: Region | null = null;
	// "Starnberg (Landkreis)" in legend and tooltip
	$: lineFallback = lineKreis ? withLayerLabel(lineKreis.name, lineKreis.layer_label) : null;
	$: series = lineData ?? data;

	// Derived data
	$: latestData = data ? getLatestData(data.region, data.periods) : null;
	$: nationalLatest = data ? getLatestData(data.national, data.periods) : null;

	// Private / company cars (AT only, see the file comment) of the picked year, at first the latest
	// one with a split; both colors reach 3:1 on the light and the dark card
	const SHARE_COLORS = { private: '#B04C21', company: '#2171B5' };
	let shareYear: string | null = null;
	$: allShares = PUBLIC_VERSION === 'at' && data ? getShares(data.region, data.periods) : [];
	$: shares = allShares.find((s) => s.period === shareYear) ?? allShares.at(-1) ?? null;

	// A click in the line chart picks the year for the split; clicks far from a year with a split
	// (Österreich before 2014) do nothing
	const MAX_CLICK_DISTANCE = 60;
	function pickShareYear(e: MouseEvent) {
		if (allShares.length < 2) return;
		const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const plotWidth = rect.width - chartMargin.left - chartMargin.right;
		const clickX = e.clientX - rect.left - chartMargin.left;
		const distance = (period: string) =>
			Math.abs(((Number(period) - xDomain[0]) / (xDomain[1] - xDomain[0])) * plotWidth - clickX);
		const nearest = allShares.reduce((a, b) => (distance(b.period) < distance(a.period) ? b : a));
		if (distance(nearest.period) <= MAX_CLICK_DISTANCE) shareYear = nearest.period;
	}

	// Same by keyboard: the chart steps through the years with the arrow keys (starting at the last
	// one on focus, see Chart.svelte), the split follows whenever the year has one
	let keyIndex = -1; // -1: no year yet, as in Chart.svelte
	function stepShareYear(e: KeyboardEvent) {
		const last = years.length - 1;
		if (e.key === 'ArrowRight' || e.key === 'ArrowUp') keyIndex = Math.min(keyIndex + 1, last);
		else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown')
			keyIndex = keyIndex < 0 ? last : Math.max(keyIndex - 1, 0);
		else if (e.key === 'Home') keyIndex = 0;
		else if (e.key === 'End') keyIndex = last;
		else return;
		const period = String(years[keyIndex]);
		if (allShares.some((s) => s.period === period)) shareYear = period;
	}
	$: shareItems = shares
		? [
				{ key: 'private', label: 'Privat', value: shares.privateShare, color: SHARE_COLORS.private },
				{ key: 'company', label: 'Firmen', value: shares.companyShare, color: SHARE_COLORS.company }
			]
		: [];

	// ---- Line chart: cars per 1,000 inhabitants (or, AT only, number of cars) over time ----
	const hasMeasureSwitch = PUBLIC_VERSION === 'at';
	let measure: 'density' | 'count' = 'density';
	$: isCount = hasMeasureSwitch && measure === 'count';
	// The country itself has no comparison; its number of cars is no yardstick for a region's
	$: hasNational = !!data && activeRegion?.layer !== 'country';
	$: showNational = hasNational && !isCount;

	type DensityPoint = { year: number; region: number | null; national: number | null };

	$: densitySeries = (series?.periods ?? [])
		.map(
			(p): DensityPoint => ({
				year: Number(p),
				region:
					(isCount ? series?.region.cars : series?.region.carsPer1000Inhabitants)?.find(
						(d) => d.period === p
					)?.value ?? null,
				national: series?.national.carsPer1000Inhabitants.find((d) => d.period === p)?.value ?? null
			})
		)
		.filter((d) => d.region != null);

	type LinePoint = { year: number; value: number };
	// Years further apart than this are not joined (Österreich: no car stock 1938–1947);
	// the regular survey years 2014/2019/2024 stay connected
	const MAX_JOINED_GAP = 5;
	// densitySeries only keeps years with a region value; the country line skips its gaps
	$: regionLine = densitySeries.map((d): LinePoint => ({ year: d.year, value: d.region as number }));
	// The drawn line: a null point inside long gaps breaks it there
	$: regionPath = regionLine.flatMap((d, i) => {
		const prev = regionLine[i - 1];
		return prev && d.year - prev.year > MAX_JOINED_GAP
			? [{ year: prev.year + 1, value: null }, d]
			: [d];
	});
	// Long series (Österreich since 1937): fewer year labels, no dot on every year
	$: manyYears = regionLine.length > 12;
	// Statistik Austria reconciled the whole car stock in 2002 and advises against comparing
	// figures from 2002 on with earlier ones: the chart marks the year and the two ranges
	const STOCK_BREAK_YEAR = 2002;
	$: showStockBreak =
		PUBLIC_VERSION === 'at' &&
		regionLine.some((d) => d.year < STOCK_BREAK_YEAR) &&
		regionLine.some((d) => d.year >= STOCK_BREAK_YEAR);
	$: comparableRanges = showStockBreak
		? [
				[regionLine[0].year, STOCK_BREAK_YEAR - 1],
				[STOCK_BREAK_YEAR, regionLine[regionLine.length - 1].year]
			]
		: [];
	$: nationalLine = densitySeries
		.filter((d) => d.national != null)
		.map((d): LinePoint => ({ year: d.year, value: d.national as number }));

	// Density has no y-axis: the domain hugs the data (with some air for the labels), so the change over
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
	// Scale: the full span (with the minimum share above) sets how many px a car per 1,000 gets, so
	// the lines look as steep as on a chart of that span. The plot itself only spans the data plus a
	// few px: empty space above and below the lines goes, the slopes stay
	$: baseHeight = isMobile ? 180 : 200;
	$: fullSpan = paddedSpan + 2 * extra;
	$: pxPerUnit = (baseHeight - 14 - 24) / fullSpan;
	// Room beside the region's end value for its change label ("+2,7 % seit 2020", DE only): above it
	// when the region is the upper line (in the top margin), else below it (inside the plot)
	const hasChangeLabel = PUBLIC_VERSION !== 'at';
	$: changeOnTop = hasChangeLabel && regionOnTop;
	$: padTopPx = changeOnTop ? 0 : 8;
	$: padBottomPx = hasChangeLabel && !regionOnTop ? 34 : 8;
	// Number of cars: a labelled y-axis from 0 up to a round value instead
	const COUNT_TICKS = 4;
	$: yMinValue = isCount ? 0 : Math.max(0, dataMin - padBottomPx / pxPerUnit);
	$: yMaxValue = isCount ? nice(0, dataMax, COUNT_TICKS)[1] : dataMax + padTopPx / pxPerUnit;
	$: plotHeight = isCount ? baseHeight - 20 : (yMaxValue - yMinValue) * pxPerUnit;
	$: chartHeight = Math.round(chartMargin.top + chartMargin.bottom + plotHeight);

	$: xDomain = densitySeries.length
		? [densitySeries[0].year, densitySeries[densitySeries.length - 1].year]
		: [0, 1];
	$: years = densitySeries.map((d) => d.year);

	// German stock figures are taken on 1 January (period YYYY = Stichtag 01.01.YYYY)
	const stichtag = (year: number) => (PUBLIC_VERSION === 'de' ? `01.01.${year}` : String(year));

	// Austrian regions have the survey years 2014, 2019 and 2024 only: label exactly these, in full
	$: fewYears = PUBLIC_VERSION === 'at' && years.length <= 4;
	// First and last year and 2000 in full, the ones between as '21, '22 …
	const formatYear = (v: number) =>
		fewYears || v === xDomain[0] || v === xDomain[1] || v === 2000 ? String(v) : `’${String(v).slice(2)}`;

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

	// Width of the line chart itself (beside the pictogram on wide cards, full width otherwise)
	$: isMobile = containerWidth < 500;
	// Country average, labelled with the average sign as in print charts ("⌀ Deutschland")
	const nationalLabel = PUBLIC_VERSION === 'at' ? '⌀ Österreich' : '⌀ Deutschland';

	// Left margin fits the start values (the line is named in the legend)
	// Region ends above the country average (or alone): its change label goes above its end value
	$: regionOnTop =
		!showNational || nationalLast?.value == null || (regionLast?.value ?? 0) >= nationalLast.value;
	$: chartMargin = {
		// Room for the two-line change label above the region's end value
		top: changeOnTop ? 46 : 14,
		// Numbers of cars are longer than densities
		right: isCount ? 88 : isMobile ? 62 : 64,
		bottom: 24,
		left: isCount ? 56 : isMobile ? 34 : 40
	};
	// Values at the line ends; millions are shortened, the tooltip has the exact number
	const formatEnd = (v: number) =>
		v >= 1_000_000 ? `${formatNumber(v / 1_000_000, 2)} Mio.` : formatNumber(v);
	const formatCountTick = (v: number) =>
		v >= 1_000_000
			? `${formatNumber(v / 1_000_000, v % 1_000_000 === 0 ? 0 : 1)} Mio.`
			: formatNumber(v);

	// Background behind the emphasized end points (ring that separates them from the line)
	$: ringColor = isDark ? '#1f1f23' : '#ffffff';

	$: legendItems = data
		? [
				{ key: 'region', label: lineFallback ?? data.region.name, color: carsColor },
				...(showNational
					? [{ key: 'national', label: nationalLabel, color: nationalColor, dashed: true }]
					: [])
			]
		: [];

	// Unit of the line chart, shown as its heading
	$: unitLabel = isCount ? 'Anzahl der Pkw' : 'Pkw pro 1.000 Einwohner:innen';
</script>

<!-- One pictogram row: one car per 100 cars per 1,000 inhabitants (= per 10 people), the last
     one filled only partly; the unfilled rest gets a faint fill plus outline -->
{#snippet carRow(key: string, per1000: number, color: string, name: string | RegionPhraseInput)}
	{@const perTen = per1000 / 100}
	{@const full = Math.floor(perTen)}
	{@const fraction = perTen - full}
	<div class="flex items-center gap-2">
		<div class="flex items-center shrink-0">
			{#each Array(full) as _}
				<svg viewBox={ICON_VIEWBOX} class="w-6 h-6 shrink-0" fill={color}>
					<path d={CAR_PATH} />
				</svg>
			{/each}
			{#if fraction > 0.05}
				<svg viewBox={ICON_VIEWBOX} class="w-6 h-6 shrink-0 overflow-hidden">
					<defs>
						<clipPath id="partial-{key}-{uid}">
							<rect x="0" y="0" width={24 * fraction} height="24" />
						</clipPath>
					</defs>
					<path
						d={CAR_PATH}
						fill={color}
						fill-opacity="0.12"
						stroke={color}
						stroke-opacity="0.65"
						stroke-width="0.75"
					/>
					<path d={CAR_PATH} fill={color} clip-path="url(#partial-{key}-{uid})" />
				</svg>
			{/if}
		</div>
		<span class="t-small min-w-0" style="color: {color}">
			{formatNumber(Math.round(per1000))}
			<!-- "Autos in {regionName}" → "Autos in der Metropolregion Nürnberg" -->
			{fillRegionName(
				`${t(page.data.translations, 'domain.transport.carsIn')} {regionName}`,
				name,
				page.data.language?.code
			)}
		</span>
	</div>
{/snippet}

<!-- Region: Kreise of the card's region plus Bundesland / Deutschland (as in carsArea);
     outside the loading state so focus stays on the dropdown while data reloads -->
{#if !regionLoading && region && region.layer !== 'country'}
	<ChartSettings>
		<div class="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-2">
			<RegionDrilldown
				{region}
				activeId={activeRegion?.id ?? null}
				onSelect={picked.select}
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
	<p class="t-lead">
		{t(page.data.translations, 'domain.transport.selectRegionDensity')}
	</p>
{:else}
	<!-- Wide card: pictogram left of the line chart; narrow card (e.g. half-width on the region
	     page) and phones: stacked. Container query, so it follows the card, not the window -->
	<!-- Outer div is the container; queries need an ancestor, so the flex row sits inside -->
	<div class="@container">
	<div class="flex flex-col gap-4 @2xl:flex-row @2xl:items-start">
		<!-- Pictogram: people vs. cars in the latest year -->
		<section class="flex flex-col gap-1 @2xl:w-auto @2xl:max-w-sm @2xl:shrink-0">
			<!-- Same heading structure as the line chart, so both read as two views of one number -->
			<!-- The date of the figures is part of the source line under the card -->
			<h3 class="mb-1 t-label">Aktuell</h3>
			<!-- Row 1: People (alternating man/woman) -->
			<div class="flex items-center gap-2">
				<div class="flex items-center shrink-0">
					{#each Array(ICON_COUNT) as _, i}
						<svg viewBox={ICON_VIEWBOX} class="w-6 h-6 shrink-0" fill="currentColor" opacity="0.45">
							{#if i % 2 === 0}
								<path d={MAN_PATH} />
							{:else}
								<path d={WOMAN_PATH} />
							{/if}
							<path d={HEAD_PATH} />
						</svg>
					{/each}
				</div>
				<span class="t-small min-w-0"
					>{formatNumber(1000)} {t(page.data.translations, 'domain.transport.residents')}</span
				>
			</div>

			<!-- Row 2: cars in the region; row 3: in the country (grey, like its line in the chart) -->
			{@render carRow("region", latestData?.carsPer1000 ?? 0, carsColor, data.region)}
			{#if hasNational}
				{@render carRow("national", nationalLatest?.carsPer1000 ?? 0, nationalColor, data.country.name)}
			{/if}

			<!-- Private vs. company cars -->
			{#if shares}
				<h3 class="mt-4 mb-1 t-label">Privat- und Firmenautos {shares.period}</h3>
				<div class="flex h-5 gap-0.5 overflow-hidden rounded" aria-hidden="true">
					{#each shareItems as item (item.key)}
						<div style="width: {item.value}%; background-color: {item.color}"></div>
					{/each}
				</div>
				<div class="flex flex-wrap justify-between gap-x-4 t-small">
					{#each shareItems as item (item.key)}
						<span class="inline-flex items-center gap-1.5">
							<span
								class="h-2.5 w-2.5 shrink-0 rounded-full"
								style="background-color: {item.color}"
								aria-hidden="true"
							></span>
							{item.label}
							{pct(item.value)}
						</span>
					{/each}
				</div>
			{/if}
		</section>

		<!-- Density over time -->
		{#if regionLine.length > 1}
			<!-- Divider to the pictogram: on top when stacked, on the left when side by side -->
			<section
				class="flex min-w-0 flex-1 flex-col gap-1 border-t border-gray-200 pt-4 dark:border-gray-700 @2xl:border-t-0 @2xl:border-l @2xl:pt-0 @2xl:pl-5"
				bind:clientWidth={containerWidth}
			>
				{#if hasMeasureSwitch}
					<div class="mb-2">
						<Switch
							label="Ansicht"
							views={[
								{ key: 'density', label: 'Dichte' },
								{ key: 'count', label: 'Anzahl' }
							]}
							activeView={measure}
							on:itemClick={(e) => (measure = e.detail)}
						/>
					</div>
				{/if}
				<h3 class="t-label">{unitLabel}</h3>
				{#if lineFallback}
					<!-- Gemeinde: the KBA has its stock for single years only -->
					<p class="t-meta">
						Für {data.region.name} gibt es nur Zahlen für {data.periods.at(-1)}, die Linie zeigt
						den {lineKreis?.layer_label ?? 'Kreis'} {lineKreis?.name}.
					</p>
				{/if}
				<!-- Small legend under the heading; line markers match the marks (solid / dashed). Kept clear of
				     the right margin, where the change label of the pulled-up chart sits -->
				<div
					class="flex flex-wrap gap-x-4 gap-y-1 t-small {changeOnTop
						? 'pr-16'
						: ''}"
				>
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

				<!-- Pulled up so the change label above the end value sits about level with the legend
				     (they never meet: legend on the left, label in the right margin) -->
				<!-- Click or arrow keys pick the year of the private/company bar -->
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class={changeOnTop ? '-mt-6' : ''}
					on:click={pickShareYear}
					on:keydown={stepShareYear}
					on:focusin={() => (keyIndex = years.length - 1)}
					on:focusout={() => (keyIndex = -1)}
				>
				<Chart
					data={densitySeries}
					x="year"
					y={showNational ? ['region', 'national'] : 'region'}
					height={chartHeight}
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
						{#if isCount}
							<AxisY
								{yScale}
								{innerWidth}
								{innerHeight}
								format={formatCountTick}
								tickCount={COUNT_TICKS}
								integerTicks
							/>
						{/if}
						<AxisX
							{xScale}
							{xDomain}
							{innerWidth}
							{innerHeight}
							format={formatYear}
							tickCount={fewYears ? 0 : manyYears ? (isMobile ? 4 : 8) : years.length}
							integerTicks
							forceTicks={fewYears ? years : [xDomain[0], xDomain[1]]}
							tickClass="t-meta fill-gray-600 dark:fill-gray-300"
						/>

						<!-- Reconciliation of the car stock; explained in the note below the chart -->
						{#if showStockBreak}
							{@const xBreak = xScale(STOCK_BREAK_YEAR - 0.5)}
							<line
								x1={xBreak}
								x2={xBreak}
								y1={0}
								y2={innerHeight}
								stroke="currentColor"
								stroke-opacity="0.6"
								stroke-dasharray="3 3"
							/>
						{/if}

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
							data={regionPath}
							x="year"
							y="value"
							{xScale}
							{yScale}
							stroke={carsColor}
							strokeWidth={manyYears ? 2.5 : 3}
							curve="monotone"
							dots={!manyYears}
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
							{@const [yRegionStart, yNationalStart] = apart(
								yScale(regionFirst.value),
								showNat ? yScale(nationalFirst.value) : -999,
								14
							)}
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
								<!-- Start values (with the number of cars, the y-axis is there instead) -->
								{#if !isCount}
									<text
										x={xStart}
										y={yRegionStart}
										text-anchor="end"
										dominant-baseline="middle"
										font-size="12"
										font-weight="600"
										fill={carsColor}>{formatNumber(regionFirst.value)}</text
									>
								{/if}
								{#if showNat}
									<text
										x={xStart}
										y={yNationalStart}
										text-anchor="end"
										dominant-baseline="middle"
										font-size="12"
										fill={nationalColor}>{formatNumber(nationalFirst.value)}</text
									>
								{/if}

								<!-- Latest value of the region, big, with the change since the start -->
								<text
									x={xEnd}
									y={yRegionEnd}
									dominant-baseline="middle"
									font-size={isMobile ? 15 : 17}
									font-weight="600"
									fill={carsColor}>{formatEnd(regionLast.value)}</text
								>
								{#if hasChangeLabel && !manyYears}
									<text
										x={xEnd}
										y={changeBelow ? yRegionEnd + 17 : yRegionEnd - 35}
										dominant-baseline="middle"
										font-size="12"
									>
										<tspan x={xEnd} fill={carsColor} font-weight="600">{changeLabel}</tspan>
										<tspan x={xEnd} dy="13" fill="currentColor" opacity="0.75"
											>seit {regionFirst.year}</tspan
										>
									</text>
								{/if}

								{#if showNat}
									<text
										x={xEnd}
										y={yNationalEnd}
										dominant-baseline="middle"
										font-size="12"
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
											font-size="12"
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
											label: lineFallback ?? data.region.name,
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
				</div>
				{#if showStockBreak}
					<p class="t-meta mt-2">
						Hinweis: Die Werte {comparableRanges[0].join('–')} und {comparableRanges[1].join('–')} sind jeweils nur
						untereinander direkt vergleichbar, da 2002 ein Bestandsabgleich stattfand.
					</p>
				{/if}
			</section>
		{/if}
	</div>
	</div>
{/if}

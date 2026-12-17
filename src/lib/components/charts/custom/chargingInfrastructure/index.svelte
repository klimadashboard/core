<script lang="ts">
	import { regionPhrases } from '$lib/utils/regionPhrase';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import {
		Chart,
		AxisX,
		AxisY,
		Area,
		BarStack,
		Line,
		Tooltip,
		Legend
	} from '$lib/components/charts/primitives';
	import Switch from '$lib/components/Switch.svelte';
	import { IconTargetArrow } from '@tabler/icons-svelte-runes';
	import { formatNumber, formatDate } from '$lib/utils/formatters';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import { fetchRegion, withLayerLabel } from '$lib/utils/getRegion';
	import type { ContextRegion } from '$lib/utils/regionContext';
	import { hasDrilldown } from '$lib/utils/regionTree';
	import {
		fetchData,
		buildChartData,
		buildChargingGoal,
		CHARGING_CLASSES,
		GOAL_COLOR,
		GOAL_FILL_OPACITY,
		TARGET_PER_1000,
		type ChargingRawData
	} from './config';
	import { interpolateLab } from 'd3-interpolate';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	// Stacked bottom → top: NLP, SLP, HPC (power per charging point)
	const SERIES = CHARGING_CLASSES;

	let data: ChargingRawData | null = null;
	let loading = true;
	let error: string | null = null;
	let containerWidth = 0;
	// The 2030 goal path is hidden by default; the checkbox shows it
	let showGoal = false;

	// Yearly Zubau (bars) or the running total built from it (stacked areas, as in the storage charts)
	let view: 'yearly' | 'cumulative' = 'yearly';
	const viewOptions = [
		{
			key: 'yearly',
			label: 'Jährlicher Zubau',
			icon: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`
		},
		{
			key: 'cumulative',
			label: 'Kumulativ',
			icon: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`
		}
	];

	$: isMobile = containerWidth < 500;

	// Region shown in the chart: the card's region, or a member picked in the RegionDrilldown
	// (the switcher only appears for aggregate regions such as a Metropolregion)
	let switchedRegion: Region | null = null;
	let switcherFor: string | null = null;
	$: if (region?.id !== switcherFor) {
		switcherFor = region?.id ?? null;
		switchedRegion = null;
	}
	// The register's Zubau is only assigned to Kreise: on a Gemeinde page the chart shows its Kreis,
	// so bars, goal and map all describe the same region
	$: kreisId =
		region?.layer === 'municipality'
			? (region.parents?.find((p) => p.layer === 'district')?.id ?? null)
			: null;
	let kreis: Region | null = null;
	$: if (kreisId && kreis?.id !== kreisId)
		fetchRegion(kreisId).then((r) => {
			if (r?.id === kreisId) kreis = r;
		});
	$: activeRegion = switchedRegion ?? (kreisId ? kreis : region);

	// Only offer the dropdown (and its settings row) where there is something to drill into
	let drillable = false;
	$: hasDrilldown(region, 'districts').then((v) => (drillable = v));

	async function selectRegion(r: ContextRegion) {
		if (r.id === region?.id) switchedRegion = null;
		else switchedRegion = (await fetchRegion(r.id)) ?? switchedRegion;
	}

	// Charging points by year of commissioning and class, from the Ladesäulenregister
	$: zubau = data?.zubau ?? [];
	$: goal = data ? buildChargingGoal(data, activeRegion) : null;
	$: goalYears =
		goal && showGoal
			? Array.from({ length: goal.endYear - goal.startYear + 1 }, (_, i) => goal!.startYear + i)
			: [];

	$: stackedData = zubau.map((d) => {
		let y0 = 0;
		const segments = SERIES.map((s) => {
			const value = d[s.key];
			const seg = { key: s.key, label: s.label, value, y0, y1: y0 + value, color: s.color };
			y0 += value;
			return seg;
		});
		return { period: d.period, total: y0, segments };
	});
	// Goal years without Zubau yet still need an x band
	$: chartRows = [
		...stackedData,
		...goalYears
			.filter((y) => !stackedData.some((d) => d.period === y))
			.map((y) => ({ period: y, total: 0, segments: [] }))
	].sort((a, b) => a.period - b.period);
	$: yMax =
		Math.max(1, ...stackedData.map((d) => d.total), goalYears.length && goal ? goal.perYear : 0) * 1.05;
	$: unitDivisor = yMax >= 10_000 ? 1000 : 1;

	// Cumulative: running total per class (charging points commissioned so far and still in
	// operation), stacked bottom → top like the bars
	$: cumulativeRows = (() => {
		const sums: Record<string, number> = Object.fromEntries(SERIES.map((s) => [s.key, 0]));
		return zubau.map((d) => {
			for (const s of SERIES) sums[s.key] += d[s.key];
			return { year: d.period, ...sums };
		});
	})();
	$: cumulativeSeries = SERIES.map((s, i) => ({
		...s,
		points: cumulativeRows.map((r: any) => {
			const y0 = SERIES.slice(0, i).reduce((sum, b) => sum + r[b.key], 0);
			return { year: r.year as number, y0, y1: y0 + r[s.key], value: r[s.key] as number };
		})
	}));
	$: cumulativeTotals = cumulativeRows.map((r: any) => ({
		year: r.year as number,
		total: SERIES.reduce((sum, s) => sum + r[s.key], 0)
	}));
	// Goal as a stock path: from the stock at the end of startYear − 1 to the target
	$: goalLine =
		goal && showGoal
			? [
					{ year: goal.startYear - 1, value: goal.baseStock },
					{ year: goal.endYear, value: goal.target }
				]
			: [];
	// The goal path starts in a year that already has data: listed once, so its tick isn't drawn twice
	$: cumYears = [...new Set([...cumulativeTotals.map((d) => d.year), ...goalLine.map((d) => d.year)])].sort(
		(a, b) => a - b
	);
	$: cumYMax =
		Math.max(1, ...cumulativeTotals.map((d) => d.total), ...goalLine.map((d) => d.value)) * 1.05;
	$: cumDivisor = cumYMax >= 10_000 ? 1000 : 1;
	/** Hovered year: every year from the first data year to the end of the data or goal path */
	$: lastHoverYear = Math.max(cumulativeTotals.at(-1)?.year ?? 0, goalLine.at(-1)?.year ?? 0);
	const hoverYear = (x: number) =>
		Math.min(lastHoverYear, Math.max(cumulativeTotals[0]?.year ?? 0, Math.round(x)));
	/** One point per year: the chart snaps hover to its data, so goal years in between stay reachable */
	$: hoverYears = cumulativeTotals.length
		? Array.from({ length: lastHoverYear - cumulativeTotals[0].year + 1 }, (_, k) => cumulativeTotals[0].year + k)
		: [];
	/** Index into the cumulative data, −1 for goal-only years */
	const dataIndex = (year: number) => cumulativeTotals.findIndex((d) => d.year === year);
	/**
	 * The goal path at an axis year is the stock on 31.12. of that year; the last point is the
	 * target itself ("Ziel 2030"), the others are interim goals
	 */
	const goalKind = (year: number) => (goal && year === goal.endYear ? 'Ziel' : 'Zwischenziel');
	/** Stock on the goal path in that year (linear between its two ends), null outside it */
	function goalValue(year: number) {
		if (goalLine.length < 2) return null;
		const [a, b] = goalLine;
		if (year < a.year || year > b.year) return null;
		return a.value + ((b.value - a.value) * (year - a.year)) / (b.year - a.year);
	}

	// End labels right of the areas (the cumulative view's legend, as in the storage chart):
	// class name in its colour, current stock below
	$: labelSize = isMobile ? 11 : 12;
	const LABEL_GAP = 10;
	/** Text distance from an end point (r 3.5): the name is centred on the dot */
	const DOT_GAP = 10;
	/** Right margin just wide enough for the longest name (approx. glyph width of the UI font) */
	$: labelRoom = LABEL_GAP + Math.ceil(Math.max(...SERIES.map((s) => s.short.length)) * labelSize * 0.55) + 4;
	/** Class colour darkened (light mode) or lightened (dark mode) so the name stays readable */
	const textColor = (c: string) => interpolateLab(c, '#000000')(0.4);
	const textColorDark = (c: string) => interpolateLab(c, '#ffffff')(0.35);

	/**
	 * One label per class, centred on its band in the last year, then pushed apart so the
	 * two-line labels never overlap (thin bands like HPC sit close together)
	 */
	function endLabels(yScale: any, innerHeight: number, spacing: number) {
		const labels = cumulativeSeries
			.map((s) => {
				const last = s.points[s.points.length - 1];
				if (!last || last.value <= 0) return null;
				const y = yScale((last.y0 + last.y1) / 2 / cumDivisor);
				return { key: s.key, name: s.short, color: s.color, value: last.value, year: last.year, y, adjustedY: y };
			})
			.filter((l): l is NonNullable<typeof l> => l !== null)
			.sort((a, b) => a.y - b.y);
		for (let i = 1; i < labels.length; i++) {
			const min = labels[i - 1].adjustedY + spacing;
			if (labels[i].adjustedY < min) labels[i].adjustedY = min;
		}
		const overflow = labels.length ? labels[labels.length - 1].adjustedY - (innerHeight - spacing / 2) : 0;
		if (overflow > 0) labels.forEach((l) => (l.adjustedY -= overflow));
		return labels;
	}

	/** "März 2026" when the register's Stichtag falls in that year, else just the year */
	function stockLabel(year: number) {
		const d = data?.zubauUpdateDate ? new Date(data.zubauUpdateDate) : null;
		return d && !isNaN(+d) && d.getFullYear() === year
			? d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })
			: String(year);
	}

	function cumulativeTooltipItems(x: number | null) {
		if (x == null || !cumulativeTotals.length) return [];
		const year = hoverYear(x);
		const i = dataIndex(year);
		const g = goalValue(year);
		const goalItem =
			g != null && year >= (goal?.startYear ?? 0)
				? [{ label: `${goalKind(year)} 31.12.${year}`, value: formatNumber(Math.round(g)), color: GOAL_COLOR }]
				: [];
		if (i >= 0)
			return [
				...[...cumulativeSeries]
					.reverse()
					.map((s) => ({ label: s.label, value: formatNumber(s.points[i].value), color: s.color })),
				{ label: 'Gesamt', value: formatNumber(cumulativeTotals[i].total) },
				...goalItem
			];
		// Goal-only years: the goal first, today's stock below it to see the gap
		const last = cumulativeTotals[cumulativeTotals.length - 1];
		return [
			...goalItem,
			{
				label: `Bestand ${data?.zubauUpdateDate ? formatDate(data.zubauUpdateDate) : last.year}`,
				value: formatNumber(last.total)
			}
		];
	}

	function formatAxis(v: number) {
		return unitDivisor > 1 ? formatNumber(v / unitDivisor, v % unitDivisor ? 1 : 0) : formatNumber(v);
	}

	function tooltipTitle(period: number | null) {
		const row = zubau.find((d) => d.period === period);
		if (period == null) return '';
		if (row?.partial && data?.zubauUpdateDate)
			return `Zubau ${period} (bis ${formatDate(data.zubauUpdateDate)})`;
		return `Zubau ${period}`;
	}

	function tooltipItems(period: number | null) {
		const row = zubau.find((d) => d.period === period);
		const items: Array<{ label: string; value: string; color?: string }> = [];
		if (row) {
			for (const s of [...SERIES].reverse())
				items.push({ label: s.label, value: formatNumber(row[s.key]), color: s.color });
			items.push({ label: 'Gesamt', value: formatNumber(row.total) });
		}
		if (goal && period != null && goalYears.includes(period)) {
			items.push({ label: 'Jahresziel', value: formatNumber(Math.round(goal.perYear)), color: GOAL_COLOR });
			if (row && goal.perYear > 0) {
				const share = Math.max(0, row.total) / goal.perYear;
				items.push({
					label: 'Jahresziel erreicht',
					value: `${share > 0 && share < 0.01 ? '< 1' : formatNumber(Math.round(share * 100))} %`
				});
			}
		}
		return items;
	}

	async function loadData(r: Region | null) {
		loading = true;
		error = null;
		try {
			data = await fetchData(r);
			onChartData?.(data ? buildChartData(data, r) : null);
		} catch (e) {
			console.error('[ChargingInfrastructure] Error:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			data = null;
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}

	$: if (!kreisId || kreis) loadData(activeRegion);
</script>

<div bind:clientWidth={containerWidth}>
	<!-- Outside the loading state so focus stays on the controls while the data reloads -->
	{#if goal || drillable || zubau.length}
		<ChartSettings>
			{#if zubau.length}
				<Switch views={viewOptions} activeView={view} on:itemClick={(e) => (view = e.detail)} />
			{/if}
			<!-- One row: region drill-down (to a Kreis of the card's region), then the goal toggle -->
			<div class="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-2">
				{#if drillable}
					<RegionDrilldown {region} activeId={activeRegion?.id ?? null} onSelect={selectRegion} depth="districts" />
				{/if}
				{#if goal}
					<label
						class="inline-flex items-center gap-1.5 cursor-pointer select-none text-sm text-gray-700 dark:text-gray-300"
					>
						<IconTargetArrow size={18} stroke={2} aria-hidden="true" class="shrink-0" />
						<span>{goal.targetYear}-Ziel</span>
						<input
							type="checkbox"
							bind:checked={showGoal}
							class="ml-1 h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 focus:ring-offset-0"
						/>
					</label>
				{/if}
			</div>
		</ChartSettings>
	{/if}

	{#if loading}
		<div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if error}
		<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
	{:else if !data || !zubau.length}
		<div class="h-[300px] flex items-center justify-center text-gray-500 dark:text-gray-400">
			Keine Daten verfügbar
		</div>
	{:else}
		{#if kreisId && kreis && !switchedRegion}
			<p class="mb-3 text-sm text-gray-600 dark:text-gray-400">
				Der Zubau im Ladesäulenregister ist nur je Kreis verfügbar: Für {region?.name} zeigt der Chart
				{withLayerLabel(kreis.name, kreis.layer_label)}.
			</p>
		{/if}
		<!-- Legend: the goal swatch repeats the mark (dashed bar or dashed line), so it never relies on colour alone.
		     In the cumulative view without the goal the end labels right of the areas name the classes. -->
		{#if view !== 'cumulative' || (goal && showGoal)}
		<div class="flex flex-wrap items-center gap-x-4 gap-y-1 mb-3">
			<Legend items={[...SERIES]} />
			{#if goal && showGoal}
				<span class="inline-flex items-center gap-1.5 text-sm text-gray-700 dark:text-gray-300">
					<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true" class="flex-shrink-0">
						{#if view === 'cumulative'}
							<line x1="0" y1="6" x2="16" y2="6" stroke={GOAL_COLOR} stroke-width="2" stroke-dasharray="5,3" />
						{:else}
							<rect
								x="0.75"
								y="0.75"
								width="14.5"
								height="10.5"
								rx="1.5"
								fill={GOAL_COLOR}
								fill-opacity={GOAL_FILL_OPACITY}
								stroke={GOAL_COLOR}
								stroke-width="1.5"
								stroke-dasharray="3,2"
							/>
						{/if}
					</svg>
					Zielpfad bis {goal.targetYear}
				</span>
			{/if}
		</div>
		{/if}

		{#if view === 'cumulative'}
		<!-- Running total as stacked areas, like the storage charts' cumulative view -->
		<Chart
			data={hoverYears.map((year) => ({ year, value: 0 }))}
			x="year"
			y="value"
			xType="linear"
			height={300}
			yMin={0}
			yMax={cumYMax / cumDivisor}
			margin={{ top: 15, right: labelRoom, bottom: 35, left: isMobile ? 40 : 55 }}
		>
			<svelte:fragment slot="default" let:xScale let:yScale let:innerWidth let:innerHeight let:hover>
				<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
				{#each cumulativeSeries as s (s.key)}
					<Area
						data={s.points.map((p) => ({ year: p.year, y0: p.y0 / cumDivisor, y1: p.y1 / cumDivisor }))}
						x="year"
						y0Field="y0"
						y1Field="y1"
						color={s.color}
						opacity={0.75}
						curve="linear"
						{xScale}
						{yScale}
					/>
				{/each}
				{#each cumulativeSeries as s (s.key)}
					{#if s.points.length > 1}
						<Line
							data={s.points.map((p) => ({ year: p.year, y1: p.y1 / cumDivisor }))}
							x="year"
							y="y1"
							stroke={s.color}
							strokeWidth={1.5}
							{xScale}
							{yScale}
						/>
					{/if}
				{/each}
				{#if goalLine.length}
					<Line
						data={goalLine.map((d) => ({ year: d.year, value: d.value / cumDivisor }))}
						x="year"
						y="value"
						stroke={GOAL_COLOR}
						strokeWidth={2}
						strokeDasharray="5,4"
						{xScale}
						{yScale}
					/>
				{/if}
				<!-- With the goal path: one label with the total stock, to compare with the goal mark;
				     the classes are named by the legend above -->
				{#if goalLine.length && cumulativeTotals.length}
					{@const last = cumulativeTotals[cumulativeTotals.length - 1]}
					{@const tx = (xScale as any)(last.year) + DOT_GAP}
					{@const ty = (yScale as any)(last.total / cumDivisor)}
					<!-- Current stock: pulsing point as in the gas usage chart -->
					<g transform="translate({(xScale as any)(last.year)},{ty})" class="pointer-events-none">
						<circle r="3.5" class="fill-gray-900 dark:fill-white" />
						<circle r="3.5" class="fill-gray-900 dark:fill-white">
							<animate attributeName="r" from="3.5" to="8.5" dur="1.5s" repeatCount="indefinite" />
							<animate attributeName="opacity" from="0.8" to="0" dur="1.5s" repeatCount="indefinite" />
						</circle>
					</g>
					<text
						x={tx}
						y={ty}
						dominant-baseline="middle"
						font-size={labelSize}
						font-weight="600"
						paint-order="stroke"
						stroke-width="3"
						stroke-linejoin="round"
						class="pointer-events-none fill-gray-900 stroke-white dark:fill-white dark:stroke-gray-900"
						>Bestand {stockLabel(last.year)}</text
					>
					<text
						x={tx}
						y={ty + labelSize + 2}
						dominant-baseline="middle"
						font-size={labelSize}
						paint-order="stroke"
						stroke-width="3"
						stroke-linejoin="round"
						class="pointer-events-none fill-gray-600 stroke-white tabular-nums dark:fill-gray-300 dark:stroke-gray-900"
						>{formatNumber(last.total)}</text
					>
				{/if}
				<!-- Without it: end labels per class right of the areas (the legend). A short connector
				     leads to labels that had to move. -->
				{#each goalLine.length ? [] : endLabels(yScale, innerHeight, labelSize * 2 + 8) as l (l.key)}
					{@const ex = (xScale as any)(l.year)}
					{@const lx = ex + LABEL_GAP}
					{#if Math.abs(l.adjustedY - l.y) > 2}
						<path
							d="M {ex + 2} {l.y} L {lx - 3} {l.adjustedY}"
							stroke={l.color}
							stroke-width="1"
							fill="none"
							class="pointer-events-none"
						/>
					{/if}
					<text
						x={lx}
						y={l.adjustedY - 2}
						font-size={labelSize}
						font-weight="600"
						style="--c: {textColor(l.color)}; --c-dark: {textColorDark(l.color)}"
						paint-order="stroke"
						stroke-width="3"
						stroke-linejoin="round"
						class="pointer-events-none fill-[var(--c)] stroke-white dark:fill-[var(--c-dark)] dark:stroke-gray-900">{l.name}</text
					>
					<text
						x={lx}
						y={l.adjustedY + labelSize + 1}
						font-size={labelSize}
						paint-order="stroke"
						stroke-width="3"
						stroke-linejoin="round"
						class="pointer-events-none fill-gray-600 stroke-white tabular-nums dark:fill-gray-300 dark:stroke-gray-900">{formatNumber(l.value)}</text
					>
				{/each}
				<!-- Goal mark at the end of the goal path, in the same style: "Ziel 2030" and the target -->
				{#if goal && goalLine.length}
					{@const gx = (xScale as any)(goal.endYear) + DOT_GAP}
					{@const gy = Math.max(labelSize, (yScale as any)(goal.target / cumDivisor))}
					<!-- Goal end point, pulsing like the stock point -->
					<g
						transform="translate({(xScale as any)(goal.endYear)},{(yScale as any)(goal.target / cumDivisor)})"
						class="pointer-events-none"
					>
						<circle r="3.5" fill={GOAL_COLOR} />
						<circle r="3.5" fill={GOAL_COLOR}>
							<animate attributeName="r" from="3.5" to="8.5" dur="1.5s" repeatCount="indefinite" />
							<animate attributeName="opacity" from="0.8" to="0" dur="1.5s" repeatCount="indefinite" />
						</circle>
					</g>
					<text
						x={gx}
						y={gy}
						dominant-baseline="middle"
						font-size={labelSize}
						font-weight="600"
						style="--c: {textColor(GOAL_COLOR)}; --c-dark: {textColorDark(GOAL_COLOR)}"
						paint-order="stroke"
						stroke-width="3"
						stroke-linejoin="round"
						class="pointer-events-none fill-[var(--c)] stroke-white dark:fill-[var(--c-dark)] dark:stroke-gray-900"
						>Ziel {goal.targetYear}</text
					>
					<text
						x={gx}
						y={gy + labelSize + 2}
						dominant-baseline="middle"
						font-size={labelSize}
						paint-order="stroke"
						stroke-width="3"
						stroke-linejoin="round"
						class="pointer-events-none fill-gray-600 stroke-white tabular-nums dark:fill-gray-300 dark:stroke-gray-900"
						>{formatNumber(goal.target)}</text
					>
				{/if}
				<!-- Hover: vertical line, the stacked edges and the goal path in the closest year -->
				{#if hover.x !== null && cumulativeTotals.length}
					{@const year = hoverYear(hover.x)}
					{@const i = dataIndex(year)}
					{@const g = goalValue(year)}
					{@const sx = (xScale as any)(year)}
					<line
						x1={sx}
						x2={sx}
						y1={0}
						y2={innerHeight}
						stroke="currentColor"
						stroke-dasharray="4 2"
						opacity="0.4"
						class="pointer-events-none text-gray-500"
					/>
					{#if g != null}
						<circle
							cx={sx}
							cy={(yScale as any)(g / cumDivisor)}
							r="4"
							fill={GOAL_COLOR}
							stroke="white"
							stroke-width="1.5"
							class="pointer-events-none"
						/>
					{/if}
					{#each cumulativeSeries as s (s.key)}
						{#if i >= 0 && s.points[i].value > 0}
							<circle
								cx={sx}
								cy={(yScale as any)(s.points[i].y1 / cumDivisor)}
								r="4"
								fill={s.color}
								stroke="white"
								stroke-width="1.5"
								class="pointer-events-none"
							/>
						{/if}
					{/each}
				{/if}
				<AxisY
					mode="labels"
					{yScale}
					{innerWidth}
					{innerHeight}
					format={(v) => formatNumber(v, v % 1 ? 1 : 0)}
					unit={cumDivisor > 1 ? 'Tsd' : ''}
				/>
				<AxisX
					{xScale}
					xDomain={[]}
					{innerWidth}
					{innerHeight}
					format={String}
					tickCount={0}
					forceTicks={cumYears.filter(
						// every other year when narrow: the end labels take part of the width
						(y, i) => containerWidth >= 640 || i % 2 === 0 || i === cumYears.length - 1
					)}
				/>
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover>
				<Tooltip
					visible={hover.x !== null}
					x={hover.clientX}
					y={hover.clientY}
					title={hover.x !== null && cumulativeTotals.length
						? dataIndex(hoverYear(hover.x)) >= 0
							? `Bestand ${hoverYear(hover.x)}`
							: `${goalKind(hoverYear(hover.x))} ${hoverYear(hover.x)}`
						: ''}
					items={cumulativeTooltipItems(hover.x)}
				/>
			</svelte:fragment>
		</Chart>
	{:else}
		<Chart
			data={chartRows}
			x="period"
			y="total"
			xType="band"
			height={300}
			yMin={0}
			{yMax}
			padding={0.25}
			margin={{ top: 15, right: isMobile ? 10 : 20, bottom: 35, left: isMobile ? 40 : 55 }}
		>
			<svelte:fragment
				slot="default"
				let:xScale
				let:yScale
				let:xDomain
				let:innerWidth
				let:innerHeight
				let:hover
			>
				<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
				<!-- Goal path: drawn first so the actual Zubau of the current year sits on top -->
				{#if goal}
					{#each goalYears as year (year)}
						{@const gx = (xScale as any)(year)}
						{@const gw = (xScale as any).bandwidth?.() ?? 20}
						{@const top = (yScale as any)(goal.perYear)}
						{#if gx !== undefined}
							<rect
								x={gx}
								y={top}
								width={gw}
								height={(yScale as any)(0) - top}
								fill={GOAL_COLOR}
								fill-opacity={GOAL_FILL_OPACITY}
								stroke={GOAL_COLOR}
								stroke-width="1.5"
								stroke-dasharray="4,3"
								opacity={hover.x !== null && hover.x !== year ? 0.5 : 1}
							/>
						{/if}
					{/each}
				{/if}
				<BarStack data={stackedData} x="period" {xScale} {yScale} {hover} radius={2} />
				<AxisY
					mode="labels"
					{yScale}
					{innerWidth}
					{innerHeight}
					format={formatAxis}
					unit={unitDivisor > 1 ? 'Tsd' : ''}
				/>
				<AxisX
					{xScale}
					{xDomain}
					{innerWidth}
					{innerHeight}
					format={String}
					tickCount={isMobile ? Math.ceil(xDomain.length / 2) : xDomain.length}
				/>
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover>
				<Tooltip
					visible={hover.x !== null}
					x={hover.clientX}
					y={hover.clientY}
					title={tooltipTitle(hover.x)}
					items={tooltipItems(hover.x)}
				/>
			</svelte:fragment>
		</Chart>
		{/if}

		{#if goal && showGoal}
			<p class="mt-2 text-xs text-gray-500 dark:text-gray-400">
				Ziel laut Masterplan Ladeinfrastruktur II: 1 Mio. öffentliche Ladepunkte bis Ende {goal.targetYear}{#if goal.population},
					{activeRegion?.name ? regionPhrases(activeRegion).forRegion : 'für die Region'} anteilig {formatNumber(goal.target)} ({formatNumber(TARGET_PER_1000, 1)} je 1.000
					Einwohner:innen){/if}. Zielpfad: {formatNumber(Math.round(goal.perYear))} zusätzliche Ladepunkte pro Jahr ab {goal.startYear}.
			</p>
		{/if}
	{/if}
</div>

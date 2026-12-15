<!--
	Days with at least 1 cm snow cover per winter (July–June) at the selected snow station.
	The reference line is the WMO normal of the selected period (climateNormals.ts); winters whose
	core months (November–April) miss the WMO completeness criteria are drawn as 0 with a gap marker.
-->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import { Chart, AxisX, AxisY, BarY, Tooltip, Legend, RuleY } from '$lib/components/charts/primitives';
	import { Select } from '$lib/components/ui';
	import { formatNumber } from '$lib/utils/formatters';
	import StationScope from '$lib/components/weather/StationScope.svelte';
	import GapMarkers from '$lib/components/weather/GapMarkers.svelte';
	import { SNOW_COVER_INDEX, gapRuns, winters as toWinters, winterLabel, type Winter } from '$lib/weather/analysis';
	import { countNormal, monthValid, monthlyStats, referencePeriods } from '$lib/weather/climateNormals';
	import { weatherChartData } from '$lib/weather/chartData';
	import type { DailyRow, Station } from '$lib/weather/types';
	import { SNOW_COLOR } from './config';

	export let chart: any = null;
	export let region: Region | null = null;
	export let regionLoading = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	const REFERENCE_COLOR = '#6B7280';
	const hatchId = `snow-hatch-${Math.random().toString(36).slice(2, 8)}`;

	let station: Station | null = null;
	let rows: DailyRow[] = [];
	let width = 0;
	let periodChoice = '';

	$: stats = monthlyStats(rows);
	$: winters = toWinters(rows, (year, month) => monthValid(stats, 'snow', year, month));
	$: complete = winters.filter((w) => !w.current && !w.gap);
	$: gaps = gapRuns(winters);
	$: currentWinter = winters.find((w) => w.current);
	$: record = complete.length ? complete.reduce((a, b) => (b.snowDays > a.snowDays ? b : a)) : null;
	$: lastComplete = complete[complete.length - 1];

	// WMO normal of snow cover days; only periods whose snow measurements meet the criteria
	$: periods = referencePeriods(stats, ['snow']);
	$: period = periods.find(([s, e]) => `${s}-${e}` === periodChoice) ?? periods[0] ?? null;
	$: periodOptions = periods.map(([s, e]) => ({ value: `${s}-${e}`, label: `Ø ${s}–${e}` }));
	$: referenceValue = period ? countNormal(stats, SNOW_COVER_INDEX, period) : null;
	$: reference = period && referenceValue != null ? { start: period[0], end: period[1], value: referenceValue } : null;
	$: recent = complete.slice(-10);
	$: recentAverage = recent.length >= 8 ? recent.reduce((s, w) => s + w.snowDays, 0) / recent.length : null;

	$: headline =
		station && reference && recentAverage != null
			? `In den letzten zehn Wintern lag in ${station.name} im Schnitt an ${formatNumber(recentAverage)} Tagen Schnee – ${reference.start}–${reference.end} waren es ${formatNumber(reference.value)} Tage.`
			: station && record
				? `Im Rekordwinter ${record.label} lag in ${station.name} an ${record.snowDays} Tagen mindestens 1 cm Schnee${lastComplete && lastComplete !== record ? `, im Winter ${lastComplete.label} an ${lastComplete.snowDays} Tagen` : ''}.`
				: '';

	$: narrow = width < 500;
	// Room right of the last bar for the reference label, as in the Kenntage chart
	$: labelSize = narrow ? 11 : 12;
	const LABEL_GAP = 6;
	$: referenceTitle = reference ? `Ø ${reference.start}–${reference.end}` : '';
	$: labelRoom = reference ? LABEL_GAP + Math.ceil(referenceTitle.length * labelSize * 0.55) + 4 : narrow ? 8 : 20;
	$: margin = { top: 15, right: labelRoom, bottom: 30, left: narrow ? 32 : 45 };
	const labelY = (yScale: any, value: number, innerHeight: number, size: number): number =>
		Math.min(yScale(value), innerHeight - size - 6);
	$: yMax = Math.max(10, reference?.value ?? 0, ...winters.map((w) => w.plot));

	function tooltipItems(w: Winter) {
		const items: Array<{ label: string; value: string; color?: string }> = [
			{ label: 'Tage mit Schneedecke', value: w.gap ? 'Datenlücke' : formatNumber(w.snowDays), color: SNOW_COLOR }
		];
		if (!w.gap) items.push({ label: 'Größte Schneehöhe', value: `${formatNumber(w.maxHeight)} cm` });
		if (!w.gap && w.freshSnow > 0) items.push({ label: 'Neuschnee (geschätzt)', value: `${formatNumber(w.freshSnow)} cm` });
		if (w.current) items.push({ label: 'Status', value: 'Winter läuft noch' });
		if (reference) items.push({ label: `Ø ${reference.start}–${reference.end}`, value: formatNumber(reference.value, 1), color: REFERENCE_COLOR });
		return items;
	}

	$: if (station && rows.length && onChartData) {
		onChartData(
			weatherChartData(station, rows, {
				raw: winters,
				columns: [
					{ key: 'label', label: 'Winter' },
					{ key: 'snowDays', label: 'Tage mit Schneedecke', align: 'right', format: (v) => formatNumber(v) },
					{ key: 'maxHeight', label: 'Größte Schneehöhe (cm)', align: 'right', format: (v) => formatNumber(v) },
					{ key: 'freshSnow', label: 'Neuschnee, geschätzt (cm)', align: 'right', format: (v) => formatNumber(v) },
					{ key: 'note', label: 'Hinweis' }
				],
				tableRows: [...winters].reverse().map((w) => ({ ...w, note: w.gap ? 'Datenlücke, nicht gezählt' : w.current ? 'läuft noch' : '' })),
				filename: 'schneedeckentage',
				placeholders: {
					headline,
					recordWinterLabel: record?.label ?? '',
					recordWinterDays: record?.snowDays ?? 0,
					lastWinterLabel: lastComplete?.label ?? '',
					lastWinterDays: lastComplete?.snowDays ?? 0,
					hasRecordWinter: !!record
				},
				note:
					'Schneedeckentag: mindestens 1 cm Schnee. Ein Winter reicht von Juli bis Juni. ' +
					'Durchschnitt nach WMO-Richtlinie (Anteil der gemessenen Tage je Monat, mindestens 24 von 30 Jahren je Monat); ' +
					'Winter, in denen ein Monat von November bis April 11 oder mehr bzw. 5 aufeinanderfolgende Messtage fehlen, gelten als Datenlücke.'
			})
		);
	}
</script>

<StationScope {region} {regionLoading} snowOnly bind:station bind:rows onError={() => onChartData?.(null)}>
	<svelte:fragment slot="controls">
		{#if periodOptions.length > 1}
			<Select
				label="Referenzzeitraum"
				value={period ? `${period[0]}-${period[1]}` : ''}
				options={periodOptions}
				small
				hideLabel
				on:change={(e) => (periodChoice = e.detail)}
			/>
		{/if}
	</svelte:fragment>

	{#if !winters.length}
		<p class="py-8 text-center text-gray-600 dark:text-gray-400">Für diese Station gibt es keine Schneemessungen.</p>
	{:else}
		{#if headline && !chart?.content?.heading}
			<p class="text-lg md:text-xl mb-3 text-balance">{headline}</p>
		{/if}
		<div class="flex flex-wrap items-center gap-x-4 gap-y-1 mb-2">
			<Legend
				items={[
					{ key: 'complete', label: 'Tage mit mindestens 1 cm Schnee', color: SNOW_COLOR },
					...(reference ? [{ key: 'reference', label: `Durchschnitt ${reference.start}–${reference.end}`, color: REFERENCE_COLOR, dashed: true }] : [])
				]}
			/>
			{#if gaps.length}
				<div class="inline-flex items-center gap-1.5 text-sm">
					<GapMarkers swatch />
					<span class="text-gray-700 dark:text-gray-300">Datenlücke (keine Zählung)</span>
				</div>
			{/if}
			{#if currentWinter}
				<div class="inline-flex items-center gap-1.5 text-sm">
					<svg width="12" height="12" aria-hidden="true"><rect width="12" height="12" fill={`url(#${hatchId})`} /></svg>
					<span class="text-gray-700 dark:text-gray-300">Winter {currentWinter.label} (läuft noch)</span>
				</div>
			{/if}
		</div>
		<div bind:clientWidth={width}>
			<Chart data={winters} x="year" y="plot" xType="band" padding={0.15} height={300} yMin={0} {yMax} {margin}>
				<svelte:fragment let:xScale let:yScale let:xDomain let:innerWidth let:innerHeight let:hover>
					<defs>
						<pattern id={hatchId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
							<line x1="0" y1="0" x2="0" y2="5" stroke={SNOW_COLOR} stroke-width="3" />
						</pattern>
					</defs>
					<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
					<BarY data={complete} x="year" y="snowDays" {xScale} {yScale} {hover} color={SNOW_COLOR} />
					{#if currentWinter}
						<BarY data={[currentWinter]} x="year" y="snowDays" {xScale} {yScale} {hover} color={`url(#${hatchId})`} />
					{/if}
					{#if reference}
						<RuleY y={reference.value} {yScale} {innerWidth} stroke={REFERENCE_COLOR} strokeWidth={2} strokeDasharray="6 4" />
						<g class="pointer-events-none" font-size={labelSize} paint-order="stroke" stroke-width="3" stroke-linejoin="round">
							<text
								x={innerWidth + LABEL_GAP}
								y={labelY(yScale, reference.value, innerHeight, labelSize)}
								dominant-baseline="middle"
								font-weight="600"
								class="fill-gray-700 stroke-white dark:fill-gray-200 dark:stroke-gray-900"
							>
								{referenceTitle}
							</text>
							<text
								x={innerWidth + LABEL_GAP}
								y={labelY(yScale, reference.value, innerHeight, labelSize) + labelSize + 2}
								dominant-baseline="middle"
								class="fill-gray-600 stroke-white tabular-nums dark:fill-gray-300 dark:stroke-gray-900"
							>
								{formatNumber(reference.value)} Tage
							</text>
						</g>
					{/if}
					<AxisX {xScale} {xDomain} {innerWidth} {innerHeight} tickCount={narrow ? 4 : 8} format={(y) => winterLabel(y)} />
					<GapMarkers {xScale} {innerHeight} runs={gaps} />
					<AxisY mode="labels" {yScale} {innerWidth} {innerHeight} format={(v) => formatNumber(v)} unit="Tage" />
				</svelte:fragment>
				<svelte:fragment slot="tooltip" let:hover>
					{#if hover.x !== null}
						{@const w = winters.find((r) => r.year === hover.x)}
						{#if w}
							<Tooltip visible x={hover.clientX} y={hover.clientY} title="Winter {w.label}" items={tooltipItems(w)} />
						{/if}
					{/if}
				</svelte:fragment>
			</Chart>
		</div>
	{/if}
</StationScope>

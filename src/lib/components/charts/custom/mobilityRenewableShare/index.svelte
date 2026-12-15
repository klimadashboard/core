<script lang="ts">
	import Switch from '$lib/components/Switch.svelte';
	import { Chart, AxisX, AxisY, Line, Area, Tooltip, Legend } from '$lib/components/charts/primitives';
	import { Toggle } from '$lib/components/ui';
	import { formatNumber } from '$lib/utils/formatters';
	import { onMount } from 'svelte';
	import CountryPicker from './CountryPicker.svelte';
	import {
		HOME_ID as homeId,
		loadRenewableShare,
		buildChartData,
		pivotByYear,
		latestPoint,
		type MobilityRow,
		type YearRow
	} from './config';
	import { HOME_COLOR, FOSSIL_COLOR, COMPARE_STYLES, MAX_COMPARE, EU_TARGET } from './constants';
	import type { ChartData } from '../../types';

	export let region: any = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	let loading = true;
	let error: Error | null = null;
	let rawRows: MobilityRow[] = [];
	let countryNames: Record<string, string> = {};
	let options: { id: string; name: string }[] = [];

	// UI state
	let view: 'share' | 'values' = 'share';
	let selected: string[] = []; // comparison countries (home country is always shown)
	let showTarget = false; // EU target 2030 with an indicative path from the latest value
	let clientWidth = 0;

	onMount(async () => {
		try {
			({ rows: rawRows, countryNames } = await loadRenewableShare(fetch));
			options = Object.entries(countryNames)
				.filter(([id]) => id !== homeId)
				.map(([id, name]) => ({ id, name }))
				.sort((a, b) => a.name.localeCompare(b.name, 'de'));
		} catch (e) {
			error = e as Error;
			onChartData?.(null);
		} finally {
			loading = false;
		}
	});

	// Stable style per comparison country: keeps its colour/dash while others are added or removed
	let slots: Record<string, number> = {};
	$: {
		const next: Record<string, number> = {};
		const used = new Set<number>();
		for (const id of selected) {
			if (slots[id] != null) {
				next[id] = slots[id];
				used.add(slots[id]);
			}
		}
		for (const id of selected) {
			if (next[id] == null) {
				let i = 0;
				while (used.has(i)) i++;
				next[id] = i;
				used.add(i);
			}
		}
		slots = next;
	}
	$: styleFor = (id: string) => COMPARE_STYLES[(slots[id] ?? 0) % COMPARE_STYLES.length];

	$: series = [
		{ id: homeId, name: countryNames[homeId] ?? homeId, color: HOME_COLOR, dash: null as string | null, width: 3.5 },
		...selected.map((id) => ({ id, name: countryNames[id] ?? id, ...styleFor(id), width: 2 }))
	];
	$: seriesIds = series.map((s) => s.id);
	$: rows = pivotByYear(rawRows, seriesIds).map((r) => ({ ...r, _top: 100 })) as (YearRow & { _top: number })[];

	// Single country in 100 % view: renewable vs. fossil as stacked areas
	$: stacked = view === 'share' && selected.length === 0;

	$: maxValue = Math.max(0, ...rows.flatMap((r) => seriesIds.map((id) => r[id] ?? 0)));
	// values view: keep the EU target visible when it is shown
	$: yMax =
		view === 'share' ? 100 : Math.max(5, Math.ceil((Math.max(maxValue, showTarget ? EU_TARGET.value : 0) * 1.1) / 5) * 5);

	// x axis: always label the latest data year; with the target shown, extend the axis to the target year
	$: lastDataYear = rows.at(-1)?.year ?? null;
	$: chartRows =
		showTarget && lastDataYear != null && lastDataYear < EU_TARGET.year
			? [
					...rows,
					...Array.from({ length: EU_TARGET.year - lastDataYear }, (_, i) => {
						const empty: Record<string, number | null> = { year: lastDataYear + i + 1, _top: null };
						for (const id of seriesIds) empty[id] = null;
						return empty;
					})
				]
			: rows;
	$: xTicks = [lastDataYear, ...(showTarget ? [EU_TARGET.year] : [])].filter((y): y is number => y != null);

	// Responsive: end-of-line labels need room on the right
	$: narrow = clientWidth > 0 && clientWidth < 500;
	$: showEndLabels = !narrow && !stacked;
	$: margin = {
		top: 15,
		right: showEndLabels ? 120 : narrow ? 10 : 20,
		bottom: 35,
		left: narrow ? 35 : 45
	};

	$: homeLatest = latestPoint(rows, homeId);

	// indicative straight path from the latest value of the home country to the EU target
	$: targetPath =
		showTarget && homeLatest
			? [
					{ year: homeLatest.year, v: homeLatest.value },
					{ year: EU_TARGET.year, v: EU_TARGET.value }
				]
			: [];

	function endLabels(yScale: (v: number) => number) {
		const labels = series
			.map((s) => {
				const p = latestPoint(rows, s.id);
				return p ? { ...s, year: p.year, value: p.value, y: yScale(p.value) } : null;
			})
			.filter((l): l is NonNullable<typeof l> => l !== null)
			.sort((a, b) => a.y - b.y);
		// push overlapping labels apart (min. 14 px)
		for (let i = 1; i < labels.length; i++) {
			if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14;
		}
		return labels;
	}

	const fmt = (v: number | null | undefined) => (v == null ? '–' : `${formatNumber(v, 1)} %`);

	// card: table of the shown countries, placeholders for the CMS text, legal basis of the target
	$: if (rows.length) onChartData?.(buildChartData(rawRows, countryNames, seriesIds));
</script>

<div class="w-full" bind:clientWidth>
	{#if loading}
		<div class="h-[400px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if error}
		<div class="h-[400px] flex items-center justify-center text-red-500">
			Fehler beim Laden der Daten: {error.message}
		</div>
	{:else if !rows.length}
		<div class="h-[400px] flex items-center justify-center text-gray-500 dark:text-gray-400">
			Keine Daten verfügbar
		</div>
	{:else}
		<div class="flex flex-col gap-4">
			<div class="flex flex-wrap items-start justify-between gap-3">
				<CountryPicker
					{options}
					bind:selected
					home={{ id: homeId, name: countryNames[homeId] ?? homeId, color: HOME_COLOR }}
					{styleFor}
					max={MAX_COMPARE}
				/>
				<div class="flex flex-wrap items-center gap-4">
					<Toggle label="EU-Ziel {EU_TARGET.year} anzeigen" bind:checked={showTarget} />
					<Switch
						label="Ansicht"
						views={[
							{ key: 'share', label: '100 %' },
							{ key: 'values', label: 'Werte' }
						]}
						activeView={view}
						on:itemClick={(e) => (view = e.detail)}
					/>
				</div>
			</div>

			<Chart data={chartRows} x="year" y={seriesIds} height={360} yMin={0} {yMax} {margin}>
				<svelte:fragment slot="default" let:xScale let:yScale let:xDomain let:innerWidth let:innerHeight let:hover>
					<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
					<AxisX
						{xScale}
						{xDomain}
						{innerWidth}
						{innerHeight}
						format={(v) => String(v)}
						tickCount={6}
						forceTicks={xTicks}
					/>

					{#if stacked}
						<Area data={rows} x="year" y0Field={homeId} y1Field="_top" color={FOSSIL_COLOR} opacity={0.35} curve="linear" {xScale} {yScale} />
						<Area data={rows} x="year" y={homeId} color={HOME_COLOR} opacity={0.45} curve="linear" {xScale} {yScale} />
						<!-- area labels instead of a legend: placed in the middle of the time range -->
						{@const midRow = rows[Math.floor(rows.length / 2)]}
						{@const midShare = Number(midRow?.[homeId] ?? 0)}
						{@const midX = xScale(midRow?.year) ?? innerWidth / 2}
						<text
							x={midX}
							y={yScale((100 + midShare) / 2)}
							text-anchor="middle"
							dy="0.35em"
							class="pointer-events-none text-sm font-semibold fill-gray-500 dark:fill-gray-400"
						>
							Fossil / nicht erneuerbar
						</text>
						<text
							x={midX}
							y={yScale(midShare / 2)}
							text-anchor="middle"
							dy="0.35em"
							class="pointer-events-none text-xs font-semibold fill-green-900 dark:fill-green-100"
						>
							Erneuerbar
						</text>
					{/if}

					<!-- comparison countries first, home country on top -->
					{#each [...series].reverse() as s (s.id)}
						<Line
							data={rows}
							x="year"
							y={s.id}
							{xScale}
							{yScale}
							stroke={s.color}
							strokeWidth={s.width}
							strokeDasharray={s.dash}
							dots={s.id === homeId}
							dotRadius={2.5}
							{hover}
						/>
					{/each}

					<!-- EU target: indicative path from the latest value + target point -->
					{#if targetPath.length}
						<Line
							data={targetPath}
							x="year"
							y="v"
							{xScale}
							{yScale}
							stroke={HOME_COLOR}
							strokeWidth={2}
							strokeDasharray="5 5"
						/>
						<circle
							cx={xScale(EU_TARGET.year)}
							cy={yScale(EU_TARGET.value)}
							r="5"
							fill="white"
							stroke={HOME_COLOR}
							stroke-width="2.5"
						/>
						<text
							x={xScale(EU_TARGET.year) - 10}
							y={yScale(EU_TARGET.value) - 10}
							text-anchor="end"
							class="text-xs font-semibold fill-gray-700 dark:fill-gray-300 stroke-white dark:stroke-gray-900"
							stroke-width="3"
							paint-order="stroke"
						>
							EU-Ziel {EU_TARGET.year}: {EU_TARGET.value} %
						</text>
					{/if}

					{#if showEndLabels}
						{#each endLabels(yScale) as l (l.id)}
							<text
								x={innerWidth + 8}
								y={l.y}
								dy="0.32em"
								class="text-xs {l.id === homeId ? 'font-bold' : ''}"
								fill={l.color}
							>
								{l.name} {formatNumber(l.value, 1)} %
							</text>
						{/each}
					{/if}

					<AxisY mode="labels" {yScale} {innerWidth} {innerHeight} unit="%" />
				</svelte:fragment>

				<svelte:fragment slot="tooltip" let:hover>
					{#if hover.x !== null}
						{@const pt = rows.find((d) => d.year === hover.x)}
						{#if !pt && showTarget && hover.x === EU_TARGET.year}
							<Tooltip
								visible
								x={hover.clientX}
								y={hover.clientY}
								title={String(EU_TARGET.year)}
								items={[{ label: 'EU-Ziel (indikativ)', value: fmt(EU_TARGET.value), color: HOME_COLOR }]}
							/>
						{:else if pt}
							<Tooltip
								visible
								x={hover.clientX}
								y={hover.clientY}
								title={String(pt.year)}
								items={stacked
									? [
											{ label: 'Erneuerbar', value: fmt(pt[homeId]), color: HOME_COLOR },
											{
												label: 'Fossil / nicht erneuerbar',
												value: pt[homeId] == null ? '–' : fmt(100 - (pt[homeId] ?? 0)),
												color: FOSSIL_COLOR
											}
										]
									: series
											.filter((s) => pt[s.id] != null)
											.sort((a, b) => (pt[b.id] ?? 0) - (pt[a.id] ?? 0))
											.map((s) => ({ label: s.name, value: fmt(pt[s.id]), color: s.color }))}
							/>
						{/if}
					{/if}
				</svelte:fragment>
			</Chart>
		</div>
	{/if}
</div>

<!-- $lib/components/charts/custom/windPipeline/index.svelte
	Wind turbines on land by status: in operation, approved with their planned year of
	commissioning, not yet approved. On top, the planned turbines as households they could
	supply ("20 Windräder à 5 MW versorgen 60.000 Haushalte"), compared with the households
	of the region. Region drill-down like the renewablesExplorer. -->
<script lang="ts">
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import { fetchRegion } from '$lib/utils/getRegion';
	import type { ContextRegion } from '$lib/utils/regionContext';
	import Switch from '$lib/components/Switch.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import { formatNumber, formatPower } from '$lib/utils/formatters';
	import {
		fetchPipeline,
		buildChartData,
		getOptions,
		households,
		regionHouseholds,
		regionLabel,
		yearsAtPace,
		metricValue,
		formatMetric,
		formatHouseholds,
		type Metric,
		type PipelineData,
		type PipelineRow
	} from './config';

	export let chart: { config?: Record<string, any> | null } | null = null;
	export let region: Region | null = null;
	export let regionLoading = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;
	export const v: Record<string, string> = {};

	$: opts = getOptions(chart?.config);

	// ------------------------------------------------------------------ drill-down
	let switchedRegion: Region | null = null;
	let switchedFor: string | null | undefined = undefined;
	$: if (region?.id !== switchedFor) {
		switchedFor = region?.id;
		switchedRegion = null;
	}
	$: activeRegion = switchedRegion ?? region;

	async function selectRegion(r: ContextRegion) {
		if (r.id === region?.id) {
			switchedRegion = null;
		} else {
			const next = await fetchRegion(r.id);
			if (next) switchedRegion = next;
		}
	}

	// ------------------------------------------------------------------ data
	let data: PipelineData | null = null;
	let loading = true;
	let error: string | null = null;
	let token = 0;

	$: if (!regionLoading) load(activeRegion);

	async function load(target: Region | null) {
		const mine = ++token;
		loading = true;
		error = null;
		try {
			const result = await fetchPipeline(target);
			if (mine !== token) return;
			data = result;
			onChartData?.(result ? buildChartData(result, opts) : null);
		} catch (e) {
			if (mine !== token) return;
			console.error('[windPipeline]', e);
			error = 'Die Daten konnten nicht geladen werden.';
			data = null;
			onChartData?.(null);
		} finally {
			if (mine === token) loading = false;
		}
	}

	// ------------------------------------------------------------------ metric
	let metric: Metric = 'power';
	const metricViews = [
		{ key: 'power', label: 'Leistung' },
		{ key: 'units', label: 'Anzahl' },
		{ key: 'households', label: 'Haushalte' }
	];

	$: max = data ? Math.max(...data.rows.map((r) => metricValue(r, metric, opts)), 1) : 1;
	$: approvedRows = data?.rows.filter((r) => r.group === 'approved') ?? [];
	// Rows shown: "not approved" only where there are such units
	$: rows = data?.rows.filter((r) => r.group !== 'pending' || r.units > 0) ?? [];
	$: name = regionLabel(data?.region ?? activeRegion);

	// ------------------------------------------------------------------ households
	$: plannedHouseholds = data ? households(data.planned.power_kw, opts) : 0;
	$: homes = data ? regionHouseholds(data.region, opts) : null;
	$: share = homes ? plannedHouseholds / homes : null;
	$: pace = data ? yearsAtPace(data) : null;

	// ------------------------------------------------------------------ tooltip
	let hovered: PipelineRow | null = null;
	let tx = 0;
	let ty = 0;
	function hover(row: PipelineRow, e: MouseEvent) {
		hovered = row;
		tx = e.clientX;
		ty = e.clientY;
	}
	$: tooltipItems = hovered
		? [
				{ label: 'Anlagen', value: formatNumber(hovered.units), color: hovered.color },
				{ label: 'Leistung', value: formatPower(hovered.power_kw, 'wind') },
				{
					label: 'Haushalte (rechnerisch)',
					value: formatHouseholds(households(hovered.power_kw, opts))
				},
				...(hovered.overdueUnits
					? [
							{
								label: 'davon Termin verstrichen',
								value: `${formatNumber(hovered.overdueUnits)} Anlagen`
							}
						]
					: [])
			]
		: [];

	const groupTitle: Record<string, string> = {
		operating: 'Gebaut',
		approved: 'Genehmigt, geplante Inbetriebnahme',
		pending: 'Noch nicht genehmigt'
	};
</script>

<div class="wind-pipeline">
	<ChartSettings>
		<Switch views={metricViews} activeView={metric} on:itemClick={(e) => (metric = e.detail.key ?? e.detail)} />
		<div class="flex w-full flex-wrap items-center gap-x-4 gap-y-2 empty:hidden">
			<RegionDrilldown {region} activeId={activeRegion?.id ?? null} onSelect={selectRegion} />
		</div>
	</ChartSettings>

	{#if loading || regionLoading}
		<div class="h-80 animate-pulse rounded bg-gray-100 dark:bg-gray-800"></div>
	{:else if error}
		<div class="flex h-48 items-center justify-center text-gray-500">{error}</div>
	{:else if !data}
		<div class="flex h-48 items-center justify-center text-center text-gray-500">
			Für {name} liegen keine Daten zu Windkraftanlagen vor.
		</div>
	{:else}
		<!-- Key figures: built, planned, households the planned turbines could supply -->
		<div class="mb-5 grid gap-3" style="grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));">
			<div class="rounded-lg bg-gray-50 p-3 dark:bg-gray-800">
				<div class="text-xs text-gray-600 dark:text-gray-400">In Betrieb</div>
				<div class="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
					{formatNumber(data.operating.units)}<span class="ml-1 text-sm font-normal text-gray-600 dark:text-gray-400">Windräder</span>
				</div>
				<div class="text-xs text-gray-600 dark:text-gray-400">{formatPower(data.operating.power_kw, 'wind')}</div>
			</div>
			<div class="rounded-lg bg-gray-50 p-3 dark:bg-gray-800">
				<div class="text-xs text-gray-600 dark:text-gray-400">Geplant</div>
				<div class="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
					{formatNumber(data.planned.units)}<span class="ml-1 text-sm font-normal text-gray-600 dark:text-gray-400">Windräder</span>
				</div>
				<div class="text-xs text-gray-600 dark:text-gray-400">
					{formatPower(data.planned.power_kw, 'wind')}{#if data.pending.units}, davon {formatNumber(data.pending.units)} noch ohne Genehmigung{/if}
				</div>
			</div>
			{#if data.planned.units > 0}
				<div class="rounded-lg bg-gray-50 p-3 dark:bg-gray-800">
					<div class="text-xs text-gray-600 dark:text-gray-400">Damit versorgbare Haushalte</div>
					<div class="mt-1 text-2xl font-bold tabular-nums text-[#003B80] dark:text-[#8DB5E0]">
						≈ {formatHouseholds(plannedHouseholds)}
					</div>
					{#if homes && share !== null}
						<div class="text-xs text-gray-600 dark:text-gray-400">
							{#if share >= 1.05}
								{formatNumber(share, 1)}-mal so viele, wie es in {name} gibt
							{:else}
								{formatNumber(share * 100)} % der Haushalte in {name}
							{/if}
						</div>
					{/if}
				</div>
			{/if}
		</div>

		<!-- Status rows -->
		<div
			class="rows text-sm"
			role="table"
			aria-label="Windkraftanlagen an Land nach Status"
			on:mouseleave={() => (hovered = null)}
		>
			{#each rows as row, i (row.key)}
				{#if i === 0 || rows[i - 1].group !== row.group}
					<div class="group-title text-gray-900 dark:text-white" role="row">
						<span role="columnheader">{groupTitle[row.group]}</span>
					</div>
				{/if}
				{@const value = metricValue(row, metric, opts)}
				<div
					class="row cursor-default"
					class:dimmed={hovered && hovered.key !== row.key}
					role="row"
					on:mousemove={(e) => hover(row, e)}
				>
					<div class="label text-gray-700 dark:text-gray-300" role="cell">{row.short}</div>
					<div class="track" role="cell" aria-hidden="true">
						<div
							class="bar"
							class:hatched={row.group === 'pending'}
							style="width: {(value / max) * 100}%; --c: {row.color}"
						></div>
					</div>
					<div class="value tabular-nums text-gray-700 dark:text-gray-300" role="cell">
						{formatMetric(value, metric)}
					</div>
				</div>
			{/each}
		</div>

		<div class="mt-4 space-y-1 text-xs text-gray-600 dark:text-gray-400">
			{#if pace && approvedRows.length}
				<p>
					{data.lastYear.year} gingen in {name} Windräder mit {formatPower(data.lastYear.power_kw, 'wind')} ans Netz.
					In diesem Tempo dauert es rund {formatNumber(pace, pace < 10 ? 1 : 0)} Jahre, bis alle geplanten
					Anlagen in Betrieb sind.
				</p>
			{/if}
			<p>
				Haushalte rechnerisch: 20 Windräder mit je 5 MW versorgen rund {formatNumber(opts.householdsPerMw * 100)}
				Haushalte mit Strom.
			</p>
		</div>

		{#if hovered}
			<Tooltip visible={true} x={tx} y={ty} title={hovered.label} items={tooltipItems} />
		{/if}
	{/if}
</div>

<style>
	.wind-pipeline {
		width: 100%;
	}
	.rows {
		display: grid;
		grid-template-columns: minmax(6.5rem, max-content) 1fr 4.5rem;
		column-gap: 0.5rem;
		row-gap: 0.375rem;
		align-items: center;
	}
	.group-title {
		grid-column: 1 / -1;
		margin-top: 0.75rem;
		font-weight: 600;
	}
	.group-title:first-child {
		margin-top: 0;
	}
	.row {
		display: contents;
	}
	.label {
		line-height: 1.2;
	}
	.track {
		height: 1rem;
	}
	.bar {
		height: 100%;
		min-width: 1px;
		background: var(--c);
		transition: width 400ms ease-out;
	}
	.bar.hatched {
		background: repeating-linear-gradient(135deg, var(--c) 0 2px, transparent 2px 5px);
	}
	.value {
		text-align: right;
	}
	.row > * {
		transition: opacity 150ms;
	}
	.row.dimmed > * {
		opacity: 0.5;
	}
	@media (prefers-reduced-motion: reduce) {
		.bar {
			transition: none;
		}
	}
</style>

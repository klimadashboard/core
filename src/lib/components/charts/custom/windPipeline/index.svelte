<!-- $lib/components/charts/custom/windPipeline/index.svelte
	Wind turbines on land: one bar for those in operation, one stacked bar for the planned ones
	(approved by planned year of commissioning, not yet approved), on the same power scale.
	The households the planned turbines could supply go into the headline (placeholder
	pipelineHeadline); assumptions and comparisons into the info text. Region drill-down like
	the renewablesExplorer. -->
<script lang="ts">
	import { regionPhrases } from '$lib/utils/regionPhrase';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import { fetchRegion } from '$lib/utils/getRegion';
	import type { ContextRegion } from '$lib/utils/regionContext';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import {
		fetchPipeline,
		buildChartData,
		getOptions,
		households,
		regionLabel,
		yearsAtPace,
		formatHouseholds,
		formatPowerDe,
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
			const chartData = result ? buildChartData(result, opts) : null;
			// The region page hides cards without data. That may only depend on the page's own
			// region: a drilled-down region without turbines must not hide the card (and with it
			// the region picker to go back).
			if (chartData && target?.id !== region?.id) chartData.hasData = true;
			onChartData?.(chartData);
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

	// ------------------------------------------------------------------ bars
	$: operatingRow = data?.rows.find((r) => r.group === 'operating') ?? null;
	// Planned: approved by year, then not yet approved; empty segments left out
	$: plannedRows = data?.rows.filter((r) => r.group !== 'operating' && r.power_kw > 0) ?? [];
	$: max = data ? Math.max(data.operating.power_kw, data.planned.power_kw, 1) : 1;
	$: name = regionLabel(data?.region ?? activeRegion);
	$: pace = data ? yearsAtPace(data) : null;

	$: pct = (kw: number) => `${(kw / max) * 100}%`;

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
				{ label: 'Leistung', value: formatPowerDe(hovered.power_kw), color: hovered.color },
				{ label: 'Windräder', value: formatNumber(hovered.units) },
				{
					label: 'Haushalte (rechnerisch)',
					value: formatHouseholds(households(hovered.power_kw, opts))
				},
				...(hovered.overdueUnits
					? [
							{
								label: 'davon Termin verstrichen',
								value: `${formatNumber(hovered.overdueUnits)} Windräder`
							}
						]
					: [])
			]
		: [];
</script>

<div class="wind-pipeline">
	<ChartSettings>
		<div class="flex w-full flex-wrap items-center gap-x-4 gap-y-2 empty:hidden">
			<RegionDrilldown {region} activeId={activeRegion?.id ?? null} onSelect={selectRegion} />
		</div>
	</ChartSettings>

	{#if loading || regionLoading}
		<div class="h-48 animate-pulse rounded bg-gray-100 dark:bg-gray-800"></div>
	{:else if error}
		<div class="flex h-48 items-center justify-center text-gray-500">{error}</div>
	{:else if !data}
		<div class="flex h-48 items-center justify-center text-center text-gray-500">
			{regionPhrases(name).forRegion.replace(/^f/, 'F')} liegen keine Daten zu Windkraftanlagen vor.
		</div>
	{:else if data.operating.units + data.planned.units === 0}
		<div class="flex h-48 items-center justify-center text-center text-gray-500">
			{regionPhrases(name).InRegion} gibt es keine Windräder an Land, und es sind auch keine geplant.
		</div>
	{:else}
		<div class="bars text-sm" on:mouseleave={() => (hovered = null)} role="presentation">
			<!-- in operation -->
			<div class="font-semibold text-gray-900 dark:text-white">In Betrieb</div>
			<div class="track" aria-hidden="true">
				{#if operatingRow}
					{@const row = operatingRow}
					<div
						class="segment"
						class:dimmed={hovered && hovered !== row}
						style="width: {pct(row.power_kw)}; --c: {row.color}"
						on:mousemove={(e) => hover(row, e)}
						role="presentation"
					></div>
				{/if}
			</div>
			<div class="figures">
				<div class="font-bold tabular-nums text-gray-900 dark:text-white">
					{formatPowerDe(data.operating.power_kw)}
				</div>
				<div class="text-xs tabular-nums text-gray-600 dark:text-gray-400">
					{formatNumber(data.operating.units)} Windräder
				</div>
			</div>

			<!-- planned, stacked by status -->
			<div class="font-semibold text-gray-900 dark:text-white">Geplant</div>
			<div class="track" aria-hidden="true">
				{#each plannedRows as row (row.key)}
					<div
						class="segment"
						class:hatched={row.group === 'pending'}
						class:dimmed={hovered && hovered !== row}
						style="width: {pct(row.power_kw)}; --c: {row.color}"
						on:mousemove={(e) => hover(row, e)}
						role="presentation"
					></div>
				{/each}
			</div>
			<div class="figures">
				<div class="font-bold tabular-nums text-gray-900 dark:text-white">
					{formatPowerDe(data.planned.power_kw)}
				</div>
				<div class="text-xs tabular-nums text-gray-600 dark:text-gray-400">
					{formatNumber(data.planned.units)} Windräder
				</div>
			</div>
		</div>

		<!-- legend of the planned segments -->
		{#if plannedRows.length}
			<ul
				class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-700 dark:text-gray-300"
				aria-label="Legende geplante Windräder"
			>
				{#each plannedRows as row (row.key)}
					<li class="flex items-center gap-1.5">
						<span
							class="swatch"
							class:hatched={row.group === 'pending'}
							style="--c: {row.color}"
							aria-hidden="true"
						></span>
						{row.group === 'pending' ? 'noch ohne Genehmigung' : row.short}
					</li>
				{/each}
			</ul>
		{/if}

		{#if pace}
			<p class="mt-4 text-sm text-gray-700 dark:text-gray-300">
				In den letzten zwölf Monaten gingen {regionPhrases(name).inRegion} Windräder mit {formatPowerDe(data.lastYear.power_kw)}
				ans Netz. In diesem Tempo dauert es rund {formatNumber(pace, pace < 10 ? 1 : 0)} Jahre, bis alle geplanten
				Windräder laufen.
			</p>
		{/if}

		{#if hovered}
			<Tooltip
				visible={true}
				x={tx}
				y={ty}
				title={hovered.group === 'operating' ? 'In Betrieb' : hovered.label}
				items={tooltipItems}
			/>
		{/if}
	{/if}
</div>

<style>
	.wind-pipeline {
		width: 100%;
	}
	.bars {
		display: grid;
		grid-template-columns: max-content 1fr minmax(5.5rem, max-content);
		column-gap: 0.75rem;
		row-gap: 1rem;
		align-items: center;
	}
	.track {
		height: 2.25rem;
		display: flex;
	}
	.segment {
		height: 100%;
		min-width: 1px;
		background: var(--c);
		transition:
			width 400ms ease-out,
			opacity 150ms;
	}
	.segment + .segment {
		border-left: 1px solid white;
	}
	:global(.dark) .segment + .segment {
		border-left-color: rgb(17 24 39);
	}
	.hatched {
		background: repeating-linear-gradient(135deg, var(--c) 0 2px, transparent 2px 5px);
	}
	.dimmed {
		opacity: 0.5;
	}
	.figures {
		line-height: 1.2;
	}
	/* a small piece of the bar: same colour and the same hatching as the segments */
	.swatch {
		display: inline-block;
		width: 1.5rem;
		height: 0.875rem;
		background: var(--c);
	}
	.swatch.hatched {
		background: repeating-linear-gradient(135deg, var(--c) 0 2px, transparent 2px 5px);
	}
	@media (prefers-reduced-motion: reduce) {
		.segment {
			transition: none;
		}
	}
</style>

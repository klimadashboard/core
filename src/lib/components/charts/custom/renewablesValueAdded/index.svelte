<!-- $lib/components/charts/custom/renewablesValueAdded/index.svelte
	Regional value added by wind and solar power: horizontal bars for the region (with a region drilldown)
	and a ranking of its districts, each with the first period above the last one. Scenario switchable. -->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import { memberLabel } from '$lib/utils/regionAggregation';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import type { ContextRegion } from '$lib/utils/regionContext';
	import {
		loadValueAdded,
		valuesOf,
		buildChartData,
		key,
		SCENARIO_LABELS,
		type ValueAddedData,
		type Scenario,
		type Tech,
		type Values,
		type Series
	} from './config';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null, failed?: boolean) => void) | undefined = undefined;
	export let chart: { config?: Record<string, any> | null } | null = null;

	let data: ValueAddedData | null = null;
	let loading = true;
	let error: string | null = null;
	let scenario: Scenario = 'minimum';
	let level: 'district' | 'state' = 'district';
	// a state page and a city state open the ranking on the states
	let levelFor: string | null = null;
	$: if (data && data.regionId !== levelFor) {
		levelFor = data.regionId;
		level = data.stateId ? 'state' : 'district';
	}
	let view: 'overview' | 'ranking' = 'overview';
	let expanded = false;
	const TOP_N = 10;

	$: load(region?.id ?? null);
	let request = 0;
	async function load(id: string | null) {
		const token = ++request;
		loading = true;
		error = null;
		try {
			const next = await loadValueAdded(fetch, id, chart?.config?.csv);
			if (token !== request) return; // a newer region was loaded meanwhile
			data = next;
			onChartData?.(data ? buildChartData(data) : null);
		} catch (e) {
			if (token !== request) return;
			console.error('[renewablesValueAdded]', e);
			error = 'Die Daten konnten nicht geladen werden.';
			data = null;
			onChartData?.(null, true); // a load error, not "no data": the card stays and shows it
		} finally {
			if (token === request) loading = false;
		}
	}

	const fmt = (v: number) => formatNumber(v, 1);
	const signed = (v: number) => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))}`;
	const zero: Values = { wind: 0, pv_rooftop: 0, pv_groundmounted: 0, total: 0 };

	$: first = data?.periods[0] ?? 0;
	$: last = data?.periods.at(-1) ?? 0;
	// reactive so that everything using it follows the scenario
	$: at = (values: Series | null | undefined, period: number) =>
		values?.[key(period, scenario)] ?? zero;

	// ranking: "Ansbach (LK)" / "Ansbach (Stadt)", as in Erzeugungsleistung im Vergleich
	$: nameCount = (data?.members ?? []).reduce((m, d) => m.set(d.name, (m.get(d.name) ?? 0) + 1), new Map<string, number>());
	$: byState = level === 'state' && !!data?.states.length;
	$: rows = data
		? (byState
				? data.states.map((s) => ({ id: s.id, label: s.name, values: s.values }))
				: data.members.map((d) => ({
						id: d.id,
						label: memberLabel(d.name, d.layerLabel, (nameCount.get(d.name) ?? 0) > 1),
						values: d.values
					}))
			)
				// both periods per row, sorted by the first one
				.map((r) => ({ id: r.id, label: r.label, a: at(r.values, first), b: at(r.values, last) }))
				.sort((a, b) => b.a.total - a.a.total)
		: [];
	$: highlightId = byState ? data?.stateId : data?.district?.id;
	$: shown = expanded ? rows : rows.filter((r, i) => i < TOP_N || r.id === highlightId);
	// a city state ranks only itself among the Kreise of its state: no level switch then
	$: showLevelSwitch = !!data?.states.length && (data.members.length > 1 || !data.stateId);
	$: max = Math.max(1, ...rows.flatMap((r) => [r.a.total, r.b.total])) * 1.02;

	// bars: one group per technology; PV Freifläche striped so it isn't told apart from PV Dach by colour alone
	const GROUPS: { key: Tech | 'total'; label: string; text: string; barClass?: string; barStyle?: string }[] = [
		{ key: 'total', label: 'Gesamt', text: 'text-green-800 dark:text-green-400', barClass: 'bg-green-700 dark:bg-green-500' },
		{ key: 'wind', label: 'Windkraft', text: 'text-[#003B80] dark:text-blue-300', barClass: 'bg-[#003B80] dark:bg-blue-400' },
		{ key: 'pv_rooftop', label: 'PV Dach', text: 'text-[#8A6800] dark:text-yellow-400', barStyle: 'background: #E0A906;' },
		{
			key: 'pv_groundmounted',
			label: 'PV Freifläche',
			text: 'text-[#8A6800] dark:text-yellow-400',
			barStyle: 'background: repeating-linear-gradient(135deg, #E0A906 0 3px, #F0E1C2 3px 6px);'
		}
	];
	// the card's region (a district page: the district) or a region picked in the RegionDrilldown
	// (as in carsTypes): any Kreis inside it or a larger region around it; data only exists per Kreis
	let picked: { id: string; name: string } | null = null;
	let pickedFor: string | null = null;
	$: if ((region?.id ?? null) !== pickedFor) {
		pickedFor = region?.id ?? null;
		picked = null;
	}
	function selectRegion(r: ContextRegion) {
		picked = r.id === region?.id ? null : { id: r.id, name: r.name };
	}
	$: showDrilldown = !!region?.layer && region.layer !== 'country';
	$: own = data ? (data.district ?? data.references[0]) : null;
	$: pickedValues = data && picked ? valuesOf(data, picked.id) : null;
	$: colName = picked?.name ?? own?.name ?? '';
	$: colBefore = at(picked ? pickedValues : own?.values, first);
	$: colAfter = at(picked ? pickedValues : own?.values, last);
	$: groupMax = Math.max(1, ...GROUPS.map((g) => Math.max(colBefore[g.key], colAfter[g.key])));

	let width = 0;
	$: compact = width > 0 && width < 500;
</script>

{#if loading}
	<div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
{:else if !data}
	<div class="h-[300px] flex items-center justify-center">
		Keine Daten verfügbar
	</div>
{:else}
	{#if data.shownAs}
		<p class="mb-4 t-small">
			Daten liegen nur für Kreise vor, gezeigt wird {data.shownAs}.
		</p>
	{/if}
	<!-- the table lists every district, year and scenario: none of these controls change it -->
	<ChartSettings chartOnly>
		<Switch
			label="Ansicht"
			views={[
				{ key: 'overview', label: 'Gesamt' },
				{ key: 'ranking', label: 'Ranking' }
			]}
			activeView={view}
			on:itemClick={(e) => (view = e.detail)}
		/>
		<Switch
			label="Szenario"
			views={(['minimum', 'potential'] as Scenario[]).map((s) => ({ key: s, label: SCENARIO_LABELS[s] }))}
			activeView={scenario}
			on:itemClick={(e) => (scenario = e.detail)}
		/>
		{#if view === 'overview' && showDrilldown}
			<div class="order-first flex w-full flex-wrap items-center gap-x-4 gap-y-2">
				<RegionDrilldown
					{region}
					activeId={picked?.id ?? null}
					onSelect={selectRegion}
					depth="districts"
					levelsAbove
				/>
			</div>
		{/if}
		{#if view === 'ranking' && showLevelSwitch}
			<Switch
				label="Ebene"
				views={[
					{ key: 'district', label: 'Kreise' },
					{ key: 'state', label: 'Bundesländer' }
				]}
				activeView={level}
				on:itemClick={(e) => (level = e.detail)}
			/>
		{/if}
	</ChartSettings>

	{#if view === 'overview'}
		<!-- horizontal bars per technology: measured year above (strong), estimate below (pale) -->
		<div class="t-small" role="figure" aria-label="Regionale Wertschöpfung in {colName}, {first} und {last}">
			<p class="mb-3 t-meta">
				{colName} | {SCENARIO_LABELS[scenario]}
			</p>
			{#if picked && !pickedValues}
				<p class="mb-3">Für {picked.name} liegen keine Daten vor.</p>
			{/if}
			<!-- legend: years told apart by opacity and by the year printed in front of every bar -->
			<div class="mb-3 flex items-center gap-4 t-meta text-current" aria-hidden="true">
				<span class="flex items-center gap-1.5"><span class="h-3 w-3 rounded-sm bg-gray-700 dark:bg-gray-300"></span>Jahr {first}</span>
				<span class="flex items-center gap-1.5"><span class="h-3 w-3 rounded-sm bg-gray-700 opacity-30 dark:bg-gray-300"></span>Jahr {last}</span>
			</div>
			<ul class="space-y-4">
				{#each GROUPS as g, i}
					{@const a = colBefore[g.key]}
					{@const b = colAfter[g.key]}
					<li class="grid grid-cols-[6.5rem_1fr] sm:grid-cols-[9rem_1fr] items-center gap-x-3 {i === 1 ? 'border-t border-gray-200 pt-4 dark:border-gray-700' : ''}">
						<div class="min-w-0">
							<div class="t-label truncate {g.text}" title={g.label}>{g.label}</div>
							<!-- no change line when it rounds to 0,0 -->
							{#if Math.round(Math.abs(b - a) * 10) > 0}
								<div class="t-meta tabular-nums">
									{signed(b - a)} Mio. €<span class="sr-only"> gegenüber {first}</span>
								</div>
							{/if}
						</div>
						<div class="space-y-1">
							{#each [{ v: a, y: first, pale: false }, { v: b, y: last, pale: true }] as bar}
								<div class="flex items-center gap-2">
									<span class="w-8 shrink-0 t-meta tabular-nums">{bar.y}</span>
									<div class="flex flex-1 items-center gap-2 min-w-0">
										<div
											class="h-5 shrink-0 rounded-r-sm {g.barClass ?? ''}"
											style="width: {Math.max((bar.v / groupMax) * 75, 0.5)}%; {g.barStyle ?? ''} opacity: {bar.pale ? 0.35 : 1};"
											aria-hidden="true"
										></div>
										<span
											class="whitespace-nowrap tabular-nums {bar.pale
												? 't-meta'
												: `font-semibold ${g.text}`}">{fmt(bar.v)} Mio. €</span
										>
									</div>
								</div>
							{/each}
						</div>
					</li>
				{/each}
			</ul>
		</div>
	{:else}
	<div bind:clientWidth={width} class="t-meta text-current">
		<ol class="space-y-1.5" aria-label="Rangliste {byState ? 'Bundesländer' : 'Kreise'}">
			{#each shown as row (row.id)}
				{@const strong = row.id === highlightId}
				<!-- own row highlighted as in the renewablesJobs ranking: grey band, semibold label -->
				<li
					class="flex items-center gap-2 rounded {strong ? 'bg-gray-100 dark:bg-gray-800 -mx-1 px-1 py-0.5' : ''}"
					aria-label="{row.label}: {first} {fmt(row.a.total)}, {last} {fmt(row.b.total)} Mio. Euro"
				>
					<span
						class="{compact ? 'w-24' : 'w-40'} shrink-0 text-right text-balance min-w-0 break-words {strong
							? 'font-semibold'
							: ''}"
						title={row.label}
					>
						<span class="mr-1 t-meta tabular-nums font-normal"
							>{rows.indexOf(row) + 1}.</span
						>{row.label}
					</span>
					<!-- measured year above (strong), estimate below (pale) -->
					<span class="block flex-1 min-w-0 space-y-0.5">
						{#each [{ v: row.a, y: first, pale: false }, { v: row.b, y: last, pale: true }] as bar}
							<span class="flex items-center gap-2">
								<span class="w-8 shrink-0 t-meta tabular-nums">{bar.y}</span>
								<span class="relative h-3 flex-1 min-w-0" aria-hidden="true">
									<span
										class="absolute inset-y-0 left-0 bg-green-700 dark:bg-green-500"
										style="width: {(bar.v.total / max) * 100}%; opacity: {bar.pale ? 0.3 : 1};"
									></span>
								</span>
								<span
									class="w-[4.5rem] shrink-0 whitespace-nowrap tabular-nums {bar.pale
										? 't-meta'
										: strong
											? 'font-semibold'
											: 'font-semibold'}">{fmt(bar.v.total)}<span class="ml-0.5 font-normal">Mio. €</span></span
								>
							</span>
						{/each}
					</span>
				</li>
			{/each}
		</ol>
		{#if rows.length > TOP_N}
			<button
				type="button"
				class="mt-3 t-small underline underline-offset-2"
				aria-expanded={expanded}
				on:click={() => (expanded = !expanded)}
			>
				{expanded ? `Nur die Top ${TOP_N} anzeigen` : `Alle ${rows.length} ${byState ? 'Bundesländer' : 'Kreise'} anzeigen`}
			</button>
		{/if}
		<ul class="mt-4 flex flex-wrap gap-x-4 gap-y-1" aria-label="Legende">
			<li class="flex items-center gap-1.5">
				<span class="inline-block w-3 h-3 rounded-sm bg-green-700 dark:bg-green-500" aria-hidden="true"></span>oben {first}
			</li>
			<li class="flex items-center gap-1.5">
				<span class="inline-block w-3 h-3 rounded-sm bg-green-700 opacity-30 dark:bg-green-500" aria-hidden="true"></span>unten {last}
			</li>
			<li class="t-meta">Wind und Photovoltaik gesamt</li>
		</ul>
	</div>
	{/if}
{/if}

<!-- $lib/components/charts/custom/renewablesCapacityRanking/index.svelte
	Ranking of the member regions by installed renewable capacity, stacked by carrier. -->
<script lang="ts">
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import { Toggle } from '$lib/components/ui';
	import StackedRanking from '$lib/components/charts/StackedRanking.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import { IconSolarPanel, IconWindmill, IconLeaf, IconDroplet } from '@tabler/icons-svelte-runes';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import { formatNumber, formatPower } from '$lib/utils/formatters';
	import { buildChartData, carriers, fetchData, type CapacityRow } from './config';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	const TOP_N = 10;

	let loading = true;
	let error: string | null = null;
	let rows: CapacityRow[] = [];
	let carrier = 'all';

	/** Tabler icon per carrier in the Energieträger selector */
	const carrierIcons: Record<string, unknown> = {
		solar: IconSolarPanel,
		wind: IconWindmill,
		biomass: IconLeaf,
		hydro: IconDroplet
	};
	let kind = 'all';
	let perArea = false;


	$: load(region);

	async function load(r: Region | null) {
		loading = true;
		error = null;
		try {
			const data = await fetchData(fetch, r);
			rows = data?.rows ?? [];
			onChartData?.(data ? buildChartData(data, r) : null);
		} catch (e) {
			console.error('[renewablesCapacityRanking]', e);
			error = 'Die Daten konnten nicht geladen werden.';
			rows = [];
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}

	// Filter by member type (e.g. Landkreis / Kreisfreie Stadt) only if the members differ
	$: kinds = [...new Set(rows.map((r) => r.kind).filter(Boolean))].sort();
	$: hasArea = rows.some((r) => r.area);
	$: shown = carrier === 'all' ? carriers : carriers.filter((c) => c.key === carrier);
	$: kwOf = (r: CapacityRow) => (carrier === 'all' ? r.total : r.kw[carrier]);
	$: valueOf = (r: CapacityRow) => (perArea ? (r.area ? kwOf(r) / r.area : 0) : kwOf(r));
	$: format = (kw: number, r: CapacityRow) =>
		perArea ? `${formatNumber(r.area ? kw / r.area : 0, 1)} kW/km²` : formatPower(kw);
	$: ranked = rows
		.filter((r) => kind === 'all' || r.kind === kind)
		.filter((r) => !perArea || r.area)
		.filter((r) => kwOf(r) > 0)
		.sort((a, b) => valueOf(b) - valueOf(a));
	$: byCode = new Map(ranked.map((r) => [r.code, r]));
	$: items = ranked.map((r) => {
		const scale = perArea && r.area ? 1 / r.area : 1;
		return {
			id: r.code,
			label: r.name,
			total: valueOf(r),
			segments: shown.map((c) => ({ key: c.key, value: r.kw[c.key] * scale, color: c.color }))
		};
	});
	type Item = (typeof items)[number];

	const describe = (r: CapacityRow) =>
		carriers
			.filter((c) => r.kw[c.key] > 0)
			.map((c) => `${c.label} ${format(r.kw[c.key], r)}`)
			.join(', ');
	$: ariaLabel = (item: Item, i: number) => {
		const r = byCode.get(item.id)!;
		return `${i + 1}. ${r.name}: ${format(kwOf(r), r)}${carrier === 'all' ? ` (${describe(r)})` : ''}`;
	};
	$: tooltip = (item: Item) => {
		const r = byCode.get(item.id)!;
		return [
			...carriers
				.filter((c) => r.kw[c.key] > 0)
				.map((c) => ({
					label: c.label,
					value: `${format(r.kw[c.key], r)} (${formatNumber((r.kw[c.key] / r.total) * 100, 0)} %)`,
					color: c.color
				})),
			{ label: 'Gesamt', value: format(r.total, r) }
		];
	};
</script>

{#if loading}
	<div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
{:else if !rows.length}
	<div class="h-[300px] flex items-center justify-center text-gray-500 dark:text-gray-400">
		Keine Daten verfügbar
	</div>
{:else}
	<ChartSettings>
		<Switch
			label="Energieträger"
			compact
			activeView={carrier}
			on:itemClick={(e) => (carrier = e.detail)}
			views={[
				{ key: 'all', label: 'Gesamt' },
				...carriers.map((c) => ({
					key: c.key,
					label: c.label,
					iconComponent: carrierIcons[c.key],
					color: c.color
				}))
			]}
		/>
		{#if kinds.length > 1}
			<Switch
				label="Auswahl"
				activeView={kind}
				on:itemClick={(e) => (kind = e.detail)}
				views={[{ key: 'all', label: 'Alle' }, ...kinds.map((k) => ({ key: k, label: k }))]}
			/>
		{/if}
		{#if hasArea}
			<Toggle label="pro km²" bind:checked={perArea} />
		{/if}
	</ChartSettings>

	<!-- keyed by the selection so the list folds back to the top N -->
	{#key kind}
		<StackedRanking
			rows={items}
			listLabel="Rangliste installierte Leistung"
			{ariaLabel}
			{tooltip}
			reserve="6.5rem"
			topN={TOP_N}
			itemsLabel="Regionen"
		>
			<span slot="value" class="font-semibold" let:row>{format(kwOf(byCode.get(row.id)!), byCode.get(row.id)!)}</span>
		</StackedRanking>
	{/key}
{/if}

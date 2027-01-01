<!-- Ranking of the states by jobs, bars stacked by technology, total and change since the base
	year right after the bar (as ptSupply); the state of the page region is highlighted. -->
<script lang="ts">
	import StackedRanking from '$lib/components/charts/StackedRanking.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import TechLegend from './TechLegend.svelte';
	import { TECH_CONFIG, fmtChange, fmtJobs, type JobsData, type Tech } from './config';

	export let data: JobsData;
	export let year: number;
	/** base year of the change shown beside each total */
	export let from: number;

	let hidden = new Set<Tech>();
	$: shown = TECH_CONFIG.filter((t) => !hidden.has(t.key));

	$: rows = data.states
		.map((s) => {
			const v = s.years.get(year);
			const parts = shown.map((t) => ({ ...t, value: v?.[t.key] ?? 0 }));
			const sum = parts.reduce((a, p) => a + p.value, 0);
			// change of the shown technologies since the base year
			const v0 = s.years.get(from);
			const base = v0 ? shown.reduce((a, t) => a + (v0[t.key] ?? 0), 0) : 0;
			const delta = year > from && base ? sum / base - 1 : null;
			return { state: s, parts, sum, base, delta };
		})
		.sort((a, b) => b.sum - a.sum);

	const share = (v: number, sum: number) => (sum ? ` (${formatNumber((v / sum) * 100, 0)} %)` : '');
	$: sumLabel = shown.length < TECH_CONFIG.length ? 'Summe Auswahl' : 'Gesamt';
	/** with a single technology the sum would only repeat its value: then no share and no sum row */
	$: single = shown.length === 1;
	$: byId = new Map(rows.map((r) => [r.state.id, r]));
	$: items = rows.map((r) => ({
		id: r.state.id,
		label: r.state.name,
		total: r.sum,
		segments: r.parts,
		focus: r.state.id === data.focusStateId
	}));
	type Item = { id: string; label: string };
	$: tooltip = (item: Item) => {
		const r = byId.get(item.id)!;
		return [
			...r.parts.map((p) => ({
				label: p.label,
				value: single ? fmtJobs(p.value) : `${fmtJobs(p.value)}${share(p.value, r.sum)}`,
				color: p.color
			})),
			...(single ? [] : [{ label: `${sumLabel}${r.delta != null ? ` ${year}` : ''}`, value: fmtJobs(r.sum) }]),
			...(r.delta != null
				? [
						{ label: single ? `${shown[0].label} ${from}` : `${sumLabel} ${from}`, value: fmtJobs(r.base) },
						{
							label: `Veränderung ggü. ${from}`,
							value: fmtChange(r.delta),
							valueClass: r.delta < 0 ? 'text-red-700 dark:text-red-400' : 'text-green-700 dark:text-green-400'
						}
					]
				: [])
		];
	};
	$: ariaLabel = (item: Item, i: number) => {
		const r = byId.get(item.id)!;
		const parts = r.parts.map((p) => `${p.label} ${fmtJobs(p.value)}`).join(', ');
		return `${i + 1}. ${item.label}: ${fmtJobs(r.sum)} Beschäftigte${r.delta != null ? `, ${fmtChange(r.delta)} gegenüber ${from}` : ''} (${parts})`;
	};
</script>

<div class="mb-4">
	<TechLegend bind:hidden />
</div>

<StackedRanking
	rows={items}
	listLabel="Rangliste der Bundesländer nach Beschäftigten {year}"
	{ariaLabel}
	{tooltip}
	tooltipTitle={(item) => `${item.label} ${year}`}
	reserve={year > from ? '10rem' : '4.5rem'}
>
	<svelte:fragment slot="value" let:row let:index>
		{@const delta = byId.get(row.id)?.delta ?? null}
		<span class="font-semibold">{fmtJobs(row.total)}</span>
		{#if delta != null}<span class="whitespace-nowrap t-meta text-current"
				><span class="font-semibold {delta < 0 ? 'text-red-700 dark:text-red-400' : ''}">{fmtChange(delta)}</span
				>{#if index === 0}{' '}<span class="t-meta">ggü. {from}</span>{/if}</span
			>{/if}
	</svelte:fragment>
</StackedRanking>

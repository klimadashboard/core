<!-- Ranking of the states by jobs, bars stacked by technology, total and change since the base
	year right after the bar (as ptSupply); the state of the page region is highlighted. -->
<script lang="ts">
	import { Tooltip } from '$lib/components/charts/primitives';
	import { grow, stagger } from '$lib/components/charts/primitives/motion';
	import { formatNumber } from '$lib/utils/formatters';
	import TechLegend from './TechLegend.svelte';
	import { TECH_CONFIG, fmtChange, fmtJobs, type JobsData, type Tech, type StateSeries } from './config';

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
	$: max = Math.max(1, ...rows.map((r) => r.sum));

	let hovered: (typeof rows)[number] | null = null;
	let hoverX = 0;
	let hoverY = 0;
	function show(e: MouseEvent | FocusEvent, row: (typeof rows)[number]) {
		hovered = row;
		if ('clientX' in e) {
			hoverX = e.clientX;
			hoverY = e.clientY;
		} else {
			const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
			hoverX = r.left + r.width / 2;
			hoverY = r.top;
		}
	}
	const share = (v: number, sum: number) => (sum ? ` (${formatNumber((v / sum) * 100, 0)} %)` : '');
	$: sumLabel = shown.length < TECH_CONFIG.length ? 'Summe Auswahl' : 'Gesamt';
	/** with a single technology the sum would only repeat its value: then no share and no sum row */
	$: single = shown.length === 1;
	$: tooltipItems = hovered
		? [
				...hovered.parts.map((p) => ({
					label: p.label,
					value: single ? fmtJobs(p.value) : `${fmtJobs(p.value)}${share(p.value, hovered!.sum)}`,
					color: p.color
				})),
				...(single ? [] : [{ label: `${sumLabel}${hovered.delta != null ? ` ${year}` : ''}`, value: fmtJobs(hovered.sum) }]),
				...(hovered.delta != null
					? [
							{ label: single ? `${shown[0].label} ${from}` : `${sumLabel} ${from}`, value: fmtJobs(hovered.base) },
							{
								label: `Veränderung ggü. ${from}`,
								value: fmtChange(hovered.delta),
								valueClass: hovered.delta < 0 ? 'text-red-700 dark:text-red-400' : 'text-green-700 dark:text-green-400'
							}
						]
					: [])
			]
		: [];
	const describe = (r: (typeof rows)[number]) =>
		r.parts.map((p) => `${p.label} ${fmtJobs(p.value)}`).join(', ');
	const isFocus = (s: StateSeries) => s.id === data.focusStateId;

	let width = 0;
	$: compact = width > 0 && width < 500;
</script>

<div class="mb-4">
	<TechLegend bind:hidden />
</div>

<ol
	bind:clientWidth={width}
	class="space-y-2 text-sm"
	aria-label="Rangliste der Bundesländer nach Beschäftigten {year}"
	on:mouseleave={() => (hovered = null)}
>
	{#each rows as row, i (row.state.id)}
		{@const focus = isFocus(row.state)}
		<!-- focusable so keyboard users get the tooltip, the aria-label reads the whole row -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<li
			class="{compact ? 'block' : 'flex items-center gap-2'} rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 {focus
				? 'bg-gray-100 dark:bg-gray-800 -mx-1 px-1 py-0.5'
				: ''}"
			style="opacity: {hovered === null || hovered === row ? 1 : 0.5};"
			tabindex="0"
			aria-label="{i + 1}. {row.state.name}: {fmtJobs(row.sum)} Beschäftigte{row.delta != null
				? `, ${fmtChange(row.delta)} gegenüber ${from}`
				: ''} ({describe(row)})"
			on:mouseenter={(e) => show(e, row)}
			on:mousemove={(e) => show(e, row)}
			on:focus={(e) => show(e, row)}
			on:blur={() => (hovered = null)}
		>
			<span
				class="{compact ? 'block mb-0.5' : 'w-48 shrink-0 text-right'} truncate text-gray-900 dark:text-white {focus
					? 'font-semibold'
					: ''}"
				title={row.state.name}
				aria-hidden="true"
				><span class="tabular-nums text-gray-500 dark:text-gray-400">{i + 1}.</span> {row.state.name}</span
			>
			<!-- bar with the numbers (one line) right after its end; the longest bar leaves room for them -->
			<div class="flex items-center gap-2 flex-1 min-w-0" aria-hidden="true">
				<div
					class="flex h-4 shrink-0 overflow-hidden rounded-sm origin-left"
					style="width: calc((100% - {year > from ? 10 : 4.5}rem) * {row.sum / max});"
					in:grow|global={{ axis: 'x', delay: stagger(i, rows.length) }}
				>
					{#each row.parts as p (p.key)}
						<div
							class="h-full [background:var(--c)] dark:[background:var(--cd)]"
							style="width: {row.sum ? (p.value / row.sum) * 100 : 0}%; --c: {p.color}; --cd: {p.colorDark};"
						></div>
					{/each}
				</div>
				<span class="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap tabular-nums text-gray-900 dark:text-white">
					<span class="font-bold">{fmtJobs(row.sum)}</span>
					{#if row.delta != null}<span class="whitespace-nowrap text-xs"
							><span class="font-semibold {row.delta < 0 ? 'text-red-700 dark:text-red-400' : ''}"
								>{fmtChange(row.delta)}</span
							>{#if i === 0}{' '}<span class="opacity-70">ggü. {from}</span>{/if}</span
						>{/if}
				</span>
			</div>
		</li>
	{/each}
</ol>

<Tooltip visible={!!hovered} x={hoverX} y={hoverY} title="{hovered?.state.name ?? ''} {year}" items={tooltipItems} />

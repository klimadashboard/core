<!--
	Ranking with bars stacked by segment (e.g. technologies or energy carriers), in the order given.
	Each row is focusable, so keyboard users get the tooltip too; its aria-label reads the whole row.
	The value text (slot "value") sits right after the bar; the longest bar leaves `reserve` for it.

	Usage:
		<StackedRanking rows={[{ id, label, total, segments: [{ key, value, color, colorDark? }] }]}
			listLabel="Rangliste …" ariaLabel={(row, i) => '…'} tooltip={(row) => items} topN={10}>
			<span slot="value" let:row>{format(row.total)}</span>
		</StackedRanking>
-->
<script lang="ts">
	import { Tooltip } from '$lib/components/charts/primitives';
	import { grow, stagger } from '$lib/components/charts/primitives/motion';

	type Segment = { key: string; value: number; color: string; colorDark?: string };
	type Row = { id: string; label: string; total: number; segments: Segment[]; focus?: boolean };
	type TooltipItem = { label: string; value: string; color?: string; valueClass?: string };

	export let rows: Row[] = [];
	export let listLabel: string;
	export let ariaLabel: (row: Row, index: number) => string;
	export let tooltip: (row: Row) => TooltipItem[] = () => [];
	export let tooltipTitle: (row: Row) => string = (row) => row.label;
	/** Room kept for the value text after the longest bar */
	export let reserve = '5rem';
	/** Rows shown until expanded (null: all) */
	export let topN: number | null = null;
	export let itemsLabel = 'Einträge';

	let expanded = false;
	let width = 0;
	$: compact = width > 0 && width < 500;
	$: shown = topN == null || expanded ? rows : rows.slice(0, topN);
	$: max = Math.max(1e-9, ...rows.map((r) => r.total));

	let hovered: Row | null = null;
	let x = 0;
	let y = 0;
	function show(e: MouseEvent | FocusEvent, row: Row) {
		hovered = row;
		if ('clientX' in e) {
			x = e.clientX;
			y = e.clientY;
		} else {
			const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
			x = r.left + r.width / 2;
			y = r.top;
		}
	}
</script>

<ol
	bind:clientWidth={width}
	class="space-y-1.5 text-sm"
	aria-label={listLabel}
	on:mouseleave={() => (hovered = null)}
>
	{#each shown as row, i (row.id)}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<li
			class="{compact ? 'block' : 'flex items-center gap-2'} rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 {row.focus
				? 'bg-gray-100 dark:bg-gray-800 -mx-1 px-1 py-0.5'
				: ''}"
			style="opacity: {hovered === null || hovered === row ? 1 : 0.5};"
			tabindex="0"
			aria-label={ariaLabel(row, i)}
			on:mouseenter={(e) => show(e, row)}
			on:mousemove={(e) => show(e, row)}
			on:focus={(e) => show(e, row)}
			on:blur={() => (hovered = null)}
		>
			<span
				class="{compact ? 'block mb-0.5' : 'w-48 shrink-0 text-right'} truncate text-gray-900 dark:text-white {row.focus
					? 'font-semibold'
					: ''}"
				title={row.label}
				aria-hidden="true"><span class="tabular-nums text-gray-500 dark:text-gray-400">{i + 1}.</span> {row.label}</span
			>
			<div class="flex flex-1 min-w-0 items-center gap-2" aria-hidden="true">
				<div
					class="flex h-4 shrink-0 overflow-hidden rounded-sm origin-left"
					style="width: calc((100% - {reserve}) * {Math.max(0, row.total) / max});"
					in:grow|global={{ axis: 'x', delay: stagger(i, shown.length) }}
				>
					{#each row.segments as s (s.key)}
						<div
							class="h-full [background:var(--c)] dark:[background:var(--cd)]"
							style="width: {row.total ? (s.value / row.total) * 100 : 0}%; --c: {s.color}; --cd: {s.colorDark ?? s.color};"
						></div>
					{/each}
				</div>
				<span class="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap tabular-nums text-gray-900 dark:text-white">
					<slot name="value" {row} index={i} />
				</span>
			</div>
		</li>
	{/each}
</ol>

{#if topN != null && rows.length > topN}
	<button
		type="button"
		class="mt-3 text-sm text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white underline underline-offset-2"
		aria-expanded={expanded}
		on:click={() => (expanded = !expanded)}
	>
		{expanded ? `Nur die Top ${topN} anzeigen` : `Alle ${rows.length} ${itemsLabel} anzeigen`}
	</button>
{/if}

<Tooltip visible={!!hovered} {x} {y} title={hovered ? tooltipTitle(hovered) : ''} items={hovered ? tooltip(hovered) : []} />

<!-- $lib/components/charts/primitives/axes/AxisY.svelte -->
<script lang="ts">
	export let yScale: any;
	export let innerWidth: number;
	export let innerHeight: number;
	export let format: (v: any) => string = String;
	export let tickCount: number = 5;
	export let label: string = '';
	export let unit: string = '';
	export let gridLines: boolean = true;
	/**
	 * Rendering mode:
	 *   'all'    — grid lines + labels together (default, backward compatible)
	 *   'grid'   — only grid lines (place before chart content)
	 *   'labels' — only tick labels + unit with opaque backgrounds (place after chart content)
	 */
	export let mode: 'all' | 'grid' | 'labels' = 'all';

	$: ticks = yScale?.ticks?.(tickCount) ?? [];
	$: showGrid = mode === 'all' || mode === 'grid';
	$: showLabels = mode === 'all' || mode === 'labels';
</script>

{#if yScale}
	<g class="axis-y">
		<!-- Grid lines -->
		{#if showGrid && gridLines}
			{#each ticks as tick}
				{@const y = yScale(tick)}
				{@const isZero = tick === 0}
				<line
					x1="0"
					x2={innerWidth}
					y1={y}
					y2={y}
					stroke="currentColor"
					class={isZero ? 'text-gray-400' : 'text-gray-200'}
					stroke-width={isZero ? 1 : 0.5}
				/>
			{/each}
		{/if}

		<!-- Tick labels + unit -->
		{#if showLabels}
			{#each ticks as tick}
				<text x="-4" y={yScale(tick)} dy="0.32em" text-anchor="end" class="t-meta fill-current">
					{format(tick)}
				</text>
			{/each}
			<!-- unit above the top tick label, in the top margin, so it never covers bars or lines that reach the top.
			     Left-aligned with the widest tick label; longer units run to the right over the (empty) margin. -->
			{#if unit && ticks.length}
				{@const topY = Math.min(yScale(ticks[ticks.length - 1]), 0)}
				{@const labelW = Math.max(...ticks.map((t) => String(format(t)).length)) * 7}
				<text x={-4 - labelW} y={topY - 13} dy="0.32em" class="t-meta fill-current">
					{unit}
				</text>
			{/if}

			{#if label}
				<text
					transform="rotate(-90)"
					x={-innerHeight / 2}
					y="-42"
					text-anchor="middle"
					class="t-meta fill-current"
				>
					{label}
				</text>
			{/if}
		{/if}
	</g>
{/if}

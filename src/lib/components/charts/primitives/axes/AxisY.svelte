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

	/** Only whole-number ticks, for counts (no "0.2 Anlagen") */
	export let integerTicks: boolean = false;

	$: allTicks = yScale?.ticks?.(tickCount) ?? [];
	$: ticks = integerTicks ? allTicks.filter((t: number) => Number.isInteger(t)) : allTicks;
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
			{#each ticks as tick, i}
				{@const y = yScale(tick)}
				{@const isLast = i === ticks.length - 1}
				{@const labelText = format(tick)}
				{@const textW = labelText.length * 7 + 2}

				<text x="-4" {y} dy="0.32em" text-anchor="end" class="t-meta fill-current">
					{format(tick)}
				</text>
				{#if isLast && unit}
					{@const unitText = unit}
					<rect
						x="-2"
						{y}
						width={unitText.length * 7 + 10}
						height="20"
						transform="translate(0, -10)"
						class="fill-white dark:fill-gray-900"
					/>
					<text x="2" {y} dy="0.32em" class="t-meta fill-current">
						{unit}
					</text>
				{/if}
			{/each}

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

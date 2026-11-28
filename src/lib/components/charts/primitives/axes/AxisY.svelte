<!-- $lib/components/charts/primitives/axes/AxisY.svelte -->
<script lang="ts">
	import { getContext } from 'svelte';
	import { readable, type Readable } from 'svelte/store';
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

	// Highest data value from the surrounding <Chart> (null if unknown)
	const dataMax = getContext<Readable<number | null> | undefined>('chart-data-max') ?? readable(null);

	$: ticks = yScale?.ticks?.(tickCount) ?? [];
	$: topTick = ticks.at(-1);
	/**
	 * Where the unit goes:
	 *   'below' – narrow charts: under the top tick label, in the label column
	 *   'beside' – the data stays clearly below the top tick: next to it, like "20.000 t CO₂e"
	 *   'above' – otherwise: above the top tick label, outside the plot area
	 */
	$: dataStaysBelowTopTick =
		$dataMax !== null && topTick !== undefined && !!yScale && yScale($dataMax) - yScale(topTick) >= 14;
	$: unitPlacement = innerWidth < 400 ? 'below' : dataStaysBelowTopTick ? 'beside' : 'above';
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

				<text x="-4" {y} dy="0.32em" text-anchor="end" class="text-xs fill-gray-500">
					{format(tick)}
				</text>
				{#if isLast && unit}
					{#if unitPlacement === 'beside'}
						<!-- Room next to the top tick (all data below it): "20.000 t CO₂e" -->
						<rect
							x="-2"
							{y}
							width={unit.length * 7 + 10}
							height="20"
							transform="translate(0, -10)"
							class="fill-white dark:fill-gray-900"
						/>
						<text x="2" {y} dy="0.32em" class="text-xs fill-gray-500">{unit}</text>
					{:else}
						<!-- Above (wide charts whose data reaches the top) or below (narrow charts) the top
						     tick label, right-aligned in the label column: never covers bars or lines -->
						<text
							x="-4"
							y={unitPlacement === 'below' ? y + 16 : y - 16}
							dy="0.32em"
							text-anchor="end"
							class="text-xs fill-gray-500">{unit}</text
						>
					{/if}
				{/if}
			{/each}

			{#if label}
				<text
					transform="rotate(-90)"
					x={-innerHeight / 2}
					y="-42"
					text-anchor="middle"
					class="text-xs fill-gray-600 font-medium"
				>
					{label}
				</text>
			{/if}
		{/if}
	</g>
{/if}

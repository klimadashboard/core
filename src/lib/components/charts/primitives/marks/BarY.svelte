<!-- $lib/components/charts/primitives/marks/BarY.svelte -->
<script lang="ts">
	import { graphicFillVars } from '$lib/utils/themedColor';
	import type { HoverState } from '../../types';
	import { grow, stagger } from '../motion';

	export let data: any[] = [];
	export let x: string = 'x';
	export let y: string = 'value';
	export let xScale: any;
	export let yScale: any;
	export let color: string = '#3b82f6';
	export let opacity: number = 1;
	export let hover: HoverState = { x: null, clientX: 0, clientY: 0 };
	export let hoverDim: boolean = true;
	/** Opacity of the hovered bar (defaults to `opacity`) */
	export let hoverOpacity: number | null = null;
	/** Optional outline, e.g. a dashed target bar (use with color="none") */
	export let stroke: string | null = null;
	export let strokeWidth: number = 1;
	export let strokeDasharray: string | null = null;

	$: isBandScale = xScale && 'bandwidth' in xScale;

	$: bandwidth = isBandScale
		? xScale.bandwidth()
		: xScale && data.length > 1
			? Math.max(1, Math.abs((xScale(data[1]?.[x]) ?? 0) - (xScale(data[0]?.[x]) ?? 0)) - 2)
			: 20;

	$: zeroY = yScale?.(0) ?? 0;

	// Computed here (not via a helper called in the template) so a resized scale
	// moves the bars along with their width
	$: bars =
		xScale && yScale
			? data.map((d) => {
					const value = d[y];
					const xPos = xScale(d[x]) ?? 0;
					const barX = isBandScale ? xPos : xPos - bandwidth / 2;
					const top = value >= 0 ? yScale(value) : zeroY;
					const height = Math.abs(yScale(value) - zeroY);
					const positive = value >= 0;
					return { key: d[x], positive, x: barX, y: top, height };
				})
			: [];

	// Fills that miss 3:1 against the card are drawn in the nearest shade that passes (WCAG 1.4.11)
	$: fillVars = graphicFillVars(color, opacity);
</script>

{#if xScale && yScale && data.length > 0}
	<g class="mark-bar-y">
		{#each bars as b, i (b.key)}
			{@const isHovered = hover.x === b.key}
			{@const dimmed = hoverDim && hover.x !== null && !isHovered}

			<rect
				x={b.x}
				y={b.y}
				width={bandwidth}
				height={b.height}
				fill={color}
				opacity={isHovered && hoverOpacity !== null ? hoverOpacity : dimmed ? opacity * 0.4 : opacity}
				{stroke}
				stroke-width={stroke ? strokeWidth : null}
				stroke-dasharray={strokeDasharray}
				style={fillVars || undefined}
				class="transition-opacity duration-100 [transform-box:fill-box] {b.positive ? 'origin-bottom' : 'origin-top'} {fillVars
					? 'fill-[color:var(--graphic-fill)] dark:fill-[color:var(--graphic-fill-dark)]'
					: ''}"
				in:grow|global={{ delay: stagger(i, bars.length) }}
			/>
		{/each}
	</g>
{/if}

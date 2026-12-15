<!-- $lib/components/charts/primitives/marks/BarY.svelte -->
<script lang="ts">
	import { graphicVars } from '$lib/utils/themedColor';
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
	/** Corner radius of the bar's top (or bottom, for negative values) */
	export let radius: number = 0;

	$: isBandScale = xScale && 'bandwidth' in xScale;

	$: bandwidth = isBandScale
		? xScale.bandwidth()
		: xScale && data.length > 1
			? Math.max(1, Math.abs((xScale(data[1]?.[x]) ?? 0) - (xScale(data[0]?.[x]) ?? 0)) - 2)
			: 20;

	$: zeroY = yScale?.(0) ?? 0;

	function barPath(x0: number, y0: number, w: number, h: number, positive: boolean, r: number) {
		r = Math.min(r, w / 2, h);
		if (positive) {
			return `M${x0},${y0 + h}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + w - r}Q${x0 + w},${y0} ${x0 + w},${y0 + r}V${y0 + h}Z`;
		}
		return `M${x0},${y0}V${y0 + h - r}Q${x0},${y0 + h} ${x0 + r},${y0 + h}H${x0 + w - r}Q${x0 + w},${y0 + h} ${x0 + w},${y0 + h - r}V${y0}Z`;
	}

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
					return { key: d[x], positive, path: barPath(barX, top, bandwidth, height, positive, radius) };
				})
			: [];

	$: outlineVars = graphicVars(color, opacity);
</script>

{#if xScale && yScale && data.length > 0}
	<!-- Without an explicit stroke, light/dark fills get a 1 px outline in their hue (WCAG 1.4.11) -->
	<g class="mark-bar-y">
		{#each bars as b, i (b.key)}
			{@const isHovered = hover.x === b.key}
			{@const dimmed = hoverDim && hover.x !== null && !isHovered}

			<path
				d={b.path}
				fill={color}
				opacity={isHovered && hoverOpacity !== null ? hoverOpacity : dimmed ? opacity * 0.4 : opacity}
				{stroke}
				stroke-width={stroke ? strokeWidth : 1}
				stroke-dasharray={strokeDasharray}
				style={stroke ? undefined : outlineVars}
				class="transition-opacity duration-100 [transform-box:fill-box] {b.positive ? 'origin-bottom' : 'origin-top'} {stroke
					? ''
					: 'stroke-[color:var(--graphic-outline)] dark:stroke-[color:var(--graphic-outline-dark)]'}"
				in:grow|global={{ delay: stagger(i, bars.length) }}
			/>
		{/each}
	</g>
{/if}

<!--
	Years (or winters) with a data gap keep their place on a band x axis: they are drawn as 0 and
	marked once per run of consecutive gap years with a hatched strip along the axis.
	Use inside a <Chart> slot; <GapMarkers swatch /> renders the matching legend swatch.
-->
<script lang="ts">
	export let xScale: any = null;
	export let innerHeight = 0;
	export let runs: Array<{ start: number; end: number }> = [];
	/** Legend swatch (12 × 12 px, own svg) instead of the axis markers */
	export let swatch = false;

	const COLOR = '#6B7280'; // gray-500, readable in light and dark mode
	const id = `weather-gap-${Math.random().toString(36).slice(2, 8)}`;

	const x0 = (year: number): number => xScale?.(year) ?? 0;
	const x1 = (year: number): number => x0(year) + (xScale?.bandwidth?.() ?? 0);
</script>

{#if swatch}
	<svg width="12" height="12" aria-hidden="true">
		<defs>
			<pattern {id} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
				<line x1="0" y1="0" x2="0" y2="4" stroke={COLOR} stroke-width="1.5" />
			</pattern>
		</defs>
		<rect x="0.5" y="0.5" width="11" height="11" fill={`url(#${id})`} stroke={COLOR} stroke-width="0.75" />
	</svg>
{:else}
	<defs>
		<pattern {id} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
			<line x1="0" y1="0" x2="0" y2="4" stroke={COLOR} stroke-width="1.5" />
		</pattern>
	</defs>
	{#each runs as run (run.start)}
		<rect
			x={x0(run.start)}
			y={innerHeight - 7}
			width={Math.max(3, x1(run.end) - x0(run.start))}
			height="7"
			fill={`url(#${id})`}
			stroke={COLOR}
			stroke-width="0.75"
			class="pointer-events-none"
			aria-hidden="true"
		/>
	{/each}
{/if}

<!--
	Beispielgrafik für den Styleguide: zeigt die Chart-Primitives mit Beispieldaten
	(keine echten Werte). Zwei Reihen, unterschieden durch Farbe UND Strichart.
-->
<script lang="ts">
	import { Chart, AxisX, AxisY, Line, Area, RuleY, Tooltip, Legend } from '$lib/components/charts/primitives';
	import { formatNumber } from '$lib/utils/formatters';

	export let target = true;

	let width = 0;

	// Beispieldaten: geglätteter Rückgang mit leichtem Rauschen, plus linearer Zielpfad
	const data = Array.from({ length: 35 }, (_, i) => {
		const year = 1990 + i;
		const ist = 1250 - i * 16 + Math.sin(i * 1.7) * 28;
		const ziel = 1250 - i * 22;
		return { year, ist: Math.round(ist), ziel: Math.round(ziel) };
	});

	const legend = [
		{ key: 'ist', label: 'Ist-Werte', color: '#BD3737' },
		{ key: 'ziel', label: 'Zielpfad', color: '#71717B', dashed: true }
	];

	$: margin = width < 500 ? { top: 15, right: 10, bottom: 35, left: 45 } : { top: 15, right: 20, bottom: 35, left: 55 };
</script>

<div bind:clientWidth={width}>
	<div class="mb-3"><Legend items={target ? legend : legend.slice(0, 1)} /></div>
	<Chart {data} x="year" y={['ist', 'ziel']} height={260} yMin={0} {margin}>
		<svelte:fragment slot="default" let:xScale let:yScale let:xDomain let:innerWidth let:innerHeight let:hover>
			<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
			<Area {data} x="year" y="ist" {xScale} {yScale} color="#BD3737" opacity={0.12} />
			{#if target}<Line {data} x="year" y="ziel" {xScale} {yScale} stroke="#71717B" strokeDasharray="5 4" {hover} />{/if}
			<Line {data} x="year" y="ist" {xScale} {yScale} stroke="#BD3737" strokeWidth={2.5} {hover} />
			<RuleY y={0} {yScale} {innerWidth} />
			<AxisX {xScale} {xDomain} {innerWidth} {innerHeight} format={(v) => String(v)} tickCount={6} />
			<AxisY mode="labels" {yScale} {innerWidth} {innerHeight} format={(v) => formatNumber(v)} unit="Mt" />
		</svelte:fragment>
		<svelte:fragment slot="tooltip" let:hover>
			{#if hover.x !== null}
				{@const p = data.find((d) => d.year === hover.x)}
				<Tooltip
					visible={!!p}
					x={hover.clientX}
					y={hover.clientY}
					title={String(hover.x)}
					items={p
						? [
								{ label: 'Ist-Werte', value: `${formatNumber(p.ist)} Mt`, color: '#BD3737' },
								...(target ? [{ label: 'Zielpfad', value: `${formatNumber(p.ziel)} Mt`, color: '#71717B' }] : [])
							]
						: []}
				/>
			{/if}
		</svelte:fragment>
	</Chart>
</div>

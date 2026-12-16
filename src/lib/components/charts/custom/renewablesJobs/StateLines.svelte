<!-- Jobs per technology in one state over time (logic as carsHistoricLineChart: end labels pushed
	apart, hovering a label dims the other lines), with a switchable legend above. -->
<script lang="ts">
	import { Chart, AxisX, AxisY, Line, Tooltip } from '$lib/components/charts/primitives';
	import TechLegend from './TechLegend.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import { TECH_CONFIG, change, fmtChange, fmtJobs, type StateSeries, type Tech } from './config';

	export let series: StateSeries;
	export let years: number[];
	/** base year of the change shown in the end labels */
	export let from: number;

	let hidden = new Set<Tech>();
	let hoveredSeries: Tech | null = null;
	$: visible = TECH_CONFIG.filter((t) => !hidden.has(t.key));

	$: chartData = years.map((year): Record<string, any> => {
		const v = series.years.get(year);
		return { year, ...Object.fromEntries(TECH_CONFIG.map((t) => [t.key, v?.[t.key] ?? null])) };
	});
	$: lastYear = years.at(-1)!;
	$: yMax = Math.max(1, ...chartData.flatMap((d) => visible.map((t) => (d as any)[t.key] ?? 0))) * 1.05;

	let width = 0;
	$: isMobile = width > 0 && width < 500;
	$: margin = { top: 15, right: isMobile ? 125 : 165, bottom: 35, left: isMobile ? 45 : 55 };

	$: labelData = visible.map((t) => {
		const y = series.years.get(lastYear)?.[t.key] ?? 0;
		const c = from !== lastYear ? change(series, from, lastYear, t.key) : null;
		return { key: t.key, label: t.label, x: lastYear, y, change: c, color: t.color, colorDark: t.colorDark };
	});

	/** Spread the end labels evenly: overlapping labels form a cluster that is centred on the mean of
	 * its line ends (instead of only pushing downwards), clamped to the plot area */
	function resolveOverlaps(labels: typeof labelData, yScale: any, minSpacing: number, top: number, bottom: number) {
		const items = labels.map((l) => ({ ...l, target: yScale(l.y) as number, adjustedY: 0 })).sort((a, b) => a.target - b.target);
		type Cluster = { items: typeof items; start: number };
		const place = (c: Cluster) => {
			const mean = c.items.reduce((s, it) => s + it.target, 0) / c.items.length;
			const span = (c.items.length - 1) * minSpacing;
			c.start = Math.max(top, Math.min(bottom - span, mean - span / 2));
		};
		const clusters: Cluster[] = items.map((it) => ({ items: [it], start: it.target }));
		clusters.forEach(place);
		for (let i = 1; i < clusters.length; ) {
			const a = clusters[i - 1];
			const b = clusters[i];
			if (a.start + a.items.length * minSpacing > b.start) {
				a.items.push(...b.items);
				clusters.splice(i, 1);
				place(a);
				i = Math.max(1, i - 1);
			} else i++;
		}
		for (const c of clusters) c.items.forEach((it, k) => (it.adjustedY = c.start + k * minSpacing));
		return items;
	}
	const compactNumber = (v: number) =>
		v >= 1000 ? `${formatNumber(v / 1000, v % 1000 ? 1 : 0)} Tsd.` : fmtJobs(v);
</script>

<div class="mb-3">
	<TechLegend bind:hidden />
</div>

<div bind:clientWidth={width}>
	{#if !visible.length}
		<div class="h-[300px] flex items-center justify-center text-gray-500 dark:text-gray-400">Keine Technologie ausgewählt</div>
	{:else}
		<Chart data={chartData} x="year" y={visible.map((t) => t.key)} height={320} yMin={0} {yMax} {margin}>
			<svelte:fragment slot="default" let:xScale let:yScale let:innerWidth let:innerHeight let:hover>
				<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
				<AxisX
					{xScale}
					xDomain={[years[0], lastYear]}
					{innerWidth}
					{innerHeight}
					format={(v) => String(v)}
					tickCount={isMobile ? 4 : 6}
					forceTicks={[years[0], lastYear]}
				/>

				{#each visible as t (t.key)}
					{@const dimmed = hoveredSeries !== null && hoveredSeries !== t.key}
					<g
						class="transition-opacity duration-200 text-[var(--c)] dark:text-[var(--cd)]"
						style="--c: {t.color}; --cd: {t.colorDark}"
						opacity={dimmed ? 0.25 : 1}
					>
						<Line
							data={chartData.filter((d) => d[t.key] != null)}
							x="year"
							y={t.key}
							{xScale}
							{yScale}
							stroke="currentColor"
							strokeWidth={hoveredSeries === t.key ? 3 : 2}
							curve="monotone"
							dotRadius={1.5}
							{hover}
						/>
					</g>
				{/each}

				<AxisY mode="labels" {yScale} {innerWidth} {innerHeight} format={compactNumber} />

				{#each resolveOverlaps(labelData, yScale, from !== lastYear ? (isMobile ? 29 : 34) : isMobile ? 14 : 18, 8, innerHeight - 6) as label, i (label.key)}
					{@const lx = (xScale as any)(label.x) as number}
					{@const oy = (yScale as any)(label.y) as number}
					{@const nameY = label.change != null ? label.adjustedY - (isMobile ? 6 : 7) : label.adjustedY}
					{@const dimmed = hoveredSeries !== null && hoveredSeries !== label.key}
					<g
						class="text-[var(--c)] dark:text-[var(--cd)] transition-opacity duration-200"
						style="--c: {label.color}; --cd: {label.colorDark}"
						opacity={dimmed ? 0.3 : 1}
					>
						<!-- leader from the line end to the name whenever the label had to move -->
						{#if Math.abs(nameY - oy) > 3}
							<path
								d="M{lx + 3},{oy} C{lx + 6},{oy} {lx + 3},{nameY} {lx + 7},{nameY}"
								fill="none"
								stroke="currentColor"
								stroke-width="1.25"
								stroke-opacity="0.8"
							/>
						{/if}
						<circle cx={lx} cy={oy} r={hoveredSeries === label.key ? 4 : 3} fill="currentColor" />
						<text
							x={lx + 9}
							y={nameY}
							font-size={isMobile ? 11 : 13}
							dominant-baseline="middle"
							class="cursor-pointer select-none [fill:oklch(from_var(--c)_min(l,0.5)_c_h)] dark:[fill:oklch(from_var(--cd)_max(l,0.74)_c_h)]"
							role="button"
							tabindex="0"
							on:mouseenter={() => (hoveredSeries = label.key)}
							on:mouseleave={() => (hoveredSeries = null)}
							on:focus={() => (hoveredSeries = label.key)}
							on:blur={() => (hoveredSeries = null)}
						>
							{label.label}{#if label.change == null}{' '}<tspan font-weight="600">{fmtJobs(label.y)}</tspan>{:else}<tspan
									x={lx + 9}
									dy="1.2em"
									font-size={isMobile ? 10 : 12}
									class="fill-gray-900 dark:fill-white"
									><tspan font-weight="700">{fmtJobs(label.y)}</tspan>{' '}<tspan
										font-weight="600"
										class="fill-gray-600 dark:fill-gray-300">{fmtChange(label.change)}</tspan
									>{#if i === 0}<tspan fill-opacity="0.7">{' '}ggü. {from}</tspan>{/if}</tspan
								>{/if}
						</text>
					</g>
				{/each}
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover>
				{#if hover.x !== null}
					{@const point = chartData.find((d) => d.year === hover.x)}
					{#if point}
						<Tooltip
							visible={true}
							x={hover.clientX}
							y={hover.clientY}
							title="{series.name} {hover.x}"
							items={[
								...visible
									.filter((t) => point[t.key] != null)
									.sort((a, b) => (point[b.key] ?? 0) - (point[a.key] ?? 0))
									.map((t) => ({ label: t.label, value: fmtJobs(point[t.key]), color: t.color })),
								...(visible.length === TECH_CONFIG.length
									? [{ label: 'Gesamt', value: fmtJobs(series.years.get(hover.x)?.total ?? 0) }]
									: [])
							]}
						/>
					{/if}
				{/if}
			</svelte:fragment>
		</Chart>
	{/if}
</div>

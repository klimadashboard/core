<script lang="ts">
	// Line view of the emissions chart: one line per sector (or sub-sector) on a true time axis, so
	// years without data show as a longer distance. Lines are named at their right end (icon for a
	// sector, text for a sub-sector), not by colour alone.
	import { Chart, AxisX, AxisY, Tooltip } from '$lib/components/charts/primitives';
	import { formatNumber } from '$lib/utils/formatters';
	import { graphicColor } from '$lib/utils/themedColor';

	type LinePoint = { year: number; value: number; text: string; dashed: boolean };
	type LineSeries = {
		key: string;
		label: string;
		/** line colour; `fill` is the colour of the points */
		color: string;
		fill: string;
		/** icon at the end of the line; without one the label is written out */
		icon?: any;
		points: LinePoint[];
	};

	export let series: LineSeries[] = [];
	export let years: number[] = [];
	export let yMax = 1;
	export let isPercent = false;
	export let isMobile = false;
	export let estimateYears: Set<number> = new Set();
	export let covidBands: Array<{ first: string; last: string }> = [];
	/** Extends the time axis to this year and marks it with label and source (one entry per line of
	 * text) above the plot; no projection is drawn */
	export let target: { year: number; label: string; source: string[] } | null = null;
	/** Tooltip content per year */
	export let tooltips: Map<number, { title: string; items: any[] }> = new Map();
	/** Called with the key of the clicked line */
	export let onSelect: ((key: string) => void) | null = null;

	const LABEL_CHARS = { mobile: 14, desktop: 24 };
	$: withIcons = series.every((s) => s.icon);
	$: inset = isMobile ? 20 : 32;
	// With a target year the line labels fit into the free space before it
	$: showTarget = target !== null && target.year > years[years.length - 1];
	const LINE_HEIGHT = 14;
	/** "Covid-19" at 12px plus padding */
	const COVID_LABEL_WIDTH = 58;
	$: sourceHeight = showTarget && target ? target.source.length * LINE_HEIGHT : 0;
	// The target text is left-aligned and ends 8px before the target line, which reaches up beside
	// it (≈5.5px per character at 12px)
	$: targetTextWidth = target ? Math.max(target.label.length, ...target.source.map((l) => l.length)) * 5.5 + 8 : 0;
	$: marginRight = showTarget ? 8 : (withIcons ? 40 : isMobile ? 100 : 160) - inset;
	/** Year labels that fit: target and newest year first, then the first year, then the others */
	$: tickYears = (xs: any) => {
		const last = years[years.length - 1];
		const wanted = [...(showTarget && target ? [target.year] : []), last, years[0], ...years.slice(1, -1).reverse()];
		const kept: number[] = [];
		for (const y of wanted)
			if (!kept.includes(y) && kept.every((k) => Math.abs(xs(k) - xs(y)) >= 36)) kept.push(y);
		return kept;
	};
	$: shorten = (label: string) => {
		const n = isMobile ? LABEL_CHARS.mobile : LABEL_CHARS.desktop;
		return label.length <= n ? label : `${label.slice(0, n - 1)}…`;
	};

	$: data = years.map((year) => ({
		year,
		top: Math.max(0, ...series.map((s) => s.points.find((p) => p.year === year)?.value ?? 0))
	}));

	/** Sections between neighbouring years with data; a year without a value interrupts the line */
	$: sections = (s: LineSeries) =>
		s.points.slice(1).flatMap((to, i) => {
			const from = s.points[i];
			return years.indexOf(to.year) - years.indexOf(from.year) === 1
				? [{ from, to, dashed: from.dashed || to.dashed }]
				: [];
		});

	/** Label positions at the right end, moved apart where lines end close together */
	function endLabels(list: LineSeries[], ys: any, innerHeight: number, gap: number) {
		const labels = list
			.filter((s) => s.points.length)
			.map((s) => {
				const last = s.points[s.points.length - 1];
				return { s, last, y: ys(last.value), ly: ys(last.value) };
			})
			.sort((a, b) => a.y - b.y);
		for (let i = 1; i < labels.length; i++) labels[i].ly = Math.max(labels[i].ly, labels[i - 1].ly + gap);
		let limit = innerHeight;
		for (let i = labels.length - 1; i >= 0; i--) {
			labels[i].ly = Math.min(labels[i].ly, limit);
			limit = labels[i].ly - gap;
		}
		return labels;
	}

	/** The line closest to the click in the hovered year */
	function handleClick({ x, yValue }: { x: any; yValue: number }) {
		let best: { key: string; dist: number } | null = null;
		for (const s of series) {
			const p = s.points.find((q) => q.year === x);
			if (!p) continue;
			const dist = Math.abs(p.value - yValue);
			if (!best || dist < best.dist) best = { key: s.key, dist };
		}
		if (best) onSelect?.(best.key);
	}
</script>

<Chart
	onPointClick={onSelect ? handleClick : null}
	{data}
	x="year"
	y="top"
	xInset={inset}
	xMax={showTarget ? target?.year : null}
	height={300 + sourceHeight}
	yMin={0}
	{yMax}
	margin={{
		top: (covidBands.length || showTarget ? 30 : 15) + sourceHeight,
		right: marginRight,
		bottom: estimateYears.size ? 50 : 35,
		left: isMobile ? 50 : 65
	}}
>
	<svelte:fragment
		slot="default"
		let:xScale
		let:yScale
		let:xDomain
		let:innerWidth
		let:innerHeight
		let:hover
	>
		{#each covidBands as band (band.first)}
			{@const perYear = xScale(years[0] + 1) - xScale(years[0])}
			<!-- Wide enough for the label, but never as far as the next year's points -->
			{@const pad = Math.min(Math.max(perYear * 0.45, Math.min(COVID_LABEL_WIDTH / 2, perYear * 0.7)), inset - 2)}
			{@const x0 = xScale(Number(band.first)) - pad}
			{@const x1 = xScale(Number(band.last)) + pad}
			<!-- Years too close together (mobile): only the head with the label is wider -->
			{@const head = x1 - x0 < COVID_LABEL_WIDTH - 1}
			{#if head}
				<rect
					x={(x0 + x1 - COVID_LABEL_WIDTH) / 2}
					y={-26}
					width={COVID_LABEL_WIDTH}
					height={19}
					rx="6"
					class="fill-blue-600/10 dark:fill-blue-600/25"
				/>
			{/if}
			<rect
				x={x0}
				y={head ? -7 : -26}
				width={x1 - x0}
				height={innerHeight + (head ? 7 : 26)}
				rx={head ? 0 : 6}
				class="fill-blue-600/10 dark:fill-blue-600/25"
			/>
			<text
				x={(x0 + x1) / 2}
				y={-13}
				text-anchor="middle"
				class="text-xs fill-gray-700 dark:fill-gray-200">Covid-19</text
			>
		{/each}
		<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
		{#if showTarget && target}
			<line
				x1={xScale(target.year)}
				x2={xScale(target.year)}
				y1={-20 - sourceHeight}
				y2={innerHeight}
				stroke-width="1.5"
				stroke-dasharray="2 4"
				class="stroke-gray-600 dark:stroke-gray-300"
			/>
			<text
				x={xScale(target.year) - targetTextWidth}
				y={-10 - sourceHeight}
				class="text-xs font-semibold fill-current">{target.label}</text
			>
			{#each target.source as line, i}
				<text
					x={xScale(target.year) - targetTextWidth}
					y={-10 - sourceHeight + (i + 1) * LINE_HEIGHT}
					class="t-meta fill-current">{line}</text
				>
			{/each}
		{/if}
		{#if hover.x !== null}
			<line
				x1={xScale(hover.x)}
				x2={xScale(hover.x)}
				y1={0}
				y2={innerHeight}
				class="stroke-gray-400 dark:stroke-gray-500"
			/>
		{/if}
		{#each series as s (s.key)}
			<g style="--line-dark: {graphicColor(s.color, 'dark') ?? s.color}">
				{#each sections(s) as part (part.to.year)}
					<line
						x1={xScale(part.from.year)}
						y1={yScale(part.from.value)}
						x2={xScale(part.to.year)}
						y2={yScale(part.to.value)}
						stroke={s.color}
						stroke-width="2.5"
						stroke-linecap={part.dashed ? 'butt' : 'round'}
						stroke-dasharray={part.dashed ? '5 4' : undefined}
						class="dark:stroke-[color:var(--line-dark)]"
					/>
				{/each}
				{#each s.points as p (p.year)}
					<circle
						cx={xScale(p.year)}
						cy={yScale(p.value)}
						r={hover.x === p.year ? 6 : 4.5}
						fill={s.fill}
						stroke={s.color}
						stroke-width="2"
						class="dark:stroke-[color:var(--line-dark)]"
					>
						<title>{s.label} {p.year}: {p.text}</title>
					</circle>
				{/each}
			</g>
		{/each}
		{#each endLabels(series, yScale, innerHeight, withIcons ? 21 : 15) as l (l.s.key)}
			{@const x = xScale(l.last.year)}
			{@const end = xScale(years[years.length - 1])}
			<!-- Star: refers to the note on the dashed line below the chart -->
			{@const starred = l.s.points.some((p) => p.dashed)}
			<g style="pointer-events: none; --line-dark: {graphicColor(l.s.color, 'dark') ?? l.s.color}" aria-hidden="true">
				{#if Math.abs(l.ly - l.y) > 3 || l.last.year !== years[years.length - 1]}
					<line
						x1={x + 7}
						y1={l.y}
						x2={end + 14}
						y2={l.ly}
						stroke={l.s.color}
						class="dark:stroke-[color:var(--line-dark)]"
					/>
				{/if}
				{#if l.s.icon}
					<circle cx={end + 24} cy={l.ly} r="10" fill={l.s.color} />
					<svelte:component this={l.s.icon} x={end + 18} y={l.ly - 6} size={12} color="white" />
					{#if starred}
						<text x={end + 36} y={l.ly + 2} font-size="16" font-weight="600" class="fill-current">*</text>
					{/if}
				{:else}
					<text x={end + 17} y={l.ly} dy="0.35em" font-size="11" class="fill-current">{shorten(l.s.label)}{starred ? ' *' : ''}</text>
				{/if}
			</g>
		{/each}
		<AxisY
			mode="labels"
			{yScale}
			{innerWidth}
			{innerHeight}
			format={(v) => (isPercent ? `${formatNumber(v, 0)} %` : formatNumber(v, 0))}
			unit={isPercent ? '' : 't CO₂e'}
			unitBelow={covidBands.length > 0}
		/>
		<AxisX {xScale} {xDomain} {innerWidth} {innerHeight} format={String} forceTicks={tickYears(xScale)} integerTicks />
		{#each years.filter((y) => estimateYears.has(y)) as y (y)}
			<text
				x={xScale(y)}
				y={innerHeight + 33}
				text-anchor="middle"
				class="text-xs italic fill-gray-500 dark:fill-gray-400">vorläufig</text
			>
		{/each}
	</svelte:fragment>

	<svelte:fragment slot="tooltip" let:hover>
		{@const tip = hover.x !== null ? tooltips.get(hover.x) : undefined}
		{#if tip}
			<Tooltip visible x={hover.clientX} y={hover.clientY} title={tip.title} items={tip.items} />
		{/if}
	</svelte:fragment>
</Chart>

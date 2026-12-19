<!--
	When the records were measured: one dot per year for that year's most extreme value (grey),
	the ten record days on top as numbered circles (their overall rank). Years run along the top
	so the eye reads "when" first. Every circle sits at its exact value, so records of one year
	may overlap (higher ranks on top); the circle under the cursor comes to the front and gets
	its own tooltip. The record itself gets a label set off in the free space beyond all marks,
	with a curved arrow (like emissionsRegion's target labels).
	Built to read on its own as a screenshot.
-->
<script lang="ts">
	import { Chart, AxisY, Tooltip } from '$lib/components/charts/primitives';
	import { formatNumber } from '$lib/utils/formatters';
	import type { YearExtreme } from '$lib/weather/analysis';
	import type { RecordDay } from './types';

	export let years: YearExtreme[] = [];
	export let records: RecordDay[] = [];
	export let color: string;
	export let order: 'asc' | 'desc';
	/** After "die zehn …", e.g. "heißesten Tage" */
	export let plural: string;
	/** "Heißester Tag des Jahres" etc. */
	export let yearLabel: string;

	const GREY = '#8C939E';
	let width = 0;
	let wrapper: HTMLDivElement;

	const fmtTemp = (v: number) => `${formatNumber(v, 1)} °C`;
	const fmtShort = (d: string) => `${+d.slice(8, 10)}.${+d.slice(5, 7)}.`;
	const fmtFull = (d: string) => `${fmtShort(d)}${d.slice(0, 4)}`;

	$: narrow = width < 500;
	$: recordsByYear = records.reduce((m, r) => m.set(r.year, [...(m.get(r.year) ?? []), r]), new Map<number, RecordDay[]>());
	$: measured = years.filter((y) => y.value != null);
	$: others = measured.filter((y) => !recordsByYear.has(y.year));
	$: values = measured.map((y) => y.value!);
	$: lo = Math.min(...values);
	$: hi = Math.max(...values);
	$: height = narrow ? 280 : 340;
	$: margin = { top: 28, right: narrow ? 10 : 16, bottom: 10, left: narrow ? 34 : 44 };
	$: dotR = narrow ? 6.5 : 8;
	$: otherR = narrow ? 2.5 : 3.5;
	// Free space on the side the records point to, for the record label and its arrow (px → °C)
	$: needPx = dotR + 44;
	$: innerH = height - margin.top - margin.bottom;
	$: span = Math.max(1, hi - lo);
	$: room = (needPx * span) / Math.max(40, innerH - needPx);
	$: yMin = Math.floor(lo - (order === 'asc' ? room : 0.5));
	$: yMax = Math.ceil(hi + (order === 'desc' ? room : 0.5));
	// Every year stays on the band axis; years without data are drawn as nothing
	$: data = years.map((y) => ({ ...y, plot: y.value ?? yMin }));
	$: top = records[0];

	$: lastYear = years[years.length - 1]?.year ?? 0;
	// Decades, every second one on long series on phones; the last year always labelled
	$: step = narrow && years.length > 60 ? 20 : 10;
	$: yearTicks = [...years.map((y) => y.year).filter((y) => y % step === 0 && lastYear - y >= (narrow ? 6 : 4)), lastYear];

	// Slot scales are typed as a union (linear | band); here x is always a band scale
	const bandX = (xScale: any, year: number): number => xScale(year) ?? 0;
	const cx = (xScale: any, year: number) => bandX(xScale, year) + xScale.bandwidth() / 2;
	const yAt = (yScale: any, v: number): number => yScale(v);

	type Placed = RecordDay & { x: number; y: number };

	/** Pixel positions of the record circles, at their exact values */
	const place = (xScale: any, yScale: any): Placed[] => records.map((r) => ({ ...r, x: cx(xScale, r.year), y: yAt(yScale, r.value) }));

	/** The record circle under the cursor (nearest centre within its radius), or null */
	function pick(hover: { x: unknown; clientX: number; clientY: number }, placed: Placed[]): Placed | null {
		const el = wrapper?.querySelector('.chart-container');
		if (hover.x == null || !el) return null;
		const rect = el.getBoundingClientRect();
		const mx = hover.clientX - rect.left - margin.left;
		const my = hover.clientY - rect.top - margin.top;
		let best: Placed | null = null;
		let bestD = dotR + 2;
		for (const p of placed) {
			const d = Math.hypot(p.x - mx, p.y - my);
			// Ties (identical positions) go to the better rank, which is drawn on top
			if (d < bestD || (best && d === bestD && p.rank < best.rank)) [best, bestD] = [p, d];
		}
		return best;
	}

	/** Label for the record: in the free band beyond all marks, beside the record's column */
	function recordLabel(placed: Placed[], innerWidth: number, innerHeight: number) {
		const p = placed.find((d) => d.rank === 1);
		if (!p) return null;
		const ys = placed.map((d) => d.y);
		const left = p.x > innerWidth * 0.55;
		const textX = left ? p.x - 28 : p.x + 28;
		// desc: above everything, arrow pointing down; asc: below everything, arrow pointing up
		const baseline = order === 'desc' ? Math.max(14, Math.min(...ys) - dotR - 30) : Math.min(innerHeight - 6, Math.max(...ys) + dotR + 38);
		// Arrow ends at the record's circle, on the side facing the label
		const edge = order === 'desc' ? p.y - dotR - 3 : p.y + dotR + 3;
		const sx = left ? textX + 4 : textX - 4;
		const sy = baseline - 4;
		const leader = `M ${sx},${sy} Q ${p.x},${sy} ${p.x},${edge}`;
		const dir = order === 'desc' ? -1 : 1;
		const arrowhead = `M ${p.x - 3.5},${edge + dir * 5} L ${p.x},${edge} L ${p.x + 3.5},${edge + dir * 5}`;
		const count = recordsByYear.get(p.year)?.length ?? 1;
		return { textX, baseline, anchor: left ? 'end' : 'start', leader, arrowhead, count };
	}

	function tooltipItems(y: YearExtreme, active: Placed | null) {
		if (active) return [{ label: `#${active.rank} (${fmtFull(active.date)})`, value: fmtTemp(active.value), color }];
		if (y.value == null) return [{ label: yearLabel, value: 'keine Messwerte' }];
		const list = recordsByYear.get(y.year);
		if (list) return list.map((r) => ({ label: `#${r.rank} (${fmtShort(r.date)})`, value: fmtTemp(r.value), color }));
		return [{ label: `${yearLabel} (${fmtShort(y.date!)})`, value: fmtTemp(y.value), color: GREY }];
	}
	const tooltipNote = (y: YearExtreme) =>
		y.current ? 'Das Jahr läuft noch.' : y.incomplete ? 'Lückenhafte Messungen in diesem Jahr.' : '';
</script>

<div bind:clientWidth={width} bind:this={wrapper}>
	<div class="flex flex-wrap items-center gap-x-5 gap-y-1 mb-2 t-small">
		<span class="inline-flex items-center gap-1.5">
			<svg width="18" height="18" aria-hidden="true">
				<circle cx="9" cy="9" r="8.5" fill={color} />
				<text x="9" y="9" text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="700" fill="white">#</text>
			</svg>
			die zehn {plural}, mit Rang
		</span>
		<span class="inline-flex items-center gap-1.5">
			<svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="3.5" fill={GREY} class="dark:fill-gray-500" /></svg>
			{yearLabel}
		</span>
	</div>

	{#if width}
		<Chart {data} x="year" y="plot" xType="band" padding={0.1} {height} {yMin} {yMax} nice={false} {margin}>
			<svelte:fragment let:xScale let:yScale let:innerWidth let:innerHeight let:hover>
				{@const placed = place(xScale, yScale)}
				{@const label = recordLabel(placed, innerWidth, innerHeight)}
				{@const active = pick(hover, placed)}

				<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} tickCount={narrow ? 4 : 5} />

				<!-- Years along the top -->
				<line x1={0} x2={innerWidth} y1={0} y2={0} class="stroke-gray-300 dark:stroke-gray-600" />
				{#each yearTicks as year}
					<line x1={cx(xScale, year)} x2={cx(xScale, year)} y1={-4} y2={0} class="stroke-gray-400 dark:stroke-gray-500" />
					<text
						x={cx(xScale, year)}
						y={-9}
						text-anchor="middle"
						class="t-meta tabular-nums {year === lastYear ? 'font-semibold fill-gray-900 dark:fill-white' : 'fill-gray-600 dark:fill-gray-300'}"
					>
						{year}
					</text>
				{/each}

				<!-- Hover guide -->
				{#if hover.x != null}
					<line x1={cx(xScale, Number(hover.x))} x2={cx(xScale, Number(hover.x))} y1={0} y2={innerHeight} class="stroke-gray-300 dark:stroke-gray-600" />
				{/if}

				<!-- The other years' extremes -->
				{#each others as y (y.year)}
					<circle
						cx={cx(xScale, y.year)}
						cy={yAt(yScale, y.value ?? 0)}
						r={otherR}
						fill={y.incomplete ? 'none' : GREY}
						stroke={y.incomplete ? GREY : 'none'}
						class={y.incomplete ? 'dark:stroke-gray-500' : 'dark:fill-gray-500'}
						stroke-width="1.25"
					/>
				{/each}

				<!-- Record label with a curved arrow, drawn beneath the circles -->
				{#if label}
					<g class="pointer-events-none">
						<path d={label.leader} fill="none" stroke-width="4" stroke-linecap="round" class="stroke-white dark:stroke-gray-900" />
						<path d={label.leader} fill="none" stroke-width="1" class="stroke-gray-700 dark:stroke-gray-300" />
						<path d={label.arrowhead} fill="none" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" class="stroke-gray-700 dark:stroke-gray-300" />
						<text
							x={label.textX}
							y={label.baseline}
							text-anchor={label.anchor}
							paint-order="stroke"
							stroke-width="4"
							stroke-linejoin="round"
							class="t-small tabular-nums fill-gray-900 stroke-white dark:fill-white dark:stroke-gray-900"
						>
							<tspan font-weight="600">Rekord: {fmtTemp(top.value)}</tspan>
							<tspan> am {fmtFull(top.date)}{label.count > 1 && !narrow ? ` · ${label.count}× in ${top.year}` : ''}</tspan>
						</text>
					</g>
				{/if}

				<!-- The ten record days: numbered circles at their exact values, better ranks on top,
				     the one under the cursor in front of all -->
				{#each [...placed].sort((a, b) => (a === active ? 1 : b === active ? -1 : b.rank - a.rank)) as p (p.date)}
					<g class="pointer-events-none">
						<circle
							cx={p.x}
							cy={p.y}
							r={p === active ? dotR + 1.5 : dotR}
							fill={color}
							class="stroke-white dark:stroke-gray-900"
							stroke-width={p === active ? 2.5 : 1.5}
						/>
						<text
							x={p.x}
							y={p.y}
							text-anchor="middle"
							dominant-baseline="central"
							font-size={p.rank === 10 ? dotR * 1.05 : dotR * 1.3}
							font-weight="700"
							fill="white"
							class="tabular-nums"
						>
							{p.rank}
						</text>
					</g>
				{/each}

				<AxisY mode="labels" {yScale} {innerWidth} {innerHeight} tickCount={narrow ? 4 : 5} format={(v) => formatNumber(v)} unit="°C" />
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover let:xScale let:yScale>
				{#if hover.x !== null}
					{@const y = years.find((d) => d.year === hover.x)}
					{@const active = pick(hover, place(xScale, yScale))}
					{#if y}
						<Tooltip visible x={hover.clientX} y={hover.clientY} title={String(active?.year ?? y.year)} items={tooltipItems(y, active)} note={active ? '' : tooltipNote(y)} />
					{/if}
				{/if}
			</svelte:fragment>
		</Chart>
	{/if}
</div>

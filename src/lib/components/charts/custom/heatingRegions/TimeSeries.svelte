<!--
	Heating systems over time (Mikrozensus, Austria only): either all heating types of one state,
	or one heating type across all states.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Switch from '$lib/components/Switch.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import { Chart, AxisX, AxisY, Line, Tooltip, Legend } from '$lib/components/charts/primitives';
	import { Select } from '$lib/components/ui';
	import type { ChartData } from '$lib/components/charts/types';
	import { formatNumber } from '$lib/utils/formatters';
	import { textColorVars } from '$lib/utils/themedColor';
	import {
		categories,
		fetchHeatingHistoryAT,
		formatMikrozensusPeriod,
		type HeatingHistory,
		type RegionWithDistance
	} from './config';

	export let allRegions: RegionWithDistance[] = [];
	/** Region whose data the card shows (a state or Austria): preselected and highlighted */
	export let dataRegionId: string | null = null;
	/** Reports the table of the current selection */
	export let onTable: ((table: ChartData['table']) => void) | undefined = undefined;

	type Metric = 'change' | 'share' | 'count';
	type Compare = 'state' | 'type';
	type Series = {
		key: string;
		label: string;
		color: string;
		dash: string | null;
		regionId: string;
		category: string;
	};

	// Each colour reaches 3:1 on the light and the dark card; dashes so that no line differs by
	// colour alone
	const STATE_COLORS = [
		'#E0560B',
		'#0E8C9B',
		'#2F7FC1',
		'#8A63C7',
		'#C2569B',
		'#2E8B57',
		'#A9683F',
		'#8C7A1F',
		'#D0354B'
	];
	const AUSTRIA_COLOR = '#71717A';
	const DASHES: (string | null)[] = [null, '7 4', '2 4'];

	let history: HeatingHistory | null = null;
	let failed = false;
	let metric: Metric = 'share';
	let compare: Compare = 'state';
	let stateId = '';
	let category = 'gas';
	let hidden: Set<string> = new Set();
	let clientWidth = 0;

	onMount(async () => {
		try {
			history = await fetchHeatingHistoryAT();
		} catch (error) {
			console.error('Error fetching heating history:', error);
			failed = true;
		}
	});

	$: austria = allRegions.find((r) => r.country === 'AT' && r.layer === 'country');
	$: states = allRegions
		.filter((r) => r.country === 'AT' && r.layer === 'state')
		.sort((a, b) => a.name.localeCompare(b.name, 'de'));
	$: regionOptions = [...(austria ? [austria] : []), ...states].map((r) => ({
		value: r.id,
		label: r.name
	}));
	// Follow the region of the card
	$: stateId = dataRegionId ?? '';

	$: years = history
		? [...new Set([...history.values()].flatMap((c) => [...(c.get('total')?.keys() ?? [])]))].sort(
				(a, b) => a - b
			)
		: [];
	$: firstYear = years[0];
	$: lastYear = years.at(-1) ?? 0;

	$: types = categories.filter(
		(c) => history && [...history.values()].some((byCategory) => byCategory.has(c.key))
	);

	$: series = (
		compare === 'state'
			? types.map((c, i) => ({
					key: c.key,
					label: c.label,
					color: c.color,
					dash: DASHES[i % DASHES.length],
					regionId: stateId,
					category: c.key
				}))
			: [
					...states.map((r, i) => ({
						key: r.id,
						label: r.name,
						color: STATE_COLORS[i % STATE_COLORS.length],
						dash: DASHES[i % DASHES.length],
						regionId: r.id,
						category
					})),
					// The sum of all states would flatten their lines when showing absolute numbers
					...(austria && metric !== 'count'
						? [
								{
									key: austria.id,
									label: austria.name,
									color: AUSTRIA_COLOR,
									dash: '10 3 2 3',
									regionId: austria.id,
									category
								}
							]
						: [])
				]
	) as Series[];
	$: visible = series.filter((s) => !hidden.has(s.key));

	function valueOf(
		data: HeatingHistory | null,
		s: Series,
		year: number,
		metric: Metric,
		firstYear: number
	): number | null {
		const byCategory = data?.get(s.regionId);
		const value = byCategory?.get(s.category)?.get(year);
		if (value == null) return null;
		if (metric === 'count') return value;
		if (metric === 'share') {
			const total = byCategory?.get('total')?.get(year);
			return total ? (value / total) * 100 : null;
		}
		const base = byCategory?.get(s.category)?.get(firstYear);
		return base ? (value / base - 1) * 100 : null;
	}

	$: rows = years.map((year) => {
		const row: Record<string, number | null> = { year };
		for (const s of series) row[s.key] = valueOf(history, s, year, metric, firstYear);
		return row;
	});

	function formatValue(v: number | null | undefined, metric: Metric, decimals = 1): string {
		if (v == null) return '–';
		if (metric === 'count') return formatNumber(v);
		if (metric === 'share') return `${formatNumber(v, decimals)} %`;
		const rounded = Math.round(v);
		return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${formatNumber(Math.abs(rounded))} %`;
	}

	// A new function per metric, so the axis also redraws ticks whose value stays the same (0)
	const axisFormatFor = (metric: Metric) => (v: number) => formatValue(v, metric, 0);
	$: axisFormat = axisFormatFor(metric);

	const METRIC_LABEL: Record<Metric, string> = {
		change: 'Veränderung',
		share: 'Anteil',
		count: 'Anzahl'
	};

	$: description = {
		change: `Veränderung der Anzahl seit ${formatMikrozensusPeriod(String(firstYear))}`,
		share: 'Anteil an allen Heizungen',
		count: 'Anzahl der Heizungen'
	}[metric];
	$: subject =
		compare === 'state'
			? regionOptions.find((r) => r.value === stateId)?.label
			: types.find((c) => c.key === category)?.label;

	$: if (history && rows.length) {
		onTable?.({
			columns: [
				{ key: 'period', label: 'Erhebung', align: 'left' },
				...series.map((s) => ({
					key: s.key,
					label: metric === 'count' ? s.label : `${s.label} (${METRIC_LABEL[metric]} in %)`,
					align: 'right' as const,
					format: (v: number | null) =>
						v == null ? '–' : formatNumber(v, metric === 'count' ? 0 : 1)
				}))
			],
			rows: rows.map((r) => ({ ...r, period: formatMikrozensusPeriod(String(r.year)) })),
			filename: 'heating_systems_history'
		});
	}

	$: narrow = clientWidth > 0 && clientWidth < 640;
	$: margin = {
		top: 15,
		right: narrow ? 15 : 230,
		bottom: 35,
		left: metric === 'count' ? 62 : 50
	};

	const LABEL_HEIGHT = 15;
	/** Labels at the line ends, moved apart so they do not overlap and stay inside the chart */
	function endLabels(
		visible: Series[],
		rows: Record<string, number | null>[],
		yScale: ((v: number) => number) | null,
		innerHeight: number
	) {
		const last = rows.at(-1);
		if (!yScale || !last) return [];
		const labels = visible
			.filter((s) => last[s.key] != null)
			.map((s) => ({ ...s, value: last[s.key] as number, y: yScale(last[s.key] as number) }))
			.sort((a, b) => a.y - b.y);
		for (let i = 1; i < labels.length; i++) {
			labels[i].y = Math.max(labels[i].y, labels[i - 1].y + LABEL_HEIGHT);
		}
		let limit = innerHeight;
		for (let i = labels.length - 1; i >= 0; i--) {
			labels[i].y = Math.min(labels[i].y, limit);
			limit = labels[i].y - LABEL_HEIGHT;
		}
		return labels;
	}

	function setCompare(next: Compare) {
		compare = next;
		hidden = new Set();
	}
</script>

<ChartSettings>
	<Switch
		label="Ansicht"
		views={[
			{ key: 'change', label: METRIC_LABEL.change },
			{ key: 'share', label: METRIC_LABEL.share },
			{ key: 'count', label: METRIC_LABEL.count }
		]}
		activeView={metric}
		on:itemClick={(e) => (metric = e.detail)}
	/>
	<Switch
		label="Vergleich"
		views={[
			{ key: 'state', label: 'Bundesland' },
			{ key: 'type', label: 'Heizungsvergleich' }
		]}
		activeView={compare}
		on:itemClick={(e) => setCompare(e.detail)}
	/>
	{#if compare === 'state'}
		<Select label="Bundesland" hideLabel bind:value={stateId} options={regionOptions} />
	{:else}
		<Select
			label="Heizungsart"
			hideLabel
			bind:value={category}
			options={types.map((c) => ({ value: c.key, label: c.label }))}
		/>
	{/if}
</ChartSettings>

<div class="mt-4" bind:clientWidth>
	{#if failed}
		<div class="h-[380px] flex items-center justify-center t-small text-red-600 dark:text-red-400">
			Die Zeitreihe konnte nicht geladen werden.
		</div>
	{:else if !history}
		<div class="h-[380px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if !rows.length}
		<div class="h-[380px] flex items-center justify-center t-small">Keine Daten verfügbar</div>
	{:else}
		<h3 class="t-label mb-2">{subject}: {description}</h3>
		<Legend
			interactive
			bind:hidden
			items={series.map((s) => ({
				key: s.key,
				label: s.label,
				color: s.color,
				dashed: s.dash != null
			}))}
		/>

		<div class="mt-3">
			<Chart data={rows} x="year" y={visible.map((s) => s.key)} height={380} {margin}>
				<svelte:fragment
					slot="default"
					let:xScale
					let:yScale
					let:xDomain
					let:innerWidth
					let:innerHeight
					let:hover
				>
					<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
					<AxisX
						{xScale}
						{xDomain}
						{innerWidth}
						{innerHeight}
						format={String}
						tickCount={narrow ? 4 : 10}
						forceTicks={[lastYear]}
					/>

					{#each visible as s (s.key)}
						<Line
							data={rows}
							x="year"
							y={s.key}
							{xScale}
							{yScale}
							stroke={s.color}
							strokeWidth={compare === 'type' && s.regionId === dataRegionId ? 4 : 2}
							strokeDasharray={s.dash}
							{hover}
						/>
					{/each}

					{#if !narrow}
						{#each endLabels(visible, rows, yScale, innerHeight) as l (l.key)}
							<text
								x={innerWidth + 10}
								y={l.y}
								dy="0.32em"
								class="t-meta fill-[color:var(--text-color)] dark:fill-[color:var(--text-color-dark)]"
								style={textColorVars(l.color)}
							>
								{l.label}
								{formatValue(l.value, metric)}
							</text>
						{/each}
					{/if}

					<AxisY
						mode="labels"
						{yScale}
						{innerWidth}
						{innerHeight}
						format={axisFormat}
					/>
				</svelte:fragment>

				<svelte:fragment slot="tooltip" let:hover>
					{@const point = rows.find((r) => r.year === hover.x)}
					{#if point}
						<Tooltip
							visible
							x={hover.clientX}
							y={hover.clientY}
							title={formatMikrozensusPeriod(String(point.year))}
							items={visible
								.filter((s) => point[s.key] != null)
								.sort((a, b) => (point[b.key] ?? 0) - (point[a.key] ?? 0))
								.map((s) => ({
									label: s.label,
									value: formatValue(point[s.key], metric),
									color: s.color,
									highlight: compare === 'type' && s.regionId === dataRegionId
								}))}
						/>
					{/if}
				</svelte:fragment>
			</Chart>
		</div>
		<p class="t-meta mt-2">
			Mikrozensus {formatMikrozensusPeriod(String(firstYear))} bis {formatMikrozensusPeriod(
				String(lastYear)
			)}, alle zwei Jahre von Juli bis Juni; das Jahr auf der Achse ist das Ende der Erhebung. Einträge in der Legende lassen sich aus- und einblenden.
		</p>
	{/if}
</div>

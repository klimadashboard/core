<!--
	Pkw view of newRegistrationsOverview: new passenger car registrations in Austria by fuel type.
	Data: Directus collection `vehicle_registrations`, vehicle_class passenger_car_m1, Austria
	(Statistik Austria, Kfz-Statistik, Tabelle 2) – see docs/data-sources-mobility.md.
	Views: monthly values or cumulative (January up to a selectable month, one bar per year),
	each as number of cars or as share in %.
-->
<script lang="ts">
	import Switch from '$lib/components/Switch.svelte';
	import { onMount } from 'svelte';
	import { readItems } from '@directus/sdk';
	import getDirectusInstance from '$lib/utils/directus';
	import { Chart, AxisX, AxisY, BarStack, Line, Tooltip, Legend } from '$lib/components/charts/primitives';
	import { Select } from '$lib/components/ui';
	import { AUSTRIA, SOURCE_URL } from './config';
	import StatePicker from '../emissionsFederalStatesExplorer/StatePicker.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import type { ChartData } from '../../types';

	type Row = { year: number; month: number; fuel_type: string; period: string; value: number | null };

	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	const MONTHS = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
	const MONTHS_SHORT = ['Jän', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

	// stack order bottom → top; plug-ins are a subset of the hybrids in the data,
	// so hybrids are shown without plug-ins to avoid double counting.
	// Colours as in the car stock chart (carsTypes/config.ts → categoryConfig)
	const GROUPS = [
		{ key: 'electric', label: 'Elektro', color: '#10B981', of: (v: Record<string, number>) => v.electric },
		{ key: 'plugin', label: 'Plug-in-Hybrid', color: '#8B5CF6', of: (v) => v.petrol_plugin_hybrid + v.diesel_plugin_hybrid },
		{
			key: 'hybrid',
			label: 'Hybrid (ohne Plug-in)',
			color: '#38BDF8',
			of: (v) => v.petrol_hybrid - v.petrol_plugin_hybrid + (v.diesel_hybrid - v.diesel_plugin_hybrid)
		},
		{ key: 'petrol', label: 'Benzin', color: '#F59E0B', of: (v) => v.petrol },
		{ key: 'diesel', label: 'Diesel', color: '#DB2777', of: (v) => v.diesel },
		{
			key: 'other',
			label: 'Sonstige (Gas, Wasserstoff)',
			color: '#94A3B8',
			of: (v) => v.natural_gas + v.petrol_natural_gas_bivalent + v.petrol_lpg_bivalent + v.hydrogen
		}
	] as { key: string; label: string; color: string; of: (v: Record<string, number>) => number }[];

	let loading = true;
	let error: string | null = null;
	let data: Row[] = [];

	// line view: dash patterns so the series do not differ by colour alone
	const DASH: Record<string, string | null> = {
		electric: null,
		plugin: '6 3',
		hybrid: '2 3',
		petrol: null,
		diesel: '6 3',
		other: '2 3'
	};

	let chartType: 'bar' | 'line' = 'bar';
	let width = 0;

	// line view on wide screens: labels at the line ends instead of the legend; fuel types are picked in a dropdown
	const END_LABEL: Record<string, string> = {
		electric: 'Elektro',
		plugin: 'Plug-in',
		hybrid: 'Hybrid',
		petrol: 'Benzin',
		diesel: 'Diesel',
		other: 'Sonstige'
	};
	$: lineEndLabels = chartType === 'line' && width >= 500;
	function endLabelsFor(yScale: (v: number) => number, rowsForLabels: Record<string, any>[]) {
		const labels = visibleGroups
			.map((g) => {
				const last = [...rowsForLabels].reverse().find((r) => r[g.key] != null);
				if (!last) return null;
				const v = last[g.key] as number;
				return { key: g.key, color: g.color, text: `${END_LABEL[g.key] ?? g.label} ${measure === 'share' ? `${formatNumber(v, 0)} %` : formatNumber(v, 0)}`, y: yScale(v) };
			})
			.filter((l): l is NonNullable<typeof l> => l !== null)
			.sort((a, b) => a.y - b.y);
		for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 13) labels[i].y = labels[i - 1].y + 13;
		return labels;
	}
	let period: 'month' | 'year_to_date' = 'month';
	let measure: 'count' | 'share' = 'count';
	let untilMonth = 12;
	let hidden: Set<string> = new Set();

	onMount(async () => {
		try {
			const rows = (await getDirectusInstance().request(
				readItems('vehicle_registrations', {
					filter: { region: { _eq: AUSTRIA }, vehicle_class: { _eq: 'passenger_car_m1' } },
					fields: ['year', 'month', 'fuel_type', 'period', 'value'],
					limit: -1
				})
			)) as Row[];
			data = rows.map((r) => ({ ...r, year: Number(r.year), month: Number(r.month), value: r.value == null ? null : Number(r.value) }));
			const last = latest(data);
			if (last) untilMonth = last.month;
		} catch (e) {
			error = (e as Error).message;
			onChartData?.(null);
		} finally {
			loading = false;
		}
	});

	function latest(list: Row[]) {
		return list
			.filter((r) => r.fuel_type === 'total' && r.period === 'month' && r.value != null)
			.sort((a, b) => b.year - a.year || b.month - a.month)[0];
	}

	// (year, month, period) → fuel_type → value
	$: lookup = (() => {
		const m = new Map<string, Record<string, number>>();
		for (const r of data) {
			const k = `${r.year}|${r.month}|${r.period}`;
			if (!m.has(k)) m.set(k, {});
			m.get(k)![r.fuel_type] = r.value ?? 0;
		}
		return m;
	})();

	$: lastPoint = latest(data);
	$: lastYear = lastPoint?.year;
	$: lastMonth = lastPoint?.month ?? 12;
	$: years = [...new Set(data.map((r) => r.year))].sort((a, b) => a - b);

	// one bar per month, or per year (January up to untilMonth); the latest year only if it has reached untilMonth
	$: bars = (() => {
		const out: { x: string; label: string; values: Record<string, number> }[] = [];
		if (period === 'month') {
			for (const y of years) {
				for (let m = 1; m <= 12; m++) {
					const v = lookup.get(`${y}|${m}|month`);
					if (v) out.push({ x: `${y}-${String(m).padStart(2, '0')}`, label: `${MONTHS[m - 1]} ${y}`, values: v });
				}
			}
		} else {
			for (const y of years) {
				const v = lookup.get(`${y}|${untilMonth}|year_to_date`);
				if (v) out.push({ x: String(y), label: untilMonth === 12 ? String(y) : `Jänner–${MONTHS[untilMonth - 1]} ${y}`, values: v });
			}
		}
		return out;
	})();

	$: visibleGroups = GROUPS.filter((g) => !hidden.has(g.key));

	$: stacked = bars.map((b) => {
		const total = GROUPS.reduce((s, g) => s + g.of(b.values), 0);
		let acc = 0;
		const segments = visibleGroups.map((g) => {
			const count = g.of(b.values);
			const value = measure === 'share' ? (total ? (count / total) * 100 : 0) : count;
			const seg = { key: g.key, label: g.label, color: g.color, value, count, y0: acc, y1: acc + value };
			acc += value;
			return seg;
		});
		return { x: b.x, label: b.label, total, segments, _top: acc };
	});

	// one field per group for the line view
	$: lineRows = stacked.map((b) => ({ x: b.x, ...Object.fromEntries(b.segments.map((s) => [s.key, s.value])) }));

	$: fmtCount = (v: number) => formatNumber(v, 0);
	// monthly x axis: always the latest month ("Nov 26"); Januaries with the year only as dense as the width allows
	// (every year, or every 2nd, 3rd … on phones), and none so close to the latest month that the labels overlap
	$: lastKey = stacked.at(-1)?.x;
	$: monthPx = Math.max(width - 55 - (lineEndLabels ? 110 : 10), 1) / Math.max(stacked.length, 1);
	$: yearStep = [1, 2, 3, 4, 5].find((s) => monthPx * 12 * s >= 40) ?? 5;
	$: minGapMonths = Math.ceil(46 / monthPx);
	$: xTicks =
		period === 'month' && lastKey
			? [
					...stacked
						.map((b) => b.x)
						.filter(
							(x, i, all) =>
								x.endsWith('-01') &&
								(Number(x.slice(0, 4)) - Number(all[0].slice(0, 4))) % yearStep === 0 &&
								all.length - 1 - i >= minGapMonths
						),
					lastKey
				]
			: [];
	$: xFormat = (v: string) => {
		if (period !== 'month') return v;
		const [y, m] = v.split('-').map(Number);
		if (v === lastKey) return `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}`;
		return xTicks.includes(v) ? String(y) : '';
	};

	// headline numbers: latest month
	$: latestValues = lastPoint ? lookup.get(`${lastPoint.year}|${lastPoint.month}|month`) : null;
	$: latestTotal = latestValues ? GROUPS.reduce((s, g) => s + g.of(latestValues), 0) : 0;
	$: latestElectricShare = latestValues && latestTotal ? (latestValues.electric / latestTotal) * 100 : null;

	// table for the card
	$: if (stacked.length && onChartData) {
		const fmt = (v: any) => (typeof v === 'number' ? v.toLocaleString('de-AT') : '–');
		const tableRows = stacked.map((b) => {
			const row: Record<string, any> = { period: b.label, total: b.total };
			for (const s of b.segments) row[s.key] = s.count;
			return row;
		});
		onChartData({
			raw: tableRows,
			table: {
				columns: [
					{ key: 'period', label: 'Zeitraum', align: 'left' },
					...visibleGroups.map((g) => ({ key: g.key, label: g.label, align: 'right' as const, format: fmt })),
					{ key: 'total', label: 'Gesamt', align: 'right', format: fmt }
				],
				rows: tableRows,
				filename: period === 'month' ? 'pkw_neuzulassungen_monat' : 'pkw_neuzulassungen_kumuliert'
			},
			placeholders: {
				latestMonth: lastPoint ? `${MONTHS[lastPoint.month - 1]} ${lastPoint.year}` : '',
				latestElectricShare: latestElectricShare != null ? formatNumber(latestElectricShare, 1) : ''
			},
			meta: {
				// Card.svelte renders the source as HTML
				source: `Statistik Austria, Kfz-Statistik: <a href="${SOURCE_URL}" target="_blank" rel="noopener" class="underline hover:no-underline">Fahrzeug-Neuzulassungen, Tabelle 2 „Pkw-Neuzulassungen nach Kraftstoffart bzw. Energiequelle“</a>`
			}
		});
	}
</script>

{#if loading}
	<div class="h-[460px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-[460px] flex items-center justify-center text-red-500">{error}</div>
{:else if !bars.length}
	<div class="h-[460px] flex items-center justify-center t-small">Keine Daten verfügbar</div>
{:else}
	<div class="flex flex-col gap-3" bind:clientWidth={width}>

		<!-- the two short switches first, so they share one line on phones -->
		<div class="flex flex-wrap items-end gap-2 sm:gap-4">
			<Switch
				label="Diagrammart"
				views={[
					{ key: 'bar', label: 'Balken' },
					{ key: 'line', label: 'Linien' }
				]}
				activeView={chartType}
				on:itemClick={(e) => (chartType = e.detail)}
			/>
			<Switch
				label="Darstellung"
				views={[
					{ key: 'count', label: 'Anzahl' },
					{ key: 'share', label: 'Anteil' }
				]}
				activeView={measure}
				on:itemClick={(e) => (measure = e.detail)}
			/>
			<Switch
				label="Zeitraum"
				views={[
					{ key: 'month', label: 'Monatswerte' },
					{ key: 'year_to_date', label: 'Kumuliert' }
				]}
				activeView={period}
				on:itemClick={(e) => (period = e.detail)}
			/>
			{#if lineEndLabels}
				<StatePicker
					title="Antriebsarten"
					bind:hidden
					items={GROUPS.map((g) => ({ key: g.key, label: g.label, color: g.color, dash: DASH[g.key] }))}
				/>
			{/if}
			{#if period === 'year_to_date'}
				<div class="w-48">
					<Select
						label="Zeitraum im Jahr"
						hideLabel
						small
						value={String(untilMonth)}
						on:change={(e) => (untilMonth = Number(e.detail))}
						options={MONTHS.map((m, i) => ({ value: String(i + 1), label: i === 0 ? 'nur Jänner' : `Jänner bis ${m}` }))}
					/>
				</div>
			{/if}
		</div>

		{#if period === 'year_to_date' && lastYear && untilMonth > lastMonth}
			<p class="t-meta">
				{lastYear} ist erst bis {MONTHS[lastMonth - 1]} verfügbar und fehlt daher in diesem Vergleich.
			</p>
		{/if}

		<!-- legend only when the lines have no end labels (bar view, narrow screens) -->
		{#if !lineEndLabels}
			<div>
				<Legend
					interactive
					bind:hidden
					items={GROUPS.map((g) => ({ key: g.key, label: g.label, color: g.color, dashed: chartType === 'line' && DASH[g.key] != null }))}
				/>
			</div>
		{/if}

		<Chart
			data={chartType === 'bar' ? stacked : lineRows}
			x="x"
			y={chartType === 'bar' ? '_top' : visibleGroups.map((g) => g.key)}
			xType="band"
			height={380}
			yMin={0}
			yMax={measure === 'share' ? 100 : null}
			padding={period === 'month' ? 0.15 : 0.3}
			margin={{ top: 15, right: lineEndLabels ? 110 : 10, bottom: 35, left: 55 }}
		>
			<svelte:fragment slot="default" let:xScale let:yScale let:xDomain let:innerWidth let:innerHeight let:hover>
				<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
				{#if chartType === 'bar'}
					<BarStack data={stacked} x="x" {xScale} {yScale} {hover} />
				{:else}
					{#each visibleGroups as g (g.key)}
						<Line
							data={lineRows}
							x="x"
							y={g.key}
							{xScale}
							{yScale}
							stroke={g.color}
							strokeWidth={g.key === 'electric' ? 3 : 2}
							strokeDasharray={DASH[g.key]}
							dots={period !== 'month'}
							{hover}
						/>
					{/each}
					{#if lineEndLabels}
						{#each endLabelsFor(yScale, lineRows) as l (l.key)}
							<text x={innerWidth + 6} y={l.y} dy="0.35em" class="t-meta font-semibold" fill={l.color}>{l.text}</text>
						{/each}
					{/if}
				{/if}
				<AxisX
					{xScale}
					{xDomain}
					{innerWidth}
					{innerHeight}
					format={xFormat}
					tickCount={period === 'month' ? 2 : 10}
					forceTicks={xTicks}
				/>
				<AxisY
					mode="labels"
					{yScale}
					{innerWidth}
					{innerHeight}
					format={(v) => formatNumber(v, 0)}
					unit={measure === 'share' ? '%' : 'Pkw'}
				/>
			</svelte:fragment>

			<svelte:fragment slot="tooltip" let:hover>
				{#if hover.x !== null}
					{@const b = stacked.find((d) => d.x === hover.x)}
					{#if b}
						<Tooltip
							visible
							x={hover.clientX}
							y={hover.clientY}
							title={b.label}
							items={[
								...[...b.segments].reverse().map((s) => ({
									label: s.label,
									value: `${fmtCount(s.count)} (${formatNumber(b.total ? (s.count / b.total) * 100 : 0, 1)} %)`,
									color: s.color
								})),
								{ label: 'Gesamt', value: fmtCount(b.total), color: 'transparent' }
							]}
						/>
					{/if}
				{/if}
			</svelte:fragment>
		</Chart>
	</div>
{/if}

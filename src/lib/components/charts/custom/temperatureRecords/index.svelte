<!--
	Temperature records at the selected weather station. One category at a time
	(hottest days / warmest nights / coldest days): a timeline shows *when* the
	ten records were measured, a ranked dot plot shows *how extreme* they were.
	The full lists stay available in the card's table tab.
-->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import Switch from '$lib/components/Switch.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import StationScope from '$lib/components/weather/StationScope.svelte';
	import { earliestInYear, formatDateLong, getIndex, latestInYear, topDays } from '$lib/weather/analysis';
	import { weatherChartData } from '$lib/weather/chartData';
	import type { DailyRow, Station } from '$lib/weather/types';

	export let chart: any = null;
	export let region: Region | null = null;
	export let regionLoading = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	type CategoryKey = 'hottestDays' | 'warmestNights' | 'coldestDays';
	type Category = {
		key: CategoryKey;
		label: string;
		/** after "die zehn …" */
		plural: string;
		measure: string;
		field: 'tmax' | 'tmin';
		order: 'asc' | 'desc';
		color: string;
	};

	const CATEGORIES: Category[] = [
		{ key: 'hottestDays', label: 'Heißeste Tage', plural: 'heißesten Tage', measure: 'Höchsttemperatur', field: 'tmax', order: 'desc', color: getIndex('heatDay').color },
		{ key: 'warmestNights', label: 'Wärmste Nächte', plural: 'wärmsten Nächte', measure: 'Tiefsttemperatur', field: 'tmin', order: 'desc', color: getIndex('tropicalNight').color },
		{ key: 'coldestDays', label: 'Kälteste Tage', plural: 'kältesten Tage', measure: 'Tiefsttemperatur', field: 'tmin', order: 'asc', color: '#3F72A3' }
	];
	/** Records from this year on are highlighted (filled dot + label) */
	const RECENT_FROM = 2000;

	let station: Station | null = null;
	let rows: DailyRow[] = [];
	let categoryKey: CategoryKey = 'hottestDays';
	let timelineWidth = 0;

	const heat = getIndex('heatDay');
	const fmtDate = (d: string) => formatDateLong(d);
	const fmtShort = (d: string) => `${+d.slice(8, 10)}.${+d.slice(5, 7)}.${d.slice(0, 4)}`;
	const fmtTemp = (v: number) => `${formatNumber(v, 1)} °C`;

	$: lists = CATEGORIES.map((c) => ({ ...c, days: topDays(rows, c.field, c.order) }));
	$: list = lists.find((l) => l.key === categoryKey)!;
	$: values = list.days.map((d) => d[list.field]!);
	$: records = list.days.map((d, i) => ({ rank: i + 1, date: d.date, year: d.year, value: d[list.field]!, recent: d.year >= RECENT_FROM }));
	$: recentCount = records.filter((r) => r.recent).length;
	$: newestYear = Math.max(...records.map((r) => r.year));
	$: record = records[0];

	// Dot plot: temperature scale (cold left, warm right) with a bit of padding
	$: lo = Math.min(...values) - 0.3;
	$: hi = Math.max(...values) + 0.3;
	$: pos = (v: number) => ((v - lo) / (hi - lo || 1)) * 100;

	// Timeline: when were the records measured?
	$: firstYear = rows[0]?.year ?? RECENT_FROM;
	$: lastYear = rows[rows.length - 1]?.year ?? new Date().getFullYear();
	const R = 5.5;
	// Grow upwards when several records fall into the same year
	$: maxStack = Math.max(1, ...[...new Set(records.map((r) => r.year))].map((y) => records.filter((r) => r.year === y).length));
	$: TL = { left: 8, right: 8, r: R, base: Math.max(44, 8 + maxStack * (R * 2 + 1)), height: Math.max(44, 8 + maxStack * (R * 2 + 1)) + 20 };
	$: tlInner = Math.max(0, timelineWidth - TL.left - TL.right);
	$: tlX = (y: number) => TL.left + ((y - firstYear) / Math.max(1, lastYear - firstYear)) * tlInner;
	$: tickStep = timelineWidth < 500 ? 40 : 20;
	$: ticks = Array.from({ length: 20 }, (_, i) => Math.ceil(firstYear / tickStep) * tickStep + i * tickStep).filter((y) => y <= lastYear);
	// Stack records of the same year on top of each other
	$: stacked = (() => {
		const seen = new Map<number, number>();
		return records.map((r) => {
			const n = seen.get(r.year) ?? 0;
			seen.set(r.year, n + 1);
			return { ...r, cy: TL.base - TL.r - 1 - n * (TL.r * 2 + 1) };
		});
	})();

	$: headline = !station || !record
		? ''
		: list.key === 'hottestDays'
			? `Der heißeste Tag in ${station.name} war der ${fmtDate(record.date)} mit ${fmtTemp(record.value)}.` +
				(recentCount >= 5 ? ` ${recentCount} der zehn heißesten Tage wurden seit ${RECENT_FROM} gemessen.` : '')
			: list.key === 'warmestNights'
				? `In der wärmsten Nacht in ${station.name} sank die Temperatur nicht unter ${fmtTemp(record.value)} – am ${fmtDate(record.date)}.` +
					(recentCount >= 5 ? ` ${recentCount} der zehn wärmsten Nächte gab es seit ${RECENT_FROM}.` : '')
				: `Der kälteste Tag in ${station.name} war der ${fmtDate(record.date)} mit ${fmtTemp(record.value)}.` +
					(recentCount === 0
						? ` Keiner der zehn kältesten Tage wurde seit ${RECENT_FROM} gemessen.`
						: ` Der jüngste der zehn kältesten Tage stammt aus dem Jahr ${newestYear}.`);

	$: earliestHeat = earliestInYear(rows, heat.test);
	$: latestHeat = latestInYear(rows, heat.test);

	$: tableRows = lists.flatMap((l) => l.days.map((d, i) => ({ list: l.label, rank: i + 1, date: d.date, value: d[l.field] })));

	$: if (station && rows.length && onChartData) {
		onChartData(
			weatherChartData(station, rows, {
				raw: tableRows,
				columns: [
					{ key: 'list', label: 'Liste' },
					{ key: 'rank', label: 'Rang', align: 'right' },
					{ key: 'date', label: 'Datum', format: fmtDate },
					{ key: 'value', label: 'Temperatur (°C)', align: 'right', format: (v) => formatNumber(v, 1) }
				],
				tableRows,
				filename: 'temperaturrekorde',
				placeholders: {
					headline,
					hottestDate: lists[0].days[0] ? fmtDate(lists[0].days[0].date) : '',
					hottestValue: lists[0].days[0] ? formatNumber(lists[0].days[0].tmax!, 1) : '',
					earliestHeatDay: earliestHeat ? fmtDate(earliestHeat.date) : '',
					latestHeatDay: latestHeat ? fmtDate(latestHeat.date) : ''
				}
			})
		);
	}
</script>

<StationScope {region} {regionLoading} bind:station bind:rows onError={() => onChartData?.(null)}>
	<svelte:fragment slot="controls">
		<Switch
			label="Rekordliste"
			views={CATEGORIES.map((c) => ({ key: c.key, label: c.label }))}
			activeView={categoryKey}
			on:itemClick={(e) => (categoryKey = e.detail)}
		/>
	</svelte:fragment>

	{#if headline && !chart?.content?.heading}
		<p class="text-lg md:text-xl mb-3 text-balance">{headline}</p>
	{/if}

	{#if !records.length}
		<p class="py-8 text-center text-gray-600 dark:text-gray-400">Für diese Station gibt es keine Messwerte.</p>
	{:else}
		<!-- When: the ten records on the station's full measurement period -->
		<figure class="mb-5">
			<figcaption class="text-sm text-gray-700 dark:text-gray-300 mb-1">
				Wann die zehn {list.plural} gemessen wurden ({firstYear}–{lastYear})
			</figcaption>
			<div bind:clientWidth={timelineWidth} class="text-gray-700 dark:text-gray-300">
				{#if timelineWidth}
					<svg width={timelineWidth} height={TL.height} role="img" aria-label="{recentCount} der zehn {list.plural} wurden seit {RECENT_FROM} gemessen.">
						<rect
							x={tlX(RECENT_FROM)}
							y={TL.base - 40}
							width={tlX(lastYear) - tlX(RECENT_FROM)}
							height={40}
							class="fill-gray-100 dark:fill-gray-800"
						/>
						<text x={tlX(RECENT_FROM) + 4} y={TL.base - 30} class="fill-current text-[11px]">seit {RECENT_FROM}</text>
						<line x1={TL.left} x2={TL.left + tlInner} y1={TL.base} y2={TL.base} stroke="currentColor" stroke-opacity="0.4" />
						{#each ticks as y}
							<line x1={tlX(y)} x2={tlX(y)} y1={TL.base} y2={TL.base + 4} stroke="currentColor" stroke-opacity="0.4" />
							<text x={tlX(y)} y={TL.base + 16} text-anchor="middle" class="fill-current text-[11px] tabular-nums">{y}</text>
						{/each}
						{#each stacked as r (r.date)}
							<circle
								cx={tlX(r.year)}
								cy={r.cy}
								r={TL.r}
								fill={r.recent ? list.color : 'none'}
								class={r.recent ? '' : 'fill-white dark:fill-gray-900'}
								stroke={list.color}
								stroke-width="1.5"
							>
								<title>{r.rank}. {fmtShort(r.date)}: {fmtTemp(r.value)}</title>
							</circle>
						{/each}
					</svg>
				{/if}
			</div>
		</figure>

		<!-- How extreme: ranked dot plot -->
		<ol class="@container space-y-1" aria-label="{list.label} in {station?.name}, nach {list.measure}">
			{#each records as r (r.date)}
				<li class="grid grid-cols-[1.5rem_6.5rem_1fr_4.5rem] @md:grid-cols-[1.5rem_8rem_1fr_5rem] items-center gap-2 text-sm">
					<span class="text-right tabular-nums text-gray-600 dark:text-gray-400">{r.rank}.</span>
					<span class="tabular-nums {r.recent ? 'font-bold text-gray-900 dark:text-gray-100' : 'font-normal text-gray-700 dark:text-gray-300'}">{fmtShort(r.date)}</span>
					<span class="relative h-4" aria-hidden="true">
						<span class="absolute inset-x-0 top-1/2 h-px bg-gray-200 dark:bg-gray-700"></span>
						<span
							class="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
							style="left: {pos(r.value)}%; border-color: {list.color}; background: {r.recent ? list.color : 'transparent'}"
						></span>
					</span>
					<span class="text-right tabular-nums font-semibold text-gray-900 dark:text-gray-100">{fmtTemp(r.value)}</span>
				</li>
			{/each}
		</ol>
		<div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-700 dark:text-gray-300">
			<span class="flex items-center gap-1.5">
				<span class="h-3 w-3 rounded-full border-2" style="border-color: {list.color}; background: {list.color}" aria-hidden="true"></span>
				seit {RECENT_FROM} (fett)
			</span>
			<span class="flex items-center gap-1.5">
				<span class="h-3 w-3 rounded-full border-2" style="border-color: {list.color}" aria-hidden="true"></span>
				vor {RECENT_FROM}
			</span>
			<span>Sortiert nach {list.measure}</span>
		</div>

		{#if list.key === 'hottestDays' && (earliestHeat || latestHeat)}
			<ul class="mt-4 space-y-1 text-gray-800 dark:text-gray-200">
				{#if earliestHeat}
					<li>
						<span class="font-semibold">Frühester Hitzetag im Jahr:</span>
						{fmtDate(earliestHeat.date)} ({fmtTemp(earliestHeat.tmax ?? 0)})
					</li>
				{/if}
				{#if latestHeat}
					<li>
						<span class="font-semibold">Spätester Hitzetag im Jahr:</span>
						{fmtDate(latestHeat.date)} ({fmtTemp(latestHeat.tmax ?? 0)})
					</li>
				{/if}
			</ul>
		{/if}
	{/if}
</StationScope>

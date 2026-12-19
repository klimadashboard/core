<!--
	Temperature records at the selected weather station. One category at a time
	(hottest days / warmest nights / coldest days): every year's most extreme value with the ten
	record days highlighted (RecordYears) – *when* the records happened, against the station's
	whole measurement period. The full lists stay in the card's table tab.
-->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import Switch from '$lib/components/Switch.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import StationScope from '$lib/components/weather/StationScope.svelte';
	import { earliestInYear, formatDateLong, getIndex, latestInYear, topDays, yearExtremes } from '$lib/weather/analysis';
	import RecordYears from './RecordYears.svelte';
	import type { RecordDay } from './types';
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
		/** The yearly extreme the timeline shows */
		yearLabel: string;
	};

	const CATEGORIES: Category[] = [
		{ key: 'hottestDays', label: 'Heißeste Tage', plural: 'heißesten Tage', measure: 'Höchsttemperatur', field: 'tmax', order: 'desc', color: getIndex('heatDay').color, yearLabel: 'Heißester Tag des Jahres' },
		{ key: 'warmestNights', label: 'Wärmste Nächte', plural: 'wärmsten Nächte', measure: 'Tiefsttemperatur', field: 'tmin', order: 'desc', color: getIndex('tropicalNight').color, yearLabel: 'Wärmste Nacht des Jahres' },
		{ key: 'coldestDays', label: 'Kälteste Tage', plural: 'kältesten Tage', measure: 'Tiefsttemperatur', field: 'tmin', order: 'asc', color: '#3F72A3', yearLabel: 'Kältester Tag des Jahres' }
	];
	/** Records from this year on are highlighted (filled dot + label) */
	const RECENT_FROM = 2000;

	let station: Station | null = null;
	let rows: DailyRow[] = [];
	let categoryKey: CategoryKey = 'hottestDays';

	const heat = getIndex('heatDay');
	const fmtDate = (d: string) => formatDateLong(d);
	const fmtTemp = (v: number) => `${formatNumber(v, 1)} °C`;

	$: lists = CATEGORIES.map((c) => ({ ...c, days: topDays(rows, c.field, c.order) }));
	$: list = lists.find((l) => l.key === categoryKey)!;
	$: records = list.days.map((d, i): RecordDay => ({ rank: i + 1, date: d.date, year: d.year, value: d[list.field]!, recent: d.year >= RECENT_FROM }));
	$: recentCount = records.filter((r) => r.recent).length;
	$: recentLead = recentCount === records.length ? 'Alle zehn' : `${recentCount} der zehn`;
	$: newestYear = Math.max(...records.map((r) => r.year));
	$: record = records[0];

	$: years = yearExtremes(rows, list.field, list.order);

	$: headline = !station || !record
		? ''
		: list.key === 'hottestDays'
			? `Der heißeste Tag in ${station.name} war der ${fmtDate(record.date)} mit ${fmtTemp(record.value)}.` +
				(recentCount >= 5 ? ` ${recentLead} heißesten Tage wurden seit ${RECENT_FROM} gemessen.` : '')
			: list.key === 'warmestNights'
				? `In der wärmsten Nacht in ${station.name} sank die Temperatur nicht unter ${fmtTemp(record.value)} – am ${fmtDate(record.date)}.` +
					(recentCount >= 5 ? ` ${recentLead} wärmsten Nächte gab es seit ${RECENT_FROM}.` : '')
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
		<p class="t-headline mb-4">{headline}</p>
	{/if}

	{#if !records.length}
		<p class="py-8 text-center">Für diese Station gibt es keine Messwerte.</p>
	{:else}
		<RecordYears {years} {records} color={list.color} order={list.order} plural={list.plural} yearLabel={list.yearLabel} />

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

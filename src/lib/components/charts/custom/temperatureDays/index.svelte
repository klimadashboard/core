<!--
	Climate index cards (Sommertage, Hitzetage, Frosttage, …) for one year vs. a reference
	period at the selected weather station. The history per year is its own chart
	(temperatureDaysHistory).
-->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import { Select } from '$lib/components/ui';
	import { formatNumber } from '$lib/utils/formatters';
	import StationScope from '$lib/components/weather/StationScope.svelte';
	import IndexCard from '$lib/components/weather/IndexCard.svelte';
	import {
		CLIMATE_INDICES,
		countPerYear,
		formatDateLong,
		formatMd,
		recentEvent
	} from '$lib/weather/analysis';
	import { COUNTRY_NAME } from '$lib/weather/config';
	import { countNormal, monthlyStats, referencePeriods } from '$lib/weather/climateNormals';
	import { weatherChartData } from '$lib/weather/chartData';
	import type { DailyRow, Station } from '$lib/weather/types';

	export let chart: any = null;
	export let region: Region | null = null;
	export let regionLoading = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	let station: Station | null = null;
	let rows: DailyRow[] = [];
	let yearChoice = '';
	let periodChoice = '';

	$: last = rows[rows.length - 1];
	$: firstYear = rows[0]?.year ?? 0;
	// Early in the year the running year says little: default to the previous one
	$: defaultYear = last ? (last.month >= 6 ? last.year : last.year - 1) : 0;
	$: yearOptions = last
		? Array.from({ length: last.year - firstYear + 1 }, (_, i) => last.year - i).map((y) => ({ value: String(y), label: String(y) }))
		: [];
	$: selectedYear = yearOptions.some((o) => o.value === yearChoice) ? +yearChoice : defaultYear;

	// Reference values follow the WMO guidelines for climate normals (climateNormals.ts); only
	// periods for which both temperature fields meet the completeness criteria are offered
	$: stats = monthlyStats(rows);
	$: periods = referencePeriods(stats, ['tmax', 'tmin']);
	$: periodOptions = periods.map(([s, e]) => ({ value: `${s}-${e}`, label: `Ø ${s}–${e}` }));
	$: period = periods.find(([s, e]) => `${s}-${e}` === periodChoice) ?? periods[0] ?? null;

	// Compare the running year with earlier years up to the same day
	$: isRunning = !!last && selectedYear === last.year;
	$: untilMd = isRunning ? last.md : null;

	$: results = CLIMATE_INDICES.map((index) => {
		const years = countPerYear(rows, index, untilMd);
		const sel = years.find((r) => r.year === selectedYear);
		// Null if the data do not meet the WMO criteria for this index's field (e.g. snow too patchy)
		const normal = period ? countNormal(stats, index, period, untilMd) : null;
		return {
			index,
			current: sel && !sel.incomplete ? sel.value : null,
			missing: sel?.missing ?? 0,
			reference: normal == null ? null : Math.round(normal)
		};
	});
	$: yearIncomplete = !isRunning && results.every((r) => r.current == null);

	$: referenceLabel = period ? `im Schnitt ${period[0]}–${period[1]}${untilMd ? ` bis ${formatMd(untilMd)}` : ''}` : '';
	$: currentLabel = isRunning ? `${selectedYear} bis ${formatMd(last.md)}` : `im Jahr ${selectedYear}`;

	$: event = recentEvent(rows);
	$: headline = station ? headlineFor(event, station) : '';

	function headlineFor(e: ReturnType<typeof recentEvent>, s: Station): string {
		if (!e.day) return `Die Erderhitzung führt auch in ${COUNTRY_NAME} zu mehr heißen Tagen und weniger Tagen mit Frost.`;
		const date = formatDateLong(e.day.date).replace(/ \d{4}$/, '');
		switch (e.kind) {
			case 'heatWave':
				return `Hitzewelle in ${s.name}: An den letzten ${e.streak} Messtagen hatte es mindestens 30 °C – insgesamt gab es ${e.day.year} bereits ${e.countThisYear} Hitzetage.`;
			case 'heatDay':
				return `Am ${date} wurde in ${s.name} mit ${formatNumber(e.day.tmax!, 1)} °C ein Hitzetag gemessen – der ${e.countThisYear}. in diesem Jahr.`;
			case 'summerDay':
				return `Am ${date} wurde in ${s.name} mit ${formatNumber(e.day.tmax!, 1)} °C ein Sommertag gemessen – der ${e.countThisYear}. in diesem Jahr.`;
			case 'frostDay':
				return `Am ${date} sank die Temperatur in ${s.name} auf ${formatNumber(e.day.tmin!, 1)} °C – der ${e.countThisYear}. Frosttag in diesem Jahr.`;
			default:
				return '';
		}
	}

	$: if (station && rows.length && onChartData) {
		onChartData(
			weatherChartData(station, rows, {
				raw: results.map((r) => ({ key: r.index.key, current: r.current, reference: r.reference })),
				columns: [
					{ key: 'label', label: 'Kenntag' },
					{ key: 'description', label: 'Definition' },
					{ key: 'current', label: currentLabel, align: 'right', format: (v) => formatNumber(v) },
					{ key: 'reference', label: period ? `Ø ${period[0]}–${period[1]}` : 'Referenz', align: 'right', format: (v) => formatNumber(v) }
				],
				tableRows: results.map((r) => ({ label: r.index.label, description: r.index.description, current: r.current, reference: r.reference })),
				filename: `kenntage-${selectedYear}`,
				placeholders: {
					headline,
					selectedYear,
					referencePeriod: period ? `${period[0]}–${period[1]}` : '',
					...Object.fromEntries(results.map((r) => [`${r.index.key}Current`, r.current ?? ''])),
					...Object.fromEntries(results.map((r) => [`${r.index.key}Reference`, r.reference ?? '']))
				},
				note: 'Durchschnitt nach WMO-Richtlinie (Anteil der gemessenen Tage je Monat; Monate mit 11 oder mehr bzw. 5 aufeinanderfolgenden fehlenden Messtagen zählen nicht, mindestens 24 von 30 Jahren je Monat).'
			})
		);
	}
</script>

<StationScope {region} {regionLoading} bind:station bind:rows onError={() => onChartData?.(null)}>
	<svelte:fragment slot="controls">
		{#if yearOptions.length}
			<Select label="Jahr" value={String(selectedYear)} options={yearOptions} small hideLabel on:change={(e) => (yearChoice = e.detail)} />
			{#if periodOptions.length}
				<Select
					label="Referenzzeitraum"
					value={period ? `${period[0]}-${period[1]}` : ''}
					options={periodOptions}
					small
					hideLabel
					on:change={(e) => (periodChoice = e.detail)}
				/>
			{/if}
		{/if}
	</svelte:fragment>

	{#if headline && !chart?.content?.heading}
		<p class="text-lg md:text-xl mb-4 text-balance" class:text-red-800={event.kind === 'heatWave'} class:dark:text-red-300={event.kind === 'heatWave'}>
			{headline}
		</p>
	{/if}

	{#if yearIncomplete}
		<p class="py-8 text-center text-gray-600 dark:text-gray-400">
			Für {selectedYear} gibt es an dieser Station keine vollständigen Messungen. Wähle ein anderes Jahr oder eine andere Station.
		</p>
	{:else}
		<!-- Columns follow the chart's own width (container queries): cards can be narrower than the page -->
		<div class="@container">
			<div class="grid gap-2 @xl:grid-cols-2 @5xl:grid-cols-3">
				{#each results as r (r.index.key)}
					<IndexCard index={r.index} current={r.current} reference={r.reference} {referenceLabel} {currentLabel} />
				{/each}
			</div>
		</div>
	{/if}
</StationScope>

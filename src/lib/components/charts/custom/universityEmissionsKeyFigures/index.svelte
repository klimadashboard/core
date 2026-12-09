<script lang="ts">
	// Key figures of one university: emissions in the selected year, change since the
	// first reported year, and emissions per person (students + staff).
	import { page } from '$app/state';
	import { formatNumber, formatPercent } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import {
		fetchUniversityData,
		buildChartData,
		availableYears,
		hasBothAccountings,
		yearTotal,
		type AccountingType,
		type University,
		type EmissionRow
	} from '../universityEmissions/config';
	import UniversityPicker from '../universityEmissions/UniversityPicker.svelte';
	import { onDestroy } from 'svelte';
	import { selection, selectedSlugNow } from '../universityEmissions/selection';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	// Without a Card (page block with "hidewrapper"), onChartData is not passed: then show only
	// the three boxes on a white panel and follow the selection of the other charts on the page.
	const bare = onChartData === undefined;

	let universities: University[] = [];
	let emissions: EmissionRow[] = [];
	let loading = true;
	let error: string | null = null;

	let selectedSlug = '';
	let selectedYear: number | null = null;
	let accounting: AccountingType = 'market_based';

	// Keep in sync with the other university charts on the page
	$: if (selectedSlug) selection.set({ slug: selectedSlug, year: selectedYear, accounting });
	onDestroy(
		selection.subscribe((s) => {
			// only follow universities this chart has data for (the modal split offers others, e.g. WU)
			if (s.slug && s.slug !== selectedSlug && (!universities.length || universities.some((u) => u.slug === s.slug)))
				selectedSlug = s.slug;
			if (s.year !== null && s.year !== selectedYear) selectedYear = s.year;
			if (s.accounting !== accounting) accounting = s.accounting;
		})
	);

	$: university = universities.find((u) => u.slug === selectedSlug) ?? null;
	$: rows = university ? emissions.filter((r) => r.university === university.id) : [];
	$: years = availableYears(rows);
	$: showAccountingSwitch = hasBothAccountings(rows);
	// No year choice: always the newest year of the selected university
	$: if (years.length && selectedYear !== years.at(-1)) {
		selectedYear = years.at(-1) ?? null;
	}

	$: total = selectedYear !== null ? yearTotal(rows, selectedYear, accounting) : null;
	$: firstYear = years[0] ?? null;
	$: firstTotal = firstYear !== null ? yearTotal(rows, firstYear, accounting) : null;
	$: change =
		total !== null && firstTotal && selectedYear !== firstYear
			? (total - firstTotal) / firstTotal
			: null;
	$: headcount =
		university?.students != null && university?.staff != null
			? university.students + university.staff
			: null;
	$: perPerson = total !== null && headcount ? total / headcount : null;

	// Keep the Card's table download and the {{placeholders}} in its heading/text in sync with the selection
	$: if (university) onChartData?.(buildChartData(university, emissions, accounting, selectedYear));

	async function load() {
		try {
			const data = await fetchUniversityData(fetch);
			universities = data.universities;
			emissions = data.emissions;
			const wanted = selectedSlugNow() || page.url.searchParams.get('university');
			selectedSlug =
				universities.find((u) => u.slug === wanted)?.slug ?? universities[0]?.slug ?? '';
			if (!universities.length) onChartData?.(null);
		} catch (e) {
			console.error('[UniversityEmissionsKeyFigures] Error:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}
	load();
</script>

<!-- Without a Card: page margins from `container`, white panel inside so it lines up with the cards -->
<div class={bare ? 'container my-4' : ''}>
<div
	class="flex flex-col gap-4 {bare
		? 'rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5'
		: ''}"
>
	{#if bare}
		<h2 class="text-lg sm:text-xl font-semibold leading-tight">
			{university ? `${university.name} – Kennzahlen auf einen Blick` : 'Kennzahlen auf einen Blick'}
		</h2>
	{/if}
	{#if loading}
		<div class="h-[140px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if error}
		<div class="h-[140px] flex items-center justify-center text-red-500">{error}</div>
	{:else if !university}
		<div class="h-[140px] flex items-center justify-center text-gray-500">Keine Daten verfügbar</div>
	{:else}
		{#if !bare}
			<UniversityPicker
				idPrefix="uek"
				{universities}
				{showAccountingSwitch}
				bind:selectedSlug
				bind:accounting
			/>
		{:else if showAccountingSwitch}
			<!-- Without a Card the university follows the page selection; only the accounting is offered here -->
			<UniversityPicker
				idPrefix="uek"
				showSelect={false}
				{universities}
				{showAccountingSwitch}
				bind:selectedSlug
				bind:accounting
			/>
		{/if}

		{#if years.length === 0}
			<div class="h-[100px] flex items-center justify-center text-gray-500">
				Für diese Hochschule liegen noch keine Emissionsdaten vor.
			</div>
		{:else}
			<dl class="grid grid-cols-3 gap-2 sm:gap-3">
				<div class="rounded-xl bg-gray-100 dark:bg-gray-800 p-2.5 sm:p-4">
					<dt class="text-xs sm:text-sm leading-tight text-gray-600 dark:text-gray-300">
						Emissionen {selectedYear}
					</dt>
					<dd class="text-lg sm:text-2xl font-semibold leading-tight mt-1">
						{total !== null ? formatNumber(total, 0) : '–'}
						<span class="text-xs sm:text-base font-normal">t CO₂e</span>
					</dd>
				</div>
				<div class="rounded-xl bg-gray-100 dark:bg-gray-800 p-2.5 sm:p-4">
					<dt class="text-xs sm:text-sm leading-tight text-gray-600 dark:text-gray-300">
						{change !== null ? `Veränderung ${firstYear} vs. ${selectedYear}` : 'Veränderung'}
					</dt>
					<dd class="text-lg sm:text-2xl font-semibold leading-tight mt-1">
						{#if change !== null}
							{change > 0 ? '+' : change < 0 ? '−' : ''}{formatPercent(Math.abs(change) * 100, 0)}
						{:else}
							–
						{/if}
					</dd>
				</div>
				<div class="rounded-xl bg-gray-100 dark:bg-gray-800 p-2.5 sm:p-4">
					<dt class="text-xs sm:text-sm leading-tight text-gray-600 dark:text-gray-300">Pro Person</dt>
					<dd class="text-lg sm:text-2xl font-semibold leading-tight mt-1">
						{perPerson !== null ? formatNumber(perPerson, 2) : '–'}
						<span class="text-xs sm:text-base font-normal">t CO₂e</span>
					</dd>
				</div>
			</dl>

			{#if showAccountingSwitch}
				<p class="text-sm text-gray-600 dark:text-gray-300">
					Hinweis: Je nachdem, welche Strombilanzierungsmethode gewählt wurde, können sich die Zahlen
					unterscheiden.
				</p>
			{/if}

			{#if !bare && (university.students != null || university.staff != null)}
				<p class="text-sm text-gray-600 dark:text-gray-300">
					{[
						university.students != null
							? `${formatNumber(university.students, 0)} prüfungsaktive Studierende`
							: null,
						university.staff != null ? `${formatNumber(university.staff, 0)} Mitarbeitende` : null
					]
						.filter(Boolean)
						.join(' · ')}{university.headcount_year ? ` (${university.headcount_year})` : ''}
				</p>
			{/if}
		{/if}
	{/if}
</div>
</div>

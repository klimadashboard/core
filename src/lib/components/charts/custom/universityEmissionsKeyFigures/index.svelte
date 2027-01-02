<script lang="ts">
	// Key figures of one university: emissions in the selected year, change since the
	// first reported year outside the pandemic, and emissions per staff member, student or m² (selectable);
	// below them the size of the university (staff, students, floor area).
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
		commutingMethodChange,
		comparisonBaseYear,
		type AccountingType,
		type University,
		type EmissionRow
	} from '../universityEmissions/config';
	import UniversityPicker from '../universityEmissions/UniversityPicker.svelte';
	import { Select } from '$lib/components/ui';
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
	$: firstYear = comparisonBaseYear(years) ?? null;
	$: firstTotal = firstYear !== null ? yearTotal(rows, firstYear, accounting) : null;
	$: change =
		total !== null && firstTotal && selectedYear !== firstYear
			? (total - firstTotal) / firstTotal
			: null;
	$: newCommutingMethod = commutingMethodChange(rows);

	// Logos in static/universities by university id. The compact ones (mdw, WU) have very small
	// lettering and get more height. Without an entry the heading stands alone.
	const LOGOS: Record<number, { file: string; size: string }> = {
		1: { file: 'uni_wien.png', size: 'max-h-10 sm:max-h-12' },
		2: { file: 'boku.webp', size: 'max-h-12 sm:max-h-14' },
		17: { file: 'mdw.png', size: 'max-h-16 sm:max-h-20' },
		21: { file: 'wu.webp', size: 'max-h-14 sm:max-h-[4.5rem]' }
	};
	$: logo = university ? (LOGOS[university.id] ?? null) : null;

	// Emissions relative to one of the size figures below
	const PER_OPTIONS = [
		{ value: 'staff_fte', label: 'Vollzeitäquivalent' },
		{ value: 'staff', label: 'Mitarbeiter:in' },
		{ value: 'students', label: 'Studierende:r' },
		{ value: 'exam_active_studies', label: 'Prüfungsaktive Studien' },
		{ value: 'net_floor_area_m2', label: 'm² Nettoraumfläche' }
	] as const;
	let perKey: (typeof PER_OPTIONS)[number]['value'] = 'students';
	$: perBase = university?.[perKey] ?? null;
	$: perValue = total !== null && perBase ? total / perBase : null;
	// Per m² the values are far below one ton, so they are shown in kg
	$: perInKg = perKey === 'net_floor_area_m2';

	// Size of the university; figures it did not report are left out
	$: sizeFigures = [
		{ label: 'Personal (Vollzeitäquivalente)', value: university?.staff_fte },
		{ label: 'Mitarbeiter:innen', value: university?.staff },
		{ label: 'Studierende', value: university?.students },
		{ label: 'Prüfungsaktive Studien', value: university?.exam_active_studies },
		{ label: 'Nettoraumfläche', value: university?.net_floor_area_m2, unit: 'm²', wide: true }
	].filter((f) => f.value != null);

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
		<div class="flex flex-col-reverse items-start gap-3 sm:flex-row sm:justify-between sm:gap-6">
			<h2 class="text-lg sm:text-xl font-semibold leading-tight">
				{university ? `${university.name} – Kennzahlen auf einen Blick` : 'Kennzahlen auf einen Blick'}
			</h2>
			{#if logo}
				<!-- Decorative (the heading names the university); dark logos need a white panel in dark mode -->
				{#key logo.file}
					<div class="shrink-0 dark:rounded-lg dark:bg-white dark:p-2">
						<img src="/universities/{logo.file}" alt="" class="block w-auto max-w-40 {logo.size}" />
					</div>
				{/key}
			{/if}
		</div>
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
			<!-- Three columns only where the card is wide enough for the longest option in the dropdown -->
			<div class="@container">
			<dl class="grid grid-cols-2 @3xl:grid-cols-3 gap-2 sm:gap-3">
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
					{#if change !== null && newCommutingMethod}
						<dd class="t-meta mt-1">
							Nicht direkt vergleichbar: Die Pendelemissionen werden an der {university.short_name ??
								university.name} seit {newCommutingMethod} mit einer anderen Methode erhoben.
						</dd>
					{/if}
				</div>
				<div class="col-span-2 @3xl:col-span-1 rounded-xl bg-gray-100 dark:bg-gray-800 p-2.5 sm:p-4">
					<dt class="text-xs sm:text-sm leading-tight text-gray-600 dark:text-gray-300">
						Emissionen {selectedYear} pro
						<div class="mt-1 max-w-60">
							<Select
								label="Emissionen pro"
								hideLabel
								bind:value={perKey}
								options={[...PER_OPTIONS]}
							/>
						</div>
					</dt>
					<dd class="text-lg sm:text-2xl font-semibold leading-tight mt-1" aria-live="polite">
						{perValue !== null ? formatNumber(perInKg ? perValue * 1000 : perValue, perInKg ? 0 : 2) : '–'}
						<span class="text-xs sm:text-base font-normal">{perInKg ? 'kg' : 't'} CO₂e</span>
					</dd>
				</div>
			</dl>
			</div>

			{#if showAccountingSwitch}
				<p class="text-sm text-gray-600 dark:text-gray-300">
					Hinweis: Je nachdem, welche Strombilanzierungsmethode gewählt wurde, können sich die Zahlen
					unterscheiden.
				</p>
			{/if}

			{#if sizeFigures.length}
				<h3 class="text-sm font-semibold">
					Größe der Hochschule{university.headcount_year ? ` ${university.headcount_year}` : ''}
				</h3>
				<!-- One row each: staff, students, floor area -->
				<dl class="-mt-2 grid grid-cols-2 gap-2 sm:gap-3">
					{#each sizeFigures as figure (figure.label)}
						<div
							class="rounded-xl bg-gray-100 dark:bg-gray-800 p-2.5 sm:p-4 {figure.wide
								? 'col-span-2'
								: ''}"
						>
							<dt class="text-xs sm:text-sm leading-tight text-gray-600 dark:text-gray-300">
								{figure.label}
							</dt>
							<dd class="text-base sm:text-xl font-semibold leading-tight mt-1">
								{formatNumber(figure.value ?? 0, 0)}
								{#if figure.unit}<span class="text-xs sm:text-base font-normal">{figure.unit}</span>{/if}
							</dd>
						</div>
					{/each}
				</dl>
			{/if}
		{/if}
	{/if}
</div>
</div>

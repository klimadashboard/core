<script lang="ts">
	// Emissions of one university over time (stacked by sector), with key figures and context.
	// The sub-sector breakdown lives in its own chart: universityEmissionsBreakdown.
	import { page } from '$app/state';
	import { Chart, AxisX, AxisY, BarStack, Tooltip } from '$lib/components/charts/primitives';
	import { formatNumber, formatPercent } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import {
		fetchUniversityData,
		buildChartData,
		availableYears,
		hasBothAccountings,
		matchesAccounting,
		yearTotal,
		categoryTotal,
		CATEGORIES,
		type AccountingType,
		type University,
		type EmissionRow
	} from './config';
	import { CATEGORY_ICONS as ICONS } from './icons';
	import UniversityPicker from './UniversityPicker.svelte';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	let universities: University[] = [];
	let emissions: EmissionRow[] = [];
	let loading = true;
	let error: string | null = null;

	let selectedSlug = '';
	let selectedYear: number | null = null;
	let accounting: AccountingType = 'market_based';
	let containerWidth = 0;

	$: isMobile = containerWidth < 500;

	// ── Derived state: always exactly one university ──
	$: university = universities.find((u) => u.slug === selectedSlug) ?? null;
	$: rows = university ? emissions.filter((r) => r.university === university.id) : [];
	$: years = availableYears(rows);
	$: showAccountingSwitch = hasBothAccountings(rows);
	$: if (years.length && (selectedYear === null || !years.includes(selectedYear))) {
		selectedYear = years.at(-1) ?? null;
	}

	// Headline numbers for the selected year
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

	// Position of a 20px icon centred in a stacked-bar segment
	const iconGeom = (xs: any, ys: any, label: string, seg: { y0: number; y1: number }, bw: number) => {
		const h = ys(seg.y0) - ys(seg.y1);
		return { h, x: (xs(label) ?? 0) + bw / 2 - 10, y: ys(seg.y1) + h / 2 - 10 };
	};

	// Hints: row notes + estimate warning for the selected year
	$: hints = [
		...new Set(
			rows
				.filter((r) => r.year === selectedYear && matchesAccounting(r, accounting) && r.note)
				.map((r) => r.note as string)
		)
	];
	$: hasEstimate = rows.some((r) => r.year === selectedYear && r.is_estimate);
	$: sourceLinks = [
		...new Map(
			rows
				.filter((r) => r.year === selectedYear && r.source_link)
				.map((r) => [r.source_link, r.source ?? new URL(r.source_link as string).hostname])
		)
	] as Array<[string, string]>;

	// Legend: categories that have data in any year; each one can be hidden in the stacked chart
	$: legendItems = CATEGORIES.filter((c) =>
		years.some((y) => categoryTotal(rows, y, c.key, accounting) > 0)
	);
	let hiddenCategories: string[] = [];
	$: visibleCategories = CATEGORIES.filter((c) => !hiddenCategories.includes(c.key));
	function toggleCategory(key: string) {
		if (hiddenCategories.includes(key)) {
			hiddenCategories = hiddenCategories.filter((k) => k !== key);
		} else if (legendItems.some((c) => c.key !== key && !hiddenCategories.includes(c.key))) {
			// Keep at least one category visible
			hiddenCategories = [...hiddenCategories, key];
		}
	}

	// Stacked bars over time
	$: stacked = years.map((y) => {
		let acc = 0;
		const segments = visibleCategories
			.map((c) => {
				const value = categoryTotal(rows, y, c.key, accounting);
				const seg = { key: c.key, label: c.label, color: c.color, value, y0: acc, y1: acc + value };
				acc += value;
				return seg;
			})
			.filter((s) => s.value > 0);
		return { label: String(y), year: y, total: acc, segments };
	});
	$: yMax =
		Math.max(
			0,
			...(['location_based', 'market_based'] as AccountingType[]).flatMap((acc) =>
				years.map((y) =>
					visibleCategories.reduce((sum, c) => sum + categoryTotal(rows, y, c.key, acc), 0)
				)
			)
		) * 1.08;

	// Keep the Card's table download and the {{placeholders}} in its heading/text in sync with the selection
	$: if (university) onChartData?.(buildChartData(university, emissions, accounting, selectedYear));

	const formatT = (v: number) => `${formatNumber(v, 0)} t`;

	async function load() {
		try {
			const data = await fetchUniversityData(fetch);
			universities = data.universities;
			emissions = data.emissions;
			const wanted = page.url.searchParams.get('university');
			selectedSlug =
				universities.find((u) => u.slug === wanted)?.slug ?? universities[0]?.slug ?? '';
			if (!universities.length) onChartData?.(null);
		} catch (e) {
			console.error('[UniversityEmissions] Error:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}
	load();
</script>

<div bind:clientWidth={containerWidth} class="flex flex-col gap-6">
	{#if loading}
		<div class="h-[400px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if error}
		<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
	{:else if !university}
		<div class="h-[300px] flex items-center justify-center text-gray-500">Keine Daten verfügbar</div>
	{:else}
		<!-- Selection: one university at a time; year and accounting live in a settings dropdown -->
		<UniversityPicker
			idPrefix="ue"
			{universities}
			{years}
			{showAccountingSwitch}
			bind:selectedSlug
			bind:selectedYear
			bind:accounting
		/>

		{#if years.length === 0}
			<div class="h-[200px] flex items-center justify-center text-gray-500">
				Für diese Hochschule liegen noch keine Emissionsdaten vor.
			</div>
		{:else}
			<!-- Key figures -->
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
						{change !== null ? `Veränderung seit ${firstYear}` : 'Veränderung'}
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

			{#if university.students != null || university.staff != null || university.description}
				<div class="text-sm flex flex-col gap-1">
					{#if university.students != null || university.staff != null}
						<p class="text-gray-600 dark:text-gray-300">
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
					{#if university.description}
						<p class="max-w-prose">{university.description}</p>
					{/if}
				</div>
			{/if}

			{#if hasEstimate}
				<p
					class="rounded-xl border border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100 p-3 text-sm"
					role="note"
				>
					Die Werte für {selectedYear} sind Platzhalter und noch nicht aus einer Quelle belegt.
				</p>
			{/if}

			<!-- Development over time -->
			<section class="flex flex-col gap-2" aria-labelledby="ue-trend">
				<h4 id="ue-trend" class="font-semibold">Entwicklung der Emissionen (t CO₂e)</h4>
				<ul class="flex flex-wrap gap-x-2 gap-y-1 text-sm" aria-label="Kategorien ein- oder ausblenden">
					{#each legendItems as item (item.key)}
						{@const shown = !hiddenCategories.includes(item.key)}
						<li>
							<button
								type="button"
								class="flex items-center gap-1.5 rounded-full px-2 py-1 -mx-0.5 hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {shown
									? ''
									: 'text-gray-500 dark:text-gray-400 line-through'}"
								aria-pressed={shown}
								title={shown ? `${item.label} ausblenden` : `${item.label} einblenden`}
								on:click={() => toggleCategory(item.key)}
							>
								<span
									class="flex h-5 w-5 items-center justify-center rounded-full border-2 transition-opacity {shown
										? ''
										: 'opacity-40'}"
									style="background-color: {shown ? item.color : 'transparent'}; border-color: {item.color}"
									aria-hidden="true"
								>
									<svelte:component this={ICONS[item.key]} size={12} color={shown ? 'white' : item.color} />
								</span>
								{item.label}
							</button>
						</li>
					{/each}
				</ul>
				<Chart
					data={stacked}
					x="label"
					y="total"
					xType="band"
					height={300}
					yMin={0}
					{yMax}
					padding={0.35}
					margin={{ top: 15, right: isMobile ? 10 : 20, bottom: 35, left: isMobile ? 50 : 65 }}
				>
					<svelte:fragment
						slot="default"
						let:xScale
						let:yScale
						let:xDomain
						let:innerWidth
						let:innerHeight
						let:hover
						let:bandwidth
					>
						<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
						<BarStack data={stacked} x="label" {xScale} {yScale} {hover} radius={2} />
						{#each stacked as bar (bar.label)}
							{#each bar.segments as seg (seg.key)}
								{@const g = iconGeom(xScale, yScale, bar.label, seg, bandwidth)}
								{#if g.h >= 24 && bandwidth >= 24}
									<svelte:component
										this={ICONS[seg.key]}
										x={g.x}
										y={g.y}
										size={20}
										color="white"
										style="pointer-events: none"
										aria-hidden="true"
									/>
								{/if}
							{/each}
						{/each}
						<AxisY
							mode="labels"
							{yScale}
							{innerWidth}
							{innerHeight}
							format={(v) => formatNumber(v, 0)}
							unit=""
						/>
						<AxisX {xScale} {xDomain} {innerWidth} {innerHeight} format={String} />
					</svelte:fragment>

					<svelte:fragment slot="tooltip" let:hover>
						{#if hover.x !== null}
							{@const bar = stacked.find((s) => s.label === hover.x)}
							{#if bar}
								{@const reported = yearTotal(rows, bar.year, accounting)}
								<Tooltip
									visible
									x={hover.clientX}
									y={hover.clientY}
									title={bar.label}
									items={[
										...bar.segments.map((s) => ({
											label: s.label,
											value: formatT(s.value),
											color: s.color
										})),
										{
											label: 'Summe laut Hochschule',
											value: reported !== null ? formatT(reported) : '–'
										}
									]}
								/>
							{/if}
						{/if}
					</svelte:fragment>
				</Chart>
			</section>

			<!-- Hints -->
			{#if hints.length}
				<section aria-labelledby="ue-hints" class="text-sm">
					<h4 id="ue-hints" class="font-semibold mb-1">Hinweise</h4>
					<ul class="list-disc pl-5 space-y-1">
						{#each hints as hint}<li>{hint}</li>{/each}
					</ul>
				</section>
			{/if}
		{/if}

		<!-- University specific context -->
		{#if university.challenges?.length}
			<section aria-labelledby="ue-challenges">
				<h4 id="ue-challenges" class="font-semibold mb-2">Besondere Herausforderungen</h4>
				<ul class="list-disc pl-5 space-y-1">
					{#each university.challenges as challenge}<li>{challenge}</li>{/each}
				</ul>
			</section>
		{/if}

		{#if university.faq?.length}
			<section aria-labelledby="ue-faq" class="flex flex-col gap-2">
				<h4 id="ue-faq" class="font-semibold">Häufige Fragen</h4>
				{#each university.faq as item}
					<details class="rounded-xl bg-gray-100 dark:bg-gray-800 p-3">
						<summary class="cursor-pointer font-semibold">{item.question}</summary>
						<p class="mt-2 text-sm">{item.answer ?? 'Antwort folgt.'}</p>
					</details>
				{/each}
			</section>
		{/if}

		<!-- Links -->
		<div class="flex flex-col gap-1 text-sm text-gray-600 dark:text-gray-300">
			{#if university.website || university.sustainability_url}
				<p class="flex flex-wrap gap-x-4">
					{#if university.website}
						<a class="underline" href={university.website} target="_blank" rel="noopener noreferrer"
							>Website der Hochschule</a
						>
					{/if}
					{#if university.sustainability_url}
						<a
							class="underline"
							href={university.sustainability_url}
							target="_blank"
							rel="noopener noreferrer">Treibhausgasbilanz der Hochschule</a
						>
					{/if}
				</p>
			{/if}
			{#if sourceLinks.length}
				<p>
					Quelle:
					{#each sourceLinks as [href, label], i}
						{i ? ', ' : ''}<a class="underline" {href} target="_blank" rel="noopener noreferrer"
							>{label}</a
						>
					{/each}
				</p>
			{/if}
		</div>
	{/if}
</div>

<script lang="ts">
	// Where a university's emissions come from: one mini bar chart per sub-sector,
	// grouped by sector or scope, optionally comparing all reported years.
	import { page } from '$app/state';
	import { Toggle } from '$lib/components/ui';
	import Switch from '$lib/components/Switch.svelte';
	import IconArrowUp from '@tabler/icons-svelte-runes/icons/arrow-up';
	import IconArrowDown from '@tabler/icons-svelte-runes/icons/arrow-down';
	import IconArrowRight from '@tabler/icons-svelte-runes/icons/arrow-right';
	import { formatNumber, formatPercent } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import {
		fetchUniversityData,
		buildChartData,
		availableYears,
		hasBothAccountings,
		matchesAccounting,
		isCommuting,
		commutingMethodChange,
		comparisonBaseYear,
		CATEGORIES,
		SUBCATEGORY_LABELS,
		fetchSubcategoryInfo,
		ACCOUNTING_LABELS,
		SCOPE_LABELS,
		type AccountingType,
		type University,
		type EmissionRow
	} from '../universityEmissions/config';
	import { CATEGORY_ICONS as ICONS } from '../universityEmissions/icons';
	import { tint, shade, textOn } from '../universityEmissions/colors';
	import UniversityPicker from '../universityEmissions/UniversityPicker.svelte';
	import { onDestroy } from 'svelte';
	import { selection, selectedSlugNow } from '../universityEmissions/selection';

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
	let compareYears = false;
	let groupBy: 'category' | 'scope' = 'category';

	$: isMobile = containerWidth < 500;
	// Mini charts sit in a grid with `sm:grid-cols-2` (2 columns from 640px viewport width)
	let viewportWidth = 0;
	// Sub-sector whose "?" info box is open (category-key), only one at a time
	let openInfo: string | null = null;
	// Info texts from Directus (universities_subcategories), by sub-sector key
	let infoTexts: Record<string, { label: string; info: string }> = {};
	fetchSubcategoryInfo(fetch).then((texts) => (infoTexts = texts));
	$: gridCols = viewportWidth >= 640 ? 2 : 1;

	$: university = universities.find((u) => u.slug === selectedSlug) ?? null;
	$: rows = university ? emissions.filter((r) => r.university === university.id) : [];
	$: years = availableYears(rows);
	$: showAccountingSwitch = hasBothAccountings(rows);
	// No year choice: always the newest year of the selected university
	$: if (years.length && selectedYear !== years.at(-1)) {
		selectedYear = years.at(-1) ?? null;
	}

	type Dir = 'up' | 'down' | 'flat';
	const ARROW_ICONS = { up: IconArrowUp, down: IconArrowDown, flat: IconArrowRight };
	const SCOPE_HINTS: Record<number, string> = {
		1: 'Direkte Emissionen',
		2: 'Eingekaufte Energie',
		3: 'Indirekte Emissionen'
	};
	// Arrow shape carries the meaning; colour is only a secondary cue:
	// down = black, up = sector colour (light colours like the mobility yellow a bit darker)
	const trendClass = (d: Dir) =>
		d === 'up' ? '' : d === 'down' ? 'text-gray-900 dark:text-gray-100' : 'text-gray-600 dark:text-gray-300';
	const trendStyle = (d: Dir, color: string) =>
		d === 'up' ? `color: ${textOn(color) === '#ffffff' ? color : shade(color, 0.8)}` : undefined;

	// Year shades: selected year in full colour, other years as lighter tints (older = lighter).
	// Reactive so the template re-renders when the selected year or the year list changes
	$: yearStrength = (year: number) => {
		if (year === selectedYear) return 1;
		const i = years.indexOf(year);
		return 0.3 + 0.4 * (years.length > 1 ? i / (years.length - 1) : 1);
	};

	/** Change from the first year outside the pandemic to the last year with data (independent of the selected year). */
	function trendOf(byYear: Array<[number, number | null]>) {
		const valid = byYear.filter(([, v]) => v !== null) as Array<[number, number]>;
		if (valid.length < 2) return null;
		const base = comparisonBaseYear(valid.map(([y]) => y));
		const [fy, fv] = valid.find(([y]) => y === base) ?? valid[0];
		const [ly, lv] = valid[valid.length - 1];
		if (!fv) return null;
		const pct = ((lv - fv) / fv) * 100;
		const dir: Dir = Math.abs(pct) < 0.05 ? 'flat' : pct > 0 ? 'up' : 'down';
		const text = `${dir === 'up' ? '+' : dir === 'down' ? '−' : ''}${formatNumber(Math.abs(pct), 1)} %`;
		const word = dir === 'up' ? 'gestiegen' : dir === 'down' ? 'gesunken' : 'unverändert';
		return { dir, text, from: fy, label: `${word} (${text}) von ${fy} auf ${ly}` };
	}

	$: shownYears = compareYears ? years : selectedYear !== null ? [selectedYear] : [];

	// Commuting: by default one bar (staff + students), split on demand
	const COMMUTING_KEYS = ['commuting_staff', 'commuting_students'];
	let splitCommuting = false;
	// Change of the survey method: no percentage or arrow for commuting and its sector, and a footnote
	// when the years before and after it are compared
	$: methodChange = commutingMethodChange(rows);
	$: newCommutingMethod = compareYears ? methodChange : null;
	$: hasCommutingSplit = COMMUTING_KEYS.every((k) => rows.some((r) => r.subcategory === k));
	function mergeCommuting(input: EmissionRow[]): EmissionRow[] {
		const out = input.filter((r) => !COMMUTING_KEYS.includes(r.subcategory));
		const groups = new Map<string, EmissionRow[]>();
		for (const r of input.filter((r) => COMMUTING_KEYS.includes(r.subcategory))) {
			const k = `${r.year}|${r.type}`;
			groups.set(k, [...(groups.get(k) ?? []), r]);
		}
		for (const g of groups.values()) {
			const values = g.map((r) => r.value).filter((v): v is number => v !== null);
			out.push({
				...g[0],
				subcategory: 'commuting',
				value: values.length ? values.reduce((s, v) => s + v, 0) : null
			});
		}
		return out;
	}
	$: shapedRows = splitCommuting ? rows : mergeCommuting(rows);

	// Flat list of sub-sectors (with values for every year), then grouped by category or scope
	$: subSectors = (() => {
		const detail = shapedRows.filter((r) => r.category !== 'total' && matchesAccounting(r, accounting));
		const keys = [...new Set(detail.map((r) => `${r.category}|${r.subcategory}`))];
		return keys
			.map((k) => {
				const [category, key] = k.split('|');
				const own = detail.filter((r) => r.category === category && r.subcategory === key);
				const valueIn = (y: number) => {
					const r = own.find((r) => r.year === y);
					return r === undefined ? undefined : r.value;
				};
				return {
					category,
					key,
					scope: own.find((r) => r.scope)?.scope ?? null,
					type: own.find((r) => r.type)?.type ?? null,
					byYear: years.map((y) => [y, valueIn(y) ?? null] as [number, number | null]),
					bars: shownYears
						.filter((y) => valueIn(y) !== undefined)
						.map((y) => ({
							year: y,
							value: valueIn(y) as number | null,
							selected: y === selectedYear
						})),
					sortValue: valueIn(selectedYear as number) ?? -1,
					// no arrow for commuting if its survey method changed in between
					trend:
						methodChange && isCommuting(key)
							? null
							: trendOf(years.map((y) => [y, valueIn(y) ?? null] as [number, number | null]))
				};
			})
			.filter((i) => i.bars.length > 0);
	})();

	$: breakdown = (() => {
		const defs =
			groupBy === 'category'
				? CATEGORIES.map((c) => ({
						key: c.key,
						label: c.label,
						color: c.color,
						icon: ICONS[c.key],
						hint: '',
						match: (i: (typeof subSectors)[number]) => i.category === c.key
					}))
				: [1, 2, 3, 0].map((sc) => ({
						key: `scope${sc}`,
						label: sc ? SCOPE_LABELS[sc] : 'Zuordnung offen',
						color: '#6b7280',
						icon: null,
						hint: sc ? SCOPE_HINTS[sc] : '',
						match: (i: (typeof subSectors)[number]) => (i.scope ?? 0) === sc
					}));
		return defs
			.map((d) => {
				const items = subSectors.filter(d.match).sort((a, b) => b.sortValue - a.sortValue);
				const sumAt = (y: number) =>
					items.reduce((sum, i) => sum + (i.byYear.find(([yy]) => yy === y)?.[1] ?? 0), 0);
				const hasAt = (y: number) =>
					items.some((i) => i.byYear.find(([yy]) => yy === y)?.[1] != null);
				return {
					...d,
					items,
					total: sumAt(selectedYear as number),
					trend: trendOf(
						years.map((y) => [y, hasAt(y) ? sumAt(y) : null] as [number, number | null])
					)
				};
			})
			.filter((g) => g.items.length > 0);
	})();
	$: breakdownSum = breakdown.reduce((s, c) => s + c.total, 0);
	// Categories without any reported value (e.g. "nicht berichtet") go last, so the layout is not split by them
	$: orderedBreakdown = [
		...breakdown.filter((c) => c.items.some((i) => i.bars.some((b) => b.value !== null))),
		...breakdown.filter((c) => !c.items.some((i) => i.bars.some((b) => b.value !== null)))
	];

	// Shared scale: largest value of the shown year(s) – the selected year, or all years when comparing –
	// over both accounting methods, so switching the accounting never rescales
	$: maxItemValue = Math.max(
		1,
		...shapedRows
			.filter((r) => r.category !== 'total' && (compareYears || r.year === selectedYear))
			.map((r) => r.value ?? 0)
	);
	/** Round tick values 0, step, 2·step … ≤ max, with step a 1/2/5 × 10ⁿ value */
	function niceTicks(min: number, max: number, count: number) {
		const raw = (max - min) / count;
		const pow = 10 ** Math.floor(Math.log10(raw));
		const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
		const out: number[] = [];
		for (let t = min; t <= max + 1e-9; t += step) out.push(t);
		return out;
	}
	// Shared axis ticks for all sub-sector mini charts (fewer on narrow screens)
	// Scale end with ~20 % headroom, so the value label right of the longest bar never hits the trend arrow
	$: scaleMax = maxItemValue / 0.8;
	$: itemTicks = niceTicks(0, scaleMax, isMobile ? 3 : 4).filter((t) => t <= scaleMax);

	// Keep the Card's table download and the {{placeholders}} in its heading/text in sync with the selection
	$: if (university) onChartData?.(buildChartData(university, emissions, accounting, selectedYear));

	const share = (v: number) => (breakdownSum ? formatPercent((v / breakdownSum) * 100, 1) : '–');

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
			console.error('[UniversityEmissionsBreakdown] Error:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}
	load();
</script>

<svelte:window
	bind:innerWidth={viewportWidth}
	on:click={(e) => {
		// close the info box when clicking anywhere else
		if (openInfo && !(e.target instanceof Element && e.target.closest('[data-ue-info]'))) openInfo = null;
	}}
	on:keydown={(e) => e.key === 'Escape' && (openInfo = null)}
/>

<div bind:clientWidth={containerWidth} class="flex flex-col gap-4">
	{#if loading}
		<div class="h-[400px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if error}
		<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
	{:else if !university}
		<div class="h-[300px] flex items-center justify-center text-gray-500">Keine Daten verfügbar</div>
	{:else}
		<UniversityPicker
			idPrefix="ueb"
			{universities}
			{showAccountingSwitch}
			bind:selectedSlug
			bind:accounting
		/>

		{#if years.length === 0}
			<div class="h-[200px] flex items-center justify-center text-gray-500">
				Für diese Hochschule liegen noch keine Emissionsdaten vor.
			</div>
		{:else}
			<section class="flex flex-col gap-4" aria-label="Woher die Emissionen {selectedYear} kommen (t CO₂e)">
				<div class="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
					<div class="relative flex items-center gap-2">
						<Switch
							label="Gruppierung"
							views={[
								{ key: 'category', label: 'Sektor' },
								{ key: 'scope', label: 'Scope' }
							]}
							activeView={groupBy}
							on:itemClick={(e) => (groupBy = e.detail)}
						/>
						<!-- "?" explaining Scope 1, 2 and 3 (text: universities_subcategories, key "scopes") -->
						<button
							type="button"
							data-ue-info
							class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gray-300 text-xs font-bold leading-none text-white hover:bg-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-gray-600 dark:hover:bg-gray-500"
							aria-label={infoTexts.scopes?.label || 'Was heißt Scope 1, 2 und 3?'}
							aria-expanded={openInfo === 'scopes'}
							aria-controls="ueb-info-scopes"
							on:click={() => (openInfo = openInfo === 'scopes' ? null : 'scopes')}
						>?</button>
						{#if openInfo === 'scopes'}
							<div
								id="ueb-info-scopes"
								data-ue-info
								role="note"
								class="absolute left-0 top-full z-30 mt-2 w-80 sm:w-96 max-w-[90vw] rounded-lg border border-gray-200 bg-white p-3 text-sm font-normal text-gray-800 shadow-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
							>
								<p class="mb-1 font-semibold">
									{infoTexts.scopes?.label || 'Was heißt Scope 1, 2 und 3?'}
								</p>
								<p class="whitespace-pre-line">{infoTexts.scopes?.info || 'Erklärung folgt.'}</p>
							</div>
						{/if}
					</div>
					{#if years.length > 1}
						<Toggle label="Andere Jahre vergleichen" bind:checked={compareYears} />
					{/if}
				</div>

				<!-- Categories with up to 3 sub-sectors take half the width (one column), so small
				     categories sit side by side; larger ones span the full width with two columns -->
				<div class="grid gap-x-8 gap-y-5 sm:grid-cols-2">
				{#each orderedBreakdown as cat (cat.key)}
					{@const wide = gridCols > 1 && cat.items.length > 3}
					{@const rowsPerCol = wide ? Math.ceil(cat.items.length / gridCols) : cat.items.length}
					<!-- Background: between gray-50 and gray-100; labels and values inside use the same colour
					     to hide the grid lines behind them, so change all three together -->
					<!-- Header and chart share the grid rows with the neighbour (subgrid), so the header
					     lines stay level when one header wraps onto two lines -->
					<div
						class="sm:row-span-2 sm:grid sm:grid-rows-subgrid sm:gap-y-0 rounded-xl bg-[#f7f7f8] dark:bg-gray-800 p-3 sm:p-4 {wide
							? 'sm:col-span-2'
							: ''}"
					>
						<div
							class="flex items-center justify-between gap-4 text-sm font-semibold border-b border-gray-300 dark:border-gray-600 pb-1.5"
						>
							<span class="flex flex-wrap items-center gap-x-2 gap-y-1">
								{#if cat.icon}
									<span
										class="flex h-7 w-7 items-center justify-center rounded-full"
										style="background-color: {cat.color}"
										aria-hidden="true"
									>
										<svelte:component this={cat.icon} size={18} color="white" />
									</span>
								{/if}
								{cat.label}
								{#if cat.hint}
									<span class="font-normal text-gray-600 dark:text-gray-300">· {cat.hint}</span>
								{/if}
								<!-- Sector total next to the name; share only for a single year -->
								<span class="ml-1 flex flex-wrap items-center gap-x-1 font-normal tabular-nums text-gray-700 dark:text-gray-200">
									{formatNumber(cat.total, 0)} t CO₂e{#if !compareYears}&nbsp;· {share(cat.total)} der Gesamtemissionen{/if}
									{#if cat.trend && !(methodChange && cat.items.some((i) => isCommuting(i.key)))}
									<span
										class="ml-1 inline-flex items-center gap-0.5 {trendClass(cat.trend.dir)}"
										style={trendStyle(cat.trend.dir, cat.color)}
										title={cat.trend.label}
									>
										<svelte:component this={ARROW_ICONS[cat.trend.dir]} size={16} stroke={2.5} aria-hidden="true" />
										<span aria-hidden="true">{cat.trend.text} gegenüber {cat.trend.from}</span>
										<span class="sr-only">{cat.trend.label}</span>
									</span>
									{/if}
								</span>
								<!-- Year legend in the category colour, right of the total (only when comparing years) -->
								{#if compareYears && years.length > 1}
									<ul
										class="ml-6 flex flex-wrap items-center gap-x-4 gap-y-1 font-normal"
										aria-label="Jahre {cat.label}"
									>
										{#each years as y (y)}
											<li class="flex items-center gap-1.5 {y === selectedYear ? 'font-semibold' : ''}">
												<span
													class="inline-block h-3 w-6 rounded-sm"
													style="background-color: {tint(cat.color, yearStrength(y))}"
													aria-hidden="true"
												></span>
												{y}
											</li>
										{/each}
									</ul>
								{/if}
							</span>
							<!-- Commuting split right where commuting is shown (Mobilität, or Scope 3) -->
							{#if hasCommutingSplit && cat.items.some((i) => i.key.startsWith('commuting'))}
								<span class="shrink-0 font-normal">
									<Toggle label="Pendeln aufteilen" bind:checked={splitCommuting} />
								</span>
							{/if}
						</div>
						<!-- One wrapper for bars and footnote: the card has exactly two subgrid rows -->
						<div>
						<!-- Column-major order: largest items fill the left column top to bottom, then the right one -->
						<ul
							class="mt-2 grid content-start gap-x-8 gap-y-0 text-sm {wide ? 'grid-cols-2' : ''}"
							style={wide
								? `grid-auto-flow: column; grid-template-rows: repeat(${rowsPerCol}, auto)`
								: ''}
						>
							{#each cat.items as item, idx (item.category + item.key)}
								{@const color = CATEGORIES.find((c) => c.key === item.category)?.color ?? '#6b7280'}
								{@const hasAxis = (idx + 1) % rowsPerCol === 0 || idx === cat.items.length - 1}
								{@const infoId = `${item.category}-${item.key}`}
								<!-- Last item of a shorter column spans the remaining rows (aligned top), so its
								     axis does not make a row taller and open a gap in the other column -->
								{@const rowSpan = wide && hasAxis ? rowsPerCol - (idx % rowsPerCol) : 1}
								<!-- Sub-sectors stacked per grid column share one tonne scale: no gaps between
								     items, so the grid lines run through the whole column down to the axis -->
								<li
									class="relative flex flex-col gap-1.5 py-2 {rowSpan > 1 ? 'self-start' : ''}"
									style={rowSpan > 1 ? `grid-row: span ${rowSpan}` : undefined}
								>
									<div
										class="pointer-events-none absolute left-0 top-0 right-8"
										style="bottom: {hasAxis ? '1.25rem' : '0'}"
										aria-hidden="true"
									>
										{#each itemTicks as t (t)}
											<span
												class="absolute inset-y-0 w-px {t === 0
													? 'bg-gray-400 dark:bg-gray-500'
													: 'bg-gray-200 dark:bg-gray-700'}"
												style="left: {(t / scaleMax) * 100}%"
											></span>
										{/each}
									</div>
									<!-- Label sits right of the zero line; white background (only as wide as the
									     text) hides the grid lines behind long names -->
									<p
										class="relative self-start ml-1.5 rounded-sm bg-[#f7f7f8] dark:bg-gray-800 px-1 leading-tight font-medium"
									>
										{#if groupBy === 'scope'}
											<svelte:component this={ICONS[item.category]} size={14} {color} class="inline -mt-0.5 mr-0.5" aria-hidden="true" />
										{/if}
										{SUBCATEGORY_LABELS[item.key] ?? item.key}{newCommutingMethod && isCommuting(item.key) ? '*' : ''}
										{#if item.type}
											<span class="text-xs font-normal text-gray-600 dark:text-gray-300"
												>({ACCOUNTING_LABELS[item.type].toLowerCase()})</span
											>
										{/if}
										<!-- "?" opens a short explanation of the sub-sector -->
										<button
											type="button"
											data-ue-info
											class="ml-0.5 inline-flex h-4 w-4 -translate-y-px items-center justify-center rounded-full bg-gray-300 align-middle text-[10px] font-bold leading-none text-white hover:bg-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-gray-600 dark:hover:bg-gray-500"
											aria-label="Mehr zu {SUBCATEGORY_LABELS[item.key] ?? item.key}"
											aria-expanded={openInfo === infoId}
											aria-controls="ueb-info-{infoId}"
											on:click={() => (openInfo = openInfo === infoId ? null : infoId)}
										>?</button>
									</p>
									{#if openInfo === infoId}
										<div
											id="ueb-info-{infoId}"
											data-ue-info
											role="note"
											class="absolute left-1.5 top-8 z-30 w-80 sm:w-96 max-w-[95%] rounded-lg border border-gray-200 bg-white p-3 text-sm font-normal text-gray-800 shadow-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
										>
											<p class="mb-1 font-semibold">{SUBCATEGORY_LABELS[item.key] ?? item.key}</p>
											<p class="whitespace-pre-line">{infoTexts[item.key]?.info || 'Erklärung folgt.'}</p>
										</div>
									{/if}
									<div class="relative flex flex-col gap-0.5 pb-0.5">
										{#each item.bars as bar (bar.year)}
											{@const strength = yearStrength(bar.year)}
											{@const pct = bar.value ? (bar.value / scaleMax) * 100 : 0}
											<div
												class="relative grid grid-cols-[minmax(0,1fr)_1.25rem] items-center gap-x-3"
												title={compareYears ? String(bar.year) : undefined}
											>
												<span
													class="flex h-5 items-center {bar.selected
														? 'text-sm font-semibold'
														: 'text-xs'} tabular-nums leading-none"
												>
													{#if compareYears}<span class="sr-only">{bar.year}:</span>{/if}
													{#if bar.value !== null && bar.value > 0}
														<span
															class="block h-full shrink-0 rounded"
															style="width: max(2px, {pct}%); background-color: {tint(color, strength)}"
														>
																													</span>
													{/if}
													{#if bar.value === null}
														<span class="pl-1.5 font-normal text-gray-500 dark:text-gray-400">nicht berichtet</span>
													{:else}
														<!-- Value always right of the bar; white background hides grid lines -->
														<span class="ml-0.5 rounded bg-[#f7f7f8] dark:bg-gray-800 px-1.5 py-1 text-gray-900 dark:text-gray-100"
															>{formatNumber(bar.value, 0)}</span
														>
													{/if}
												</span>
												<span class="flex items-center justify-end">
													{#if bar.selected && item.trend}
														<span
															class={trendClass(item.trend.dir)}
															style={trendStyle(item.trend.dir, color)}
															title={item.trend.label}
														>
															<svelte:component this={ARROW_ICONS[item.trend.dir]} size={16} stroke={2.5} aria-hidden="true" />
															<span class="sr-only">{item.trend.label}</span>
														</span>
													{:else}
														<span class="w-4" aria-hidden="true"></span>
													{/if}
												</span>
											</div>
										{/each}
									</div>
									<!-- Tonne axis: only below the last mini chart of each grid column (shared scale) -->
									{#if hasAxis}
										<div
											class="relative mr-8 h-3.5 text-[11px] leading-none tabular-nums text-gray-500 dark:text-gray-400"
											aria-hidden="true"
										>
											{#each itemTicks as t, ti (t)}
												<span
													class="absolute top-0 whitespace-nowrap {ti === 0 ? '' : '-translate-x-1/2'}"
													style="left: {(t / scaleMax) * 100}%"
													>{formatNumber(t, 0)}{#if ti === itemTicks.length - 1}<!-- unit right of the last tick, number stays centred on its grid line --><span
															class="absolute left-full top-0 ml-1">t CO₂e</span
														>{/if}</span
												>
											{/each}
										</div>
									{/if}
								</li>
							{/each}
						</ul>
						{#if newCommutingMethod && cat.items.some((i) => isCommuting(i.key))}
							<p class="t-meta mt-3">* Hinweis: Methodikänderung ab {newCommutingMethod}</p>
						{/if}
						</div>
					</div>
				{/each}
				</div>
			</section>
		{/if}
	{/if}
</div>

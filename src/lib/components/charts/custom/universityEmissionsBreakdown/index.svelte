<script lang="ts">
	// Where a university's emissions come from: one mini bar chart per sub-sector,
	// grouped by sector or scope, optionally comparing all reported years.
	import { page } from '$app/state';
	import { Toggle } from '$lib/components/ui';
	import Switch from '$lib/components/Switch.svelte';
	import { IconArrowUp, IconArrowDown, IconArrowRight } from '@tabler/icons-svelte-runes';
	import { formatNumber, formatPercent } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import {
		fetchUniversityData,
		buildChartData,
		availableYears,
		hasBothAccountings,
		matchesAccounting,
		notReported,
		CATEGORIES,
		SUBCATEGORY_LABELS,
		ACCOUNTING_LABELS,
		SCOPE_LABELS,
		type AccountingType,
		type University,
		type EmissionRow
	} from '../universityEmissions/config';
	import { CATEGORY_ICONS as ICONS } from '../universityEmissions/icons';
	import UniversityPicker from '../universityEmissions/UniversityPicker.svelte';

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
	let compareYears = false;
	let groupBy: 'category' | 'scope' = 'category';

	$: isMobile = containerWidth < 500;

	$: university = universities.find((u) => u.slug === selectedSlug) ?? null;
	$: rows = university ? emissions.filter((r) => r.university === university.id) : [];
	$: years = availableYears(rows);
	$: showAccountingSwitch = hasBothAccountings(rows);
	$: if (years.length && (selectedYear === null || !years.includes(selectedYear))) {
		selectedYear = years.at(-1) ?? null;
	}

	type Dir = 'up' | 'down' | 'flat';
	const ARROW_ICONS = { up: IconArrowUp, down: IconArrowDown, flat: IconArrowRight };
	const SCOPE_HINTS: Record<number, string> = {
		1: 'Direkte Emissionen',
		2: 'Eingekaufte Energie',
		3: 'Indirekte Emissionen'
	};
	// Arrow shape carries the meaning; colour is only a secondary cue (increase = worse)
	const trendClass = (d: Dir) =>
		d === 'up'
			? 'text-red-700 dark:text-red-300'
			: d === 'down'
				? 'text-blue-700 dark:text-blue-300'
				: 'text-gray-600 dark:text-gray-300';

	// Year shades: selected year in full colour, other years as lighter tints (older = lighter)
	const hexToRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
	function tint(hex: string, strength: number) {
		const rgb = hexToRgb(hex).map((c) => Math.round(c * strength + 255 * (1 - strength)));
		return `rgb(${rgb.join(',')})`;
	}
	/** Text colour with the higher WCAG contrast on a background of `hex` tinted by `strength` */
	function textOn(hex: string, strength: number) {
		const lum = hexToRgb(hex)
			.map((c) => (c * strength + 255 * (1 - strength)) / 255)
			.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
		const l = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
		return 1.05 / (l + 0.05) >= (l + 0.05) / 0.062 ? '#ffffff' : '#111827';
	}
	// Reactive so the template re-renders when the selected year or the year list changes
	$: yearStrength = (year: number) => {
		if (year === selectedYear) return 1;
		const i = years.indexOf(year);
		return 0.3 + 0.4 * (years.length > 1 ? i / (years.length - 1) : 1);
	};

	/** Change between the first and the last year with data (independent of the selected year). */
	function trendOf(byYear: Array<[number, number | null]>) {
		const valid = byYear.filter(([, v]) => v !== null) as Array<[number, number]>;
		if (valid.length < 2) return null;
		const [fy, fv] = valid[0];
		const [ly, lv] = valid[valid.length - 1];
		if (!fv) return null;
		const pct = ((lv - fv) / fv) * 100;
		const dir: Dir = Math.abs(pct) < 0.5 ? 'flat' : pct > 0 ? 'up' : 'down';
		const text = `${pct > 0.5 ? '+' : pct < -0.5 ? '−' : ''}${formatNumber(Math.abs(pct), 0)} %`;
		const word = dir === 'up' ? 'gestiegen' : dir === 'down' ? 'gesunken' : 'unverändert';
		return { dir, label: `${word} (${text}) von ${fy} auf ${ly}` };
	}

	$: shownYears = compareYears ? years : selectedYear !== null ? [selectedYear] : [];

	// Flat list of sub-sectors (with values for every year), then grouped by category or scope
	$: subSectors = (() => {
		const detail = rows.filter((r) => r.category !== 'total' && matchesAccounting(r, accounting));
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
					trend: trendOf(years.map((y) => [y, valueIn(y) ?? null] as [number, number | null]))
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

	// Fixed scale: largest value of any year and any accounting method, so switching never rescales
	$: maxItemValue = Math.max(1, ...rows.filter((r) => r.category !== 'total').map((r) => r.value ?? 0));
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
	$: itemTicks = niceTicks(0, maxItemValue, isMobile ? 3 : 4).filter((t) => t <= maxItemValue);
	$: missing = selectedYear !== null ? notReported(rows, selectedYear) : [];

	// Keep the Card's table download and the {{placeholders}} in its heading/text in sync with the selection
	$: if (university) onChartData?.(buildChartData(university, emissions, accounting, selectedYear));

	const formatT = (v: number) => `${formatNumber(v, 0)} t`;
	const share = (v: number) => (breakdownSum ? formatPercent((v / breakdownSum) * 100, 0) : '–');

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
			console.error('[UniversityEmissionsBreakdown] Error:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}
	load();
</script>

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
			<section class="flex flex-col gap-4" aria-labelledby="ueb-heading">
				<h4 id="ueb-heading" class="font-semibold">
					Woher die Emissionen {selectedYear} kommen (t CO₂e)
				</h4>
				<div class="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
					<Switch
						label="Gruppierung"
						views={[
							{ key: 'category', label: 'Sektor' },
							{ key: 'scope', label: 'Scope' }
						]}
						activeView={groupBy}
						on:itemClick={(e) => (groupBy = e.detail)}
					/>
					{#if years.length > 1}
						<Toggle label="Andere Jahre vergleichen" bind:checked={compareYears} />
					{/if}
				</div>
				{#if compareYears && years.length > 1}
					<ul class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" aria-label="Jahre">
						{#each years as y (y)}
							<li class="flex items-center gap-1.5 {y === selectedYear ? 'font-semibold' : ''}">
								<span
									class="inline-block h-3 w-6 rounded-sm"
									style="background-color: {tint('#4b5563', yearStrength(y))}"
									aria-hidden="true"
								></span>
								{y}
							</li>
						{/each}
					</ul>
				{/if}

				{#each breakdown as cat (cat.key)}
					<div>
						<div
							class="flex items-center justify-between gap-4 text-sm font-semibold border-b border-gray-300 dark:border-gray-600 pb-1.5"
						>
							<span class="flex items-center gap-2">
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
							</span>
							<span class="flex items-center gap-1 tabular-nums">
								{formatT(cat.total)} · {share(cat.total)}
								{#if cat.trend}
									<span class={trendClass(cat.trend.dir)} title={cat.trend.label}>
										<svelte:component this={ARROW_ICONS[cat.trend.dir]} size={16} stroke={2.5} aria-hidden="true" />
										<span class="sr-only">{cat.trend.label}</span>
									</span>
								{/if}
							</span>
						</div>
						<ul class="mt-3 grid gap-3 text-sm sm:grid-cols-2">
							{#each cat.items as item (item.category + item.key)}
								{@const color = CATEGORIES.find((c) => c.key === item.category)?.color ?? '#6b7280'}
								<!-- Each sub-sector is a self-contained mini chart sharing one tonne scale -->
								<li
									class="flex flex-col gap-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3"
								>
									<p class="leading-tight font-medium">
										{#if groupBy === 'scope'}
											<svelte:component this={ICONS[item.category]} size={14} {color} class="inline -mt-0.5 mr-0.5" aria-hidden="true" />
										{/if}
										{SUBCATEGORY_LABELS[item.key] ?? item.key}
										{#if item.type}
											<span class="text-xs font-normal text-gray-600 dark:text-gray-300"
												>({ACCOUNTING_LABELS[item.type].toLowerCase()})</span
											>
										{/if}
									</p>
									<div class="relative flex flex-col gap-0.5 pb-0.5">
										<!-- Grid lines behind the bars, same ticks as the axis below -->
										<div class="pointer-events-none absolute inset-y-0 left-0 right-8" aria-hidden="true">
											{#each itemTicks as t (t)}
												<span
													class="absolute inset-y-0 w-px {t === 0
														? 'bg-gray-400 dark:bg-gray-500'
														: 'bg-gray-200 dark:bg-gray-700'}"
													style="left: {(t / maxItemValue) * 100}%"
												></span>
											{/each}
										</div>
										{#each item.bars as bar (bar.year)}
											{@const strength = yearStrength(bar.year)}
											{@const pct = bar.value ? (bar.value / maxItemValue) * 100 : 0}
											{@const inside = pct >= 22}
											<div
												class="relative grid grid-cols-[minmax(0,1fr)_1.25rem] items-center gap-x-3"
												title={compareYears ? String(bar.year) : undefined}
											>
												<span
													class="flex items-center {bar.selected
														? 'h-6 text-sm font-semibold'
														: 'h-4 text-xs'} tabular-nums leading-none"
												>
													{#if compareYears}<span class="sr-only">{bar.year}:</span>{/if}
													{#if bar.value !== null && bar.value > 0}
														<span
															class="flex h-full shrink-0 items-center justify-end rounded {inside ? 'px-1.5' : ''}"
															style="width: max(2px, {pct}%); background-color: {tint(color, strength)}; color: {textOn(color, strength)}"
														>
															{#if inside}{formatNumber(bar.value, 0)}{/if}
														</span>
													{/if}
													{#if bar.value === null}
														<span class="pl-1.5 font-normal text-gray-500 dark:text-gray-400">nicht berichtet</span>
													{:else if !inside}
														<span class="pl-1.5 text-gray-900 dark:text-gray-100">{formatNumber(bar.value, 0)}</span>
													{/if}
												</span>
												<span class="flex items-center justify-end">
													{#if bar.selected && item.trend}
														<span class={trendClass(item.trend.dir)} title={item.trend.label}>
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
									<!-- Tonne axis, aligned with the bar column -->
									<div
										class="relative mr-8 h-3.5 text-[11px] leading-none tabular-nums text-gray-500 dark:text-gray-400"
										aria-hidden="true"
									>
										{#each itemTicks as t, ti (t)}
											<span
												class="absolute top-0 whitespace-nowrap {ti === 0 ? '' : '-translate-x-1/2'}"
												style="left: {(t / maxItemValue) * 100}%">{formatNumber(t, 0)}</span
											>
										{/each}
									</div>
								</li>
							{/each}
						</ul>
					</div>
				{/each}

				{#if missing.length}
					<p class="text-sm text-gray-600 dark:text-gray-300">
						Nicht berichtet: {missing
							.map((r) => SUBCATEGORY_LABELS[r.subcategory] ?? r.subcategory)
							.join(', ')}. Diese Bereiche sind in der Summe nicht enthalten.
					</p>
				{/if}
			</section>
		{/if}
	{/if}
</div>

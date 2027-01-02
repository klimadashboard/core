<script lang="ts">
	// Emissions of one university over time (stacked by sector), with key figures and context.
	// The sub-sector breakdown lives in its own chart: universityEmissionsBreakdown.
	import { page } from '$app/state';
	import { Chart, AxisX, AxisY, Tooltip } from '$lib/components/charts/primitives';
	import Switch from '$lib/components/Switch.svelte';
	import { formatNumber } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import {
		fetchUniversityData,
		buildChartData,
		availableYears,
		hasBothAccountings,
		matchesAccounting,
		fillUniversityPlaceholders,
		sourcesOf,
		yearTotal,
		categoryTotal,
		isCommuting,
		commutingMethodChange,
		COVID_YEARS,
		CATEGORIES,
		SUBCATEGORY_LABELS,
		type AccountingType,
		type University,
		type EmissionRow
	} from './config';
	import { CATEGORY_ICONS as ICONS } from './icons';
	import UniversityPicker from './UniversityPicker.svelte';
	import EmissionLines from './EmissionLines.svelte';
	import { onDestroy } from 'svelte';
	import { selection, selectedSlugNow } from './selection';
	import { tint, textOn } from './colors';
	import IconArrowLeft from '@tabler/icons-svelte-runes/icons/arrow-left';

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

	$: isMobile = containerWidth < 500;

	// ── Derived state: always exactly one university ──
	$: university = universities.find((u) => u.slug === selectedSlug) ?? null;
	$: rows = university ? emissions.filter((r) => r.university === university.id) : [];
	$: years = availableYears(rows);
	$: showAccountingSwitch = hasBothAccountings(rows);
	// No year choice: always the newest year of the selected university
	$: if (years.length && selectedYear !== years.at(-1)) {
		selectedYear = years.at(-1) ?? null;
	}

	// Bar design: capped width, rounded top corners, thin gaps between the sectors
	const MAX_BAR_WIDTH = 140;
	const BAR_RADIUS = 8;
	const SEGMENT_GAP = 2;
	const clipId = `ue-bar-${Math.random().toString(36).slice(2, 9)}`; // unique per chart instance
	/** Bar outline from the baseline up to `top`, with only the top corners rounded */
	const barOutline = (x: number, top: number, w: number, bottom: number) => {
		const r = Math.max(0, Math.min(BAR_RADIUS, w / 2, bottom - top));
		return `M${x},${bottom}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${bottom}Z`;
	};

	// Position of a 20px icon centred in a stacked-bar segment
	const iconGeom = (xs: any, ys: any, label: string, seg: { y0: number; y1: number }, bw: number) => {
		const h = ys(seg.y0) - ys(seg.y1);
		return { h, x: (xs(label) ?? 0) + bw / 2 - 10, y: ys(seg.y1) + h / 2 - 10 };
	};

	// Years with preliminary values: marked "vorläufig" under the year on the x axis
	// (row notes are internal and not shown)
	$: estimateYears = new Set(rows.filter((r) => r.is_estimate).map((r) => r.year));

	// Pandemic years get a tinted background with a label; neighbouring bars share one band
	$: covidBands = years.reduce<Array<{ first: string; last: string }>>((bands, y, i) => {
		if (!COVID_YEARS.includes(y)) return bands;
		if (i > 0 && COVID_YEARS.includes(years[i - 1])) bands[bands.length - 1].last = String(y);
		else bands.push({ first: String(y), last: String(y) });
		return bands;
	}, []);

	// University text (universities.description) with {placeholders} filled from the data;
	// paragraphs are separated by blank lines. Replaces the bullet list of challenges when set.
	$: descriptionParagraphs = fillUniversityPlaceholders(university?.description ?? '', rows)
		.split(/\n\s*\n/)
		.map((p) => p.trim())
		.filter(Boolean);
	$: sourceLinks = sourcesOf(rows, selectedYear);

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

	// Drill-down: 'all' shows the main sectors; a category key shows that sector's sub-sectors
	let drill = 'all';
	$: if (drill !== 'all' && !legendItems.some((c) => c.key === drill)) drill = 'all';
	$: drillCat = CATEGORIES.find((c) => c.key === drill) ?? null;
	const subValue = (y: number, cat: string, sub: string, acc: AccountingType) =>
		rows
			.filter(
				(r) =>
					r.year === y &&
					r.category === cat &&
					r.subcategory === sub &&
					matchesAccounting(r, acc) &&
					r.value !== null
			)
			.reduce((s, r) => s + (r.value ?? 0), 0);
	// Sub-sectors of the drilled sector, largest first; shades from full colour to light tint
	$: subSeries = (() => {
		if (!drillCat) return [];
		const totals = new Map<string, number>();
		for (const r of rows)
			if (r.category === drillCat.key && matchesAccounting(r, accounting) && r.value !== null)
				totals.set(r.subcategory, (totals.get(r.subcategory) ?? 0) + (r.value ?? 0));
		const keys = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
		return keys.map((k, i) => {
			const strength = keys.length > 1 ? 1 - (0.65 * i) / (keys.length - 1) : 1;
			return {
				key: k,
				label: SUBCATEGORY_LABELS[k] ?? k,
				strength,
				color: tint(drillCat.color, strength),
				text: textOn(drillCat.color, strength)
			};
		});
	})();
	function handleBarClick({ x, yValue }: { x: any; yValue: number }) {
		const bar = stacked.find((s) => s.label === x);
		const seg = bar?.segments.find((s) => yValue >= s.y0 && yValue <= s.y1);
		if (seg) drill = seg.key;
	}

	// Commuting figures from before a change of the survey method are hatched
	$: newCommutingMethod = commutingMethodChange(rows);
	$: commutingBefore = (y: number) =>
		newCommutingMethod !== null && y < newCommutingMethod
			? rows
					.filter((r) => r.year === y && isCommuting(r.subcategory) && matchesAccounting(r, accounting))
					.reduce((s, r) => s + (r.value ?? 0), 0)
			: 0;
	$: showsHatching = stacked.some((b) => b.segments.some((s) => s.hatched > 0));

	// Tons, or each sector's share of the year's total. Shares always refer to all sectors (in the
	// drill-down: to the whole sector), so hiding a sector shortens the bar but keeps the percentages.
	let display: 'absolute' | 'percent' = 'absolute';
	$: isPercent = display === 'percent';

	// Stacked bars over time (main sectors, or the sub-sectors of the drilled sector)
	$: stacked = years.map((y) => {
		let acc = 0;
		const whole = (drillCat ? [drillCat] : CATEGORIES).reduce(
			(sum, c) => sum + categoryTotal(rows, y, c.key, accounting),
			0
		);
		const scale = isPercent ? (whole ? 100 / whole : 0) : 1;
		const parts = drillCat
			? subSeries.map((s) => ({
					key: s.key,
					label: s.label,
					color: s.color,
					text: s.text,
					value: subValue(y, drillCat.key, s.key, accounting),
					hatched:
						isCommuting(s.key) && commutingBefore(y) ? subValue(y, drillCat.key, s.key, accounting) : 0
				}))
			: visibleCategories.map((c) => ({
					key: c.key,
					label: c.label,
					color: c.color,
					text: '#ffffff',
					value: categoryTotal(rows, y, c.key, accounting),
					/** hatched part (t), drawn at the bottom of the segment */
					hatched: c.key === 'mobility' ? commutingBefore(y) : 0
				}));
		const segments = parts
			.map((p) => {
				const height = p.value * scale;
				const seg = {
					...p,
					hatched: p.hatched * scale,
					share: whole ? (p.value / whole) * 100 : 0,
					y0: acc,
					y1: acc + height
				};
				acc += height;
				return seg;
			})
			.filter((s) => s.value > 0);
		const tons = segments.reduce((sum, s) => sum + s.value, 0);
		return { label: String(y), year: y, total: acc, tons, segments };
	});
	// Axis maximum over both accounting methods, so switching never rescales
	$: yMax = isPercent
		? 100
		: Math.max(
			0,
			...(['location_based', 'market_based'] as AccountingType[]).flatMap((acc) =>
				years.map((y) =>
					drillCat
						? categoryTotal(rows, y, drillCat.key, acc)
						: visibleCategories.reduce((sum, c) => sum + categoryTotal(rows, y, c.key, acc), 0)
				)
			)
		) * 1.08;
	/** Shorten a label to fit `px` pixels (≈6px per character at 11px) */
	const fit = (label: string, px: number) => {
		const n = Math.floor((px - 8) / 6);
		return label.length <= n ? label : n > 3 ? label.slice(0, n - 1) + '…' : '';
	};

	// Keep the Card's table download and the {{placeholders}} in its heading/text in sync with the selection
	// The source is shown (linked) inside the chart, so the card footer gets none
	$: if (university) {
		const data = buildChartData(university, emissions, accounting, selectedYear);
		onChartData?.({ ...data, meta: { ...data.meta, source: undefined } });
	}

	const formatT = (v: number) => `${formatNumber(v, 0)} t`;
	const formatShare = (v: number) => (v > 0 && v < 0.5 ? '< 1 %' : `${formatNumber(v, 0)} %`);
	$: formatSegment = (s: { value: number; share: number }) =>
		isPercent ? `${formatShare(s.share)} (${formatT(s.value)})` : formatT(s.value);

	// Tooltip per year, the same for bars and lines
	$: tooltips = new Map(
		stacked.map((bar) => {
			const reported = yearTotal(rows, bar.year, accounting);
			return [
				bar.year,
				{
					title: COVID_YEARS.includes(bar.year) ? `${bar.label} (Covid-19)` : bar.label,
					items: [
						...bar.segments.map((s) => ({ label: s.label, value: formatSegment(s), color: s.color })),
						drillCat
							? { label: `Summe ${drillCat.label}`, value: formatT(bar.tons) }
							: { label: 'Summe laut Hochschule', value: reported !== null ? formatT(reported) : '–' }
					]
				}
			] as const;
		})
	);

	// Line view: needs at least two years to draw a line
	const MIN_LINE_YEARS = 2;
	// National target for all public universities (Universitätsentwicklungsplan); so far only public
	// universities are in the data. Shown with tons only: a share of emissions has no such target.
	const TARGET = {
		year: 2035,
		label: 'Ziel 2035 klimaneutral',
		source: ['(Gesamtösterreichischer', 'Universitätsentwicklungsplan', '2025–2030)']
	};
	let chartType: 'bars' | 'lines' = 'bars';
	$: canShowLines = years.length >= MIN_LINE_YEARS;
	$: showLines = canShowLines && chartType === 'lines';
	// One line per visible sector (or sub-sector of the drilled sector), from the same values as the bars
	$: lineSeries = (
		drillCat
			? subSeries.map((s) => ({ key: s.key, label: s.label, color: drillCat.color, fill: s.color, icon: undefined }))
			: visibleCategories.map((c) => ({
					key: c.key,
					label: c.label,
					color: c.color,
					fill: c.color,
					icon: ICONS[c.key]
				}))
	)
		.map((s) => ({
			...s,
			points: stacked.flatMap((bar) => {
				const seg = bar.segments.find((x) => x.key === s.key);
				return seg
					? [
							{
								year: bar.year,
								value: isPercent ? seg.share : seg.value,
								text: formatSegment(seg),
								dashed: seg.hatched > 0
							}
						]
					: [];
			})
		}))
		.filter((s) => s.points.length);
	// Like the bars: same axis for both accounting methods
	$: lineMax = isPercent
		? Math.max(1, ...lineSeries.flatMap((s) => s.points.map((p) => p.value))) * 1.05
		: Math.max(
				1,
				...(['location_based', 'market_based'] as AccountingType[]).flatMap((acc) =>
					years.flatMap((y) =>
						lineSeries.map((s) =>
							drillCat ? subValue(y, drillCat.key, s.key, acc) : categoryTotal(rows, y, s.key, acc)
						)
					)
				)
			) * 1.05;
	$: hasYearGaps = years.some((y, i) => i > 0 && y - years[i - 1] > 1);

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
			{showAccountingSwitch}
			bind:selectedSlug
			bind:accounting
		>
			{#if years.length}
				<Switch
					label="Darstellung"
					views={[
						{ key: 'absolute', label: 'Absolut' },
						{ key: 'percent', label: 'Prozent' }
					]}
					activeView={display}
					on:itemClick={(e) => (display = e.detail)}
				/>
			{/if}
			{#if canShowLines}
				<Switch
					label="Diagrammtyp"
					views={[
						{ key: 'bars', label: 'Balken' },
						{ key: 'lines', label: 'Linien' }
					]}
					activeView={chartType}
					on:itemClick={(e) => (chartType = e.detail)}
				/>
			{/if}
		</UniversityPicker>

		<!-- Chart and university text side by side on large screens, text below the chart on small ones;
		     without a text the chart keeps the full width -->
		<div
			class="grid grid-cols-1 gap-6 {years.length && (descriptionParagraphs.length || university.challenges?.length)
				? 'lg:grid-cols-2 lg:items-start lg:gap-8'
				: ''}"
		>
		{#if years.length === 0}
			<div class="h-[200px] flex items-center justify-center text-gray-500">
				Für diese Hochschule liegen noch keine Emissionsdaten vor.
			</div>
		{:else}
<!-- university.description is shown by the universityText chart (page block above) -->

			<!-- Development over time -->
			<section class="flex flex-col gap-2" aria-label="Entwicklung der Emissionen ({isPercent ? 'Anteile in Prozent' : 't CO₂e'})">
				{#if drillCat}
					<div class="flex">
						<button
							type="button"
							class="flex items-center gap-1 rounded-full px-2 py-1 -mx-2 text-sm font-medium hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
							on:click={() => (drill = 'all')}
						>
							<IconArrowLeft size={16} aria-hidden="true" />
							Alle Sektoren
						</button>
					</div>
					<!-- Sub-sector legend of the drilled sector -->
					<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
						<span class="flex items-center gap-1.5 font-semibold">
							<span
								class="flex h-5 w-5 items-center justify-center rounded-full"
								style="background-color: {drillCat.color}"
								aria-hidden="true"
							>
								<svelte:component this={ICONS[drillCat.key]} size={12} color="white" />
							</span>
							{drillCat.label}:
						</span>
						<ul class="contents">
							{#each subSeries as s (s.key)}
								<li class="flex items-center gap-1.5">
									<span
										class="inline-block h-3 w-3 rounded-sm"
										style="background-color: {s.color}; box-shadow: inset 0 0 0 1px {drillCat.color}"
										aria-hidden="true"
									></span>
									{s.label}
								</li>
							{/each}
						</ul>
					</div>
				{:else}
				<ul class="flex flex-wrap gap-x-2 gap-y-1 text-sm" aria-label="Kategorien ein- oder ausblenden">
					{#each legendItems as item (item.key)}
						{@const shown = !hiddenCategories.includes(item.key)}
						<li>
							<button
								type="button"
								class="flex items-center gap-1.5 rounded-full bg-gray-100 dark:bg-gray-800 py-1 pl-1.5 pr-2.5 hover:bg-gray-200 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {shown
									? ''
									: 'text-gray-600 dark:text-gray-400 line-through'}"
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
				{/if}
				{#if showLines}
					<EmissionLines
						series={lineSeries}
						{years}
						yMax={lineMax}
						{isPercent}
						{isMobile}
						{estimateYears}
						{covidBands}
						target={isPercent ? null : TARGET}
						{tooltips}
						onSelect={drillCat ? null : (key) => (drill = key)}
					/>
				{:else}
				<Chart
					onPointClick={drillCat ? null : handleBarClick}
					data={stacked}
					x="label"
					y="total"
					xType="band"
					height={300}
					yMin={0}
					{yMax}
					padding={0.35}
					margin={{ top: covidBands.length ? 24 : 15, right: isMobile ? 10 : 20, bottom: estimateYears.size ? 50 : 35, left: isMobile ? 50 : 65 }}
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
						<pattern
							id="{clipId}-hatch"
							patternUnits="userSpaceOnUse"
							width="7"
							height="7"
							patternTransform="rotate(45)"
						>
							<line x1="1" y1="0" x2="1" y2="7" stroke="#ffffff" stroke-width="2" stroke-opacity="0.75" />
						</pattern>
						{#each covidBands as band (band.first)}
							<!-- Reaches a little beyond the bars, but not to the neighbouring ones -->
							{@const pad = bandwidth * 0.2}
							{@const x0 = (xScale(band.first) ?? 0) - pad}
							{@const x1 = (xScale(band.last) ?? 0) + bandwidth + pad}
							<rect
								x={x0}
								y={-20}
								width={x1 - x0}
								height={innerHeight + 20}
								rx="6"
								class="fill-blue-600/10 dark:fill-blue-600/25"
							/>
							<text
								x={(x0 + x1) / 2}
								y={-6}
								text-anchor="middle"
								class="text-xs fill-gray-700 dark:fill-gray-200">Covid-19</text
							>
						{/each}
						<AxisY mode="grid" {yScale} {innerWidth} {innerHeight} />
						{@const barWidth = Math.min(bandwidth, MAX_BAR_WIDTH)}
						{#each stacked as bar (bar.label)}
							{@const barX = (xScale(bar.label) ?? 0) + (bandwidth - barWidth) / 2}
							<clipPath id="{clipId}-{bar.label}">
								<path d={barOutline(barX, yScale(bar.total), barWidth, yScale(0))} />
							</clipPath>
							<g
								clip-path="url(#{clipId}-{bar.label})"
								opacity={hover.x !== null && hover.x !== bar.label ? 0.4 : 1}
								class="transition-opacity duration-100"
							>
								{#each bar.segments as seg, i (seg.key)}
									{@const h = Math.max(0, yScale(seg.y0) - yScale(seg.y1))}
									<!-- The gap is taken from the upper segment; very thin segments stay visible -->
									<rect
										x={barX}
										y={yScale(seg.y1)}
										width={barWidth}
										height={i ? Math.max(h - SEGMENT_GAP, Math.min(h, 1)) : h}
										fill={seg.color}
									>
										<title>{seg.label}: {formatSegment(seg)}</title>
									</rect>
									{#if seg.hatched}
										{@const top = yScale(seg.y0 + seg.hatched)}
										<rect
											x={barX}
											y={top}
											width={barWidth}
											height={Math.max(0, yScale(seg.y0) - top - (i ? SEGMENT_GAP : 0))}
											fill="url(#{clipId}-hatch)"
										/>
									{/if}
								{/each}
							</g>
						{/each}
						{#each stacked as bar (bar.label)}
							{#each bar.segments as seg (seg.key)}
								{@const g = iconGeom(xScale, yScale, bar.label, seg, bandwidth)}
								{#if drillCat}
									<!-- Sub-sector name inside the segment (not colour alone) -->
									{@const withShare = `${seg.label} ${formatShare(seg.share)}`}
									{@const text =
										isPercent && fit(withShare, barWidth) === withShare ? withShare : fit(seg.label, barWidth)}
									{#if g.h >= 16 && text}
										<text
											x={g.x + 10}
											y={g.y + 10}
											dy="0.35em"
											text-anchor="middle"
											font-size="11"
											fill={seg.text}
											stroke={seg.hatched ? seg.color : 'none'}
											stroke-width="5"
											stroke-linejoin="round"
											paint-order="stroke"
											style="pointer-events: none"
											aria-hidden="true">{text}</text
										>
									{/if}
								{:else if g.h >= 24 && bandwidth >= 24}
									<!-- Percent view: share next to the icon, in narrow bars below it -->
									{@const beside = isPercent && barWidth >= 64}
									{@const below = isPercent && !beside && barWidth >= 32 && g.h >= 48}
									{@const iconX = beside ? g.x - 18 : g.x}
									{@const iconY = below ? g.y - 9 : g.y}
									{#if beside || below}
										<text
											x={beside ? g.x + 6 : g.x + 10}
											y={beside ? g.y + 10 : g.y + 21}
											dy="0.35em"
											text-anchor={beside ? 'start' : 'middle'}
											font-size={beside ? 14 : 12}
											font-weight="600"
											fill={textOn(seg.color, 1)}
											stroke={seg.hatched ? seg.color : 'none'}
											stroke-width="6"
											stroke-linejoin="round"
											paint-order="stroke"
											style="pointer-events: none">{formatShare(seg.share)}</text
										>
									{/if}
									{#if seg.hatched}
										<!-- Plain disc, so the icon stays readable on the hatching -->
										<circle
											cx={iconX + 10}
											cy={iconY + 10}
											r={Math.min(14, g.h / 2 - 1)}
											fill={seg.color}
											style="pointer-events: none"
										/>
									{/if}
									<svelte:component
										this={ICONS[seg.key]}
										x={iconX}
										y={iconY}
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
							format={(v) => (isPercent ? `${formatNumber(v, 0)} %` : formatNumber(v, 0))}
							unit={isPercent ? '' : 't CO₂e'}
							unitBelow={covidBands.length > 0}
						/>
						<AxisX {xScale} {xDomain} {innerWidth} {innerHeight} format={String} />
						{#each stacked.filter((b) => estimateYears.has(b.year)) as bar (bar.label)}
							<text
								x={(xScale(bar.label) ?? 0) + bandwidth / 2}
								y={innerHeight + 33}
								text-anchor="middle"
								class="text-xs italic fill-gray-500 dark:fill-gray-400">vorläufig</text
							>
						{/each}
					</svelte:fragment>

					<svelte:fragment slot="tooltip" let:hover>
						{#if hover.x !== null}
							{@const tip = tooltips.get(Number(hover.x))}
							{#if tip}
								<Tooltip visible x={hover.clientX} y={hover.clientY} title={tip.title} items={tip.items} />
							{/if}
						{/if}
					</svelte:fragment>
				</Chart>
				{/if}
				{#if showLines && hasYearGaps}
					<p class="t-meta">Punkte: Jahre mit Daten. Für die Jahre dazwischen liegen keine Werte vor.</p>
				{/if}
				{#if showsHatching && showLines}
					<p class="t-meta">
						* Gestrichelt: Pendeln vor {newCommutingMethod} mit anderer Erhebungsmethode, daher nicht direkt vergleichbar
					</p>
				{:else if showsHatching}
					<p class="t-meta flex items-start gap-2">
						<span
							class="mt-0.5 inline-block h-3 w-6 shrink-0 rounded-sm"
							style="background: repeating-linear-gradient(135deg, {CATEGORIES.find((c) => c.key === 'mobility')
								?.color} 0 3px, #ffffff 3px 5px)"
							aria-hidden="true"
						></span>
						Pendeln vor {newCommutingMethod}: andere Erhebungsmethode, daher nicht direkt vergleichbar
					</p>
				{/if}
			</section>
			<!-- Row notes (universities_emissions.note) are internal and not shown -->
		{/if}

		<!-- University specific context -->
		{#if descriptionParagraphs.length || university.challenges?.length}
			<section aria-labelledby="ue-challenges">
				<h4 id="ue-challenges" class="font-semibold mb-2">
					Herausforderungen &amp; Gegebenheiten an der {university.name}
				</h4>
				{#if descriptionParagraphs.length}
					{#each descriptionParagraphs as p}
						<p class="my-2 whitespace-pre-line">{p}</p>
					{/each}
				{:else}
					<ul class="list-disc pl-5 space-y-1">
						{#each university.challenges ?? [] as challenge}<li>{challenge}</li>{/each}
					</ul>
				{/if}
			</section>
		{/if}
		</div>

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
			{#if sourceLinks.length}
				<p>
					Quelle:
					{#each sourceLinks as { href, label }, i}
						{i ? ', ' : ''}{#if href}<a class="underline" {href} target="_blank" rel="noopener noreferrer"
								>{label}</a
							>{:else}{label}{/if}
					{/each}
				</p>
			{/if}
		</div>
	{/if}
</div>

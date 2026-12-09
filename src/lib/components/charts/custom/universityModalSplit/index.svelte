<script lang="ts">
	// How students and staff of one university get there (modal split): one 100 % bar per group.
	// Only universities with show_name can be selected; the selection is shared with the other
	// university charts on the page.
	import { onDestroy } from 'svelte';
	import { Select, Toggle } from '$lib/components/ui';
	import { formatNumber } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import TransportIcons from '../modalSplit/TransportIcons.svelte';
	import { textOn } from '../universityEmissions/colors';
	import { selection, selectedSlugNow } from '../universityEmissions/selection';
	import {
		fetchModalSplitData,
		namedUniversities,
		universitySplits,
		groupHistory,
		buildChartData,
		MODES,
		GROUP_LABELS,
		type ModalSplitRow
	} from './config';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	let rows: ModalSplitRow[] = [];
	let loading = true;
	let error: string | null = null;
	let selectedSlug = '';

	$: named = namedUniversities(rows);
	// Default: the page-wide selection if it is one of ours, otherwise the first named university
	$: if (named.length && !named.some((u) => u.slug === selectedSlug)) {
		selectedSlug = (named.find((u) => u.slug === selectedSlugNow()) ?? named[0]).slug;
	}
	$: university = named.find((u) => u.slug === selectedSlug) ?? null;
	$: splits = university ? universitySplits(rows, university.slug) : [];
	// All survey years per group (newest first); the toggle only appears when a group has more than one
	let compareYears = false;
	$: history = Object.fromEntries(
		splits.map((s) => [s.group, university ? groupHistory(rows, university.slug, s.group) : [s]])
	) as Record<string, typeof splits>;
	$: hasHistory = splits.some((s) => (history[s.group]?.length ?? 0) > 1);
	$: if (!hasHistory) compareYears = false;

	// Share the selection with the other university charts (year/accounting stay untouched)
	$: if (selectedSlug) selection.update((s) => (s.slug === selectedSlug ? s : { ...s, slug: selectedSlug }));
	onDestroy(
		selection.subscribe((s) => {
			// runs once immediately (before `named` exists); the initial pick happens after loading
			if (s.slug && s.slug !== selectedSlug && (named ?? []).some((u) => u.slug === s.slug)) selectedSlug = s.slug;
		})
	);

	// Keep the Card's table and {{placeholders}} in sync with the selection
	$: if (rows.length && university) onChartData?.(buildChartData(rows, university.slug));

	const describe = (s: (typeof splits)[number]) =>
		`${GROUP_LABELS[s.group]}, Erhebung ${s.year}: ` +
		MODES.map((m) => `${m.label} ${s.values[m.key] === null ? 'keine Angabe' : `${s.values[m.key]} %`}`).join(', ');

	async function load() {
		try {
			rows = await fetchModalSplitData(fetch);			if (!rows.length) onChartData?.(null);
		} catch (e) {
			console.error('[UniversityModalSplit] Error:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}
	load();
</script>

<div class="flex flex-col gap-4">
	{#if loading}
		<div class="h-[220px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if error}
		<div class="h-[220px] flex items-center justify-center text-red-500">{error}</div>
	{:else if !university || !splits.length}
		<div class="h-[220px] flex items-center justify-center text-gray-500">Keine Daten verfügbar</div>
	{:else}
		<div class="flex flex-col gap-3">
			<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<div class="min-w-0 w-fit max-w-full">
					<Select
						label="Hochschule"
						hideLabel
						bind:value={selectedSlug}
						small
						options={named.map((u) => ({ value: u.slug, label: u.name }))}
					/>
				</div>
				{#if hasHistory}
					<Toggle label="Andere Jahre vergleichen" bind:checked={compareYears} />
				{/if}
			</div>
			<ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Verkehrsmittel">
				{#each MODES as m (m.key)}
					<li class="flex items-center gap-1.5">
						<span
							class="flex h-5 w-5 items-center justify-center rounded-full text-white"
							style="background-color: {m.color}"
							aria-hidden="true"
						>
							<TransportIcons category={m.icon} size={12} />
						</span>
						{m.label}
					</li>
				{/each}
			</ul>
		</div>

		<ul class="flex flex-col gap-3 text-sm" aria-label="Modal Split {university.name}">
			{#each splits as s (s.group)}
				{@const surveys = compareYears ? (history[s.group] ?? [s]) : [s]}
				<li class="flex flex-col gap-1">
					{#each surveys as y (y.year)}<span class="sr-only">{describe(y)}</span>{/each}
					<span class="flex items-baseline gap-1.5" aria-hidden="true">
						<span class="font-semibold">{GROUP_LABELS[s.group]}{s.group === 'total' ? '*' : ''}</span>
						{#if !compareYears}
							<span class="text-xs text-gray-500 dark:text-gray-400">Erhebung {s.year}</span>
						{/if}
					</span>
					{#each surveys as y (y.year)}
						{@const sum = MODES.reduce((t, m) => t + (y.values[m.key] ?? 0), 0) || 100}
						<span class="flex items-center gap-2" aria-hidden="true">
							{#if compareYears}
								<span
									class="w-10 shrink-0 text-xs tabular-nums {y.year === s.year
										? 'font-semibold'
										: 'text-gray-500 dark:text-gray-400'}">{y.year}</span
								>
							{/if}
							<!-- Older surveys slightly lower, so the newest stands out -->
							<span class="flex min-w-0 flex-1 overflow-hidden rounded {y.year === s.year ? 'h-9' : 'h-7'}">
								{#each MODES as m (m.key)}
									{@const v = y.values[m.key]}
									{#if v}
										<span
											class="flex items-center justify-center gap-1 font-semibold tabular-nums {y.year === s.year
												? 'text-sm'
												: 'text-xs'}"
											style="width: {(v / sum) * 100}%; background-color: {m.color}; color: {textOn(m.color)}"
											title="{m.label} {y.year}: {formatNumber(v, 0)} %"
										>
											<!-- Only the share; the mode is shown by the legend (with icons) above -->
											{#if v >= 3}{formatNumber(v, 0)}&#8239;%{/if}
										</span>
									{/if}
								{/each}
							</span>
						</span>
					{/each}
				</li>
			{/each}
		</ul>

		{#if splits.some((s) => s.group === 'total')}
			<p class="text-xs text-gray-600 dark:text-gray-300">
				* Die Hochschule weist nur einen gemeinsamen Wert für Studierende und Bedienstete aus.
			</p>
		{/if}
	{/if}
</div>

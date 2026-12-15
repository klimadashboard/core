<script lang="ts" context="module">
	import {
		fetchHeatingData,
		getComparisonRegions,
		formatNumber,
		FOSSIL_TYPES as FOSSIL,
		type RegionWithDistance
	} from './config';

	/** Gas and oil share of a region; null without data. Cached: desktop and mobile list the same regions */
	const shareCache = new Map<string, Promise<number[] | null>>();
	function fossilShares(region: RegionWithDistance, allRegions: RegionWithDistance[]) {
		let hit = shareCache.get(region.id);
		if (!hit) {
			hit = fetchHeatingData(region, allRegions)
				.then(({ data }) =>
					data.length
						? FOSSIL.map((f) => data.find((d) => d.category === f.key)?.percentage ?? 0)
						: null
				)
				.catch(() => {
					shareCache.delete(region.id);
					return null;
				});
			shareCache.set(region.id, hit);
		}
		return hit;
	}
</script>

<script lang="ts">
	// Track and slides as plain divs: Splide gives each slide role="tabpanel", which is not
	// allowed on the <li> that SplideSlide renders (WCAG 4.1.2)
	import { Splide } from '@splidejs/svelte-splide';
	import { splideA11y } from '$lib/utils/splideI18n';
	import { textColorVars } from '$lib/utils/themedColor';

	/** The card's own region: listed first, so a click on it switches back */
	export let region: RegionWithDistance;
	export let allRegions: RegionWithDistance[];
	export let activeId: string | null;
	export let onSelect: (region: RegionWithDistance) => void;
	/** Swipeable pages of this many regions with pagination dots (mobile); 0 = plain list */
	export let perPage = 0;

	// Gas first, then oil, drawn as consecutive arcs on one ring
	const R = 15;
	const C = 2 * Math.PI * R;

	$: regions = [region, ...getComparisonRegions(region, allRegions)].filter(
		(r, i, list) => list.findIndex((o) => o.id === r.id) === i
	);

	$: pages = perPage
		? Array.from({ length: Math.ceil(regions.length / perPage) }, (_, i) =>
				regions.slice(i * perPage, (i + 1) * perPage)
			)
		: [];

	/** Gas and oil share per region id; undefined while loading, null without data */
	let shares: Record<string, number[] | null> = {};
	$: load(regions);

	let loadedFor: RegionWithDistance[] | null = null;
	function load(list: RegionWithDistance[]) {
		loadedFor = list;
		shares = {};
		for (const r of list) {
			fossilShares(r, allRegions).then((values) => {
				// Ignore answers for a list that has since been replaced
				if (loadedFor === list) shares = { ...shares, [r.id]: values };
			});
		}
	}

	function arcs(values: number[]) {
		let offset = 0;
		return values.map((pct, i) => {
			const length = (pct / 100) * C;
			const arc = {
				color: FOSSIL[i].color,
				dash: `${length.toFixed(2)} ${C.toFixed(2)}`,
				offset: (-offset).toFixed(2)
			};
			offset += length;
			return arc;
		});
	}
</script>

{#if perPage}
	<Splide
		hasTrack={false}
		options={{
			perPage: 1,
			gap: '0.75rem',
			pagination: true,
			arrows: false,
			...splideA11y(typeof document === 'undefined' ? 'de' : document.documentElement.lang, {
				label: 'Vergleich mit anderen Regionen'
			})
		}}
	>
		<div class="splide__track"><div class="splide__list">
			{#each pages as page}
				<div class="splide__slide">
					<ul class="grid gap-1">
						{#each page as r (r.id)}
							<li class="min-w-0">{@render row(r)}</li>
						{/each}
					</ul>
				</div>
			{/each}
		</div></div>
		<div class="splide__pagination mt-2"></div>
	</Splide>
{:else}
	<!-- Columns by the width of the chart card: one in the narrow third column of the wide layout -->
	<ul class="grid grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3 @5xl:grid-cols-1 gap-1">
		{#each regions as r (r.id)}
			<li class="min-w-0">{@render row(r)}</li>
		{/each}
	</ul>
{/if}

{#snippet row(r: RegionWithDistance)}
	{@const values = shares[r.id]}
	{@const active = r.id === activeId}
	<button
		type="button"
		class="group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:hover:bg-gray-800
					{active ? 'bg-gray-100 dark:bg-gray-800' : ''}"
		aria-pressed={active}
		onclick={() => onSelect(r)}
	>
		<svg
			viewBox="0 0 40 40"
			class="w-12 h-12 shrink-0 transition-transform duration-200 group-hover:scale-[1.06]"
			aria-hidden="true"
		>
			<circle
				cx="20"
				cy="20"
				r={R}
				fill="none"
				stroke-width="5"
				class="stroke-gray-200 dark:stroke-gray-700 {values === undefined ? 'animate-pulse' : ''}"
			/>
			{#if values}
				{#each arcs(values) as arc}
					<circle
						cx="20"
						cy="20"
						r={R}
						fill="none"
						stroke={arc.color}
						stroke-width="6"
						stroke-dasharray={arc.dash}
						stroke-dashoffset={arc.offset}
						transform="rotate(-90 20 20)"
					/>
				{/each}
			{/if}
		</svg>
		<span class="min-w-0 flex-1">
			<span
				class="block truncate text-sm {active
					? 'font-semibold text-gray-900 dark:text-white'
					: 'text-gray-700 dark:text-gray-300'}"
			>
				{r.name}
			</span>
			{#if values}
				<span class="block text-xs tabular-nums text-gray-500 dark:text-gray-400">
					{#each FOSSIL as f, i}
						{#if i > 0}<span aria-hidden="true">{' | '}</span><span class="sr-only">, </span>{/if}<span class="text-[color:var(--text-color)] dark:text-[color:var(--text-color-dark)]" style={textColorVars(f.color)}
							>{f.short} {formatNumber(values[i])} %</span
						>
					{/each}
				</span>
			{:else if values === null}
				<span class="block text-xs text-gray-500 dark:text-gray-400">Keine Daten</span>
			{/if}
		</span>
		{#if values}
			<span class="shrink-0 text-base font-semibold tabular-nums text-gray-900 dark:text-white">
				<span class="sr-only">, zusammen</span>
				{formatNumber(values[0] + values[1])} %
			</span>
		{/if}
	</button>
{/snippet}

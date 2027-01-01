<script lang="ts">
	// Carousel explaining the emission sub-sectors of the university charts: two cards at a time
	// (one on phones), advancing by itself, with a slider to jump to a card.
	// Texts come from Directus (universities_subcategories), the same texts as the "?" boxes.
	// Meant for a page block with "hidewrapper" (white panel); inside a Card it renders plainly.
	import { onDestroy, onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import IconPlug from '@tabler/icons-svelte-runes/icons/plug';
	import IconBuildingFactory2 from '@tabler/icons-svelte-runes/icons/building-factory-2';
	import IconSnowflake from '@tabler/icons-svelte-runes/icons/snowflake';
	import IconFlame from '@tabler/icons-svelte-runes/icons/flame';
	import IconGasStation from '@tabler/icons-svelte-runes/icons/gas-station';
	import IconPlane from '@tabler/icons-svelte-runes/icons/plane';
	import IconPlaneDeparture from '@tabler/icons-svelte-runes/icons/plane-departure';
	import IconBus from '@tabler/icons-svelte-runes/icons/bus';
	import IconBike from '@tabler/icons-svelte-runes/icons/bike';
	import IconWorld from '@tabler/icons-svelte-runes/icons/world';
	import IconCar from '@tabler/icons-svelte-runes/icons/car';
	import IconCrane from '@tabler/icons-svelte-runes/icons/crane';
	import IconAirConditioning from '@tabler/icons-svelte-runes/icons/air-conditioning';
	import IconDeviceLaptop from '@tabler/icons-svelte-runes/icons/device-laptop';
	import IconFileText from '@tabler/icons-svelte-runes/icons/file-text';
	import IconToolsKitchen2 from '@tabler/icons-svelte-runes/icons/tools-kitchen-2';
	import IconChevronLeft from '@tabler/icons-svelte-runes/icons/chevron-left';
	import IconChevronRight from '@tabler/icons-svelte-runes/icons/chevron-right';
	import IconPlayerPause from '@tabler/icons-svelte-runes/icons/player-pause';
	import IconPlayerPlay from '@tabler/icons-svelte-runes/icons/player-play';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import { CATEGORIES, SUBCATEGORY_LABELS, fetchSubcategoryInfo } from '../universityEmissions/config';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	const bare = onChartData === undefined;

	/** Order like the breakdown chart: sectors in CATEGORIES order, then their sub-sectors */
	const SUBSECTORS: Record<string, Array<{ key: string; icon: any }>> = {
		energy: [
			{ key: 'electricity', icon: IconPlug },
			{ key: 'district_heating', icon: IconBuildingFactory2 },
			{ key: 'district_cooling', icon: IconSnowflake },
			{ key: 'heat', icon: IconFlame },
			{ key: 'other_fuels', icon: IconGasStation }
		],
		mobility: [
			{ key: 'business_travel', icon: IconPlane },
			{ key: 'commuting_staff', icon: IconBus },
			{ key: 'commuting_students', icon: IconBike },
			{ key: 'staff_exchange', icon: IconPlaneDeparture },
			{ key: 'student_exchange', icon: IconWorld },
			{ key: 'fleet', icon: IconCar }
		],
		construction: [{ key: 'building_construction', icon: IconCrane }],
		materials: [
			{ key: 'refrigerants', icon: IconAirConditioning },
			{ key: 'it_equipment', icon: IconDeviceLaptop },
			{ key: 'paper', icon: IconFileText }
		],
		canteen: [{ key: 'canteen', icon: IconToolsKitchen2 }]
	};

	let texts: Record<string, { label: string; info: string }> = {};
	let loading = true;

	// Cards with a text, in breakdown order
	$: cards = CATEGORIES.flatMap((c) =>
		(SUBSECTORS[c.key] ?? [])
			.filter((s) => texts[s.key]?.info)
			.map((s) => ({
				key: s.key,
				icon: s.icon,
				color: c.color,
				category: c.label,
				title: texts[s.key].label || SUBCATEGORY_LABELS[s.key] || s.key,
				info: texts[s.key].info
			}))
	);

	// Layout: two cards side by side from 640 px, otherwise one
	let viewportWidth = 0;
	$: perView = viewportWidth >= 640 ? 2 : 1;
	$: maxStart = Math.max(0, cards.length - perView);
	let start = 0;
	$: if (start > maxStart) start = maxStart;
	$: visible = cards.slice(start, start + perView);

	// "mehr lesen": long texts are shortened until expanded
	const LONG = 260;
	let expanded: string | null = null;

	// Auto-advance (paused on hover, focus, interaction, expanded text or reduced motion)
	const INTERVAL = 8000;
	let playing = true;
	let hovered = false;
	let focused = false;
	let reducedMotion = false;
	let timer: ReturnType<typeof setInterval> | null = null;
	$: running = playing && !hovered && !focused && !expanded && !reducedMotion && cards.length > perView;
	$: if (typeof window !== 'undefined') {
		if (running && !timer) timer = setInterval(next, INTERVAL);
		if (!running && timer) {
			clearInterval(timer);
			timer = null;
		}
	}

	function next() {
		expanded = null;
		start = start + perView > maxStart ? (start >= maxStart ? 0 : maxStart) : start + perView;
	}
	function prev() {
		expanded = null;
		start = start === 0 ? maxStart : Math.max(0, start - perView);
	}
	function jump(e: Event) {
		expanded = null;
		start = Number((e.target as HTMLInputElement).value);
	}

	onMount(() => {
		reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (reducedMotion) playing = false;
	});
	onDestroy(() => timer && clearInterval(timer));

	fetchSubcategoryInfo(fetch).then((t) => {
		texts = t;
		loading = false;
	});
</script>

<svelte:window bind:innerWidth={viewportWidth} />

{#if loading}
	<div class={bare ? 'container my-4' : ''}>
		<div class="h-[220px] rounded-2xl bg-gray-100 dark:bg-gray-800 animate-pulse"></div>
	</div>
{:else if cards.length}
	<div class={bare ? 'container my-4' : ''}>
		<section
			class="flex flex-col gap-4 {bare
				? 'rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5'
				: ''}"
			aria-roledescription="Karussell"
			aria-label={bare ? undefined : 'Emissionssektoren erklärt'}
			aria-labelledby={bare ? 'uic-heading' : undefined}
			on:mouseenter={() => (hovered = true)}
			on:mouseleave={() => (hovered = false)}
			on:focusin={() => (focused = true)}
			on:focusout={() => (focused = false)}
		>
			{#if bare}
				<!-- Without a Card there is no card title, so the carousel names itself -->
				<h2 id="uic-heading" class="text-lg sm:text-xl font-semibold leading-tight">
					Emissionssektoren erklärt
				</h2>
			{/if}
			<!-- Cards (live region only while not auto-advancing, so screen readers are not flooded) -->
			<div
				class="grid gap-4 {perView === 2 ? 'grid-cols-2' : 'grid-cols-1'}"
				aria-live={running ? 'off' : 'polite'}
			>
				{#each visible as card (card.key)}
					{@const isLong = card.info.length > LONG}
					<article
						class="flex gap-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 p-4"
						aria-roledescription="Karte"
						aria-label="{card.title} ({cards.indexOf(card) + 1} von {cards.length})"
						in:fade={{ duration: reducedMotion ? 0 : 250 }}
					>
						<span
							class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
							style="background-color: {card.color}"
							aria-hidden="true"
						>
							<svelte:component this={card.icon} size={22} />
						</span>
						<div class="min-w-0">
							<p class="text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-gray-300">
								{card.category}
							</p>
							<h3 class="font-semibold leading-tight">{card.title}</h3>
							<p
								id="uic-text-{card.key}"
								class="mt-1 text-sm whitespace-pre-line {isLong && expanded !== card.key ? 'line-clamp-4' : ''}"
							>
								{card.info}
							</p>
							{#if isLong}
								<button
									type="button"
									class="mt-1 text-sm font-medium underline underline-offset-2 hover:text-gray-600 dark:hover:text-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
									aria-expanded={expanded === card.key}
									aria-controls="uic-text-{card.key}"
									on:click={() => (expanded = expanded === card.key ? null : card.key)}
								>
									{expanded === card.key ? 'weniger' : 'mehr lesen'}
								</button>
							{/if}
						</div>
					</article>
				{/each}
			</div>

			<!-- Controls: back, slider to jump to a card, forward, pause/play -->
			<div class="flex items-center gap-2">
				<button
					type="button"
					class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
					aria-label="Vorherige Erklärung"
					on:click={prev}
				>
					<IconChevronLeft size={18} aria-hidden="true" />
				</button>
				<input
					type="range"
					class="min-w-0 flex-1 accent-gray-700 dark:accent-gray-300"
					min="0"
					max={maxStart}
					step="1"
					value={start}
					aria-label="Erklärung auswählen"
					aria-valuetext="{cards[start]?.title} ({start + 1} von {cards.length})"
					on:input={jump}
				/>
				<button
					type="button"
					class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
					aria-label="Nächste Erklärung"
					on:click={next}
				>
					<IconChevronRight size={18} aria-hidden="true" />
				</button>
				<button
					type="button"
					class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
					aria-label={playing ? 'Automatisches Wechseln anhalten' : 'Automatisch wechseln'}
					aria-pressed={!playing}
					on:click={() => (playing = !playing)}
				>
					{#if playing}<IconPlayerPause size={16} aria-hidden="true" />{:else}<IconPlayerPlay size={16} aria-hidden="true" />{/if}
				</button>
			</div>
		</section>
	</div>
{/if}

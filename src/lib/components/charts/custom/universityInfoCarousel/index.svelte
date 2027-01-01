<script lang="ts">
	// Carousel explaining the emission sub-sectors of the university charts: two cards at a time
	// (one on phones), advancing by itself, with a slider to jump to a card.
	// Texts come from Directus (universities_subcategories), the same texts as the "?" boxes.
	// Meant for a page block with "hidewrapper" (white panel); inside a Card it renders plainly.
	import { onDestroy, onMount } from 'svelte';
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

	// All cards sit in one scrollable row. `start` is the first visible card (the target while
	// gliding), `pos` the current scroll position in cards (fractional), which moves the slider.
	let track: HTMLElement;
	let row: HTMLElement;
	let glide: Animation | null = null;
	let pos = 0;
	let frame = 0;
	let gliding = false;
	let dragging = false;
	let dragValue = 0;
	let touching = false;
	let announcement = '';

	const SOFT = 'cubic-bezier(0.45, 0, 0.15, 1)';
	const FOLLOW = 'ease-out';

	/** Distance between two neighbouring cards in px */
	function cardStep() {
		const [a, b] = row.children;
		return b ? b.getBoundingClientRect().left - a.getBoundingClientRect().left : track.clientWidth;
	}
	/** Scroll position as seen, including a running animation */
	function seenPosition() {
		return track.scrollLeft - new DOMMatrix(getComputedStyle(row).transform).m41;
	}
	function endGlide() {
		cancelAnimationFrame(frame);
		glide?.cancel();
		glide = null;
		gliding = false;
	}
	/** Stop where the cards are right now (the reader takes over) */
	function stopGlide() {
		if (!glide) return;
		const seen = seenPosition();
		endGlide();
		track.scrollLeft = seen;
	}
	// Scroll to the target at once and let the browser animate the row there from where it was:
	// a transform animation runs off the main thread and between pixels, so it stays smooth even
	// while the page is busy. Scrolling step by step from here stuttered.
	function glideTo(target: number, duration: number, easing = SOFT) {
		if (!track) return;
		const from = seenPosition();
		endGlide();
		const size = cardStep();
		const to = target * size;
		const settle = () => {
			track.style.scrollSnapType = dragging ? 'none' : '';
			pos = target;
		};
		// Snapping would pull the row away from positions between two cards
		track.style.scrollSnapType = 'none';
		track.scrollLeft = to;
		if (reducedMotion || Math.abs(to - from) < 1) return settle();

		gliding = true;
		const animation = row.animate(
			[{ transform: `translateX(${to - from}px)` }, { transform: 'translateX(0)' }],
			{ duration, easing }
		);
		glide = animation;
		animation.onfinish = () => {
			if (glide !== animation) return;
			endGlide();
			settle();
		};
		// The slider knob moves along
		const follow = () => {
			if (glide !== animation) return;
			pos = seenPosition() / size;
			frame = requestAnimationFrame(follow);
		};
		if (!dragging) frame = requestAnimationFrame(follow);
	}
	function goTo(index: number) {
		expanded = null;
		// longer ways (e.g. from the last card back to the first) get a little more time
		const way = Math.abs(index - pos);
		start = index;
		glideTo(index, Math.min(1600, 800 + way * 60));
	}
	// Moved by hand (swipe, trackpad): take over the card that is in front now
	function onScroll() {
		if (gliding || dragging) return;
		pos = track.scrollLeft / cardStep();
		start = Math.min(maxStart, Math.max(0, Math.round(pos)));
		const open = cards.findIndex((c) => c.key === expanded);
		if (open >= 0 && (open < start || open >= start + perView)) expanded = null;
	}
	// Keep the same card in front when the width changes. An observer instead of a `$:`
	// statement: scrolling changes the state again, which could restart such a statement forever.
	function keepAligned(node: HTMLElement) {
		let width = node.clientWidth;
		const observer = new ResizeObserver(() => {
			if (node.clientWidth === width) return;
			width = node.clientWidth;
			endGlide();
			node.scrollLeft = start * cardStep();
		});
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}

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
	$: running = playing && !hovered && !focused && !touching && !expanded && !reducedMotion && cards.length > perView;
	$: if (typeof window !== 'undefined') {
		if (running && !timer) timer = setInterval(next, INTERVAL);
		if (!running && timer) {
			clearInterval(timer);
			timer = null;
		}
	}

	function next() {
		goTo(start + perView > maxStart ? (start >= maxStart ? 0 : maxStart) : start + perView);
	}
	function prev() {
		goTo(start === 0 ? maxStart : Math.max(0, start - perView));
	}
	// Back/forward buttons: tell screen readers which cards are shown now
	function step(move: () => void) {
		move();
		announcement = cards
			.slice(start, start + perView)
			.map((c) => c.title)
			.join(', ');
	}
	// Slider: the cards follow while dragging and settle on the nearest one on release
	function drag(e: Event) {
		expanded = null;
		dragging = true;
		dragValue = Number((e.target as HTMLInputElement).value);
		start = Math.round(dragValue);
		glideTo(dragValue, 200, FOLLOW);
	}
	function release() {
		dragging = false;
		glideTo(start, 350, FOLLOW);
	}
	// The slider has no fixed steps, so the keys move card by card here
	function sliderKey(e: KeyboardEvent) {
		const target: Record<string, number> = {
			ArrowLeft: start - 1,
			ArrowDown: start - 1,
			ArrowRight: start + 1,
			ArrowUp: start + 1,
			PageDown: start - perView,
			PageUp: start + perView,
			Home: 0,
			End: maxStart
		};
		if (!(e.key in target)) return;
		e.preventDefault();
		goTo(Math.min(maxStart, Math.max(0, target[e.key])));
	}

	onMount(() => {
		reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (reducedMotion) playing = false;
	});
	onDestroy(() => {
		if (timer) clearInterval(timer);
		if (typeof window !== 'undefined') endGlide();
	});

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
			<p class="sr-only" aria-live="polite">{announcement}</p>
			<!-- Cards in one row; swiping snaps to the next card -->
			<div
				bind:this={track}
				use:keepAligned
				role="presentation"
				class="snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
				on:scroll={onScroll}
				on:wheel|passive={(e) => Math.abs(e.deltaX) > Math.abs(e.deltaY) && stopGlide()}
				on:touchstart|passive={() => {
					touching = true;
					stopGlide();
				}}
				on:touchend={() => (touching = false)}
				on:touchcancel={() => (touching = false)}
			>
				<div bind:this={row} class="flex gap-4 will-change-transform">
				{#each cards as card, i (card.key)}
					{@const isLong = card.info.length > LONG}
					<article
						class="flex shrink-0 snap-start gap-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 p-4 {perView === 2
							? 'w-[calc(50%-0.5rem)]'
							: 'w-full'}"
						aria-roledescription="Karte"
						aria-label="{card.title} ({i + 1} von {cards.length})"
						inert={i < start || i >= start + perView}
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
			</div>

			<!-- Controls: back, slider to jump to a card, forward, pause/play -->
			<div class="flex items-center gap-2">
				<button
					type="button"
					class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
					aria-label="Vorherige Erklärung"
					on:click={() => step(prev)}
				>
					<IconChevronLeft size={18} aria-hidden="true" />
				</button>
				<input
					type="range"
					class="min-w-0 flex-1 accent-gray-700 dark:accent-gray-300"
					min="0"
					max={maxStart}
					step="any"
					value={dragging ? dragValue : pos}
					aria-label="Erklärung auswählen"
					aria-valuetext="{cards[start]?.title} ({start + 1} von {cards.length})"
					on:input={drag}
					on:change={release}
					on:keydown={sliderKey}
				/>
				<button
					type="button"
					class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
					aria-label="Nächste Erklärung"
					on:click={() => step(next)}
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

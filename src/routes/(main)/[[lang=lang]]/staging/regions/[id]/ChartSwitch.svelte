<!--
	Staging: switch between two or three charts that share one place on the page.

	Built from the guidance of Apple HIG, GitHub Primer, Toyota CDS and WAI-ARIA:
	- It shows and hides content, so it is a tab list (role=tablist/tab/tabpanel), not a radio group.
	- Roving tabindex: Tab enters the control once; arrow keys, Home and End move between charts
	  and select at once (automatic activation; the charts are already rendered).
	- Equal-width segments, 36 px high (above the 24 px minimum target of WCAG 2.5.8, AA), min. 10rem
	  on sm+; on phones the control spans the width and labels may wrap instead of scrolling.
	- Selected state is shown by a raised, filled segment, not by colour alone.
	- The green segment slides to the chosen option with a slight spring
	  (450 ms). With reduced motion it is a short plain slide (150 ms): small, user-triggered and
	  confined to the control (WCAG 2.3.3 is AAA, so this stays within AA).
	- Visible focus ring for keyboard users only (focus-visible).
-->
<script>
	import { onMount, tick } from 'svelte';

	/** @type {Array<{ key: string, label: string }>} */
	export let items = [];
	/** @type {string} */
	export let active;
	/** Accessible name of the whole control */
	export let label = '';
	/** Prefix for tab and panel ids: tabs are `${idPrefix}-tab-${key}`, panels `${idPrefix}-panel-${key}` */
	export let idPrefix = 'chart-switch';
	/** Called with the key of the newly selected item */
	export let onSelect = (/** @type {string} */ key) => {};

	/** @type {HTMLButtonElement[]} */
	let buttons = [];

	$: activeIndex = Math.max(
		0,
		items.findIndex((i) => i.key === active)
	);

	// Sliding indicator: the green segment is one element that moves to the selected button.
	// Until it has been measured (SSR, first paint) the selected button carries the fill itself.
	/** @type {HTMLDivElement} */
	let track;
	/** @type {{ left: number, width: number } | null} */
	let indicator = null;

	function measure() {
		const el = buttons[activeIndex];
		if (el && el.offsetWidth) indicator = { left: el.offsetLeft, width: el.offsetWidth };
	}

	$: if (track) activeIndex, tick().then(measure);

	onMount(() => {
		measure();
		// Label widths change when the web font loads or the selected label turns bold
		const observer = new ResizeObserver(measure);
		observer.observe(track);
		buttons.forEach((b) => b && observer.observe(b));
		return () => observer.disconnect();
	});

	/** @param {number} index @param {boolean} [focus] */
	async function select(index, focus = false) {
		const item = items[index];
		if (!item) return;
		if (item.key !== active) onSelect(item.key);
		if (focus) {
			await tick();
			buttons[index]?.focus();
		}
	}

	/** @param {KeyboardEvent} event @param {number} index */
	function onKeydown(event, index) {
		const last = items.length - 1;
		/** @type {Record<string, number>} */
		const keys = {
			ArrowRight: index === last ? 0 : index + 1,
			ArrowDown: index === last ? 0 : index + 1,
			ArrowLeft: index === 0 ? last : index - 1,
			ArrowUp: index === 0 ? last : index - 1,
			Home: 0,
			End: last
		};
		const next = keys[event.key];
		if (next === undefined) return;
		event.preventDefault();
		select(next, true);
	}
</script>

<!--
	Look: segmented control. A light grey track holds the options; the selected one is a raised segment
	in the Klimadashboard green (#1d7a64, 5.2:1 with white text) with a soft shadow, the others are plain
	grey text. Selection is shown by fill, shadow and text colour, not by hue alone.
-->
<div
	bind:this={track}
	role="tablist"
	aria-label={label}
	aria-orientation="horizontal"
	class="relative grid sm:inline-grid w-full sm:w-auto grid-flow-col auto-cols-fr gap-1 p-1 rounded-xl bg-gray-100 dark:bg-white/5!"
>
	{#if indicator}
		<span
			aria-hidden="true"
			class="absolute top-1 bottom-1 left-0 rounded-lg bg-[#1d7a64] transition-[transform,width] duration-[450ms] ease-[cubic-bezier(0.34,1.36,0.64,1)] motion-reduce:duration-150 motion-reduce:ease-out"
			style="width: {indicator.width}px; transform: translateX({indicator.left}px);"
		></span>
	{/if}
	{#each items as item, index (item.key)}
		{@const selected = index === activeIndex}
		<button
			bind:this={buttons[index]}
			type="button"
			role="tab"
			id="{idPrefix}-tab-{item.key}"
			aria-selected={selected}
			aria-controls="{idPrefix}-panel-{item.key}"
			tabindex={selected ? 0 : -1}
			class="relative z-10 min-h-9 py-1.5 px-4 sm:px-6 sm:min-w-40 rounded-lg text-sm leading-tight text-center sm:whitespace-nowrap transition-colors duration-300 motion-reduce:duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#28a889] {selected
				? `text-white font-semibold dark:text-white! ${indicator ? 'bg-transparent' : 'bg-[#1d7a64] dark:bg-[#1d7a64]!'}`
				: 'bg-transparent font-medium text-gray-600 hover:text-gray-900 dark:text-gray-400! dark:hover:text-white!'}"
			onclick={() => select(index)}
			onkeydown={(e) => onKeydown(e, index)}
		>
			{item.label}
		</button>
	{/each}
</div>

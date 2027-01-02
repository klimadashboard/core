<!-- $lib/components/charts/primitives/Chart.svelte -->
<script lang="ts">
	import { onMount, setContext, tick } from 'svelte';
	import { writable } from 'svelte/store';
	import { scaleLinear, scaleBand } from 'd3-scale';
	import { min, max } from 'd3-array';
	import { page } from '$app/state';
	import { t } from '$lib/utils/t';
	import type { DataPoint, HoverState } from '../types';

	// Props
	export let data: DataPoint[] = [];
	export let x: string = 'x';
	export let y: string | string[] = 'y';
	export let height: number = 300;
	export let margin = { top: 15, right: 20, bottom: 35, left: 55 };
	export let xType: 'linear' | 'band' = 'linear';
	export let yMin: number | null = null;
	export let yMax: number | null = null;
	export let padding: number = 0.2;
	/** Linear x only: free space (px) left and right of the data, so marks do not touch the axis labels */
	export let xInset: number = 0;
	/** Linear x only: end of the axis beyond the last data point, e.g. a target year */
	export let xMax: number | null = null;
	/** Optional click handler: receives the hovered x value and the y value under the pointer */
	export let onPointClick:
		| ((p: { x: any; yValue: number; clientX: number; clientY: number }) => void)
		| null = null;
	/** Round the y-domain to nice values (for axes); turn off when values are labelled directly */
	export let nice: boolean = true;

	// State
	let containerEl: HTMLElement;
	let width = 0;
	let ready = false;
	let hover: HoverState = { x: null, clientX: 0, clientY: 0 };

	// Dimensions
	$: innerWidth = Math.max(0, width - margin.left - margin.right);
	$: innerHeight = Math.max(0, height - margin.top - margin.bottom);

	// X domain
	$: xValues = data.map((d) => d[x]);
	$: xDomain = xType === 'band' ? xValues : [min(xValues) ?? 0, xMax ?? max(xValues) ?? 1];

	// Y domain
	$: yFields = Array.isArray(y) ? y : [y];
	$: allYValues = data.flatMap((d) =>
		yFields
			.map((f) => d[f])
			.filter((v) => v != null && v !== '')
			.map((v) => Number(v))
			.filter((v) => Number.isFinite(v))
	);
	$: yDomain = [
		yMin ?? Math.min(0, min(allYValues) ?? 0),
		yMax ?? Math.max(0, max(allYValues) ?? 1)
	];

	// Highest data value, read by AxisY to decide where its unit fits. Only known for a single
	// y field: with several fields (e.g. stacked series) the drawn maximum can be their sum.
	const dataMax = writable<number | null>(null);
	setContext('chart-data-max', dataMax);
	$: dataMax.set(yFields.length === 1 && allYValues.length ? (max(allYValues) ?? null) : null);

	// Scales - only create when we have valid dimensions
	$: xScale =
		innerWidth > 0
			? xType === 'band'
				? scaleBand().domain(xDomain).range([0, innerWidth]).padding(padding)
				: scaleLinear().domain(xDomain).range([xInset, innerWidth - xInset])
			: null;

	$: yScale =
		innerHeight > 0
			? nice
				? scaleLinear().domain(yDomain).range([innerHeight, 0]).nice()
				: scaleLinear().domain(yDomain).range([innerHeight, 0])
			: null;

	$: bandwidth =
		xScale && xType === 'band'
			? ((xScale as any).bandwidth?.() ?? 0)
			: (innerWidth / Math.max(data.length, 1)) * (1 - padding);

	// Mouse handling
	function handleMouseMove(e: MouseEvent) {
		if (!containerEl || !xScale) return;
		const rect = containerEl.getBoundingClientRect();
		const mouseX = e.clientX - rect.left - margin.left;

		let closestX: any = null;
		if (xType === 'band') {
			const bandScale = xScale as ReturnType<typeof scaleBand>;
			const step = bandScale.step();
			if (step > 0) {
				const index = Math.floor(mouseX / step);
				const domain = bandScale.domain();
				if (index >= 0 && index < domain.length) {
					closestX = domain[index];
				}
			}
		} else {
			const linearScale = xScale as ReturnType<typeof scaleLinear>;
			const xVal = linearScale.invert(mouseX);
			let minDist = Infinity;
			for (const d of data) {
				const dist = Math.abs(d[x] - xVal);
				if (dist < minDist) {
					minDist = dist;
					closestX = d[x];
				}
			}
		}

		hover = { x: closestX, clientX: e.clientX, clientY: e.clientY };
	}

	function handleClick(e: MouseEvent) {
		if (!onPointClick || !containerEl || !yScale) return;
		handleMouseMove(e);
		const rect = containerEl.getBoundingClientRect();
		const mouseY = e.clientY - rect.top - margin.top;
		onPointClick({ x: hover.x, yValue: yScale.invert(mouseY), clientX: e.clientX, clientY: e.clientY });
	}

	function handleMouseLeave() {
		hover = { x: null, clientX: 0, clientY: 0 };
	}

	// Keyboard (WCAG 2.1.1): with a tooltip slot, the chart is one Tab stop and the arrow keys
	// step through the x values, showing the same tooltip as the mouse
	const hasTooltip = !!$$slots.tooltip;
	$: keyValues =
		xType === 'band'
			? (xDomain as unknown[])
			: [...new Set(xValues.filter((v) => v != null))].sort((a, b) => Number(a) - Number(b));

	function hoverAt(value: unknown) {
		if (!containerEl || !xScale) return;
		const rect = containerEl.getBoundingClientRect();
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const scale = xScale as any;
		const px: number =
			xType === 'band' ? (scale(value) ?? 0) + bandwidth / 2 : Number(scale(value));
		hover = {
			x: value,
			clientX: rect.left + margin.left + px,
			clientY: rect.top + margin.top + innerHeight / 3
		};
	}

	function handleKeydown(e: KeyboardEvent) {
		const n = keyValues.length;
		if (!n) return;
		const i = keyValues.indexOf(hover.x);
		let next: number;
		if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = i < 0 ? 0 : Math.min(i + 1, n - 1);
		else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = i < 0 ? n - 1 : Math.max(i - 1, 0);
		else if (e.key === 'Home') next = 0;
		else if (e.key === 'End') next = n - 1;
		else return;
		e.preventDefault();
		// An earlier Escape hid all tooltips; stepping on brings them back
		document.documentElement.classList.remove('kd-tooltips-hidden');
		hoverAt(keyValues[next]);
		announce();
	}

	// Screen readers get the tooltip text through a live region, only when stepping by keyboard
	// (the tooltip itself is portalled to <body> and only shown)
	let liveText = '';
	async function announce() {
		await tick();
		const tips = [...document.querySelectorAll<HTMLElement>('.kd-tooltip')];
		const text = tips.at(-1)?.innerText.replace(/\s+/g, ' ').trim();
		if (text) liveText = text;
	}

	onMount(() => {
		const measure = () => {
			if (containerEl) {
				const newWidth = containerEl.clientWidth;
				if (newWidth > 0) {
					width = newWidth;
					ready = true;
				}
			}
		};

		measure();

		// Also measure on next tick in case layout hasn't settled
		requestAnimationFrame(measure);

		const ro = new ResizeObserver(measure);
		if (containerEl) ro.observe(containerEl);

		return () => ro.disconnect();
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:this={containerEl}
	class="chart-container relative w-full select-none rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900"
	style="height: {height}px;"
	tabindex={hasTooltip ? 0 : undefined}
	role={hasTooltip ? 'group' : undefined}
	aria-label={hasTooltip ? t(page.data.translations, 'ui.chart.keyboardHint') === 'ui.chart.keyboardHint'
		? 'Diagramm: Pfeiltasten links und rechts zeigen die Werte einzeln an'
		: t(page.data.translations, 'ui.chart.keyboardHint') : undefined}
	on:keydown={hasTooltip ? handleKeydown : undefined}
	on:focus={() => {
		if (hasTooltip && hover.x == null && keyValues.length) {
			hoverAt(keyValues[keyValues.length - 1]);
			announce();
		}
	}}
	on:blur={() => {
		handleMouseLeave();
		liveText = '';
	}}
>
	{#if ready && width > 0 && innerWidth > 0 && height > 0 && xScale && yScale && data.length > 0}
		<svg {width} {height} class="overflow-visible">
			<g transform="translate({margin.left},{margin.top})">
				<slot
					{data}
					{x}
					{xScale}
					{yScale}
					{xDomain}
					{yDomain}
					{innerWidth}
					{innerHeight}
					{bandwidth}
					{hover}
				/>

				<rect
					width={innerWidth}
					height={innerHeight}
					fill="transparent"
					on:mousemove={handleMouseMove}
					on:mouseleave={handleMouseLeave}
					on:click={handleClick}
					style="cursor: {onPointClick ? 'pointer' : 'crosshair'};"
									role="presentation"
								/>
			</g>
		</svg>

		<slot name="tooltip" {hover} {data} {x} {xScale} {yScale} {margin} />
		{#if hasTooltip}
			<span class="sr-only" aria-live="polite">{liveText}</span>
		{/if}
	{:else if ready && data.length === 0}
		<div class="t-small flex items-center justify-center h-full">{t(page.data.translations, 'status.noData')}</div>
	{:else}
		<!-- Loading placeholder while measuring -->
		<div class="h-full bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{/if}
</div>

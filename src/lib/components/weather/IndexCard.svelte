<!-- One climate index (e.g. Hitzetage): selected year vs. reference average, with a trend arrow -->
<script lang="ts">
	import { formatNumber } from '$lib/utils/formatters';
	import type { ClimateIndex } from '$lib/weather/analysis';

	export let index: ClimateIndex;
	export let current: number | null;
	export let reference: number | null;
	/** e.g. "im Schnitt 1961–1990 bis 1.12." — shown after the index label */
	export let referenceLabel: string;
	/** e.g. "2026 bis 1.12." */
	export let currentLabel: string;

	// Arrow tilts up for more days, down for fewer (log scale, ±45°)
	$: angle =
		current == null || reference == null
			? 0
			: current > 0 && reference > 0
				? Math.max(-45, Math.min(45, -45 * Math.log2(current / reference)))
				: current > 0
					? -45
					: reference > 0
						? 45
						: 0;
	$: trend =
		current == null || reference == null
			? ''
			: Math.round(current) === Math.round(reference)
				? `Etwa so viele ${index.label} wie im Durchschnitt.`
				: `${current > reference ? 'Mehr' : 'Weniger'} ${index.label} als im Durchschnitt.`;
</script>

<!--
	Numbers use the index colour; in dark mode a lighter mix of it, since several index colours
	are too dark on a dark background.
-->
<div
	class="w-full rounded-sm overflow-hidden bg-gray-100 dark:bg-gray-900 flex flex-col justify-between"
	style="border: 2px solid {index.color}; --index-color: {index.color}"
>
	<div class="text-white px-3 py-2 leading-none flex items-center gap-1 flex-wrap w-full" style="background: {index.color}">
		<div class="text-lg leading-none">
			<h3 class="font-bold">{index.label}</h3>
			<p>{index.description}</p>
		</div>
		{#if reference != null}
			<svg
				class="ml-auto"
				width="24"
				height="24"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
				style="transform: rotate({angle}deg)"
			>
				<path d="M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0 -18" />
				<path d="M16 12l-4 -4" />
				<path d="M16 12h-8" />
				<path d="M12 16l4 -4" />
			</svg>
		{/if}
	</div>
	<div class="p-2 grid grid-cols-2 gap-2">
		<div class="flex items-end gap-2">
			<p class="text-6xl font-extralight tracking-tighter leading-[0.85em] tabular-nums text-(--index-color) dark:text-[color-mix(in_srgb,var(--index-color)_45%,white)]">
				{reference == null ? '–' : formatNumber(reference)}
			</p>
			<p class="leading-tight font-semibold text-balance min-w-0 text-gray-800 dark:text-gray-200">
				{reference == null ? 'kein Schnitt: zu viele Datenlücken' : referenceLabel}
			</p>
		</div>
		<div class="flex items-end gap-2">
			<p class="text-6xl font-extralight tracking-tighter leading-[0.85em] tabular-nums text-(--index-color) dark:text-[color-mix(in_srgb,var(--index-color)_45%,white)]">
				{current == null ? '–' : formatNumber(current)}
			</p>
			<p class="leading-tight font-semibold text-balance min-w-0 text-gray-800 dark:text-gray-200">
				{currentLabel}
			</p>
		</div>
	</div>
	{#if trend}<p class="sr-only">{trend}</p>{/if}
</div>

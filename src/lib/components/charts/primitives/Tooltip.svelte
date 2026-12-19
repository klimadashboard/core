<!-- $lib/components/charts/primitives/Tooltip.svelte -->
<script lang="ts">
	import { fade } from 'svelte/transition';
	import { browser } from '$app/environment';

	/** Is tooltip visible */
	export let visible: boolean = false;

	/** X position (client/viewport coordinates from e.clientX) */
	export let x: number = 0;

	/** Y position (client/viewport coordinates from e.clientY) */
	export let y: number = 0;

	/** Title */
	export let title: string = '';

	/** Items to display */
	export let items: Array<{
		label: string;
		value: string;
		color?: string;
		icon?: string;
		/** Zeile fett hervorheben (z. B. das gerade überfahrene Element) */
		highlight?: boolean;
		/** ersetzt die Standardfarbe des Werts (z. B. grün/rot für eine Veränderung) */
		valueClass?: string;
		/** Trennlinie über der Zeile (z. B. vor einer Summenzeile) */
		separator?: boolean;
	}> = [];

	/** Kleiner Hinweis unter den Zeilen; bricht um, statt den Tooltip zu verbreitern */
	export let note: string = '';

	let tooltipEl: HTMLElement;

	// Svelte action to portal element to document.body
	function portal(node: HTMLElement) {
		if (!browser) return;

		// Move to body to avoid CSS transform/filter issues with position:fixed
		document.body.appendChild(node);

		return {
			destroy() {
				if (node.parentNode) {
					node.parentNode.removeChild(node);
				}
			}
		};
	}

	// Position calculation
	function getStyle(x: number, y: number, el: HTMLElement | undefined): string {
		if (!browser) return `left: ${x}px; top: ${y}px;`;

		const offset = 12;
		const padding = 8;

		const vw = window.innerWidth;
		const vh = window.innerHeight;

		// Get tooltip dimensions (fallback if not yet measured)
		const tw = el?.offsetWidth || 150;
		const th = el?.offsetHeight || 80;

		let left = x + offset;
		let top = y + offset;

		// Flip horizontally if would overflow right
		if (left + tw + padding > vw) {
			left = x - tw - offset;
		}

		// Flip vertically if would overflow bottom
		if (top + th + padding > vh) {
			top = y - th - offset;
		}

		// Clamp to viewport
		left = Math.max(padding, Math.min(left, vw - tw - padding));
		top = Math.max(padding, Math.min(top, vh - th - padding));

		return `left: ${left}px; top: ${top}px;`;
	}

	$: style = getStyle(x, y, tooltipEl);
</script>

{#if visible && items.length > 0}
	<div
		use:portal
		bind:this={tooltipEl}
		class="kd-tooltip fixed z-[9999] bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg px-3 py-2 pointer-events-none whitespace-nowrap text-gray-900 dark:text-white"
		{style}
		role="tooltip"
		transition:fade={{ duration: 80 }}
	>
		{#if title}
			<div
				class="t-label mb-1 pb-1 border-b border-gray-100 dark:border-gray-700"
			>
				{title}
			</div>
		{/if}

		<div class="space-y-0.5">
			{#each items as item}
				<div
					class="flex items-center gap-2 t-small {item.separator
						? 'mt-1 pt-1 border-t border-gray-100 dark:border-gray-700'
						: ''}"
				>
					{#if item.icon}
						<span class="flex-shrink-0 text-gray-500 dark:text-gray-400">{@html item.icon}</span>
					{:else if item.color}
						<span
							class="w-2.5 h-2.5 rounded-sm flex-shrink-0"
							style="background-color: {item.color};"
						></span>
					{/if}
					<span
						class={item.highlight
							? 'font-semibold'
							: ''}>{item.label}:</span
					>
					<span
						class="font-semibold {item.valueClass ??
							''} ml-auto">{item.value}</span
					>
				</div>
			{/each}
		</div>

		{#if note}
			<div class="w-0 min-w-full whitespace-normal mt-1.5 t-meta">
				{note}
			</div>
		{/if}
	</div>
{/if}

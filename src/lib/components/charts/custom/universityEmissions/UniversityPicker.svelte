<script lang="ts">
	// University selector with the electricity accounting switch next to it (market- / location-based)
	// and a "?" explaining it (text: Directus universities_subcategories, key "accounting").
	// No year choice: the charts show all years side by side, figures refer to the newest year.
	// Shared by universityEmissions, universityEmissionsBreakdown and universityEmissionsKeyFigures.
	import { Select } from '$lib/components/ui';
	import Switch from '$lib/components/Switch.svelte';
	import { ACCOUNTING_LABELS, fetchSubcategoryInfo, type AccountingType, type University } from './config';

	export let universities: University[] = [];
	export let showAccountingSwitch = false;
	export let selectedSlug = '';
	export let accounting: AccountingType = 'market_based';
	/** Unique id prefix, so two charts on one page do not share element ids */
	export let idPrefix = 'ue';
	/** false: only the accounting switch (e.g. key figures that follow the page selection) */
	export let showSelect = true;

	const FALLBACK_LABEL = 'Was heißt marktbasiert und standortbasiert?';
	let info: { label: string; info: string } | null = null;
	let infoOpen = false;
	$: if (showAccountingSwitch && !info) fetchSubcategoryInfo(fetch).then((t) => (info = t.accounting ?? { label: '', info: '' }));

	function clickOutside(node: HTMLElement, cb: () => void) {
		const onClick = (e: MouseEvent) => !node.contains(e.target as Node) && cb();
		const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cb();
		document.addEventListener('click', onClick, true);
		document.addEventListener('keydown', onKey);
		return {
			destroy() {
				document.removeEventListener('click', onClick, true);
				document.removeEventListener('keydown', onKey);
			}
		};
	}
</script>

<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
	{#if showSelect}
		<!-- As wide as the longest university name, not the full card width -->
		<div class="min-w-0 w-fit max-w-full">
			<Select
				label="Hochschule"
				hideLabel
				bind:value={selectedSlug}
				small
				options={universities.map((u) => ({ value: u.slug, label: u.name }))}
			/>
		</div>
	{/if}
	<!-- Further controls of a single chart: next to the selector, the accounting switch then moves to
	     its own row below -->
	<slot />
	{#if showAccountingSwitch}
		<div class={$$slots.default ? 'basis-full' : ''}>
		<div class="relative flex w-fit max-w-full items-center gap-2" use:clickOutside={() => (infoOpen = false)}>
			<Switch
				label="Strombilanzierung"
				views={(['market_based', 'location_based'] as AccountingType[]).map((k) => ({
					key: k,
					label: ACCOUNTING_LABELS[k]
				}))}
				activeView={accounting}
				on:itemClick={(e) => (accounting = e.detail)}
			/>
			<button
				type="button"
				class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-300 text-xs font-bold leading-none text-white hover:bg-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-gray-600 dark:hover:bg-gray-500"
				aria-label={info?.label || FALLBACK_LABEL}
				aria-expanded={infoOpen}
				aria-controls="{idPrefix}-info-accounting"
				on:click={() => (infoOpen = !infoOpen)}
			>?</button>
			{#if infoOpen}
				<div
					id="{idPrefix}-info-accounting"
					role="note"
					class="absolute left-0 {showSelect && !$$slots.default ? 'sm:left-auto sm:right-0' : ''} top-full z-30 mt-2 w-80 sm:w-96 max-w-[90vw] rounded-lg border border-gray-200 bg-white p-3 text-sm font-normal text-gray-800 shadow-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
				>
					<p class="mb-1 font-semibold">{info?.label || FALLBACK_LABEL}</p>
					<p class="whitespace-pre-line">{info?.info || 'Erklärung folgt.'}</p>
				</div>
			{/if}
		</div>
		</div>
	{/if}
</div>

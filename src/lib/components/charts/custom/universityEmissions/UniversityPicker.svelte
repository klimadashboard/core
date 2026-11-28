<script lang="ts">
	// University selector with a settings dropdown (year, electricity accounting).
	// Shared by universityEmissions and universityEmissionsBreakdown.
	import { Select, RadioGroup } from '$lib/components/ui';
	import { IconAdjustmentsHorizontal } from '@tabler/icons-svelte-runes';
	import { ACCOUNTING_LABELS, type AccountingType, type University } from './config';

	export let universities: University[] = [];
	export let years: number[] = [];
	export let showAccountingSwitch = false;
	export let selectedSlug = '';
	export let selectedYear: number | null = null;
	export let accounting: AccountingType = 'market_based';
	/** Unique id prefix, so two charts on one page do not share element ids */
	export let idPrefix = 'ue';

	let settingsOpen = false;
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

<div class="flex items-end gap-3">
	<div class="min-w-0 flex-1 sm:max-w-sm">
		<Select
			label="Hochschule"
			hideLabel
			bind:value={selectedSlug}
			small
			options={universities.map((u) => ({ value: u.slug, label: u.name }))}
		/>
	</div>
	{#if years.length > 1 || showAccountingSwitch}
		<div class="relative" use:clickOutside={() => (settingsOpen = false)}>
			<button
				type="button"
				class="flex h-9 items-center gap-2 rounded-full border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
				aria-expanded={settingsOpen}
				aria-controls="{idPrefix}-settings"
				on:click={() => (settingsOpen = !settingsOpen)}
			>
				<IconAdjustmentsHorizontal size={18} aria-hidden="true" />
				<span class="max-sm:sr-only">Einstellungen</span>
			</button>
			{#if settingsOpen}
				<div
					id="{idPrefix}-settings"
					class="absolute right-0 top-full z-30 mt-2 flex w-72 max-w-[85vw] flex-col gap-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-lg"
				>
					{#if years.length > 1}
						<RadioGroup
							label="Bilanzjahr"
							bind:value={selectedYear}
							options={years.map((y) => ({ value: y, label: String(y) }))}
						/>
					{/if}
					{#if showAccountingSwitch}
						<RadioGroup
							label="Strombilanzierung"
							bind:value={accounting}
							options={(['market_based', 'location_based'] as AccountingType[]).map((k) => ({
								value: k,
								label: ACCOUNTING_LABELS[k]
							}))}
						/>
					{/if}
				</div>
			{/if}
		</div>
	{/if}
</div>

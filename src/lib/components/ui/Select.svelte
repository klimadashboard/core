<!--
	Unified Select dropdown — WCAG 2.1 AA compliant
	Uses native <select> for full keyboard + screen reader support.

	Usage:
		<Select label="Year" bind:value={year} options={yearOptions} />
		<Select label="Region" bind:value={region} options={regionOptions} hideLabel />
-->
<script lang="ts">
	import { createEventDispatcher } from 'svelte';

	export let label: string;
	export let value: any = '';
	export let options: Array<{ value: any; label: string; group?: string }> = [];
	export let hideLabel: boolean = false;
	export let disabled: boolean = false;
	export let id: string = `select-${Math.random().toString(36).slice(2, 8)}`;
	/** Kept for older callers: every dropdown now has the one size of the chart controls */
	export let small: boolean = false;

	const dispatch = createEventDispatcher();

	function handleChange(e: Event) {
		const target = e.target as HTMLSelectElement;
		value = target.value;
		dispatch('change', value);
	}

	$: grouped = options.some((o) => o.group);
	$: groups = grouped
		? [...new Set(options.map((o) => o.group))].filter(Boolean)
		: [];
</script>

<div class="flex flex-col gap-1">
	<label
		for={id}
		class="text-sm font-medium text-gray-700 dark:text-gray-300"
		class:sr-only={hideLabel}
	>
		{label}
	</label>

	<div class="relative">
		<select
			{id}
			{value}
			{disabled}
			on:change={handleChange}
			class="block w-full cursor-pointer appearance-none rounded-full border border-gray-300 bg-white py-1.5 pr-8 pl-3
				text-sm leading-5 font-medium text-gray-900 shadow-xs transition-colors hover:border-gray-400
				focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500
				dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 dark:hover:border-gray-500
				disabled:cursor-not-allowed disabled:opacity-50"
		>
			{#if grouped}
				{#each groups as group}
					<optgroup label={group}>
						{#each options.filter((o) => o.group === group) as opt}
							<option value={opt.value}>{opt.label}</option>
						{/each}
					</optgroup>
				{/each}
				{#each options.filter((o) => !o.group) as opt}
					<option value={opt.value}>{opt.label}</option>
				{/each}
			{:else}
				{#each options as opt}
					<option value={opt.value}>{opt.label}</option>
				{/each}
			{/if}
		</select>

		<!-- Same chevron as the region menu (RegionDrilldown) and the same height, font and border
		     as its button, so dropdowns, region menu and switches read as one set of controls -->
		<svg
			class="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-gray-500 dark:text-gray-400"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path d="m6 9 6 6 6-6" />
		</svg>
	</div>
</div>

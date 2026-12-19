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
		class="t-small"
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
			class="input input-sm block w-full"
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
	</div>
</div>

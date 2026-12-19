<!--
	Unified Checkbox — WCAG 2.1 AA compliant
	Native <input type="checkbox"> with proper label association.

	Usage:
		<Checkbox label="Per capita" bind:checked={perCapita} />
		<Checkbox label="Pro Kopf" bind:checked={perCapita}>
			<span slot="icon" class="flex" aria-hidden="true"><IconUsers size={18} /></span>
		</Checkbox>

	Optional `icon` slot: an icon or swatch between the box and the label.
	Optional default slot: a label with markup (e.g. a bold amount); `label` is the fallback.
	`multiline`: for labels that wrap, the box sits on the first line instead of the middle.
-->
<script lang="ts">
	import { createEventDispatcher } from 'svelte';

	export let label: string;
	export let checked: boolean = false;
	export let disabled: boolean = false;
	export let multiline: boolean = false;
	export let id: string = `cb-${Math.random().toString(36).slice(2, 8)}`;

	const dispatch = createEventDispatcher();

	function handleChange() {
		dispatch('change', checked);
	}
</script>

<label
	for={id}
	class="inline-flex gap-2 cursor-pointer {multiline ? 'items-start' : 'items-center select-none'}
		{disabled ? 'opacity-50 cursor-not-allowed' : ''}"
>
	<input
		{id}
		type="checkbox"
		bind:checked
		{disabled}
		on:change={handleChange}
		class="h-4 w-4 shrink-0 {multiline ? 'mt-0.5' : ''} rounded border-gray-300 dark:border-gray-600
			text-blue-600 dark:text-blue-400
			bg-white dark:bg-gray-800
			focus:ring-2 focus:ring-blue-500 focus:ring-offset-0"
	/>
	<slot name="icon" />
	<span class="t-small"><slot>{label}</slot></span>
</label>

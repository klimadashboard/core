<!--
	Ausklappbare Zeile wie die eingeklappten Grafiken auf den Regionsseiten (regions/[id]/+page.svelte):
	zu eine Karte mit Titel und rundem Chevron, offen der Inhalt und darunter ein Pill-Button zum Einklappen.
	Die Höhe animiert über grid-template-rows (0fr → 1fr), bei reduzierter Bewegung nur die Deckkraft.
	Der Inhalt wird erst beim ersten Aufklappen gerendert.
-->
<script lang="ts">
	import { tick, type Snippet } from 'svelte';

	let {
		title,
		meta = '',
		open = $bindable(false),
		showLabel = 'Anzeigen',
		hideLabel = 'Einklappen',
		children
	}: {
		title: string;
		/** Kleiner Zusatz rechts neben dem Titel, z. B. eine Anzahl */
		meta?: string;
		open?: boolean;
		showLabel?: string;
		hideLabel?: string;
		children: Snippet;
	} = $props();

	const id = `fold-${Math.random().toString(36).slice(2, 8)}`;
	let wrap: HTMLDivElement;
	let rendered = $state(false);
	$effect(() => {
		if (open) rendered = true;
	});

	async function unfold() {
		open = true;
		await tick();
		wrap?.focus({ preventScroll: true });
	}
	async function fold() {
		open = false;
		await tick();
		document.getElementById(`${id}-btn`)?.focus({ preventScroll: true });
	}
</script>

<div bind:this={wrap} tabindex="-1" class="focus:outline-none">
	{#if !open}
		<button
			type="button"
			id="{id}-btn"
			class="group w-full flex items-center justify-between gap-4 text-left rounded-xl border border-gray-200 bg-white px-4 py-4 sm:px-5 hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors motion-reduce:transition-none dark:bg-gray-900 dark:border-gray-800 dark:hover:border-gray-600"
			aria-expanded="false"
			aria-controls={id}
			onclick={unfold}
		>
			<span class="md:text-lg font-semibold text-gray-900 dark:text-white leading-tight text-balance">
				{title}
				{#if meta}<span class="ml-2 text-sm font-normal text-gray-500 dark:text-gray-400 tabular-nums">{meta}</span>{/if}
			</span>
			<span
				class="shrink-0 w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 text-gray-700 group-hover:bg-gray-200 group-hover:text-gray-900 transition-colors motion-reduce:transition-none dark:bg-gray-800 dark:text-gray-300 dark:group-hover:bg-gray-700 dark:group-hover:text-white"
				aria-hidden="true"
			>
				<svg viewBox="0 0 24 24" class="w-4 h-4 transition-transform group-hover:translate-y-0.5 motion-reduce:transition-none" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6" /></svg>
			</span>
			<span class="sr-only">{showLabel}</span>
		</button>
	{/if}
	<div
		{id}
		class="grid transition-[grid-template-rows,opacity] duration-500 ease-in-out motion-reduce:transition-opacity motion-reduce:duration-200 {open
			? 'grid-rows-[1fr] opacity-100'
			: 'grid-rows-[0fr] opacity-0'}"
		inert={!open}
	>
		<div class="min-h-0 overflow-hidden">
			{#if open}
				<p class="md:text-lg font-semibold leading-tight mb-3">
					{title}
					{#if meta}<span class="ml-2 text-sm font-normal text-gray-500 dark:text-gray-400 tabular-nums">{meta}</span>{/if}
				</p>
			{/if}
			{#if rendered}{@render children()}{/if}
			<div class="mt-3 flex justify-center">
				<button
					type="button"
					class="group pl-3.5 pr-2.5 py-1.5 flex items-center gap-2 rounded-full border border-gray-200 bg-gray-100 text-sm font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-200/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors motion-reduce:transition-none dark:bg-gray-800 dark:border-gray-700 dark:text-gray-300 dark:hover:text-white dark:hover:bg-gray-700"
					aria-expanded="true"
					aria-controls={id}
					onclick={fold}
				>
					<span>{hideLabel}</span>
					<svg viewBox="0 0 24 24" class="w-4 h-4 rotate-180 text-gray-500 group-hover:text-gray-800 dark:group-hover:text-white" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
				</button>
			</div>
		</div>
	</div>
</div>

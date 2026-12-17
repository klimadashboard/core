<script lang="ts">
	import { createEventDispatcher } from 'svelte';
	import { formatPopulation } from '$lib/utils/formatters';
	import type { SearchItem, SearchSection } from './searchClient';

	export let sections: SearchSection[] = [];
	export let activeIndex = -1;
	export let listboxId: string;
	export let labels: Record<string, string>;
	export let query = '';

	const dispatch = createEventDispatcher<{
		select: SearchItem;
		hover: number;
		clearRecent: void;
	}>();

	const ICONS: Record<string, string> = {
		region:
			'<path d="M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z"/>',
		page: '<path d="M4 4h6v6h-6z"/><path d="M14 4h6v6h-6z"/><path d="M4 14h6v6h-6z"/><path d="M14 14h6v6h-6z"/>',
		chart: '<path d="M4 19l16 0"/><path d="M4 15l4 -6l4 2l4 -5l4 4"/>',
		company:
			'<path d="M3 21l18 0"/><path d="M9 8l1 0"/><path d="M9 12l1 0"/><path d="M9 16l1 0"/><path d="M14 8l1 0"/><path d="M14 12l1 0"/><path d="M14 16l1 0"/><path d="M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16"/>',
		policy:
			'<path d="M9 11l3 3l8 -8"/><path d="M20 12v6a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h9"/>',
		university: '<path d="M22 9l-10 -4l-10 4l10 4l10 -4v6"/><path d="M6 10.6v5.4a6 3 0 0 0 12 0v-5.4"/>',
		recent: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0"/><path d="M12 7v5l3 3"/>'
	};

	const ICON_STYLE: Record<string, string> = {
		region: 'bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200',
		page: 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200',
		chart: 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200',
		company: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
		policy: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100',
		university: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
		recent: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
	};

	/** Splits the title around the typed text, so the match can be emphasised. */
	function highlight(title: string, q: string) {
		const needle = q.trim().toLowerCase();
		const i = needle ? title.toLowerCase().indexOf(needle) : -1;
		if (i < 0) return { before: title, match: '', after: '' };
		return { before: title.slice(0, i), match: title.slice(i, i + needle.length), after: title.slice(i + needle.length) };
	}

	function iconKey(item: SearchItem) {
		return item.meta?.recent ? 'recent' : item.type;
	}

	// Global option index across all sections (for aria-activedescendant + keyboard).
	$: offsets = sections.reduce<number[]>((acc, s, i) => {
		acc.push(i === 0 ? 0 : acc[i - 1] + sections[i - 1].items.length);
		return acc;
	}, []);
</script>

<div id={listboxId} role="listbox" aria-label={labels.search} class="py-1">
	{#each sections as section, si (section.key)}
		<div role="group" aria-labelledby="{listboxId}-g-{section.key}" class="px-2 pb-2 pt-1">
			<div class="flex items-center justify-between px-2 py-1.5">
				<h3
					id="{listboxId}-g-{section.key}"
					class="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-400"
				>
					{section.label}
					{#if section.total && section.total > section.items.length}
						<span class="font-normal normal-case tracking-normal">· {section.total} {labels.resultsCount}</span>
					{/if}
				</h3>
				{#if section.key === 'recent'}
					<button
						type="button"
						class="text-xs text-gray-600 underline-offset-2 hover:underline dark:text-gray-400 cursor-pointer"
						on:mousedown|preventDefault
						on:click={() => dispatch('clearRecent')}>{labels.clearRecent}</button
					>
				{/if}
			</div>

			{#if section.key === 'suggestTopics'}
				<!-- Topics as chips: quick to scan, still keyboard options -->
				<div class="flex flex-wrap gap-2 px-2 pb-1">
					{#each section.items as item, ii}
						{@const index = offsets[si] + ii}
						<a
							href={item.url}
							id="{listboxId}-o-{index}"
							role="option"
							aria-selected={index === activeIndex}
							tabindex="-1"
							class="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition
								{index === activeIndex
								? 'border-blue-600 bg-blue-50 text-blue-900 dark:border-blue-400 dark:bg-blue-900/40 dark:text-white'
								: 'border-gray-300 text-gray-800 hover:border-gray-500 dark:border-gray-700 dark:text-gray-200'}"
							on:mousemove={() => index !== activeIndex && dispatch('hover', index)}
							on:click|preventDefault={() => dispatch('select', item)}
						>
							<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{@html ICONS.page}</svg>
							{item.title}
						</a>
					{/each}
				</div>
			{:else}
				<ul class="space-y-0.5">
					{#each section.items as item, ii (item.url + ii)}
						{@const index = offsets[si] + ii}
						{@const h = highlight(item.title, query)}
						<li>
							<a
								href={item.url}
								id="{listboxId}-o-{index}"
								role="option"
								aria-selected={index === activeIndex}
								tabindex="-1"
								class="group flex items-center gap-3 rounded-xl px-2 py-2 transition
									{index === activeIndex ? 'bg-gray-100 dark:bg-gray-800' : ''}"
								on:mousemove={() => index !== activeIndex && dispatch('hover', index)}
								on:click|preventDefault={() => dispatch('select', item)}
							>
								{#if item.type === 'company' && item.meta?.logo}
									<span class="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white p-1 dark:border-gray-700">
										<img src={item.meta.logo} alt="" class="max-h-full max-w-full object-contain" loading="lazy" />
									</span>
								{:else}
									<span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg {ICON_STYLE[iconKey(item)] ?? ICON_STYLE.page}">
										<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{@html ICONS[iconKey(item)] ?? ICONS.page}</svg>
									</span>
								{/if}

								<span class="min-w-0 flex-1">
									<span class="flex items-center gap-2">
										<span class="truncate font-semibold text-gray-900 dark:text-white"
											>{h.before}{#if h.match}<mark class="rounded-sm bg-yellow-200/70 text-inherit dark:bg-yellow-500/30">{h.match}</mark>{/if}{h.after}</span
										>
										{#if item.type === 'region' && item.meta?.layerLabel}
											<span class="shrink-0 rounded-md border border-gray-300 px-1.5 text-xs text-gray-700 dark:border-gray-600 dark:text-gray-300">{item.meta.layerLabel}</span>
										{:else if item.type === 'chart'}
											<span class="shrink-0 rounded-md border border-gray-300 px-1.5 text-xs text-gray-700 dark:border-gray-600 dark:text-gray-300">{labels.chart}</span>
										{:else if item.type === 'policy' && item.meta?.status && labels['status_' + item.meta.status]}
											<span class="shrink-0 rounded-md border border-amber-400 px-1.5 text-xs text-amber-900 dark:border-amber-600 dark:text-amber-100">{labels['status_' + item.meta.status]}</span>
										{/if}
									</span>
									<span class="block truncate text-sm text-gray-600 dark:text-gray-400">
										{#if item.type === 'chart' && item.subtitle}
											{labels.on} {item.subtitle}
										{:else if item.type === 'company' && item.meta?.goal}
											{labels.neutralBy} {item.meta.goal}
										{:else if item.type === 'page' && item.meta?.description}
											{item.subtitle ? item.subtitle + ' · ' : ''}{item.meta.description}
										{:else}
											{item.subtitle ?? ''}
										{/if}
									</span>
								</span>

								{#if item.type === 'region' && item.meta?.population}
									<span class="hidden shrink-0 text-right text-sm tabular-nums text-gray-600 dark:text-gray-400 sm:block">
										{formatPopulation(item.meta.population)} {labels.inhabitants}
									</span>
								{/if}
								{#if item.meta?.external}
									<span class="flex shrink-0 items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
										<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6" /><path d="M11 13l9 -9" /><path d="M15 4h5v5" /></svg>
										<span class="hidden sm:inline">{item.meta.external}</span>
									</span>
								{/if}
								<svg class="h-4 w-4 shrink-0 text-gray-400 {index === activeIndex ? 'opacity-100' : 'opacity-0'}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6l-6 6" /></svg>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/each}
</div>

<script lang="ts">
	import { createEventDispatcher, onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import SearchResults from './SearchResults.svelte';
	import { buildSections, createSearch, searchLabels, type SearchItem } from './searchClient';
	import { addRecent, clearRecent, getRecent, type RecentSearchItem } from '$lib/stores/search';

	/** 'overlay': results always visible (command palette). 'inline': dropdown under the field. */
	export let variant: 'overlay' | 'inline' = 'overlay';
	export let lang = 'de';
	export let autofocus = false;
	export let placeholder: string | undefined = undefined;

	const dispatch = createEventDispatcher<{ close: void; navigate: SearchItem }>();
	const uid = `search-${Math.random().toString(36).slice(2, 8)}`;
	const listboxId = `${uid}-list`;

	$: labels = searchLabels(lang);
	const { state, setQuery, loadSuggestions } = createSearch(lang);

	let input: HTMLInputElement;
	let container: HTMLDivElement;
	let query = '';
	let activeIndex = -1;
	let focused = false;
	let recent: RecentSearchItem[] = [];

	$: sections = buildSections($state, recent, labels);
	$: flat = sections.flatMap((s) => s.items);
	$: hasQuery = !!$state.query.trim();
	$: noResults = hasQuery && !$state.loading && !$state.error && flat.length === 0;
	$: open = variant === 'overlay' || (focused && (flat.length > 0 || noResults || $state.error));

	// Preselect the first hit whenever results change, so Enter opens the best match.
	let lastFlat: SearchItem[] = [];
	$: if (flat !== lastFlat) {
		lastFlat = flat;
		activeIndex = hasQuery && flat.length ? 0 : -1;
	}

	onMount(() => {
		recent = getRecent();
		if (variant === 'overlay') loadSuggestions();
		if (autofocus) tick().then(() => input?.focus());
	});

	function onInput() {
		setQuery(query);
	}

	async function scrollActiveIntoView() {
		await tick();
		container?.querySelector(`#${listboxId}-o-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
	}

	function select(item: SearchItem) {
		if (!item) return;
		addRecent(item);
		recent = getRecent();
		dispatch('navigate', item);
		dispatch('close');
		input?.blur();
		if (/^https?:\/\//.test(item.url)) window.location.href = item.url;
		else goto(item.url).then(() => scrollToHash(item.url));
	}

	/** Chart cards render client-side after navigation, so wait for the anchor before scrolling. */
	function scrollToHash(url: string) {
		const hash = url.split('#')[1];
		if (!hash) return;
		const started = Date.now();
		const tryScroll = () => {
			const el = document.getElementById(hash);
			if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
			else if (Date.now() - started < 5000) setTimeout(tryScroll, 150);
		};
		tryScroll();
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			if (!flat.length) return;
			activeIndex = activeIndex < flat.length - 1 ? activeIndex + 1 : 0;
			scrollActiveIntoView();
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			if (!flat.length) return;
			activeIndex = activeIndex > 0 ? activeIndex - 1 : flat.length - 1;
			scrollActiveIntoView();
		} else if (e.key === 'Enter') {
			if (activeIndex >= 0 && flat[activeIndex]) {
				e.preventDefault();
				select(flat[activeIndex]);
			}
		} else if (e.key === 'Escape') {
			if (query && variant === 'inline') {
				query = '';
				setQuery('');
			} else {
				dispatch('close');
				input?.blur();
			}
		}
	}

	function suggest(term: string) {
		query = term;
		setQuery(term);
		input?.focus();
	}

	// "Try instead" terms come from this site's own topics, so they always lead somewhere.
	$: tryTerms = $state.suggestions
		.filter((i) => i.type === 'page')
		.slice(0, 5)
		.map((i) => i.title);
</script>

<div class="relative" bind:this={container}>
	<div class="relative">
		{#if $state.loading}
			<span
				class="pointer-events-none absolute left-4 top-1/2 block h-5 w-5 -translate-y-1/2 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700 dark:border-gray-600 dark:border-t-gray-200"
				aria-hidden="true"
			></span>
		{:else}
			<svg
				class="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-600 dark:text-gray-400"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"><path d="M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0" /><path d="M21 21l-6 -6" /></svg
			>
		{/if}
		<input
			bind:this={input}
			bind:value={query}
			on:input={onInput}
			on:keydown={onKeydown}
			on:focus={() => {
				focused = true;
				recent = getRecent();
				loadSuggestions();
			}}
			on:blur={() => setTimeout(() => (focused = false), 150)}
			type="search"
			role="combobox"
			aria-expanded={open}
			aria-controls={listboxId}
			aria-autocomplete="list"
			aria-activedescendant={activeIndex >= 0 ? `${listboxId}-o-${activeIndex}` : undefined}
			aria-label={labels.search}
			placeholder={placeholder ?? labels.placeholder}
			autocomplete="off"
			spellcheck="false"
			enterkeyhint="search"
			class={variant === 'overlay'
				? 'w-full bg-transparent py-4 pl-11 pr-24 text-lg text-gray-900 placeholder-gray-500 outline-none dark:text-white dark:placeholder-gray-400 [&::-webkit-search-cancel-button]:hidden'
				: 'input input-filled w-full py-3 pl-11 pr-12 [&::-webkit-search-cancel-button]:hidden'}
		/>
		<span class="absolute right-4 top-1/2 -translate-y-1/2">
			{#if query && variant === 'inline'}
				<button
					type="button"
					class="flex h-6 w-6 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800 cursor-pointer"
					tabindex="-1"
					aria-label={labels.close}
					on:mousedown|preventDefault={() => suggest('')}
					>✕</button
				>
			{/if}
		</span>
	</div>

	<!-- Screen-reader announcement of the result count -->
	<p class="sr-only" aria-live="polite">
		{#if hasQuery && !$state.loading}{flat.length} {labels.resultsCount}{/if}
	</p>

	{#if open}
		<div
			class={variant === 'overlay'
				? 'max-h-[calc(100dvh-8rem)] overflow-y-auto overscroll-contain border-t border-gray-200 dark:border-gray-800 sm:max-h-[60vh]'
				: 'absolute left-0 right-0 top-full z-30 mt-2 max-h-[70vh] overflow-y-auto overscroll-contain rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-900'}
			on:mousedown|preventDefault
			role="presentation"
		>
			{#if $state.error}
				<p class="px-4 py-6 text-sm text-red-700 dark:text-red-300">{labels.error}</p>
			{:else if noResults}
				<div class="px-4 py-6">
					<p class="font-semibold text-gray-900 dark:text-white">{labels.noResults} „{$state.query}"</p>
					<p class="mt-1 text-sm text-gray-600 dark:text-gray-400">{labels.noResultsHint}</p>
					<div class="mt-3 flex flex-wrap gap-2">
						{#each tryTerms as term}
							<button
								type="button"
								class="rounded-full border border-gray-300 px-3 py-1 text-sm text-gray-800 hover:border-gray-500 dark:border-gray-700 dark:text-gray-200 cursor-pointer"
								on:click={() => suggest(term)}>{term}</button
							>
						{/each}
					</div>
				</div>
			{:else}
				<SearchResults
					{sections}
					{activeIndex}
					{listboxId}
					{labels}
					query={$state.query}
					on:hover={(e) => (activeIndex = e.detail)}
					on:select={(e) => select(e.detail)}
					on:clearRecent={() => {
						clearRecent();
						recent = [];
					}}
				/>
			{/if}
		</div>
	{/if}
</div>

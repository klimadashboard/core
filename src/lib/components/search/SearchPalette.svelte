<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/stores';
	import SearchPanel from './SearchPanel.svelte';
	import { searchLabels } from './searchClient';
	import { searchOpen, closeSearch } from '$lib/stores/search';

	$: lang = $page.data?.language?.code ?? 'de';
	$: labels = searchLabels(lang);

	let dialog: HTMLDivElement;
	let previouslyFocused: Element | null = null;
	let isMac = false;

	onMount(() => {
		isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
	});

	afterNavigate(() => closeSearch());

	function isTypingTarget(el: EventTarget | null) {
		const node = el as HTMLElement | null;
		return !!node && (node.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName));
	}

	function onWindowKeydown(e: KeyboardEvent) {
		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			searchOpen.update((o) => !o);
		} else if (e.key === '/' && !$searchOpen && !isTypingTarget(e.target)) {
			e.preventDefault();
			searchOpen.set(true);
		}
	}

	// Remember and restore focus; lock page scroll while open.
	$: if (typeof document !== 'undefined') toggle($searchOpen);
	async function toggle(isOpen: boolean) {
		if (isOpen) {
			previouslyFocused = document.activeElement;
			document.documentElement.style.overflow = 'hidden';
			await tick();
		} else {
			document.documentElement.style.overflow = '';
			if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
			previouslyFocused = null;
		}
	}

	// Simple focus trap: keep Tab inside the dialog.
	function trapTab(e: KeyboardEvent) {
		if (e.key !== 'Tab' || !dialog) return;
		const focusables = [...dialog.querySelectorAll<HTMLElement>('input, button:not([tabindex="-1"])')];
		if (!focusables.length) return;
		const first = focusables[0];
		const last = focusables[focusables.length - 1];
		if (e.shiftKey && document.activeElement === first) {
			e.preventDefault();
			last.focus();
		} else if (!e.shiftKey && document.activeElement === last) {
			e.preventDefault();
			first.focus();
		}
	}
</script>

<svelte:window on:keydown={onWindowKeydown} />

{#if $searchOpen}
	<div class="fixed inset-0 z-[100]">
		<!-- Backdrop -->
		<button
			type="button"
			tabindex="-1"
			aria-label={labels.close}
			class="absolute inset-0 h-full w-full cursor-default bg-gray-950/40 backdrop-blur-sm"
			on:click={closeSearch}
		></button>

		<div
			bind:this={dialog}
			role="dialog"
			aria-modal="true"
			aria-label={labels.search}
			tabindex="-1"
			on:keydown={trapTab}
			class="relative mx-auto flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl dark:bg-gray-900 sm:mt-[10vh] sm:h-auto sm:max-w-2xl sm:rounded-2xl sm:border sm:border-gray-200 sm:dark:border-gray-700"
		>
			<div class="relative flex min-h-0 flex-1 flex-col">
				<SearchPanel variant="overlay" {lang} autofocus on:close={closeSearch} />
				<button
					type="button"
					class="absolute right-3 top-3.5 rounded-lg border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800 cursor-pointer"
					on:click={closeSearch}
				>
					<span class="hidden sm:inline">Esc</span>
					<span class="sm:hidden">{labels.close}</span>
				</button>
			</div>

			<div
				class="mt-auto hidden items-center gap-4 border-t border-gray-200 px-4 py-2 text-xs text-gray-600 dark:border-gray-800 dark:text-gray-400 sm:flex"
				aria-hidden="true"
			>
				<span><kbd class="rounded border border-gray-300 px-1 dark:border-gray-600">↑</kbd> <kbd class="rounded border border-gray-300 px-1 dark:border-gray-600">↓</kbd> {labels.navigate}</span>
				<span><kbd class="rounded border border-gray-300 px-1 dark:border-gray-600">↵</kbd> {labels.open}</span>
				<span class="ml-auto"><kbd class="rounded border border-gray-300 px-1 dark:border-gray-600">{isMac ? '⌘' : 'Ctrl'} K</kbd></span>
			</div>
		</div>
	</div>
{/if}

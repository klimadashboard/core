<!--
	StatePicker — region switch for the jobs line chart (Deutschland + the 16 Bundesländer).
	Looks and behaves like $lib/components/charts/RegionDrilldown.svelte (pill button with pin,
	fixed panel with search and rows), but over a flat list: the shared drilldown only offers
	the regions inside / around the card's region, not every Bundesland.
-->
<script lang="ts">
	import { tick } from 'svelte';

	type Item = { value: string; label: string; sub?: string };

	let {
		value = $bindable(''),
		options = []
	}: {
		value?: string;
		options?: Item[];
	} = $props();

	const uid = Math.random().toString(36).slice(2, 8);
	let open = $state(false);
	let query = $state('');
	let buttonEl: HTMLButtonElement | undefined = $state();
	let panelEl: HTMLDivElement | undefined = $state();
	let searchEl: HTMLInputElement | undefined = $state();
	let listEl: HTMLDivElement | undefined = $state();
	let pos = $state({ top: 0, left: 0, maxHeight: 416, up: false });

	const current = $derived(options.find((o) => o.value === value) ?? options[0]);
	const q = $derived(query.trim().toLowerCase());
	const visible = $derived(options.filter((o) => !q || o.label.toLowerCase().includes(q)));

	function place() {
		if (!buttonEl) return;
		const r = buttonEl.getBoundingClientRect();
		const below = window.innerHeight - r.bottom - 12;
		const above = r.top - 12;
		const up = below < 260 && above > below;
		const width = Math.min(288, window.innerWidth - 32);
		pos = {
			top: up ? r.top - 6 : r.bottom + 6,
			left: Math.max(16, Math.min(r.left, window.innerWidth - width - 16)),
			maxHeight: Math.min(416, up ? above : below),
			up
		};
	}
	async function openPanel() {
		open = true;
		place();
		await tick();
		searchEl?.focus({ preventScroll: true });
		const cur = listEl?.querySelector<HTMLElement>('[aria-current="true"]');
		if (cur && listEl) listEl.scrollTop = cur.offsetTop - listEl.clientHeight / 2;
	}
	function closePanel(returnFocus = true) {
		open = false;
		query = '';
		if (returnFocus) buttonEl?.focus();
	}
	function pick(v: string) {
		value = v;
		closePanel();
	}
	function onWindowPointer(e: PointerEvent) {
		if (!open) return;
		const t = e.target as Node;
		if (panelEl?.contains(t) || buttonEl?.contains(t)) return;
		closePanel(false);
	}
	function onPanelKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			closePanel();
			return;
		}
		if (e.key === 'Enter' && document.activeElement === searchEl && visible.length) {
			e.preventDefault();
			pick(visible[0].value);
			return;
		}
		if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
		const items = [searchEl, ...(listEl?.querySelectorAll<HTMLElement>('[data-pick]') ?? [])].filter(
			Boolean
		) as HTMLElement[];
		const i = items.indexOf(document.activeElement as HTMLElement);
		const next =
			e.key === 'Home'
				? items[1]
				: e.key === 'End'
					? items.at(-1)
					: items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
		if (next) {
			e.preventDefault();
			next.focus();
			next.scrollIntoView({ block: 'nearest' });
		}
	}

	const rowBase =
		'flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500';
</script>

<svelte:window
	onpointerdown={onWindowPointer}
	onresize={() => open && place()}
	onscrollcapture={(e) => {
		if (open && !panelEl?.contains(e.target as Node)) place();
	}}
/>

{#snippet icon(kind: 'pin' | 'chevron' | 'check' | 'search')}
	<svg
		aria-hidden="true"
		class="h-4 w-4 shrink-0"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
	>
		{#if kind === 'pin'}<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle
				cx="12"
				cy="9.5"
				r="2.5"
			/>
		{:else if kind === 'chevron'}<path d="m6 9 6 6 6-6" />
		{:else if kind === 'check'}<path d="M20 6 9 17l-5-5" />
		{:else}<circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />{/if}
	</svg>
{/snippet}

<div class="relative">
	<button
		bind:this={buttonEl}
		type="button"
		class="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-full border border-gray-300 bg-white py-1.5 pr-2.5 pl-3 text-sm text-gray-900 shadow-xs transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 dark:hover:border-gray-500"
		aria-haspopup="dialog"
		aria-expanded={open}
		aria-controls="{uid}-panel"
		onclick={() => (open ? closePanel() : openPanel())}
	>
		<span class="text-gray-500 dark:text-gray-400">{@render icon('pin')}</span>
		<span class="truncate font-medium">{current?.label}</span>
		{#if current?.sub}
			<span class="hidden truncate text-xs text-gray-500 sm:inline dark:text-gray-400">{current.sub}</span>
		{/if}
		<span class="ml-0.5 text-gray-500 transition-transform dark:text-gray-400 {open ? 'rotate-180' : ''}"
			>{@render icon('chevron')}</span
		>
	</button>

	{#if open}
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<div
			bind:this={panelEl}
			id="{uid}-panel"
			role="dialog"
			aria-label="Region wählen"
			tabindex="-1"
			class="fixed z-50 flex w-[min(18rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900"
			style="left: {pos.left}px; top: {pos.top}px; max-height: {pos.maxHeight}px; {pos.up
				? 'transform: translateY(-100%);'
				: ''}"
			onkeydown={onPanelKey}
		>
			<div class="border-b border-gray-200 p-2 dark:border-gray-700">
				<label class="relative block">
					<span class="sr-only">Region suchen</span>
					<span class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-gray-400"
						>{@render icon('search')}</span
					>
					<input
						bind:this={searchEl}
						bind:value={query}
						type="search"
						placeholder="Region suchen…"
						class="w-full rounded-lg border border-gray-300 bg-white py-1.5 pr-3 pl-8 text-sm text-gray-900 placeholder:text-gray-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
					/>
				</label>
			</div>
			<div bind:this={listEl} class="relative overflow-y-auto p-1.5">
				{#each visible as o (o.value)}
					{@const isCurrent = o.value === current?.value}
					<button
						type="button"
						data-pick
						class="{rowBase} {isCurrent
							? 'bg-gray-100 font-semibold text-gray-900 dark:bg-gray-800 dark:text-white'
							: 'text-gray-800 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800/60'}"
						aria-current={isCurrent ? 'true' : undefined}
						onclick={() => pick(o.value)}
					>
						<span class="truncate">{o.label}</span>
						{#if o.sub}<span class="shrink-0 text-xs font-normal text-gray-500 dark:text-gray-400">{o.sub}</span>{/if}
						{#if isCurrent}<span class="ml-auto text-gray-900 dark:text-white">{@render icon('check')}</span>{/if}
					</button>
				{:else}
					<p class="px-2 py-3 text-sm text-gray-500 dark:text-gray-400">Keine Region gefunden</p>
				{/each}
			</div>
		</div>
	{/if}
</div>

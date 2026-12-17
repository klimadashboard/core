<!--
	RegionDrilldown — switch a chart to any region inside the card's region
	(Metropolregion → Kreise → Gemeinden, Kreis → Gemeinden), optionally with a
	"＋ Vergleich" toggle per row for charts that draw comparison lines.

	Only renders when the region has something to drill into (see regionTree.ts).

	With `options` it offers a fixed list instead (e.g. the regions a chart has data for, or
	Deutschland and the Bundesländer): same button, same panel, one row per option. This keeps
	every region choice on the region pages in one control.

	Usage:
		<RegionDrilldown
			{region}
			activeId={activeRegion?.id}
			onSelect={(r) => (switchedId = r.id)}
			compareIds={ids}
			onToggleCompare={(r) => toggle(r)}
		/>
-->
<script lang="ts">
	import { regionPhrases } from '$lib/utils/regionPhrase';
	import { tick } from 'svelte';
	import { withLayerLabel, type Region } from '$lib/utils/getRegion';
	import { getRegionContext, type ContextRegion } from '$lib/utils/regionContext';
	import { getRegionTree, type RegionTree, type RegionTreeNode } from '$lib/utils/regionTree';
	import { getRegions } from '$lib/utils/regions';

	let {
		region,
		activeId = null,
		onSelect,
		compareIds = [],
		onToggleCompare = null,
		compareMax = Infinity,
		compareHint = 'als Vergleichslinie in „Kumulativ“',
		depth = 'all',
		levelsAbove = false,
		rootLabel = null,
		options = null
	}: {
		/** The card's region: the root of the tree */
		region: Region | null;
		/** Region the chart currently shows (defaults to the root) */
		activeId?: string | null;
		onSelect: (r: ContextRegion) => void;
		compareIds?: string[];
		/** Set to enable the compare toggles */
		onToggleCompare?: ((r: ContextRegion) => void) | null;
		compareMax?: number;
		compareHint?: string;
		/** 'districts': only Kreise, for charts without data per Gemeinde */
		depth?: 'all' | 'districts';
		/** Also offer the larger regions around the card's region (Bundesland, Deutschland, …) */
		levelsAbove?: boolean;
		/** Button text while the root is picked, e.g. "Region hervorheben" for a map emphasis */
		rootLabel?: string | null;
		/** A fixed list of regions instead of the tree; `id: ''` may stand for "none" (with rootLabel) */
		options?: PickOption[] | null;
	} = $props();

	type PickOption = { id: string; name: string; layer_label?: string | null };
	const optionRows = $derived((options ?? []) as unknown as ContextRegion[]);

	const uid = Math.random().toString(36).slice(2, 8);

	let rawTree = $state<RegionTree | null>(null);
	// Without Gemeinden for depth 'districts' (a Kreis then has nothing to drill into)
	const tree = $derived.by((): RegionTree | null => {
		if (!rawTree || depth === 'all') return rawTree;
		const groups = rawTree.groups
			.map((g) => ({
				label: g.label,
				nodes: g.nodes
					.filter((n) => n.region.layer !== 'municipality')
					.map((n) => ({ region: n.region, children: [] }))
			}))
			.filter((g) => g.nodes.length);
		return { root: rawTree.root, groups };
	});
	let loadedFor: string | null = null;
	$effect(() => {
		if (options) return;
		const id = region?.id ?? null;
		if (id === loadedFor) return;
		loadedFor = id;
		rawTree = null;
		getRegionTree(region).then((t) => {
			if (loadedFor === id) rawTree = t;
		});
	});

	let open = $state(false);
	let query = $state('');
	let expanded = $state<Set<string>>(new Set());
	let buttonEl: HTMLButtonElement | undefined = $state();
	let panelEl: HTMLDivElement | undefined = $state();
	let searchEl: HTMLInputElement | undefined = $state();
	let listEl: HTMLDivElement | undefined = $state();
	// The card clips overflow, so the panel is positioned fixed against the viewport
	let pos = $state({ top: 0, left: 0, maxHeight: 416, up: false });

	function place() {
		if (!buttonEl) return;
		const r = buttonEl.getBoundingClientRect();
		const below = window.innerHeight - r.bottom - 12;
		const above = r.top - 12;
		const up = below < 260 && above > below;
		const maxHeight = Math.min(416, up ? above : below);
		const width = Math.min(416, window.innerWidth - 32);
		pos = {
			top: up ? r.top - 6 : r.bottom + 6,
			left: Math.max(16, Math.min(r.left, window.innerWidth - width - 16)),
			maxHeight,
			up
		};
	}

	// Larger regions around the shown one (Kreis → Metropolregion → Bundesland → Land), compare only
	const q = $derived(query.trim().toLowerCase());
	const visibleOptions = $derived(optionRows.filter((o) => !q || o.name.toLowerCase().includes(q)));
	let levels = $state<ContextRegion[]>([]);
	let levelsFor: string | null = null;
	$effect(() => {
		const id = activeId ?? region?.id ?? null;
		if (!onToggleCompare || id === levelsFor) return;
		levelsFor = id;
		getRegionContext(id ? { id } : null).then((c) => {
			if (levelsFor === id) levels = c?.levels ?? [];
		});
	});

	// Larger regions around the card's region (levelsAbove): selectable like the tree rows
	let aboveLevels = $state<ContextRegion[]>([]);
	let aboveFor: string | null = null;
	$effect(() => {
		const id = region?.id ?? null;
		if (!levelsAbove || id === aboveFor) return;
		aboveFor = id;
		aboveLevels = [];
		if (!id) return;
		getRegionContext({ id }).then((c) => {
			if (aboveFor === id) aboveLevels = (c?.levels ?? []).filter((l) => l.id !== id);
		});
	});
	// Root row when the region has no tree to drill into (e.g. a Bundesland page)
	const rootRegion = $derived(levelsAbove && region ? (region as unknown as ContextRegion) : null);
	const visibleAbove = $derived(aboveLevels.filter((l) => !q || l.name.toLowerCase().includes(q)));
	// A larger region with the same name as the card's region or another chip (Stadt Starnberg in
	// Landkreis Starnberg) gets its level: "Starnberg (Landkreis)"
	const chipName = (l: ContextRegion) => {
		const same = [region?.name, ...aboveLevels.filter((o) => o.id !== l.id).map((o) => o.name)];
		return same.includes(l.name) ? withLayerLabel(l.name, l.layer_label) : l.name;
	};

	const currentId = $derived(
		activeId ?? (options ? (options[0]?.id ?? null) : (tree?.root.id ?? region?.id ?? null))
	);
	const allNodes = $derived(tree ? tree.groups.flatMap((g) => g.nodes) : []);
	const current = $derived.by(() => {
		if (options) return optionRows.find((o) => o.id === currentId) ?? null;
		if (!currentId) return null;
		const above = aboveLevels.find((l) => l.id === currentId);
		if (above) return above;
		if (!tree) return rootRegion?.id === currentId ? rootRegion : null;
		if (tree.root.id === currentId) return tree.root;
		for (const n of allNodes) {
			if (n.region.id === currentId) return n.region;
			const c = n.children.find((r) => r.id === currentId);
			if (c) return c;
		}
		return null;
	});
	// rootLabel replaces the name while the root is picked
	const showRootLabel = $derived(
		!!rootLabel && (!current || current.id === (options ? '' : (tree?.root.id ?? region?.id)))
	);
	const currentParent = $derived(
		allNodes.find((n) => n.children.some((c) => c.id === currentId))?.region ?? null
	);
	const gemeindenCount = $derived(allNodes.reduce((s, n) => s + n.children.length, 0));
	const compareSet = $derived(new Set(compareIds));
	const atMax = $derived(compareIds.length >= compareMax);
	const hasTree = $derived(!!tree && tree.groups.length > 0);

	// Free search over all regions (compare only): anything outside the tree and the levels
	let pool = $state<ContextRegion[]>([]);
	let poolLoading = $state(false);
	async function ensurePool() {
		if (!onToggleCompare || pool.length || poolLoading) return;
		poolLoading = true;
		try {
			pool = ((await getRegions()) ?? []) as ContextRegion[];
		} finally {
			poolLoading = false;
		}
	}
	const listedIds = $derived.by(() => {
		const ids = new Set<string>([...levels, ...aboveLevels].map((l) => l.id));
		if (currentId) ids.add(currentId);
		if (tree) {
			ids.add(tree.root.id);
			for (const n of allNodes) {
				ids.add(n.region.id);
				for (const c of n.children) ids.add(c.id);
			}
		}
		return ids;
	});
	const moreResults = $derived.by(() => {
		if (!onToggleCompare || q.length < 2) return [];
		return pool
			.filter((r) => !listedIds.has(r.id) && r.name.toLowerCase().includes(q))
			.sort((a, b) => {
				const pa = a.name.toLowerCase().startsWith(q) ? 0 : 1;
				const pb = b.name.toLowerCase().startsWith(q) ? 0 : 1;
				return pa - pb || a.name.localeCompare(b.name, 'de');
			})
			.slice(0, 15);
	});
	// Comparisons picked via the search: listed without a query, so they can be removed again
	const pickedElsewhere = $derived(
		compareIds
			.filter((id) => !listedIds.has(id))
			.map((id) => pool.find((r) => r.id === id))
			.filter((r): r is ContextRegion => !!r)
	);
	// The root has its own row in the tree
	const visibleLevels = $derived(
		levels.filter((l) => l.id !== tree?.root.id && (!q || l.name.toLowerCase().includes(q)))
	);

	// Search: a Kreis shows if it or one of its Gemeinden matches; matching Gemeinden show expanded
	const visibleGroups = $derived.by(() => {
		if (!tree) return [];
		return tree.groups
			.map((g) => ({
				label: g.label,
				nodes: g.nodes
					.map((n) => {
						if (!q) return { node: n, children: n.children, forceOpen: false };
						const selfHit = n.region.name.toLowerCase().includes(q);
						const kids = n.children.filter((c) => c.name.toLowerCase().includes(q));
						if (!selfHit && !kids.length) return null;
						return { node: n, children: selfHit && !kids.length ? n.children : kids, forceOpen: kids.length > 0 };
					})
					.filter((x): x is { node: RegionTreeNode; children: ContextRegion[]; forceOpen: boolean } => !!x)
			}))
			.filter((g) => g.nodes.length);
	});
	const resultCount = $derived(
		visibleGroups.reduce((s, g) => s + g.nodes.reduce((t, n) => t + 1 + (n.forceOpen ? n.children.length : 0), 0), 0) +
			visibleLevels.length +
			visibleAbove.length +
			moreResults.length +
			(options ? visibleOptions.length : 0)
	);

	async function openPanel() {
		open = true;
		// Show where the current region sits
		if (currentParent) expanded = new Set([...expanded, currentParent.id]);
		place();
		ensurePool();
		await tick();
		// Without a search field (short fixed list) the current row takes the focus
		(
			searchEl ??
			listEl?.querySelector<HTMLElement>('[aria-current="true"]') ??
			listEl?.querySelector<HTMLElement>('[data-pick]')
		)?.focus({ preventScroll: true });
		// Scroll the list (not the page) to the current region
		const cur = listEl?.querySelector<HTMLElement>('[aria-current="true"]');
		if (cur && listEl) listEl.scrollTop = cur.offsetTop - listEl.clientHeight / 2;
	}
	function closePanel(returnFocus = true) {
		open = false;
		query = '';
		if (returnFocus) buttonEl?.focus();
	}
	function pick(r: ContextRegion) {
		onSelect(r);
		closePanel();
	}
	function toggleExpand(id: string) {
		const next = new Set(expanded);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		expanded = next;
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
		const active = document.activeElement as HTMLElement | null;
		const inSearch = active === searchEl;

		// Right / Left on a Kreis: show / hide its Gemeinden; Left on a Gemeinde: back to its Kreis
		if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !inSearch && active) {
			const nodeLi = active.closest<HTMLElement>('li[data-node]');
			if (!nodeLi) return;
			const id = nodeLi.dataset.node!;
			const onNodeRow = !active.closest('ul[id]');
			const isOpen = expanded.has(id);
			e.preventDefault();
			if (e.key === 'ArrowRight' && !isOpen) toggleExpand(id);
			else if (e.key === 'ArrowLeft') {
				if (onNodeRow && isOpen) toggleExpand(id);
				else if (!onNodeRow) nodeLi.querySelector<HTMLElement>('[data-pick]')?.focus();
			}
			return;
		}

		// Up/Down move between the region buttons (search field included), Home/End to the ends
		const keys = ['ArrowDown', 'ArrowUp', ...(inSearch ? [] : ['Home', 'End'])];
		if (!keys.includes(e.key)) return;
		const items = [searchEl, ...(panelEl?.querySelectorAll<HTMLElement>('[data-pick]') ?? [])].filter(
			Boolean
		) as HTMLElement[];
		const i = items.indexOf(active as HTMLElement);
		const target =
			e.key === 'Home'
				? (searchEl ? 1 : 0)
				: e.key === 'End'
					? items.length - 1
					: i + (e.key === 'ArrowDown' ? 1 : -1);
		const next = items[Math.max(0, Math.min(items.length - 1, target))];
		if (next) {
			e.preventDefault();
			next.focus();
			next.scrollIntoView({ block: 'nearest' });
		}
	}

	/** Under a group heading the layer suffix is redundant: "Ansbach (Kreisfreie Stadt)" → "Ansbach" */
	const shortName = (r: ContextRegion) =>
		r.layer_label && r.name.endsWith(` (${r.layer_label})`)
			? r.name.slice(0, -(r.layer_label.length + 3))
			: r.name;
	/** "34 Kreise | 1.212 Gemeinden" for a Metropolregion, "46 Gemeinden" for a Kreis */
	const rootSummary = $derived.by(() => {
		if (!tree) return '';
		if (tree.root.layer === 'district') return `${allNodes.length} Gemeinden`;
		return `${allNodes.length} Kreise${gemeindenCount ? ` | ${gemeindenCount.toLocaleString('de-DE')} Gemeinden` : ''}`;
	});

	const rowBase =
		'flex w-full min-w-0 scroll-mt-8 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500';
	const iconBtn =
		'flex h-7 w-7 shrink-0 items-center justify-center rounded-md cursor-pointer text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-40';
</script>

<svelte:window
	onpointerdown={onWindowPointer}
	onresize={() => open && place()}
	onscrollcapture={(e) => {
		// Follow the button when the page scrolls, ignore scrolling inside the panel
		if (open && !panelEl?.contains(e.target as Node)) place();
	}}
/>

{#snippet icon(kind: 'pin' | 'chevron' | 'plus' | 'check' | 'search')}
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
		{:else if kind === 'plus'}<path d="M12 5v14M5 12h14" />
		{:else if kind === 'check'}<path d="M20 6 9 17l-5-5" />
		{:else}<circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />{/if}
	</svg>
{/snippet}

{#snippet compareToggle(r: ContextRegion)}
	{#if onToggleCompare}
		{@const on = compareSet.has(r.id)}
		{#if r.id !== currentId}
			<button
				type="button"
				class="{iconBtn} {on ? 'bg-gray-900 text-white hover:bg-gray-700 hover:text-white dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-white dark:hover:text-gray-900' : ''}"
				aria-pressed={on}
				aria-label="{r.name} {on ? 'aus dem Vergleich entfernen' : 'vergleichen'}"
				title={on ? 'Aus dem Vergleich entfernen' : `Vergleichen (${compareHint})`}
				disabled={!on && atMax}
				onclick={() => onToggleCompare?.(r)}
			>
				{@render icon(on ? 'check' : 'plus')}
			</button>
		{:else}
			<span class="h-7 w-7 shrink-0" aria-hidden="true"></span>
		{/if}
	{/if}
{/snippet}

{#snippet levelRow(r: ContextRegion)}
	{@const on = compareSet.has(r.id)}
	<button
		type="button"
		data-pick
		class="{rowBase} text-gray-800 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800/60"
		aria-pressed={on}
		disabled={!on && atMax}
		onclick={() => onToggleCompare?.(r)}
	>
		<span
			class="flex h-5 w-5 shrink-0 items-center justify-center rounded {on
				? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
				: 'text-gray-500 dark:text-gray-400'}">{@render icon(on ? 'check' : 'plus')}</span
		>
		<span class="truncate">{r.name}</span>
		{#if r.layer_label}<span class="shrink-0 text-xs text-gray-500 dark:text-gray-400">{r.layer_label}</span>{/if}
	</button>
{/snippet}

{#snippet row(r: ContextRegion, sub: string | null, indent: boolean, grouped = false)}
	{@const isCurrent = r.id === currentId}
	<div class="flex items-center gap-1 {indent ? 'pl-9' : ''}">
		<button
			type="button"
			data-pick
			class="{rowBase} {isCurrent
				? 'bg-gray-100 font-semibold text-gray-900 dark:bg-gray-800 dark:text-white'
				: 'text-gray-800 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800/60'}"
			aria-current={isCurrent ? 'true' : undefined}
			onclick={() => pick(r)}
		>
			<span class="truncate">{grouped ? shortName(r) : r.name}</span>
			{#if sub}<span class="shrink-0 text-xs font-normal text-gray-500 dark:text-gray-400">{sub}</span>{/if}
			{#if isCurrent}<span class="ml-auto text-gray-900 dark:text-white">{@render icon('check')}</span>{/if}
		</button>
		{@render compareToggle(r)}
	</div>
{/snippet}

{#if options ? options.length > 1 : hasTree || (onToggleCompare && levels.length) || (levelsAbove && aboveLevels.length)}
	<div class="relative">
		<button
			bind:this={buttonEl}
			type="button"
			class="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-gray-300 bg-white py-1.5 pr-2.5 pl-3 text-sm text-gray-900 shadow-xs transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 dark:hover:border-gray-500"
			aria-haspopup="dialog"
			aria-expanded={open}
			aria-controls="{uid}-panel"
			onclick={() => (open ? closePanel() : openPanel())}
		>
			<span class="text-gray-500 dark:text-gray-400">{@render icon('pin')}</span>
			<!-- Same weight as the Switch labels next to it -->
			{#if showRootLabel}
				<span class="truncate font-medium">{rootLabel}</span>
			{:else}
				<span class="truncate font-medium">{current?.name ?? region?.name}</span>
			{/if}
			{#if showRootLabel}
				<!-- nothing picked yet: the label says it all -->
			{:else if options}
				<span class="hidden truncate text-xs text-gray-500 sm:inline dark:text-gray-400">
					{current?.layer_label ?? ''}
				</span>
			{:else if !tree && onToggleCompare}
				<span class="hidden text-xs text-gray-500 sm:inline dark:text-gray-400">vergleichen</span>
			{:else if !tree}
				<span class="hidden truncate text-xs text-gray-500 sm:inline dark:text-gray-400">
					{current?.layer_label ?? ''}
				</span>
			{:else if current && current.id !== tree.root.id}
				<span class="hidden truncate text-xs text-gray-500 sm:inline dark:text-gray-400">
					{currentParent ? regionPhrases(currentParent).inRegion : (current.layer_label ?? '')}
				</span>
			{:else if allNodes.length === 0 && !gemeindenCount}
				<!-- Nothing to drill into (a Kreis with only the larger regions above): no "0 Kreise" -->
				<span class="hidden truncate text-xs text-gray-500 sm:inline dark:text-gray-400">
					{current?.layer_label ?? ''}
				</span>
			{:else}
				<span class="hidden text-xs text-gray-500 sm:inline dark:text-gray-400">
					{rootSummary}
				</span>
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
				class="fixed z-50 flex w-[min(26rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900"
				style="left: {pos.left}px; top: {pos.top}px; max-height: {pos.maxHeight}px; {pos.up
					? 'transform: translateY(-100%);'
					: ''}"
				onkeydown={onPanelKey}
			>
				<!-- A short fixed list needs no search -->
				{#if !options || options.length > 8}
				<div class="border-b border-gray-200 p-2 dark:border-gray-700">
					<label class="relative block">
						<span class="sr-only">{hasTree ? 'Kreis oder Gemeinde suchen' : 'Region suchen'}</span>
						<span class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-gray-400"
							>{@render icon('search')}</span
						>
						<input
							bind:this={searchEl}
							bind:value={query}
							type="search"
							placeholder={hasTree
								? onToggleCompare
									? 'Kreis, Gemeinde oder andere Region suchen…'
									: depth === 'districts'
										? 'Kreis suchen…'
										: 'Kreis oder Gemeinde suchen…'
								: 'Region suchen…'}
							class="w-full rounded-lg border border-gray-300 bg-white py-1.5 pr-3 pl-8 text-sm text-gray-900 placeholder:text-gray-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
						/>
					</label>
					{#if onToggleCompare && hasTree}
						<p class="mt-1.5 flex items-center gap-1 px-0.5 text-xs text-gray-600 dark:text-gray-400">
							Name wählt die Region | <span class="inline-flex">{@render icon('plus')}</span> fügt sie {compareHint}
							hinzu
						</p>
					{/if}
				</div>
				{/if}

				<div bind:this={listEl} class="relative overflow-y-auto p-1.5">
					{#if options}
						<ul class="space-y-0.5">
							{#each visibleOptions as o (o.id)}
								<li>{@render row(o, o.id ? (o.layer_label ?? null) : null, false)}</li>
							{/each}
						</ul>
					{:else if tree && !q}
						{@render row(tree.root, rootSummary, false)}
					{:else if rootRegion && !q}
						{@render row(rootRegion, rootRegion.layer_label ?? null, false)}
					{/if}
					{#if visibleAbove.length}
						<p
							class="mt-2 mb-2 border-t border-gray-200 px-2 pt-2.5 text-xs font-semibold tracking-wide text-gray-600 uppercase dark:border-gray-700 dark:text-gray-300"
						>
							Größere Regionen
						</p>
						<!-- One row of chips: the larger regions are picked rarely, the list below is the point -->
						<ul class="flex flex-wrap gap-1.5 px-2 pb-1">
							{#each visibleAbove as l (l.id)}
								{@const isCurrent = l.id === currentId}
								<li>
									<button
										type="button"
										data-pick
										class="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {isCurrent
											? 'border-gray-900 bg-gray-900 font-semibold text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900'
											: 'border-gray-300 text-gray-800 hover:border-gray-400 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:border-gray-500 dark:hover:bg-gray-800/60'}"
										aria-current={isCurrent ? 'true' : undefined}
										title={l.layer_label ?? undefined}
										onclick={() => pick(l)}
									>
										{#if isCurrent}{@render icon('check')}{/if}{chipName(l)}
									</button>
								</li>
							{/each}
						</ul>
					{/if}
					{#if onToggleCompare && visibleLevels.length}
						<p
							class="mt-2 mb-0.5 border-t border-gray-200 px-2 pt-2.5 text-xs font-semibold tracking-wide text-gray-600 uppercase dark:border-gray-700 dark:text-gray-300"
						>
							Vergleichen mit
						</p>
						<ul class="space-y-0.5">
							{#each visibleLevels as l (l.id)}
								<li>{@render levelRow(l)}</li>
							{/each}
						</ul>
					{/if}
					{#if !q && pickedElsewhere.length}
						<p
							class="mt-2 mb-0.5 border-t border-gray-200 px-2 pt-2.5 text-xs font-semibold tracking-wide text-gray-600 uppercase dark:border-gray-700 dark:text-gray-300"
						>
							Im Vergleich
						</p>
						<ul class="space-y-0.5">
							{#each pickedElsewhere as r (r.id)}
								<li>{@render levelRow(r)}</li>
							{/each}
						</ul>
					{/if}
					{#each visibleGroups as g (g.label)}
						<!-- Rows line up with the chevrons only in groups that have any (Landkreise); Kreisfreie Städte
						     or Kreise without Gemeinden start flush left, like the larger regions -->
						{@const expandable = g.nodes.some((n) => n.node.children.length)}
						<!-- One block per group so its heading stays on top while its rows scroll by -->
						<div>
						<p
							class="sticky -top-1.5 z-10 mt-2 mb-0.5 border-t border-gray-200 bg-white px-2 pt-2.5 pb-1 text-xs font-semibold tracking-wide text-gray-600 uppercase dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
						>
							{g.label}
						</p>
						<ul class="space-y-0.5">
							{#each g.nodes as { node, children, forceOpen } (node.region.id)}
								{@const isOpen = forceOpen || expanded.has(node.region.id)}
								<li data-node={node.children.length ? node.region.id : undefined}>
									<div class="flex items-center gap-1">
										{#if node.children.length}
											<button
												type="button"
												class={iconBtn}
												aria-expanded={isOpen}
												aria-controls="{uid}-{node.region.id}"
												aria-label="Gemeinden von {node.region.name} {isOpen ? 'ausblenden' : 'anzeigen'}"
												onclick={() => toggleExpand(node.region.id)}
											>
												<span class="transition-transform {isOpen ? '' : '-rotate-90'}">{@render icon('chevron')}</span>
											</button>
										{:else if expandable}
											<span class="h-7 w-7 shrink-0" aria-hidden="true"></span>
										{/if}
										<div class="min-w-0 flex-1">
											{@render row(
												node.region,
												node.children.length ? `${node.children.length} Gem.` : null,
												false,
												true
											)}
										</div>
									</div>
									{#if isOpen && children.length}
										<ul id="{uid}-{node.region.id}" class="mt-0.5 space-y-0.5">
											{#each children as c (c.id)}
												<li>{@render row(c, null, true, true)}</li>
											{/each}
										</ul>
									{/if}
								</li>
							{/each}
						</ul>
						</div>
					{/each}
					{#if moreResults.length}
						<p
							class="mt-2 mb-0.5 border-t border-gray-200 px-2 pt-2.5 text-xs font-semibold tracking-wide text-gray-600 uppercase dark:border-gray-700 dark:text-gray-300"
						>
							Weitere Regionen <span class="font-normal normal-case">| zum Vergleichen</span>
						</p>
						<ul class="space-y-0.5">
							{#each moreResults as r (r.id)}
								<li>{@render levelRow(r)}</li>
							{/each}
						</ul>
					{:else if q.length >= 2 && poolLoading}
						<p class="px-2 py-2 text-xs text-gray-600 dark:text-gray-400">Weitere Regionen werden geladen…</p>
					{/if}
					{#if q && !visibleGroups.length && !visibleLevels.length && !moreResults.length && !visibleOptions.length && !poolLoading}
						<p class="px-2 py-3 text-sm text-gray-600 dark:text-gray-400">Keine Region gefunden.</p>
					{/if}
				</div>
				<p class="sr-only" aria-live="polite">{q ? `${resultCount} Treffer` : ''}</p>
			</div>
		{/if}
	</div>
{/if}

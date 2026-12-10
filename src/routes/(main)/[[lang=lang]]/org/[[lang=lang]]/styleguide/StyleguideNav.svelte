<!--
	Inhaltsverzeichnis des Styleguides im Look der Regionsnavigation (regions/[id]/Navigation.svelte):
	- Desktop (xl): schwebende Karte links, aktiver Abschnitt als schwarze Pille, seine Unterpunkte
	  (h3.text-xl) klappen darunter auf. Steht nie über dem Seitenkopf (#sg-intro) und weicht dem Footer aus.
	- Kleinere Bildschirme: schwebende Leiste unten, die Pille wandert zum Abschnitt im Bild.
	Ohne Kartenknopf, weil der Styleguide keine Region hat.
-->
<script lang="ts">
	import { onMount, tick, type Component } from 'svelte';
	import { slide } from 'svelte/transition';
	import { scrollToSettled } from '$lib/utils/scrollToSettled';

	type Section = { id: string; title: string; icon: Component<any> };
	type Item = { id: string; title: string };

	let { sections }: { sections: Section[] } = $props();

	const START = 'start';
	// „Start“ = Seitenkopf; sein Haus-Icon kommt aus dem Snippet unten (wie in der Regionsnavigation)
	const all = $derived<Section[]>([{ id: START, title: 'Start', icon: null as unknown as Component<any> }, ...sections]);

	let items = $state<Record<string, Item[]>>({});
	let activeId = $state(START);
	let activeItem = $state<string | null>(null);
	let pinned: string | null = null;
	let reduceMotion = false;

	// Desktop: Position
	let sidebar = $state<HTMLElement | null>(null);
	let sidebarHeight = $state(0);
	let innerHeight = $state(0);
	let introBottom = $state<number | null>(null);
	let footerTop = $state(Infinity);
	const sidebarTop = $derived(
		introBottom === null ? null : Math.min(Math.max((innerHeight - sidebarHeight) / 2, introBottom + 24), footerTop - sidebarHeight - 24)
	);

	// Mobil: wandernde Pille
	let bar = $state<HTMLUListElement | null>(null);
	let indicator = $state<{ left: number; width: number } | null>(null);

	const slug = (s: string) =>
		s
			.toLowerCase()
			.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '');

	function collectItems() {
		const map: Record<string, Item[]> = {};
		for (const s of sections) {
			const el = document.getElementById(s.id);
			if (!el) continue;
			const seen = new Set<string>();
			map[s.id] = [...el.querySelectorAll<HTMLElement>('h3.text-xl')]
				// Nur Überschriften des Styleguides, nicht die in eingebetteten Grafiken und Karten
				.filter((h) => !h.closest('.kd-card, [inert], figure, article') && !h.classList.contains('kd-card-heading'))
				.map((h) => {
					// Unterpunkt anspringbar machen: der Wrapper mit id, wenn diese Überschrift seine erste ist, sonst sie selbst
					const wrap = h.closest<HTMLElement>('[id]');
					const target = wrap && wrap !== el && wrap.querySelector('h3') === h ? wrap : h;
					if (!target.id) target.id = `${s.id}-${slug(h.textContent ?? '')}`;
					target.classList.add('scroll-mt-20');
					return { id: target.id, title: (h.textContent ?? '').trim() };
				})
				// Doppelte Anker würden die keyed each-Liste sprengen
				.filter((it) => !seen.has(it.id) && seen.add(it.id));
		}
		items = map;
	}

	function update() {
		introBottom = document.getElementById('sg-intro')?.getBoundingClientRect().bottom ?? 0;
		footerTop = document.querySelector('footer')?.getBoundingClientRect().top ?? Infinity;
		tick().then(() => (sidebarHeight = sidebar?.offsetHeight || 0));
		const line = window.innerHeight * 0.4;
		let current: string | null = null;
		for (const s of sections) {
			const el = document.getElementById(s.id);
			if (el && el.getBoundingClientRect().top <= line) current = s.id;
		}
		activeId = pinned ?? current ?? START;
		let row: string | null = null;
		for (const it of items[current ?? ''] ?? []) {
			const el = document.getElementById(it.id);
			if (el && el.offsetParent && el.getBoundingClientRect().top <= line) row = it.id;
		}
		activeItem = row;
	}

	function goTo(e: MouseEvent, id: string) {
		e.preventDefault();
		if (id === START) {
			pinned = null;
			window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
			return;
		}
		const el = document.getElementById(id);
		if (!el) return;
		const owner = sections.find((s) => s.id === id || items[s.id]?.some((i) => i.id === id));
		pinned = owner?.id ?? id;
		activeId = pinned;
		history.replaceState(history.state, '', `#${id}`);
		scrollToSettled(el, { cancelled: () => pinned === null });
	}

	async function showActive(id: string) {
		await tick();
		const pill = bar?.querySelector<HTMLElement>(`[data-section="${id}"]`);
		if (!bar || !pill || !pill.offsetWidth) {
			indicator = null;
			return;
		}
		indicator = { left: pill.offsetLeft, width: pill.offsetWidth };
		bar.scrollTo({ left: pill.offsetLeft - (bar.clientWidth - pill.offsetWidth) / 2, behavior: reduceMotion ? 'auto' : 'smooth' });
	}

	$effect(() => {
		if (bar) showActive(activeId);
	});

	onMount(() => {
		reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		collectItems();
		update();
		const unpin = () => {
			if (pinned === null) return;
			pinned = null;
			update();
		};
		const USER = ['wheel', 'touchstart', 'keydown', 'mousedown'];
		// Seite wächst, wenn Grafiken laden: neu messen, Unterpunkte neu sammeln (Abschnitte rendern nach)
		const ro = new ResizeObserver(() => {
			collectItems();
			update();
		});
		ro.observe(document.body);
		const ro2 = new ResizeObserver(() => showActive(activeId));
		if (bar) ro2.observe(bar);
		addEventListener('scroll', update, { passive: true });
		addEventListener('resize', update);
		for (const t of USER) addEventListener(t, unpin, { passive: true });
		return () => {
			ro.disconnect();
			ro2.disconnect();
			removeEventListener('scroll', update);
			removeEventListener('resize', update);
			for (const t of USER) removeEventListener(t, unpin);
		};
	});
</script>

<svelte:window bind:innerHeight />

{#snippet icon(s: Section)}
	<span class="shrink-0 w-4 h-4 flex" aria-hidden="true">
		{#if s.id === START}
			<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M5 12l-2 0l9 -9l9 9l-2 0" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7" /><path d="M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6" /></svg>
		{:else}
			<s.icon size={16} stroke={2} />
		{/if}
	</span>
{/snippet}

<!-- Desktop: Karte links -->
<nav
	aria-label="Inhalt"
	bind:this={sidebar}
	class="hidden xl:block fixed left-4 2xl:left-8 z-40 w-60 {sidebarTop === null ? 'top-1/2 -translate-y-1/2' : ''}"
	style={sidebarTop === null ? undefined : `top: ${sidebarTop}px`}
>
	<div class="p-1.5 rounded-3xl border border-current/10 bg-white/80 dark:bg-black/60 backdrop-blur">
		<ul class="flex flex-col gap-0.5 max-h-[75vh] overflow-y-auto no-scrollbar text-sm font-medium">
			{#each all as s (s.id)}
				{@const active = s.id === activeId}
				<li>
					<a
						href="#{s.id === START ? '' : s.id}"
						onclick={(e) => goTo(e, s.id)}
						aria-current={active ? 'location' : undefined}
						class="flex items-center gap-2 px-3 py-1.5 rounded-full leading-snug transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {active
							? 'bg-black text-white dark:bg-white dark:text-black'
							: 'text-gray-700 hover:bg-gray-100 hover:text-black dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white'}"
					>
						{@render icon(s)}
						<span class="min-w-0 text-balance">{s.title}</span>
					</a>
					{#if active && items[s.id]?.length}
						<ul class="mt-0.5 mb-1 ml-5 flex flex-col gap-px" transition:slide={{ duration: reduceMotion ? 0 : 200 }}>
							{#each items[s.id] as it (it.id)}
								{@const current = it.id === activeItem}
								<li>
									<a
										href="#{it.id}"
										onclick={(e) => goTo(e, it.id)}
										aria-current={current ? 'location' : undefined}
										class="block px-3 py-1 rounded-xl text-sm leading-snug transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {current
											? 'bg-gray-100 text-black font-semibold dark:bg-gray-800 dark:text-white'
											: 'font-normal text-gray-600 hover:bg-gray-100 hover:text-black dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white'}"
									>
										{it.title}
									</a>
								</li>
							{/each}
						</ul>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
</nav>

<!-- Mobil / Tablet: Leiste unten -->
<nav aria-label="Inhalt" class="xl:hidden fixed left-1/2 -translate-x-1/2 bottom-4 z-50 flex items-center text-sm md:text-base font-medium">
	<ul
		bind:this={bar}
		class="relative isolate max-w-[85vw] overflow-scroll no-scrollbar px-2 py-1 rounded-full border border-current/10 bg-white/80 dark:bg-black/60 backdrop-blur shadow-sm flex items-center"
	>
		{#if indicator}
			<li
				aria-hidden="true"
				class="absolute top-1 bottom-1 left-0 -z-10 rounded-full bg-black dark:bg-white transition-[transform,width] duration-[350ms] ease-[cubic-bezier(0.3,1.1,0.6,1)] motion-reduce:duration-150 motion-reduce:ease-out"
				style="width: {indicator.width}px; transform: translateX({indicator.left}px);"
			></li>
		{/if}
		{#each all as s (s.id)}
			<li data-section={s.id}>
				<a
					href="#{s.id === START ? '' : s.id}"
					onclick={(e) => goTo(e, s.id)}
					aria-current={s.id === activeId ? 'location' : undefined}
					class="flex gap-1 items-center px-3 py-1 rounded-full transition-colors duration-300 motion-reduce:duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {s.id === activeId
						? `text-white dark:text-black ${indicator ? '' : 'bg-black dark:bg-white'}`
						: 'text-gray-700 hover:text-black dark:text-gray-300 dark:hover:text-white'}"
				>
					{@render icon(s)}
					<span class="whitespace-nowrap">{s.title}</span>
				</a>
			</li>
		{/each}
	</ul>
</nav>

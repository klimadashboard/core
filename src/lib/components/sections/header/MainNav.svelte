<!--
	Main navigation: "Themen" mega menu plus one entry per section (Regionen,
	Unternehmen, Maßnahmen, …). Desktop (lg+): inline disclosure buttons with a
	full-width panel below the header. Below lg: a menu button that opens a
	two-level drawer. The model comes from $lib/utils/navigation.ts.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import {
		buildNavigation,
		navText,
		isInSection,
		isInTopics,
		type NavLink,
		type NavSection,
		type SectionIcon,
		type TopicIcon
	} from '$lib/utils/navigation';

	const MAX_HIGHLIGHTS = 9;

	const lang = $derived(page.data.language?.code ?? 'de');
	const nav = $derived(
		buildNavigation(
			page.data.site?.translations?.[0]?.navigation_primary,
			lang,
			page.data.translations,
			page.data.navMedia
		)
	);

	/** Highlights without own image: policy topics get the matching topic icon. */
	const POLICY_TOPIC_ICONS: Record<string, TopicIcon> = {
		transport: 'mobility',
		energy: 'energy',
		buildings: 'society',
		consumption: 'price',
		adaptation: 'impacts',
		nature: 'impacts'
	};
	function fallbackIcon(section: NavSection, link: NavLink): SectionIcon | TopicIcon {
		const key = link.href.split(/[?#]/)[0].split('/').pop() ?? '';
		return (section.key === 'policies' && POLICY_TOPIC_ICONS[key]) || section.icon;
	}
	const t = (key: string) => navText(key, lang, page.data.translations);

	/** Desktop: open panel key ('topics' or a section key). */
	let open = $state<string | null>(null);
	/** Mobile: drawer open, and which level ('root', 'topics' or a section key). */
	let drawerOpen = $state(false);
	let level = $state('root');

	let root: HTMLElement | undefined = $state();

	const activeSection = $derived(
		nav.sections.find((s) => isInSection(s, page.url.pathname))?.key ?? null
	);
	const topicsActive = $derived(!activeSection && isInTopics(nav.topics, page.url.pathname));
	const currentSection = $derived(nav.sections.find((s) => s.key === (open ?? level)));

	function closeAll() {
		open = null;
		drawerOpen = false;
		level = 'root';
	}

	function toggle(key: string) {
		open = open === key ? null : key;
	}

	function goLevel(key: string) {
		level = key;
		// Move focus to the new level's heading so screen readers announce it.
		queueMicrotask(() => root?.querySelector<HTMLElement>('[data-level-heading]')?.focus());
	}

	afterNavigate(closeAll);

	$effect(() => {
		if (!open && !drawerOpen) return;
		const onPointer = (e: PointerEvent) => {
			if (root && !root.contains(e.target as Node)) closeAll();
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== 'Escape') return;
			const trigger = open ? `[data-trigger="${open}"]` : '[data-trigger="drawer"]';
			closeAll();
			root?.querySelector<HTMLElement>(trigger)?.focus();
		};
		document.addEventListener('pointerdown', onPointer);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('pointerdown', onPointer);
			document.removeEventListener('keydown', onKey);
		};
	});

	const focusRing =
		'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current';
</script>

{#snippet icon(name: SectionIcon | TopicIcon | 'topics', cls = 'w-5 h-5')}
	<svg
		xmlns="http://www.w3.org/2000/svg"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		class={cls}
		aria-hidden="true"
	>
		{#if name === 'regions'}
			<path d="M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" /><path
				d="M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z"
			/>
		{:else if name === 'companies'}
			<path d="M4 21c1.147 -4.02 1.983 -8.027 2 -12h6c.017 3.973 .853 7.98 2 12" /><path
				d="M12.5 13h4.5c.025 2.612 .894 5.296 2 8"
			/><path d="M9 5a2.4 2.4 0 0 1 2 -1a2.4 2.4 0 0 1 2 1a2.4 2.4 0 0 0 2 1a2.4 2.4 0 0 0 2 -1a2.4 2.4 0 0 1 2 -1a2.4 2.4 0 0 1 2 1" /><path
				d="M3 21l19 0"
			/>
		{:else if name === 'policies'}
			<path d="M9.615 20h-2.615a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8" /><path
				d="M14 19l2 2l4 -4"
			/><path d="M9 8h4" /><path d="M9 12h2" />
		{:else if name === 'universities'}
			<path d="M22 9l-10 -4l-10 4l10 4l10 -4v6" /><path
				d="M6 10.6v5.4a6 3 0 0 0 12 0v-5.4"
			/>
		{:else if name === 'emissions'}
			<path
				d="M6.657 18c-2.572 0 -4.657 -2.007 -4.657 -4.483c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.913 0 3.464 1.56 3.464 3.486c0 1.927 -1.551 3.487 -3.465 3.487h-11.878"
			/>
		{:else if name === 'impacts'}
			<path d="M10 13.5a4 4 0 1 0 4 0v-8.5a2 2 0 0 0 -4 0v8.5" /><path d="M10 9l4 0" />
		{:else if name === 'energy'}
			<path d="M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11" />
		{:else if name === 'mobility'}
			<path d="M4 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /><path d="M16 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /><path
				d="M4 17h-2v-11a1 1 0 0 1 1 -1h14a5 7 0 0 1 5 7v5h-2m-4 0h-8"
			/><path d="M16 5l1.5 7l4.5 0" /><path d="M2 10l15 0" /><path d="M7 5l0 5" /><path d="M12 5l0 5" />
		{:else if name === 'society'}
			<path d="M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" /><path d="M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2" /><path
				d="M16 3.13a4 4 0 0 1 0 7.75"
			/><path d="M21 21v-2a4 4 0 0 0 -3 -3.85" />
		{:else if name === 'health'}
			<path d="M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572" />
		{:else if name === 'price'}
			<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /><path
				d="M14.8 9a2 2 0 0 0 -1.8 -1h-2a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4h-2a2 2 0 0 1 -1.8 -1"
			/><path d="M12 7v10" />
		{:else if name === 'about'}
			<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /><path d="M12 9h.01" /><path d="M11 12h1v4h1" />
		{:else}
			<path d="M4 4h6v6h-6z" /><path d="M14 4h6v6h-6z" /><path d="M4 14h6v6h-6z" /><path
				d="M14 14h6v6h-6z"
			/>
		{/if}
	</svg>
{/snippet}

{#snippet chevron(cls = 'w-4 h-4')}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class={cls} aria-hidden="true"
		><path d="M6 9l6 6l6 -6" stroke-linecap="round" stroke-linejoin="round" /></svg
	>
{/snippet}

{#snippet arrow(cls = 'w-4 h-4')}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class={cls} aria-hidden="true"
		><path d="M5 12h14M13 6l6 6l-6 6" stroke-linecap="round" stroke-linejoin="round" /></svg
	>
{/snippet}

{#snippet navLink(link: NavLink, cls: string)}
	<a
		href={link.href}
		class="{cls} {focusRing}"
		aria-current={!link.external && page.url.pathname === link.href ? 'page' : undefined}
		target={link.external ? '_blank' : undefined}
		rel={link.external ? 'noopener' : undefined}
	>
		{link.label}{#if link.external}<span class="sr-only"> ({t('newTab')})</span><span
				aria-hidden="true"
				class="opacity-60"> ↗</span
			>{/if}
	</a>
{/snippet}

{#snippet thumb(section: NavSection, link: NavLink)}
	<span
		class="inline-flex shrink-0 items-center justify-center w-12 h-9 rounded-md overflow-hidden {link.media?.kind ===
		'logo'
			? 'bg-white ring-1 ring-gray-200 dark:ring-gray-700'
			: 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300'}"
		aria-hidden="true"
	>
		{#if link.media?.kind === 'outline'}
			<svg viewBox="0 0 40 40" class="w-8 h-8"
				><path
					d={link.media.d}
					class="fill-gray-300 stroke-gray-700 dark:fill-gray-500 dark:stroke-gray-100"
					stroke-width="1"
					stroke-linejoin="round"
				/></svg
			>
		{:else if link.media?.kind === 'logo'}
			<img src={link.media.src} alt="" class="w-10 h-7 object-contain" />
		{:else if link.media?.kind === 'icon'}
			<span class="inline-flex [&_svg]:w-5 [&_svg]:h-5">{@html link.media.svg}</span>
		{:else}
			{@render icon(fallbackIcon(section, link), 'w-5 h-5')}
		{/if}
	</span>
{/snippet}

{#snippet topicsGrid()}
	<ul class="grid gap-x-8 gap-y-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
		{#each nav.topics as topic}
			<li>
				{#if topic.title}
					<h3 class="flex items-center gap-2 font-bold mb-1.5 text-gray-900 dark:text-gray-100">
						<span
							class="inline-flex shrink-0 items-center justify-center w-7 h-7 rounded-full bg-gray-100 dark:bg-gray-800"
							>{@render icon(topic.icon, 'w-4 h-4')}</span
						>
						{topic.title}
					</h3>
				{/if}
				<ul class="pl-9">
					{#each topic.links as link}
						<li>
							{@render navLink(
								link,
								'block py-1 lg:py-0.5 leading-snug text-gray-700 dark:text-gray-300 hover:text-gray-950 dark:hover:text-white hover:underline underline-offset-2 rounded aria-[current=page]:font-bold'
							)}
						</li>
					{/each}
				</ul>
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet sectionBody(section: NavSection)}
	<div class="grid gap-6 lg:grid-cols-12">
		<div class="lg:col-span-4">
			<div class="flex items-center gap-2 mb-2">
				<span
					class="inline-flex items-center justify-center w-9 h-9 rounded-full bg-gray-100 dark:bg-gray-800"
					>{@render icon(section.icon)}</span
				>
				<h2 class="text-lg font-bold" tabindex="-1" data-level-heading>{section.title}</h2>
			</div>
			<p class="text-gray-700 dark:text-gray-300 mb-4 max-w-sm">{section.description}</p>
			<a
				href={section.allHref}
				class="inline-flex items-center gap-1.5 font-bold rounded-full px-4 py-1.5 bg-gray-900 text-white hover:bg-gray-700 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200 {focusRing}"
			>
				{section.allLabel}
				{@render arrow()}
			</a>
		</div>
		{#if section.highlights.length}
			<div class="lg:col-span-8">
				<h3 class="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-400 mb-2">
					{t('highlights')}
				</h3>
				<ul class="grid gap-2 sm:grid-cols-2">
					{#each section.highlights.slice(0, MAX_HIGHLIGHTS) as link}
						<li>
							<a
								href={link.href}
								class="flex items-center gap-3 rounded-lg px-2.5 py-1.5 bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-100 dark:hover:bg-gray-800 font-medium leading-snug aria-[current=page]:ring-2 aria-[current=page]:ring-current/40 {focusRing}"
								aria-current={page.url.pathname === link.href ? 'page' : undefined}
							>
								{@render thumb(section, link)}
								<span class="flex-1">{link.label}</span>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
{/snippet}

<div bind:this={root} class="contents">
	{#if nav.flat}
		<!-- Single-category site (klimadashboard.org): plain links -->
		<nav aria-label={page.data.translations?.navigation ?? t('menu')} class="flex items-center gap-1">
			{#each nav.flat as link}
				{@render navLink(
					link,
					'inline-flex items-center font-bold rounded-full px-3 py-1.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700'
				)}
			{/each}
		</nav>
	{:else}
		<!-- Desktop -->
		<nav aria-label={page.data.translations?.navigation ?? t('menu')} class="hidden lg:block">
			<ul class="flex items-center gap-0.5">
				{#if nav.topics.length}
					<li>
						<button
							type="button"
							data-trigger="topics"
							aria-expanded={open === 'topics'}
							aria-controls="nav-panel-topics"
							onclick={() => toggle('topics')}
							class="inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-bold cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 aria-expanded:bg-gray-100 dark:aria-expanded:bg-gray-800 {topicsActive
								? 'underline decoration-2 underline-offset-[6px]'
								: ''} {focusRing}"
						>
							{t('topics')}
							{@render chevron(`w-4 h-4 transition-transform ${open === 'topics' ? 'rotate-180' : ''}`)}
						</button>
					</li>
				{/if}
				{#each nav.sections as section}
					<li>
						<button
							type="button"
							data-trigger={section.key}
							aria-expanded={open === section.key}
							aria-controls="nav-panel-{section.key}"
							onclick={() => toggle(section.key)}
							class="inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-bold cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 aria-expanded:bg-gray-100 dark:aria-expanded:bg-gray-800 {activeSection ===
							section.key
								? 'underline decoration-2 underline-offset-[6px]'
								: ''} {focusRing}"
						>
							{section.title}
							{#if activeSection === section.key}<span class="sr-only">({t('current')})</span>{/if}
							{@render chevron(`w-4 h-4 transition-transform ${open === section.key ? 'rotate-180' : ''}`)}
						</button>
					</li>
				{/each}
			</ul>

			{#if open}
				<div
					id="nav-panel-{open}"
					class="absolute left-0 right-0 top-full border-t border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg text-base"
				>
					<div class="container py-6 max-h-[calc(100dvh-4rem)] overflow-y-auto">
						{#if open === 'topics'}
							{@render topicsGrid()}
						{:else if currentSection}
							{@render sectionBody(currentSection)}
						{/if}
					</div>
				</div>
			{/if}
		</nav>

		<!-- Mobile / tablet -->
		<div class="lg:hidden">
			<button
				type="button"
				data-trigger="drawer"
				aria-expanded={drawerOpen}
				aria-controls="nav-drawer"
				onclick={() => (drawerOpen ? closeAll() : (drawerOpen = true))}
				class="inline-flex items-center gap-1 font-bold rounded-full px-3 py-1.5 cursor-pointer bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 {focusRing}"
			>
				{#if drawerOpen}
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-6 h-6" aria-hidden="true"
						><path d="M18 6l-12 12M6 6l12 12" stroke-linecap="round" /></svg
					>
				{:else}
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-6 h-6" aria-hidden="true"
						><path d="M4 6h16M4 12h16M4 18h16" stroke-linecap="round" /></svg
					>
				{/if}
				<span class="hidden sm:block">{t('menu')}</span>
				<span class="sr-only sm:hidden">{drawerOpen ? t('close') : t('menu')}</span>
			</button>

			{#if drawerOpen}
				<nav
					id="nav-drawer"
					aria-label={page.data.translations?.navigation ?? t('menu')}
					class="absolute left-0 right-0 top-full border-t border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg text-base max-h-[calc(100dvh-3.5rem)] overflow-y-auto"
				>
					<div class="container py-4">
						{#if level === 'root'}
							<ul class="divide-y divide-gray-200 dark:divide-gray-700">
								{#if nav.topics.length}
									<li>
										<button
											type="button"
											onclick={() => goLevel('topics')}
											class="w-full flex items-center gap-3 py-3 text-left cursor-pointer rounded {focusRing}"
										>
											<span
												class="inline-flex shrink-0 items-center justify-center w-9 h-9 rounded-full bg-gray-100 dark:bg-gray-800"
												>{@render icon('topics')}</span
											>
											<span class="flex-1 font-bold">{t('topics')}</span>
											{@render chevron('w-5 h-5 -rotate-90 opacity-60')}
										</button>
									</li>
								{/if}
								{#each nav.sections as section}
									<li>
										<button
											type="button"
											onclick={() => goLevel(section.key)}
											class="w-full flex items-center gap-3 py-3 text-left cursor-pointer rounded {focusRing}"
										>
											<span
												class="inline-flex shrink-0 items-center justify-center w-9 h-9 rounded-full bg-gray-100 dark:bg-gray-800"
												>{@render icon(section.icon)}</span
											>
											<span class="flex-1">
												<span class="block font-bold">{section.title}</span>
												<span class="block text-sm text-gray-600 dark:text-gray-400 leading-snug"
													>{section.description}</span
												>
											</span>
											{@render chevron('w-5 h-5 -rotate-90 opacity-60')}
										</button>
									</li>
								{/each}
							</ul>
						{:else}
							<button
								type="button"
								onclick={() => goLevel('root')}
								class="inline-flex items-center gap-1 mb-4 text-sm font-bold text-gray-700 dark:text-gray-300 cursor-pointer rounded {focusRing}"
							>
								{@render chevron('w-4 h-4 rotate-90')}
								{t('back')}
							</button>
							{#if level === 'topics'}
								<h2 class="text-lg font-bold mb-4" tabindex="-1" data-level-heading>{t('topics')}</h2>
								{@render topicsGrid()}
							{:else if currentSection}
								{@render sectionBody(currentSection)}
							{/if}
						{/if}
					</div>
				</nav>
			{/if}
		</div>
	{/if}
</div>

<script>
	let { children } = $props();
	import '$lib/app.css';
	import { page } from '$app/state';
	import { glossaryItem } from '$lib/stores/glossary';
	import Glossary from '$lib/components/Glossary.svelte';
	import { onMount } from 'svelte';
	import { PUBLIC_VERSION } from '$env/static/public';
	import { serializeJsonLd } from '$lib/utils/jsonld';
	import { installTooltipDismiss } from '$lib/utils/tooltipDismiss';
	import dayjs from 'dayjs';
	import 'dayjs/locale/de';
	import 'dayjs/locale/en';
	import { setRegionNameOverrides } from '$lib/utils/regionPhrase';

	// Before any chart builds its texts: "in der Metropolregion Nürnberg", "im Saarland" …
	setRegionNameOverrides(page.data.regionNameOverrides);
	$effect.pre(() => setRegionNameOverrides(page.data.regionNameOverrides));

	const isEmbed = $derived(page.url.pathname.startsWith('/embed/'));

	const organizationLD = $derived({
		'@context': 'https://schema.org',
		'@type': 'Organization',
		name: 'Klimadashboard',
		url: page.url.origin,
		logo: `${page.url.origin}/logo.svg`,
		sameAs: ['https://twitter.com/klimadashboard']
	});

	const webSiteLD = $derived({
		'@context': 'https://schema.org',
		'@type': 'WebSite',
		name: page.data.site?.translations?.[0]?.title || `Klimadashboard.${PUBLIC_VERSION}`,
		url: page.url.origin,
		inLanguage: page.data.language?.code || 'de',
		publisher: { '@type': 'Organization', name: 'Klimadashboard' }
	});

	// Build an absolute hreflang URL. The default language `de` has no path prefix,
	// and the `home` slug maps to the site root.
	const alternateHref = (languages_code, slug) => {
		const langSegment = languages_code === 'de' ? '' : `/${languages_code}`;
		const slugSegment = slug === 'home' ? '' : `/${slug}`;
		return page.url.origin + (langSegment + slugSegment || '/');
	};

	const rybbitSiteIds = {
		at: 'bef2508789da',
		de: '80ab23225a7d',
		org: 'fcd9541adeee'
	};

	let description = $state(
		(
			page.data.content?.seo?.meta_description ||
			page.data.content?.description ||
			page.data.site?.content?.seo?.meta_description ||
			''
		)
			.toString() // Ensure it's a string
			.replace(/<[^>]*>/g, '') // Remove HTML tags
			.replace(/\s+/g, ' ') // Replace all whitespace (including line breaks) with a single space
	);

	let title = $state(
		(page.data.embedTitle && page.data.embedTitle + ' | ' + page.data.site.translations[0]?.title) ||
			page.data.content?.seo?.title ||
			page.data.content?.title + ' | ' + page.data.site.translations[0]?.title
	);
	let image = $state(
		`https://base.klimadashboard.org/assets/${page.data.content?.seo?.og_image ? page.data.content?.seo?.og_image : page.data.site?.content?.seo?.og_image}`
	);

	onMount(() => {
		document.documentElement.lang = page.data.language.code;
		dayjs.locale(page.data.language.code);

		function handleGlobalClick(event) {
			// only catch real glossary buttons…
			const btn = event.target.closest('button[data-key]');
			if (!btn) return;

			// …but ignore any inside your switch (or other UX controls)
			if (btn.closest('.switch')) return;

			glossaryItem.set(btn.dataset.key);
		}

		document.addEventListener('click', handleGlobalClick);
		const removeTooltipDismiss = installTooltipDismiss();

		return () => {
			document.removeEventListener('click', handleGlobalClick);
			removeTooltipDismiss();
		};
	});

</script>

<svelte:head>
	{#if rybbitSiteIds[PUBLIC_VERSION]}
		<script
			src="https://analytics.klimadashboard.org/api/script.js"
			data-site-id={rybbitSiteIds[PUBLIC_VERSION]}
			defer
		></script>
	{/if}
	<title>{title}</title>
	<meta name="description" content={description} />

	{#each page.data.page?.slugs as { languages_code, slug }}
		{#if languages_code}
			<link
				rel="alternate"
				hreflang={languages_code}
				href={alternateHref(languages_code, slug)}
			/>
		{/if}
	{/each}

	<!-- Facebook Meta Tags -->
	<meta property="og:url" content={page.url.href} />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:image" content={image} />

	<!-- Twitter Meta Tags -->
	<meta name="twitter:card" content="summary_large_image" />
	<meta property="twitter:url" content={page.url.href} />
	<meta property="twitter:site" content="@klimadashboard" />
	<meta name="twitter:title" content={title} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={image} />

	<!-- Canonical URL -->
	<link rel="canonical" href={page.url.origin + page.url.pathname} />

	<!-- Structured Data -->
	{#if !isEmbed}
		{@html serializeJsonLd(organizationLD)}
		{@html serializeJsonLd(webSiteLD)}
	{/if}
</svelte:head>

<div>
	<div class="dark:bg-gray-950 dark:text-white transition duration-1000">
		{#if $glossaryItem}
			<Glossary />
		{/if}
		{@render children?.()}
	</div>
</div>

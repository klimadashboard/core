<script>
	import { page } from '$app/state';
	import Header from '$lib/components/sections/header/index.svelte';
	import Footer from '$lib/components/sections/footer/index.svelte';
	import SearchPalette from '$lib/components/search/SearchPalette.svelte';

	// Skip link past the header (WCAG 2.4.1)
	$: skipLabel =
		page.data.translations?.['ui.skipToContent'] ??
		(String(page.data.language?.code ?? 'de').startsWith('de')
			? 'Zum Inhalt springen'
			: 'Skip to content');
</script>

<a
	href="#content"
	class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:rounded focus:bg-white focus:text-gray-900 dark:focus:bg-gray-900 dark:focus:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
	>{skipLabel}</a
>
<Header />
<div id="content" tabindex="-1" class="focus:outline-none">
	<slot />
</div>

<Footer />
<SearchPalette />

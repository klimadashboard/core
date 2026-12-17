<script>
	import Header from '$lib/components/sections/header/index.svelte';
	import Footer from '$lib/components/sections/footer/index.svelte';
	import SearchPalette from '$lib/components/search/SearchPalette.svelte';
</script>

<Header />
<slot />

<Footer />
<SearchPalette />

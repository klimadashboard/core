<script>
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/stores';

	let breadcrumbs = [];

	// Path segments that only exist as parents of a detail route — there is no
	// index page behind them, so they must not be linked.
	const SEGMENTS_WITHOUT_PAGE = ['team', 'companies'];

	// URL segments are lowercase ("auswirkungen"); German nouns start with a capital letter
	const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

	const updateBreadcrumbs = () => {
		// Access the current URL from the SvelteKit page store
		const { pathname } = $page.url;

		// Split pathname and filter out empty strings
		const parts = pathname.split('/').filter(Boolean);
		// The language prefix (/en/…) is no page of its own
		const lang = $page.data?.language?.code;
		const skip = lang && lang !== 'de' && parts[0] === lang ? 1 : 0;

		// Generate breadcrumb data
		breadcrumbs = parts.slice(skip).map((part, i) => {
			const index = i + skip;
			// Create partial paths for hrefs
			const href = '/' + parts.slice(0, index + 1).join('/');

			// Use $page.data.content.title for the last part if it exists
			const isLastPart = index === parts.length - 1;
			const label =
				isLastPart && $page.data?.content?.title
					? $page.data.content.title
					: capitalize(decodeURIComponent(part));

			return {
				label: label.replace(/^regions$/i, lang && lang !== 'de' ? 'Regions' : 'Regionen'),
				href,
				linkable: !SEGMENTS_WITHOUT_PAGE.includes(part)
			};
		});
	};

	// Update breadcrumbs when the component is mounted
	updateBreadcrumbs();

	// Re-run breadcrumb generation on URL changes
	afterNavigate(() => {
		updateBreadcrumbs();
	});
</script>

<!-- Stays on one line: the page title (last item) is shortened first, then its parents -->
<div class="hidden sm:block lg:hidden flex-1 min-w-0 overflow-x-clip">
	<ol class="flex space-x-2">
		{#each breadcrumbs as crumb, index}
			<li
				class="flex items-center min-w-0 {index === breadcrumbs.length - 1 ? 'shrink-99999' : 'shrink'}"
			>
				<span class="opacity-50 mx-2">›</span>
				{#if crumb.linkable}
					<a href={crumb.href} title={crumb.label} class="truncate hover:underline">
						{crumb.label}
					</a>
				{:else}
					<span title={crumb.label} class="truncate">{crumb.label}</span>
				{/if}
			</li>
		{/each}
	</ol>
</div>

<style>
	/* Add any desired styles here */
</style>

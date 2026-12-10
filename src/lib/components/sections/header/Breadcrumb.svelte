<script>
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/stores';
	import { readItems } from '@directus/sdk';
	import getDirectusInstance from '$lib/utils/directus';
	import { PUBLIC_VERSION } from '$env/static/public';

	let breadcrumbs = [];

	// Titles of CMS pages for the parent levels (e.g. slug "mobilitaet" → "Mobilität"),
	// so the trail does not show the bare URL segment. Cached per language and slug.
	const titleCache = new Map();
	async function loadParentTitles(parts, language) {
		const slugs = parts
			.slice(0, -1)
			.map((_, i) => parts.slice(0, i + 1).join('/'))
			.filter((s) => !titleCache.has(`${language}|${s}`));
		if (!slugs.length) return;
		try {
			const pages = await getDirectusInstance().request(
				readItems('pages', {
					filter: { site: { _eq: PUBLIC_VERSION }, translations: { slug: { _in: slugs } } },
					fields: ['translations.slug', 'translations.title', 'translations.languages_code'],
					limit: -1
				})
			);
			for (const s of slugs) titleCache.set(`${language}|${s}`, null);
			for (const p of pages ?? [])
				for (const t of p.translations ?? [])
					if (t.languages_code === language && slugs.includes(t.slug) && t.title)
						titleCache.set(`${language}|${t.slug}`, t.title);
		} catch {
			// no titles → the URL segments stay
		}
	}

	// Path segments that only exist as parents of a detail route — there is no
	// index page behind them, so they must not be linked.
	const SEGMENTS_WITHOUT_PAGE = ['team', 'companies'];

	const updateBreadcrumbs = () => {
		// Access the current URL from the SvelteKit page store
		const { pathname } = $page.url;

		// Split pathname and filter out empty strings
		const parts = pathname.split('/').filter(Boolean);

		// CMS slugs are stored without the language prefix ("/en/…")
		const language = $page.data?.language?.code ?? 'de';
		const offset = parts[0] === language ? 1 : 0;
		const slugParts = parts.slice(offset).map((p) => decodeURIComponent(p));

		// Generate breadcrumb data
		breadcrumbs = parts.map((part, index) => {
			// Create partial paths for hrefs
			const href = '/' + parts.slice(0, index + 1).join('/');

			// last part: title of the current page; parent levels: title of that CMS page, if there is one
			const isLastPart = index === parts.length - 1;
			const slug = slugParts.slice(0, index - offset + 1).join('/');
			const label =
				isLastPart && $page.data?.content?.title
					? $page.data.content.title
					: (titleCache.get(`${language}|${slug}`) ?? decodeURIComponent(part));

			return { label, href, linkable: !SEGMENTS_WITHOUT_PAGE.includes(part) };
		});

		// fill in the parent titles once they are loaded
		if (slugParts.length > 1) loadParentTitles(slugParts, language).then(() => {
			if ($page.url.pathname === pathname) updateBreadcrumbsLabels(parts, offset, slugParts, language);
		});
	};

	function updateBreadcrumbsLabels(parts, offset, slugParts, language) {
		breadcrumbs = breadcrumbs.map((crumb, index) => {
			if (index === parts.length - 1 || index < offset) return crumb;
			const title = titleCache.get(`${language}|${slugParts.slice(0, index - offset + 1).join('/')}`);
			return title ? { ...crumb, label: title } : crumb;
		});
	}

	// Update breadcrumbs when the component is mounted
	updateBreadcrumbs();

	// Re-run breadcrumb generation on URL changes
	afterNavigate(() => {
		updateBreadcrumbs();
	});
</script>

<div class="hidden sm:block">
	<ol class="flex space-x-2">
		{#each breadcrumbs as crumb, index}
			<li class="flex items-center">
				<span class="opacity-50 mx-2">›</span>
				{#if crumb.linkable}
					<a href={crumb.href} class="hover:underline">
						{crumb.label.replace('regions', 'Regionen')}
					</a>
				{:else}
					<span>{crumb.label.replace('regions', 'Regionen')}</span>
				{/if}
			</li>
		{/each}
	</ol>
</div>

<style>
	/* Add any desired styles here */
</style>

/** @type {import('./$types').PageServerLoad} */
import { error, redirect } from '@sveltejs/kit';
import getDirectusInstance from '$lib/utils/directus';
import { readItem, readItems } from '@directus/sdk';
import { PUBLIC_VERSION } from '$env/static/public';
import { getRegionConfigWithFallback } from '$lib/utils/getRegionConfig';
import { loadIntroTiles } from './introTiles.server';
import { createCachedFetch, getChartSnapshots } from '$lib/utils/chartDataService';
import { buildRegionDescription, buildRegionIntro, buildRegionTitle } from '$lib/utils/regionSeo';
import { loadRegionNameOverrides } from '$lib/utils/regionPhrase.server';
import { getRegionPopulation } from '$lib/utils/population';
import { withLayerLabel } from '$lib/utils/getRegion';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REGION_FIELDS = ['*', 'parents.id', 'parents.name', 'parents.layer', 'parents.layer_label'];

/** First (canonical) token of a comma-separated slug field. */
function canonicalSlug(slug) {
	if (!slug) return null;
	const first = String(slug).split(',')[0].trim();
	return first || null;
}

export async function load({ fetch, params, url, parent }) {
	const directus = getDirectusInstance(fetch);

	const host = url.hostname;
	const isProduction = ['klimadashboard.at', 'klimadashboard.de'].includes(host);
	const expectedHost =
		PUBLIC_VERSION.toLowerCase() === 'at' ? 'klimadashboard.at' : 'klimadashboard.de';

	if (isProduction && host !== expectedHost) {
		url.hostname = expectedHost;
		throw redirect(301, url.toString());
	}

	// Language prefix for canonical redirects (default language `de` has no prefix).
	const parentData = await parent();
	const lang = parentData.language?.code || 'de';
	const langPrefix = lang === 'de' ? '' : `/${lang}`;

	try {
		// NFC so decomposed umlauts (macOS/iOS input) match the stored slug.
		const idParam = params.id.normalize('NFC');
		let page;

		if (UUID_RE.test(idParam)) {
			// Legacy UUID URL — load, then 301 to the readable slug if one exists.
			page = await directus.request(readItem('regions', idParam, { fields: REGION_FIELDS }));
			const slug = canonicalSlug(page?.slug);
			if (slug) throw redirect(301, `${langPrefix}/regions/${encodeURIComponent(slug)}`);
		} else {
			// Slug URL — exact match first (covers the single-value slugs),
			// then fall back to comma-separated aliases.
			const exact = await directus.request(
				readItems('regions', {
					filter: { slug: { _eq: idParam } },
					fields: REGION_FIELDS,
					limit: 1
				})
			);
			page = exact?.[0];
			if (!page) {
				const candidates = await directus.request(
					readItems('regions', {
						filter: { slug: { _contains: idParam } },
						fields: REGION_FIELDS,
						limit: 25
					})
				);
				page = (candidates || []).find((r) =>
					String(r.slug || '')
						.split(',')
						.map((s) => s.trim())
						.includes(idParam)
				);
			}
			if (!page) throw error(404, 'Page not found');

			// Hit an alias rather than the canonical slug → 301 to canonical.
			const canonical = canonicalSlug(page.slug);
			if (canonical && canonical !== idParam) {
				// Percent-encode: a raw "ü" in the Location header is an invalid latin-1 byte.
				throw redirect(301, `${langPrefix}/regions/${encodeURIComponent(canonical)}`);
			}
		}

		// A region of the other country belongs on that country's site: one URL per region (no
		// duplicate content), and a slug both countries know ("rust") leads to the right place
		const homeHost = { AT: 'klimadashboard.at', DE: 'klimadashboard.de' }[page.country];
		const version = PUBLIC_VERSION.toLowerCase();
		if (homeHost && (version === 'de' || version === 'at') && page.country.toLowerCase() !== version) {
			const slug = canonicalSlug(page.slug) || page.id;
			throw redirect(301, `https://${homeHost}${langPrefix}/regions/${encodeURIComponent(slug)}`);
		}

		const regionId = page.id;

		// Population (from the population table; regions.population is deprecated), the parents'
		// names and the region config are independent: load them side by side.
		// parents is a JSON field storing only {id, layer}, so their details are fetched.
		const parentIds = (page.parents || []).map((p) => p.id).filter(Boolean);
		const [population, parentDetails, regionConfig] = await Promise.all([
			getRegionPopulation(regionId, fetch),
			parentIds.length > 0
				? directus
						.request(
							readItems('regions', {
								filter: { id: { _in: parentIds } },
								fields: ['id', 'name', 'layer', 'layer_label']
							})
						)
						.catch((e) => {
							// Non-critical: continue with the original parents
							console.error('Failed to enrich parent regions:', e);
							return null;
						})
				: null,
			// Region-specific config (walks up the hierarchy to find one)
			getRegionConfigWithFallback(regionId, lang, fetch)
		]);
		page.population = population?.value ?? null;
		page.populationYear = population?.year ?? null;
		if (parentDetails) {
			page.parents = page.parents.map((p) => {
				const details = parentDetails.find((d) => d.id === p.id);
				return {
					...p,
					name: details?.name || p.name,
					layer_label: details?.layer_label || p.layer_label
				};
			});
		}

		// Get cached chart snapshots (resolved titles, descriptions, text)
		const chartIds = (regionConfig.sections || [])
			.flatMap((s) => s.charts || [])
			.map((c) => c.id)
			.filter(Boolean);

		const snapshotParentIds = (page.parents || []).map((p) => p.id).filter(Boolean);
		const chartSnapshots = await getChartSnapshots(
			chartIds,
			regionId,
			snapshotParentIds,
			lang,
			fetch,
			{ textOnly: true, regionName: page.name }
		);

		// Per-region SEO text (unique title / meta description / intro paragraph),
		// composed from region fields + available data categories — no extra fetch.
		const sections = regionConfig.sections || [];
		// "Gemeinde im Saarland": overrides must be loaded (the layout load runs in parallel)
		await loadRegionNameOverrides(fetch);
		const metaDescription = buildRegionDescription(page, sections, lang);
		const metaTitle = buildRegionTitle(page, lang);
		const seoIntro = buildRegionIntro(page, sections, lang);

		// Illustrations whose attributes (city, countryside, …) match the region's; loaded here so
		// the intro grid knows from the start whether it has an illustration column
		const attributes = page.attributes || [];
		const illustrations = attributes.length
			? await getDirectusInstance(createCachedFetch(fetch))
					.request(
						readItems('illustrations', {
							fields: ['files.*', 'translations.*', 'attributes'],
							limit: -1
						})
					)
					.then((all) =>
						all.filter((/** @type {any} */ i) =>
							i.attributes?.some((/** @type {string} */ a) => attributes.includes(a))
						)
					)
					.catch(() => [])
			: [];

		// Key figures at the top of the page (from page_layout.intro_tiles), streamed so they do
		// not hold up the page
		const introTiles = loadIntroTiles({
			tiles: regionConfig.intro_tiles || [],
			regionId: page.id,
			parentIds: snapshotParentIds,
			// With its layer label, so a tile only names its place where the data is another region's
			regionName: withLayerLabel(page.name, page.layer_label),
			center: page.center,
			lang,
			translations: parentData.translations || {},
			fetch
		}).catch((e) => {
			console.warn('[regions] intro tiles failed:', e?.message || e);
			return [];
		});

		return {
			page,
			regionConfig,
			chartSnapshots,
			introTiles,
			illustrations,
			content: {
				title: page.name,
				metaTitle,
				description: metaDescription,
				seoIntro
			}
		};
	} catch (err) {
		if (err && 'location' in err) throw err;
		if (err?.status && err.status < 500) throw err;
		const status = err?.response?.status ?? err?.status;
		if (status === 429)
			throw error(503, 'Too many requests to data backend — please try again shortly');
		if (status >= 500) throw error(503, 'Data backend unavailable — please try again shortly');
		console.error('[regions load]', err);
		throw error(404, 'Page not found');
	}
}

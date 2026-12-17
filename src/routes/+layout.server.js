import getDirectusInstance from '$lib/utils/directus';
import { readItems, readItem, readTranslations } from '@directus/sdk';
import { PUBLIC_VERSION } from '$env/static/public';
import { error } from '@sveltejs/kit';
import { loadRegionNameOverrides } from '$lib/utils/regionPhrase.server';
import { loadNavMedia } from '$lib/utils/navigationMedia.server';

// ---------------------------------------------------------------------------
// In-memory TTL cache for layout data (sites, translations, languages).
// This data changes very rarely but is fetched on every single page load.
// ---------------------------------------------------------------------------
const layoutCache = new Map();
const LAYOUT_TTL = 10 * 60 * 1000; // 10 minutes

function getCached(key, fetcher) {
	const entry = layoutCache.get(key);
	if (entry && Date.now() < entry.expires) return entry.data;
	const data = fetcher().catch((err) => {
		layoutCache.delete(key); // Don't cache errors
		throw err;
	});
	layoutCache.set(key, { data, expires: Date.now() + LAYOUT_TTL });
	return data;
}

// src/routes/+layout.server.js
export async function load({ fetch, params }) {
	try {
		const locale = params.lang ? params.lang : 'de';

		const localeLong = locale == 'de' ? 'de-DE' : 'en-US';
		const directus = getDirectusInstance(fetch);

		const response = await getCached(`site-${locale}`, () =>
			directus.request(
				readItem('sites', PUBLIC_VERSION, {
					deep: {
						translations: {
							_filter: {
								languages_code: {
									_eq: locale
								}
							}
						}
					},
					fields: [
						'*', // Include all fields from the 'sites' table
						'translations.*',
						'translations.seo.*' // Load all translation fields
					]
				})
			)
		);

		const site = {
			...response,
			content: response.translations[0]
		};

		const translations = await getCached(`translations-${localeLong}`, async () => {
			const translationsData = await directus.request(
				readTranslations({
					filter: {
						language: localeLong
					},
					limit: -1
				})
			);
			return translationsData.reduce((acc, { key, value }) => {
				acc[key] = value;
				return acc;
			}, {});
		});

		const languages = await getCached('languages', () =>
			directus.request(readItems('languages'))
		);

		// Region outlines, company logos, policy icons for the main navigation's highlights
		const navMedia = await getCached(`nav-media-${locale}`, () =>
			loadNavMedia(fetch, site.content?.navigation_primary)
		).catch(() => ({}));

		// "in der Metropolregion Nürnberg", "im Saarland" … (see $lib/utils/regionPhrase.ts)
		const regionNameOverrides = await loadRegionNameOverrides(fetch);

		return {
			site,
			translations,
			language: {
				code: locale,
				codeLong: localeLong
			},
			languages,
			regionNameOverrides,
			navMedia
		};
	} catch (err) {
		const status = err?.response?.status ?? err?.status;
		if (status === 429) {
			throw error(503, 'Too many requests to data backend — please try again shortly');
		}
		if (status >= 500) {
			throw error(503, 'Data backend unavailable — please try again shortly');
		}
		throw error(404, 'Page not found');
	}
}

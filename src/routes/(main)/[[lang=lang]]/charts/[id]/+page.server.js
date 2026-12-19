/** @type {import('./$types').PageServerLoad} */
import { error } from '@sveltejs/kit';
import getDirectusInstance from '$lib/utils/directus';
import { readItem } from '@directus/sdk';
import { getChartSnapshots } from '$lib/utils/chartDataService';

/** @type {Record<string, string>} */
const ENTITIES = {
	nbsp: ' ',
	amp: '&',
	quot: '"',
	apos: "'",
	lt: '<',
	gt: '>',
	ndash: '–',
	mdash: '—',
	euro: '€',
	auml: 'ä',
	ouml: 'ö',
	uuml: 'ü',
	Auml: 'Ä',
	Ouml: 'Ö',
	Uuml: 'Ü',
	szlig: 'ß',
	bdquo: '„',
	ldquo: '“',
	rdquo: '”',
	hellip: '…'
};

/** Rich text from Directus → one line of plain text for meta tags */
function plainText(/** @type {string} */ html) {
	return html
		.replace(/<[^>]*>/g, ' ')
		.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
		.replace(/&([a-zA-Z]+);/g, (m, name) => ENTITIES[name] ?? m)
		.replace(/\s+/g, ' ')
		.replace(/\s+([.,:;!?])/g, '$1')
		.trim();
}

/** Drop {{#if …}}…{{/if}} blocks and {{placeholders}} */
function stripPlaceholders(/** @type {string} */ text) {
	return text
		.replace(/\{\{#if\s[^}]*\}\}[\s\S]*?\{\{\/if\}\}/g, '')
		.replace(/\{\{[\w-]+\}\}/g, '');
}

export async function load({ fetch, params, url, parent }) {
	const directus = getDirectusInstance(fetch);
	const lang = params.lang || 'de';

	try {
		const page = await directus.request(
			readItem('charts', params.id, {
				fields: [
					'id',
					'date_updated',
					'translations.title',
					'translations.heading',
					'translations.text',
					'translations.source',
					'translations.methods',
					'translations.seo.*'
				],
				deep: {
					translations: {
						_filter: {
							languages_code: {
								_eq: lang
							}
						}
					}
				}
			})
		);

		const translation = page.translations[0];

		// SSR chart snapshot (region from query param if present)
		const regionId = url.searchParams.get('region') || null;
		const snapshots = await getChartSnapshots([params.id], regionId, [], lang, fetch);
		const chartSnapshot = snapshots[params.id] || null;

		// Meta title/description: never a raw "{{chargingPoints}}". A snapshot field counts only
		// when its text had no placeholders or the chart's data was loaded (a text-only snapshot
		// strips unresolved placeholders, which leaves half sentences).
		const snapshotHasData = !!chartSnapshot?.table;
		/** @param {'title' | 'heading' | 'text'} field */
		const resolved = (field) => {
			const raw = translation[field] || '';
			const fromSnapshot = chartSnapshot?.[field] || '';
			if (fromSnapshot && (snapshotHasData || !raw.includes('{{'))) return plainText(fromSnapshot);
			return raw.includes('{{') ? '' : plainText(raw);
		};
		const title = resolved('title') || plainText(stripPlaceholders(translation.title || ''));
		const description = resolved('text') || resolved('heading') || title;

		return {
			page: page,
			content: {
				title,
				description,
				seo: translation.seo || null
			},
			id: page.id,
			date_updated: page.date_updated,
			chartSnapshot
		};
	} catch (err) {
		error(404, 'Page not found');
	}
}

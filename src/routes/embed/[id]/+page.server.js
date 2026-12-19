import { error, redirect } from '@sveltejs/kit';
import getDirectusInstance from '$lib/utils/directus';
import { readItem, readItems } from '@directus/sdk';
import { getChartSnapshots } from '$lib/utils/chartDataService';
import { match as isUuid } from '../../../params/uuid.js';

// Region from ?region=: an id, code or slug, nothing that could end up as URL syntax
const SAFE_REGION = /^[A-Za-z0-9_-]{1,64}$/;

// Region slug (for the "Klimadashboard.de/<slug>" credit in the card header) and name (for the title)
async function getRegionInfo(directus, regionId) {
	if (!regionId) return { slug: null, name: null };
	if (!isUuid(regionId)) return { slug: regionId, name: null };
	try {
		const region = await directus.request(readItem('regions', regionId, { fields: ['slug', 'name'] }));
		return {
			slug: String(region?.slug || '').split(',')[0].trim() || null,
			name: String(region?.name || '').trim() || null
		};
	} catch {
		return { slug: null, name: null };
	}
}

/** Document title of the embed (WCAG 2.4.2): chart title and region, placeholders dropped */
function embedTitle(chart, snapshot, lang, regionName) {
	const translations = chart?.translations || [];
	const raw =
		snapshot?.title ||
		translations.find((t) => t.languages_code === lang)?.title ||
		translations.find((t) => t.languages_code === 'de')?.title ||
		'';
	const title = String(raw)
		.replace(/\{\{[^}]*\}\}/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (!title) return regionName || null;
	return regionName && !title.includes(regionName) ? `${title} – ${regionName}` : title;
}

export async function load({ fetch, params, url }) {
	const directus = getDirectusInstance(fetch);

	try {
		// Check if the ID exists in the charts collection
		const chart = await directus.request(
			readItem('charts', params.id, { fields: ['*', 'translations.title', 'translations.languages_code'] })
		);

		// SSR chart snapshot (region from query param if present)
		const regionParam = url.searchParams.get('region');
		const regionId = regionParam && SAFE_REGION.test(regionParam) ? regionParam : null;
		const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'de';
		const [snapshots, region] = await Promise.all([
			getChartSnapshots([params.id], regionId, [], lang, fetch),
			getRegionInfo(directus, regionId)
		]);
		const chartSnapshot = snapshots[params.id] || null;

		return {
			id: params.id,
			chartSnapshot,
			regionSlug: region.slug,
			embedTitle: embedTitle(chart, chartSnapshot, lang, region.name)
		};
	} catch (err) {
		// On rate-limit or backend error, don't attempt a second Directus request
		const status = err?.response?.status ?? err?.status;
		if (status === 429) throw error(503, 'Too many requests to data backend — please try again shortly');
		if (status >= 500) throw error(503, 'Data backend unavailable — please try again shortly');

		// If not found, check for an entry where old_id matches
		try {
			const oldChart = await directus.request(
				readItems('charts', {
					filter: { id_old: { _eq: params.id } },
					limit: 1
				})
			);
			if (oldChart.length > 0) {
				throw redirect(308, `/embed/${oldChart[0].id}`);
			}
		} catch (innerErr) {
			if (innerErr && 'location' in innerErr) throw innerErr;
		}
	}

	throw error(404, 'Chart not found');
}

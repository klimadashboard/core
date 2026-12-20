import { error } from '@sveltejs/kit';
import getDirectusInstance from '$lib/utils/directus';
import { readItem, readItems } from '@directus/sdk';
import { getChartSnapshots } from '$lib/utils/chartDataService';
import { match as isUuid } from '../../../params/uuid.js';

// Region from ?region=: an id, code or slug, nothing that could end up as URL syntax
const SAFE_REGION = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Several charts in one embed, with the switch the region pages use for a row of charts:
 *   /embed/switch?charts=<id>,<id>[,…]&active=<id>&region=&lang=&skin=&notitle=&showtext=&auto=
 * The ids may also be separated by `~`: TYPO3 strips commas from select values, so the routes
 * the TYPO3 extension offers (Directus collection `embeds`) use `~`.
 * The charts share region, language and display parameters; the first one (or `active`) is shown first.
 */
const MAX_CHARTS = 4;

// Canonical region slug for the "Klimadashboard.de/<slug>" credit in the card header
async function getRegionSlug(directus, regionId) {
	if (!regionId) return null;
	if (!isUuid(regionId)) return regionId;
	try {
		const region = await directus.request(readItem('regions', regionId, { fields: ['slug'] }));
		return (
			String(region?.slug || '')
				.split(',')[0]
				.trim() || null
		);
	} catch {
		return null;
	}
}

/** Title from Directus, for charts whose snapshot carries none; placeholders are dropped */
function translatedTitle(chart, lang) {
	const translations = chart?.translations || [];
	const title =
		translations.find((t) => t.languages_code === lang)?.title ||
		translations.find((t) => t.languages_code === 'de')?.title ||
		translations[0]?.title ||
		'';
	return title
		.replace(/\{\{[^}]*\}\}/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

export async function load({ fetch, url }) {
	const requested = [
		...new Set(
			(url.searchParams.get('charts') || '')
				.split(/[,~]/)
				.map((id) => id.trim())
				.filter((id) => isUuid(id))
		)
	].slice(0, MAX_CHARTS);
	if (requested.length === 0) throw error(404, 'No charts given');

	const directus = getDirectusInstance(fetch);
	const regionParam = url.searchParams.get('region');
	const regionId = regionParam && SAFE_REGION.test(regionParam) ? regionParam : null;
	const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'de';

	let charts;
	try {
		charts = await directus.request(
			readItems('charts', {
				filter: { id: { _in: requested }, status: { _eq: 'published' } },
				fields: ['id', 'translations.languages_code', 'translations.title'],
				limit: MAX_CHARTS
			})
		);
	} catch (err) {
		const status = err?.response?.status ?? err?.status;
		if (status === 429)
			throw error(503, 'Too many requests to data backend — please try again shortly');
		throw error(503, 'Data backend unavailable — please try again shortly');
	}

	// Keep the order of the URL
	const byId = Object.fromEntries((charts || []).map((c) => [c.id, c]));
	const ids = requested.filter((id) => byId[id]);
	if (ids.length === 0) throw error(404, 'Chart not found');

	const [snapshots, regionSlug] = await Promise.all([
		getChartSnapshots(ids, regionId, [], lang, fetch),
		getRegionSlug(directus, regionId)
	]);

	const active = url.searchParams.get('active');
	const chartList = ids.map((id) => ({
		id,
		title: snapshots[id]?.title || translatedTitle(byId[id], lang) || id,
		snapshot: snapshots[id] || null
	}));
	return {
		// `id` is what the single-chart embed provides too
		id: ids[0],
		charts: chartList,
		// Document title of the iframe page (WCAG 2.4.2), see the root layout
		embedTitle: chartList
			.map((c) => String(c.title).replace(/\{\{[^}]*\}\}/g, '').trim())
			.filter(Boolean)
			.join(' / '),
		active: active && ids.includes(active) ? active : ids[0],
		regionSlug
	};
}

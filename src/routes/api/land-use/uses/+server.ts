import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import getDirectusInstance from '$lib/utils/directus';
import { readItem } from '@directus/sdk';
import { withLayerLabel } from '$lib/utils/getRegion';
import {
	getYears,
	getPartValues,
	getChildRegions,
	COUNTRY_DE,
	SOURCE,
	UUID,
	REGION_FIELDS,
	type Index,
	type LandUseRegion
} from '$lib/server/landUse';
import { getLatestPopulation, type PopulationPoint } from '$lib/utils/population';

// Increase of the Siedlungs- und Verkehrsfläche in one year, per part of a region and per use:
// Deutschland → Bundesländer, Bundesland → Kreise, Metropolregion → Kreise, Kreis → Gemeinden.
// Uses: residential (Wohnbaufläche), industry (Industrie- und Gewerbefläche) and other
// (all other settlement uses without mining, plus transport). Values are net per part, in ha.
// Response: { region, year, previousYear, days, germany, children: [{ id, name, residential,
//             industry, other, suv }], notes, source }

const CATEGORIES = [
	'residential',
	'industry',
	'other_settlement',
	'settlement',
	'transport',
	'mining'
] as const;

/** Answers per region and year; the data changes once a year */
const CACHE_TTL = 6 * 60 * 60 * 1000;
const CACHE_MAX = 1000;
const cache = new Map<string, { body: unknown; expires: number }>();

export const GET: RequestHandler = async ({ url, fetch }) => {
	const regionId = url.searchParams.get('region') || COUNTRY_DE;
	if (!UUID.test(regionId)) throw error(400, 'Invalid region');
	const askedYear = url.searchParams.get('year');
	if (askedYear && !/^\d{4}$/.test(askedYear)) throw error(400, 'Invalid year');

	const headers = { 'Cache-Control': 'public, max-age=3600' };
	const cacheKey = `${regionId}|${askedYear ?? ''}`;
	const hit = cache.get(cacheKey);
	if (hit && Date.now() < hit.expires) return json(hit.body, { headers });

	let region: LandUseRegion, population: Map<string, PopulationPoint>;
	let children: LandUseRegion[], years: number[];
	try {
		const directus = getDirectusInstance(fetch);
		[region, population] = await Promise.all([
			directus.request(
				readItem('regions', regionId, { fields: REGION_FIELDS })
			) as Promise<LandUseRegion>,
			getLatestPopulation([regionId, COUNTRY_DE], fetch)
		]);
		if (!region) throw error(404, 'Region not found');
		children = await getChildRegions(region, fetch);
		years = await getYears(children[0].id, fetch);
	} catch (e) {
		if ((e as { status?: number })?.status === 404) throw e;
		throw error(503, 'Data backend unavailable — please try again shortly');
	}

	// Latest year with data for this and the previous year (or the requested one)
	const year = askedYear && years.includes(+askedYear) ? +askedYear : years.at(-1);
	if (!year || !years.includes(year - 1)) throw error(404, 'No land use data for this region');
	const prev = year - 1;

	let values: Index, notes: string[];
	try {
		({ data: values, notes } = await getPartValues(
			region,
			children,
			[prev, year],
			CATEGORIES,
			fetch
		));
	} catch {
		throw error(503, 'Data backend unavailable — please try again shortly');
	}

	// Same name twice (Bamberg city + Bamberg district) → add the layer label
	const nameCount = new Map<string, number>();
	for (const c of children) nameCount.set(c.name, (nameCount.get(c.name) ?? 0) + 1);

	const parts = [];
	for (const c of children) {
		const v1 = values.get(c.id)?.get(year);
		const v0 = values.get(c.id)?.get(prev);
		if (v1?.residential == null || v0?.residential == null) continue;
		if (v1.settlement == null || v0.settlement == null) continue;
		const d = (a: number | undefined, b: number | undefined) => (a ?? 0) - (b ?? 0);
		parts.push({
			id: c.id,
			name: (nameCount.get(c.name) ?? 0) > 1 ? withLayerLabel(c.name, c.layer_label) : c.name,
			layer: c.layer,
			residential: d(v1.residential, v0.residential),
			industry: d(v1.industry, v0.industry),
			other: d(v1.other_settlement, v0.other_settlement) + d(v1.transport, v0.transport),
			suv: d(v1.settlement, v0.settlement) + d(v1.transport, v0.transport) - d(v1.mining, v0.mining)
		});
	}
	if (!parts.length) throw error(404, 'No land use data for this region');

	const body = {
		region: {
			id: region.id,
			name: region.name,
			layer: region.layer,
			population: population.get(region.id)?.value ?? null
		},
		year: String(year),
		previousYear: String(prev),
		// Years that can be shown (their previous year has data too), for a year selector
		years: years.filter((y) => years.includes(y - 1)).map(String),
		days: (Date.UTC(+year, 11, 31) - Date.UTC(+prev, 11, 31)) / 86_400_000,
		germany: { population: population.get(COUNTRY_DE)?.value ?? null },
		children: parts,
		// Corrections only matter when one of the two years was corrected
		notes,
		source: SOURCE
	};
	if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
	cache.set(cacheKey, { body, expires: Date.now() + CACHE_TTL });
	return json(body, { headers });
};

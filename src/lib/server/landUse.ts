// Flächenerhebung (Destatis / Regionalstatistik) per region and year, in ha, for the
// /api/land-use/uses route. Data: Directus table `land_use_data` (region M2O, year, category,
// value; known errors of the source already corrected there, with the explanation in `note`;
// import: klimadashboard-flow/manual/import-land-use.py).
import getDirectusInstance from '$lib/utils/directus';
import { readItems } from '@directus/sdk';
import { getAggregateMembers, isAggregateRegion } from '$lib/utils/regionAggregation';

export const CATEGORIES = [
	'settlement',
	'transport',
	'mining',
	'total',
	'residential',
	'industry',
	'other_settlement'
] as const;
export type Category = (typeof CATEGORIES)[number];
export type Values = Partial<Record<Category, number>>;
/** region id → year → values */
export type Index = Map<string, Map<number, Values>>;

export const COUNTRY_DE = '3d5acf1a-8120-44d1-966b-62c21fa5d331';
export const SOURCE =
	'Statistisches Bundesamt (Destatis), Flächenerhebung nach Art der tatsächlichen Nutzung';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CACHE_TTL = 12 * 60 * 60 * 1000;
/** Up to this many parts are requested by id; more (Gemeinden of a Kreis) by code prefix */
const MAX_IDS = 60;

/** Years with land use data for a region (the year list is the same for all regions of a layer) */
export async function getYears(
	regionId: string,
	fetch: typeof globalThis.fetch
): Promise<number[]> {
	const rows = (await getDirectusInstance(fetch).request(
		readItems('land_use_data', {
			filter: { region: { _eq: regionId }, category: { _eq: 'residential' } },
			fields: ['year'],
			sort: ['year'],
			limit: -1
		})
	)) as Array<{ year: number }>;
	return rows.map((r) => r.year);
}

/**
 * Values of the parts of `region` in the given years, and the notes of corrected values among
 * them. Many parts (the Gemeinden of a Kreis) are selected by layer and code prefix, which keeps
 * the URL short; the result is limited to `parts` either way.
 */
export async function getPartValues(
	region: LandUseRegion,
	parts: LandUseRegion[],
	years: number[],
	categories: readonly Category[],
	fetch: typeof globalThis.fetch
): Promise<{ data: Index; notes: string[] }> {
	const ids = new Set(parts.map((p) => p.id));
	const byPrefix =
		parts.length > MAX_IDS && region.code && parts.every((p) => p.layer === parts[0].layer);
	const regionFilter = byPrefix
		? {
				layer: { _eq: parts[0].layer },
				country: { _eq: region.country },
				code: { _starts_with: region.code }
			}
		: { _in: [...ids] };
	const rows = (await getDirectusInstance(fetch).request(
		readItems('land_use_data', {
			filter: {
				region: regionFilter,
				year: { _in: years },
				category: { _in: [...categories] }
			},
			fields: ['region', 'year', 'category', 'value', 'note'],
			limit: -1
		})
	)) as Array<{
		region: string;
		year: number;
		category: Category;
		value: number | string;
		note: string | null;
	}>;

	const data: Index = new Map();
	const notes = new Set<string>();
	for (const r of rows) {
		if (!ids.has(r.region)) continue;
		let byYear = data.get(r.region);
		if (!byYear) data.set(r.region, (byYear = new Map()));
		let values = byYear.get(r.year);
		if (!values) byYear.set(r.year, (values = {}));
		values[r.category] = Number(r.value);
		if (r.note) notes.add(r.note);
	}
	return { data, notes: [...notes] };
}

export interface LandUseRegion {
	id: string;
	name: string;
	code: string;
	layer: string;
	layer_label: string | null;
	country: string | null;
	parents: Array<{ id: string; layer: string }> | null;
}
export const REGION_FIELDS = ['id', 'name', 'code', 'layer', 'layer_label', 'country', 'parents'];

const childCache = new Map<string, { data: LandUseRegion[]; expires: number }>();

/**
 * The regions a region is made of, one level down: Deutschland → Bundesländer,
 * Bundesland → Kreise, Metropolregion → its member Kreise, Kreis → Gemeinden.
 * Directus can't filter on the `parents` JSON, so candidates are loaded by code prefix
 * (AGS: 09 → 09574 → 095745325131) and checked against `parents`, as in regionContext.
 * A Gemeinde has no children and is returned as its own only part.
 */
export async function getChildRegions(
	region: LandUseRegion,
	fetch: typeof globalThis.fetch
): Promise<LandUseRegion[]> {
	const hit = childCache.get(region.id);
	if (hit && Date.now() < hit.expires) return hit.data;

	const directus = getDirectusInstance(fetch);
	const request = (filter: Record<string, unknown>) =>
		directus.request(readItems('regions', { fields: REGION_FIELDS, filter, limit: -1 })) as Promise<
			LandUseRegion[]
		>;
	const below = (layer: string) =>
		request({
			layer: { _eq: layer },
			country: { _eq: region.country },
			code: { _starts_with: region.code }
		}).then((all) => all.filter((r) => r.parents?.some((p) => p.id === region.id)));

	let children: LandUseRegion[];
	if (isAggregateRegion(region))
		children = ((await getAggregateMembers(region, fetch)) ?? []) as LandUseRegion[];
	else if (region.layer === 'country')
		children = await request({ layer: { _eq: 'state' }, country: { _eq: region.country ?? 'DE' } });
	else if (region.layer === 'state') children = await below('district');
	else if (region.layer === 'district') children = await below('municipality');
	else children = [];
	if (!children.length) children = [region];

	childCache.set(region.id, { data: children, expires: Date.now() + CACHE_TTL });
	return children;
}

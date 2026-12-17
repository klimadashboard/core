/**
 * Aggregate regions (e.g. a Metropolregion) have no data rows of their
 * own. They are linked as the LAST entry in each member's `parents` JSON
 * ({id, layer: 'metropolitan_region'}). Charts handle them in one of three ways:
 *
 * - growth endpoints that sum regions server-side: pass `getAggregateCodes(region)`
 *   as the region code (renewables, storage, charging)
 * - Directus tables with rows per district: query `getAggregateMembers(region)`
 *   and sum (cars) or weight by population with `weightedMeanRows` (modal split)
 * - data that only exists for larger regions: fall back to the members' states
 *   with `getFallbackParentIds` (emissions)
 */
import getDirectusInstance from '$lib/utils/directus';
import { withPopulation } from '$lib/utils/population';
import { readItem, readItems } from '@directus/sdk';
import { withLayerLabel } from '$lib/utils/getRegion';
import { nameHasLabel } from '$lib/utils/layerLabel';

export const AGGREGATE_LAYERS = ['metropolitan_region', 'group'];

export interface AggregateMember {
	id: string;
	code: string;
	code_short: string | null;
	name: string;
	layer: string;
	layer_label: string | null;
	country: string;
	population: number | null;
	area: number | null;
	/** [lon, lat] */
	center: [string, string] | null;
	parents: Array<{ id: string; layer: string }> | null;
}

const MEMBER_FIELDS = [
	'center',
	'id',
	'code',
	'code_short',
	'name',
	'layer',
	'layer_label',
	'country',
	'area',
	'parents'
];
const CACHE_TTL = 60 * 60 * 1000;
const memberCache = new Map<string, { data: AggregateMember[]; expires: number }>();

/**
 * True for a region below the country level. Charts use it to decide whether to ask an API for a
 * region at all: on a chart's own page the "region" from the RegionProvider can be the chart record.
 */
export function isSubnationalRegion(region: { layer?: string | null } | null | undefined): boolean {
	return ['state', 'district', 'municipality', ...AGGREGATE_LAYERS].includes(region?.layer ?? '');
}

export function isAggregateRegion(region: { layer?: string | null } | null | undefined): boolean {
	return !!region?.layer && AGGREGATE_LAYERS.includes(region.layer);
}

/**
 * True for an aggregate region (e.g. a Metropolregion) shown on another region's page,
 * such as a member district. Charts offer it as an extra layer but don't select it by
 * default, so members keep their own state as the default view.
 * `layer` is the region's layer key (`regions.layer`).
 */
export function isForeignAggregate(
	region: { id: string; layer?: string | null },
	pageRegionId: string | null | undefined
): boolean {
	return isAggregateRegion(region) && region.id !== pageRegionId;
}

/**
 * Layers whose regions only show up on other regions' pages once they are launched
 * (`regions.visible`). Before that they appear on their own (staging) page only.
 * Not every aggregate layer: hidden groups such as "Stadtstaaten" are data sources on
 * purpose, as are hidden states.
 */
export const LAUNCH_GATED_LAYERS = ['metropolitan_region'];

/** False for an unlaunched region of a launch-gated layer seen from another region's page. */
export function isShownOnPage(
	region: { id: string; layer?: string | null; visible?: boolean | null },
	pageRegionId: string | null | undefined
): boolean {
	if (region.id === pageRegionId) return true;
	return !(region.layer && LAUNCH_GATED_LAYERS.includes(region.layer) && region.visible === false);
}

/**
 * Label for a chart's region switcher: no layer prefix for states, or when the name
 * already contains it ("Metropolregion Nürnberg", not "Metropolregion Metropolregion Nürnberg").
 */
export function regionSwitcherLabel(region: {
	name: string;
	layer_label?: string | null;
}): string {
	const layerLabel = region.layer_label ?? '';
	const omitPrefix =
		!layerLabel ||
		layerLabel === 'Bundesland' ||
		nameHasLabel(region.name, layerLabel);
	return omitPrefix ? region.name : `${layerLabel} ${region.name}`;
}

/** Short type suffix for districts in rankings: "Ansbach (LK)", "Fürth (Stadt)" */
const DISTRICT_SUFFIX: Record<string, string> = {
	Landkreis: 'LK',
	'Kreisfreie Stadt': 'Stadt'
};

/**
 * Name of a member region in a ranking: districts always carry "(LK)" / "(Stadt)"; other
 * members (e.g. municipalities) get their layer label only when the name occurs twice.
 */
export function memberLabel(
	name: string,
	layerLabel: string | null | undefined,
	duplicate: boolean
): string {
	const suffix = layerLabel ? DISTRICT_SUFFIX[layerLabel] : undefined;
	if (suffix) return `${name} (${suffix})`;
	return duplicate ? withLayerLabel(name, layerLabel) : name;
}

/** Puts foreign aggregate regions last, keeping the order of everything else. */
export function aggregatesLast<T extends { id: string; key: string }>(
	results: T[],
	pageRegionId: string | null | undefined
): T[] {
	const foreign = (r: T) => isForeignAggregate({ id: r.id, layer: r.key }, pageRegionId);
	return [...results.filter((r) => !foreign(r)), ...results.filter(foreign)];
}

/**
 * Member regions of an aggregate region, by layer (default: districts).
 * Returns null when `region` isn't an aggregate region, so callers can branch on it.
 *
 * Directus can't filter on the `parents` JSON, so this loads all regions of the
 * layer in the aggregate's country and filters here (cached for an hour).
 */
export async function getAggregateMembers(
	region: { id?: string; layer?: string | null; country?: string | null } | null | undefined,
	fetch?: typeof globalThis.fetch,
	layer: 'district' | 'municipality' = 'district'
): Promise<AggregateMember[] | null> {
	if (!region?.id || !isAggregateRegion(region)) return null;

	const cacheKey = `${region.id}-${layer}`;
	const cached = memberCache.get(cacheKey);
	if (cached && Date.now() < cached.expires) return cached.data;

	const directus = getDirectusInstance(fetch);
	const filter: Record<string, unknown> = { layer: { _eq: layer } };
	if (region.country) filter.country = { _eq: region.country };

	const all = (await directus.request(
		readItems('regions', { filter, fields: MEMBER_FIELDS, limit: -1 })
	)) as AggregateMember[];
	const members = await withPopulation(
		all.filter((r) => r.parents?.some((p) => p.id === region.id)),
		fetch
	);

	memberCache.set(cacheKey, { data: members, expires: Date.now() + CACHE_TTL });
	return members;
}

type Row = Record<string, any>;

function groupKey(row: Row, keys: string[]): string {
	return keys.map((k) => String(row[k] ?? '')).join('\u0000');
}

/**
 * Weighted mean of `valueFields` over rows that share the same `keys`, for
 * shares and rates (percentages, per-capita values). `weight(row)` is usually
 * the member's population; rows with no weight or no value are skipped.
 */
export function weightedMeanRows<T extends Row>(
	rows: T[],
	keys: string[],
	valueFields: string[],
	weight: (row: T) => number | null | undefined,
	overrides: Row = {}
): (T & { _count: number })[] {
	const groups = new Map<string, { out: Row; sums: Record<string, number>; weights: Record<string, number> }>();
	for (const row of rows) {
		const k = groupKey(row, keys);
		let g = groups.get(k);
		if (!g) {
			g = { out: { ...row, ...overrides, _count: 0 }, sums: {}, weights: {} };
			groups.set(k, g);
		}
		g.out._count++;
		const w = Number(weight(row));
		if (!Number.isFinite(w) || w <= 0) continue;
		for (const f of valueFields) {
			const n = Number(row[f]);
			if (row[f] === null || row[f] === undefined || !Number.isFinite(n)) continue;
			g.sums[f] = (g.sums[f] ?? 0) + n * w;
			g.weights[f] = (g.weights[f] ?? 0) + w;
		}
	}
	return [...groups.values()].map(({ out, sums, weights }) => {
		for (const f of valueFields) out[f] = weights[f] ? sums[f] / weights[f] : null;
		return out as T & { _count: number };
	});
}

const regionLayerCache = new Map<string, { id: string; layer: string | null; country: string | null } | null>();

/**
 * Parent ids to fall back to when a region has no data of its own.
 * Normal regions: their `parents` as given. Aggregate regions have no parents,
 * so they fall back to the states of their members, most common first
 * (a region spanning two states → the one most members lie in first).
 */
export async function getFallbackParentIds(
	regionId: string,
	parentIds: string[],
	fetch?: typeof globalThis.fetch
): Promise<string[]> {
	if (parentIds.length > 0) return parentIds;

	let region = regionLayerCache.get(regionId);
	if (region === undefined) {
		try {
			const directus = getDirectusInstance(fetch);
			region = (await directus.request(
				readItem('regions', regionId, { fields: ['id', 'layer', 'country'] })
			)) as { id: string; layer: string | null; country: string | null };
		} catch {
			region = null;
		}
		regionLayerCache.set(regionId, region);
	}

	const members = await getAggregateMembers(region, fetch);
	if (!members) return parentIds;

	const stateCounts = new Map<string, number>();
	for (const m of members) {
		const state = m.parents?.find((p) => p.layer === 'state');
		if (state) stateCounts.set(state.id, (stateCounts.get(state.id) ?? 0) + 1);
	}
	return [...stateCounts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/**
 * The growth endpoints (get-renewables-growth, get-storage-growth,
 * get-charging-growth) sum several comma-separated region codes server-side.
 * For an aggregate region this returns its member districts' codes as that
 * `region` parameter, else null so callers use their normal region code.
 */
export async function getAggregateCodes(
	region: { id?: string; layer?: string | null; country?: string | null } | null | undefined,
	fetch?: typeof globalThis.fetch
): Promise<string | null> {
	const members = await getAggregateMembers(region, fetch);
	return members ? members.map((m) => m.code_short || m.code).join(',') : null;
}

type ParentRef = { id: string; layer: string };
type PageRegion = { id: string; name: string; layer: string; country?: string; parents?: ParentRef[] | null };

/**
 * For district-level data (one row per Kreis): what a region page compares. Municipalities are
 * shown through their district; `members` are the districts ranked on the page (the region's
 * own, the state's for a district, all for the country); `references` are the region, its
 * visible parents with data and the country, each summarised over its districts by `summarise`
 * (smallest first); `states` lists all states, only on the country page.
 * Null when the region has no districts with data.
 */
export async function districtComparison<D extends { id: string; name: string; parents: ParentRef[] }, S>(
	fetch: typeof globalThis.fetch,
	page: PageRegion,
	all: D[],
	summarise: (districts: D[]) => S
) {
	const membersOf = (id: string) => all.filter((d) => d.parents.some((p) => p.id === id));

	let region: PageRegion = page;
	let shownAs: string | null = null;
	if (page.layer === 'municipality') {
		const districtId = (page.parents ?? []).find((p) => p.layer === 'district')?.id;
		const district = all.find((d) => d.id === districtId);
		if (!district) return null;
		region = { id: district.id, name: district.name, layer: 'district', parents: district.parents };
		shownAs = district.name;
	}

	const district = region.layer === 'district' ? (all.find((d) => d.id === region.id) ?? null) : null;
	const stateId = (region.parents ?? []).find((p) => p.layer === 'state')?.id;
	const members =
		region.layer === 'country'
			? all
			: region.layer === 'district'
				? stateId
					? membersOf(stateId)
					: []
				: membersOf(region.id);
	if (!members.length) return null;

	const directus = getDirectusInstance(fetch);
	const parentIds =
		region.layer === 'country'
			? [...new Set(all.flatMap((d) => d.parents.filter((p) => p.layer === 'state').map((p) => p.id)))]
			: (region.parents ?? []).map((p) => p.id);
	const [named, country] = await Promise.all([
		parentIds.length
			? (directus.request(
					readItems('regions', {
						filter: { id: { _in: parentIds } },
						fields: ['id', 'name', 'layer', 'visible'],
						limit: -1
					})
				) as Promise<any[]>)
			: Promise.resolve([]),
		region.layer === 'country'
			? Promise.resolve(region)
			: (directus
					.request(
						readItems('regions', {
							filter: { layer: { _eq: 'country' }, country: { _eq: page.country } },
							fields: ['id', 'name', 'layer']
						})
					)
					.then((r: any[]) => r[0]) as Promise<PageRegion | undefined>)
	]);

	const reference = (r: { id: string; name: string; layer: string }, ds: D[]) => ({
		id: r.id,
		name: r.name,
		layer: r.layer,
		count: ds.length,
		...summarise(ds)
	});
	type Reference = ReturnType<typeof reference>;

	const references: Reference[] = [];
	if (region.layer !== 'district' && region.layer !== 'country') references.push(reference(region, members));
	if (region.layer !== 'country') {
		for (const p of named) {
			if (!isShownOnPage(p, page.id)) continue;
			const ds = membersOf(p.id);
			if (ds.length) references.push(reference(p, ds));
		}
	}
	if (country) references.push(reference(country, all));

	const states: Reference[] =
		region.layer === 'country'
			? named
					.filter((s) => s.layer === 'state')
					.map((s) => reference(s, membersOf(s.id)))
					.filter((s) => s.count)
			: [];

	return {
		region,
		shownAs,
		district,
		members,
		states,
		references: references.sort((a, b) => a.count - b.count)
	};
}

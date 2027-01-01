// Shared data access for the car charts (carsTypes, carsHistoricLineChart): the stock by drive
// type from base's get-mobility-cars endpoint and the new registrations from Directus.
// Each chart shapes these raw values itself (latest shares or a time series).
import { PUBLIC_VERSION } from '$env/static/public';
import { getAggregateMembers } from '$lib/utils/regionAggregation';

const BASE = 'https://base.klimadashboard.org';
const country = () => PUBLIC_VERSION.toUpperCase();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const countryName = () =>
	country() === 'DE' ? 'Deutschland' : country() === 'AT' ? 'Österreich' : country();

/** Ownership totals, not drive types */
export const OWNERSHIP_CATEGORIES = ['Insgesamt', 'Privat', 'Firmen'];

export interface CarRegionCandidate {
	id: string;
	name: string;
	layer?: string;
	layer_label?: string;
}

// Most local first: the charts show the most local candidate with data
const LAYER_ORDER = [
	'municipality',
	'gemeinde',
	'district',
	'bezirk',
	'kreis',
	'landkreis',
	'city',
	'stadt',
	'region',
	'regierungsbezirk',
	'bundesland',
	'state',
	'country',
	'land'
];

/** Readable labels for layers whose region has no layer_label */
export const LAYER_LABELS: Record<string, string> = {
	municipality: 'Gemeinde',
	gemeinde: 'Gemeinde',
	district: 'Bezirk',
	bezirk: 'Bezirk',
	kreis: 'Kreis',
	landkreis: 'Landkreis',
	city: 'Stadt',
	stadt: 'Stadt',
	region: 'Region',
	regierungsbezirk: 'Regierungsbezirk',
	bundesland: 'Bundesland',
	state: 'Bundesland',
	country: 'Land',
	land: 'Land'
};

/** Lower = more local; matched by substring so "metropolitan_region" ranks as "region" */
export function layerPriority(layer: string | undefined): number {
	const l = (layer ?? '').toLowerCase();
	const i = LAYER_ORDER.findIndex((x) => l.includes(x));
	return i === -1 ? 999 : i;
}

/**
 * The most local candidate whose `load` returns data, tried in that order (so a Kreis with data
 * never waits for the country-wide download of a larger region). Without candidates: the country.
 */
export async function firstWithData<T>(
	candidates: CarRegionCandidate[],
	load: (region: CarRegionCandidate) => Promise<T | null>
): Promise<(T & { candidate: CarRegionCandidate }) | null> {
	const list = candidates.length
		? [...candidates].sort((a, b) => layerPriority(a.layer) - layerPriority(b.layer))
		: [{ id: country(), name: countryName(), layer: 'country', layer_label: 'Land' }];
	for (const candidate of list) {
		try {
			const result = await load(candidate);
			if (result) return { ...result, candidate };
		} catch {
			// try the next larger region
		}
	}
	return null;
}

export interface CarStock {
	/** category → value per period ("2025" for 1 January stocks, "2026-10-31" for monthly values) */
	periods: Record<string, Record<string, number>>;
	regionName: string;
	/** true when summed from the Kreise (country, aggregate region, German state) */
	summed: boolean;
	/** Source parts with the number of summed Kreise naming them (1 each for a single region) */
	sourceCounts: Map<string, number>;
	/** Kreise summed (1 for a single region) */
	districtCount: number;
	/** Source as the endpoint gives it for a single region */
	rawSource: string;
}

async function regionCode(id: string, fetchFn: typeof fetch): Promise<string | null> {
	if (!UUID.test(id)) return null;
	const res = await fetchFn(`${BASE}/items/regions/${encodeURIComponent(id)}?fields=code`);
	if (!res.ok) return null;
	const code = (await res.json())?.data?.code;
	return code ? String(code) : null;
}

/**
 * Car stock of a region. Countries, aggregate regions (Metropolregion) and German states sum
 * their Kreise (the endpoint only has Privat/Firmen for states); other regions are read directly.
 */
export async function fetchCarStock(
	region: { id: string; name: string; layer?: string } | null,
	fetchFn: typeof fetch
): Promise<CarStock | null> {
	const cc = country();
	const members = await getAggregateMembers(region as never, fetchFn);
	const memberIds = members ? new Set(members.map((m) => m.id)) : null;
	// Bayern "09" → Kreise "09…"
	const stateCode =
		!memberIds && region?.layer === 'state' && cc === 'DE' ? await regionCode(region.id, fetchFn) : null;
	const isCountry = !region || region.layer === 'country';

	if (!isCountry && !memberIds && !stateCode) {
		const key = region?.id || cc;
		const res = await fetchFn(
			`${BASE}/get-mobility-cars?region=${encodeURIComponent(key)}&country=${cc}&includeMeta=true`
		);
		if (!res.ok) {
			if (res.status === 404 || res.status === 400) return null;
			throw new Error(`get-mobility-cars ${res.status}`);
		}
		const result = await res.json();
		if (result.error) return null;
		const rawSource = String(result.source || result.meta?.source || '');
		return {
			periods: result.data || {},
			regionName: result.region?.name || region?.name || countryName(),
			summed: false,
			sourceCounts: new Map(rawSource.split(',').map((p) => [p.trim(), 1] as [string, number]).filter(([p]) => p)),
			districtCount: 1,
			rawSource
		};
	}

	const res = await fetchFn(`${BASE}/get-mobility-cars?layer=district&country=${cc}&includeMeta=true`);
	if (!res.ok) return null;
	const districts = await res.json();
	if (!Array.isArray(districts) || !districts.length) return null;

	type District = { region?: { id?: string; code?: string }; data?: Record<string, Record<string, number>>; source?: string };
	const inRegion = (d: District) =>
		memberIds ? memberIds.has(d.region?.id ?? '') : stateCode ? !!d.region?.code?.startsWith(stateCode) : true;

	const periods: Record<string, Record<string, number>> = {};
	const sourceCounts = new Map<string, number>();
	let districtCount = 0;
	for (const district of districts as District[]) {
		if (!inRegion(district)) continue;
		districtCount++;
		const data = district.data || {};
		for (const part of new Set(String(district.source ?? '').split(',').map((p) => p.trim()))) {
			if (part) sourceCounts.set(part, (sourceCounts.get(part) || 0) + 1);
		}
		for (const [year, categories] of Object.entries(data)) {
			// Only yearly stocks (1 January) are comparable across Kreise; some (Stuttgart) add
			// monthly values like "2026-10-31", which would become a period holding a single Kreis
			if (!/^\d{4}$/.test(year)) continue;
			// Stuttgart's yearly KBA rows hold only ownership totals; its drive types come from its
			// own monthly series (Statistisches Amt Stuttgart): use the stock on 31.12. before
			const hasDriveTypes = Object.keys(categories).some((c) => !OWNERSHIP_CATEGORIES.includes(c));
			const values = hasDriveTypes ? categories : (data[`${+year - 1}-12-31`] ?? categories);
			const sum = (periods[year] ??= {});
			for (const [cat, val] of Object.entries(values)) sum[cat] = (sum[cat] || 0) + (Number(val) || 0);
		}
	}

	return {
		periods,
		regionName: memberIds || stateCode ? region!.name : countryName(),
		summed: true,
		sourceCounts,
		districtCount,
		rawSource: ''
	};
}

export interface CarRegistration {
	period: string;
	category: string;
	value: number;
	source?: string;
}

/**
 * New registrations of a region, oldest first. Only rows of the region itself: the table holds
 * single regions (e.g. Stuttgart), so summing a country's rows would pass them off as the country.
 * Null without a region id (`region` is a UUID field) or when the request fails.
 */
export async function fetchCarRegistrations(
	regionId: string | undefined,
	fetchFn: typeof fetch
): Promise<CarRegistration[] | null> {
	// `region` is a UUID field: anything else would only end up as extra query parameters
	if (!regionId || !UUID.test(regionId)) return null;
	const res = await fetchFn(
		`${BASE}/items/mobility_cars_registrations?filter[region][_eq]=${encodeURIComponent(regionId)}&filter[country][_eq]=${country()}&sort=period&limit=-1`
	);
	if (!res.ok) return null;
	return ((await res.json()).data || []) as CarRegistration[];
}

/** Source names without year suffixes ("KBA FZ1 2025" → "KBA FZ1"), deduplicated */
export function compactSources(parts: string[]): string {
	return [...new Set(parts.map((s) => s.replace(/\s+\d{4}(-\d{2})?$/, '')))].join(', ');
}

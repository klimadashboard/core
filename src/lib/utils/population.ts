/**
 * Population of a region, from the Directus `population` table (one row per region and Stichtag).
 *
 * This is the single place to read population from. `regions.population` is deprecated and
 * will be dropped: never request that field, use these helpers instead.
 *
 * - `getPopulationSeries(ids)`  → full history per region (for per-capita time series)
 * - `getLatestPopulation(ids)`  → most recent value per region
 * - `withPopulation(regions)`   → regions with `population` / `populationYear` set from the table
 * - `populationInYear(series, year)` → value for one year
 *
 * Years: a row counts for the calendar year of its Stichtag (`period`). Destatis publishes
 * 31.12. (plus the latest quarter, e.g. 30.06.), Statistik Austria 1.1. ("Bevölkerung zu
 * Jahresbeginn"), so "2024" means 31.12.2024 in Germany and 1.1.2024 in Austria – the way
 * both offices label their figures. Several rows in one year → the latest Stichtag wins.
 *
 * All functions take SvelteKit's `fetch` (chart configs: pass the one from ChartFetchParams so
 * the HTTP response cache applies). Results are cached in memory for an hour.
 */
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';

type Fetch = typeof globalThis.fetch;

export interface PopulationPoint {
	year: number;
	/** Stichtag, ISO date */
	period: string;
	value: number;
}

interface Row {
	region: string;
	period: string;
	value: number | string | null;
}

const CACHE_TTL = 60 * 60 * 1000;
/** Ids per request – keeps the GET query string well below URL length limits */
const CHUNK = 120;
/** Above this many ids, load the latest value of every region at once */
const BULK_THRESHOLD = 600;
/** Window for "latest": the newest row of every region is younger than this */
const LATEST_WINDOW_YEARS = 3;

const seriesCache = new Map<string, { data: PopulationPoint[]; expires: number }>();
const latestCache = new Map<string, { data: PopulationPoint | null; expires: number }>();
let bulkLatest: { data: Promise<Map<string, PopulationPoint>>; expires: number } | null = null;

function toPoint(row: Row): PopulationPoint | null {
	const value = row.value == null ? NaN : Number(row.value);
	if (!row.period || !Number.isFinite(value)) return null;
	const period = String(row.period).slice(0, 10);
	return { year: Number(period.slice(0, 4)), period, value };
}

/** One point per year (latest Stichtag of the year), ascending */
function toSeries(points: PopulationPoint[]): PopulationPoint[] {
	const byYear = new Map<number, PopulationPoint>();
	for (const p of points) {
		const prev = byYear.get(p.year);
		if (!prev || p.period > prev.period) byYear.set(p.year, p);
	}
	return [...byYear.values()].sort((a, b) => a.year - b.year);
}

function unique(ids: (string | null | undefined)[]): string[] {
	return [...new Set(ids.filter((id): id is string => !!id))];
}

function chunks<T>(list: T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
	return out;
}

async function fetchRows(fetch: Fetch | undefined, filter: Record<string, unknown>): Promise<Row[]> {
	const directus = getDirectusInstance(fetch);
	return (await directus.request(
		readItems('population', {
			filter,
			fields: ['region', 'period', 'value'],
			sort: ['region', 'period'],
			limit: -1
		} as never)
	)) as Row[];
}

function groupRows(rows: Row[]): Map<string, PopulationPoint[]> {
	const grouped = new Map<string, PopulationPoint[]>();
	for (const row of rows) {
		const point = toPoint(row);
		if (!point || !row.region) continue;
		if (!grouped.has(row.region)) grouped.set(row.region, []);
		grouped.get(row.region)!.push(point);
	}
	return grouped;
}

/** Full population history per region (one point per year, ascending). Missing ids → [] */
export async function getPopulationSeries(
	regionIds: (string | null | undefined)[],
	fetch?: Fetch
): Promise<Map<string, PopulationPoint[]>> {
	const ids = unique(regionIds);
	const now = Date.now();
	const result = new Map<string, PopulationPoint[]>();
	const missing: string[] = [];
	for (const id of ids) {
		const hit = seriesCache.get(id);
		if (hit && hit.expires > now) result.set(id, hit.data);
		else missing.push(id);
	}

	const batches = await Promise.all(
		chunks(missing, CHUNK).map((batch) =>
			fetchRows(fetch, { region: { _in: batch } }).catch((err) => {
				console.error('[population] series fetch failed', err);
				return null;
			})
		)
	);
	batches.forEach((rows, i) => {
		const batch = chunks(missing, CHUNK)[i];
		const grouped = rows ? groupRows(rows) : new Map<string, PopulationPoint[]>();
		for (const id of batch) {
			const series = toSeries(grouped.get(id) ?? []);
			result.set(id, series);
			// Don't cache failures
			if (rows) seriesCache.set(id, { data: series, expires: now + CACHE_TTL });
		}
	});
	return result;
}

/** Population history of one region (one point per year, ascending) */
export async function getRegionPopulationSeries(
	regionId: string | null | undefined,
	fetch?: Fetch
): Promise<PopulationPoint[]> {
	if (!regionId) return [];
	return (await getPopulationSeries([regionId], fetch)).get(regionId) ?? [];
}

function latestCutoff(): string {
	return `${new Date().getFullYear() - LATEST_WINDOW_YEARS}-01-01`;
}

function latestOf(rows: Row[]): Map<string, PopulationPoint> {
	const latest = new Map<string, PopulationPoint>();
	for (const [region, points] of groupRows(rows)) {
		const series = toSeries(points);
		if (series.length) latest.set(region, series[series.length - 1]);
	}
	return latest;
}

/** Latest value of every region (one request, used for large id sets) */
function loadBulkLatest(fetch: Fetch | undefined): Promise<Map<string, PopulationPoint>> {
	const now = Date.now();
	if (bulkLatest && bulkLatest.expires > now) return bulkLatest.data;
	const data = fetchRows(fetch, { period: { _gte: latestCutoff() } }).then(latestOf);
	bulkLatest = { data, expires: now + CACHE_TTL };
	data.catch(() => (bulkLatest = null));
	return data;
}

/** Most recent population per region. Regions without data are missing from the map */
export async function getLatestPopulation(
	regionIds: (string | null | undefined)[],
	fetch?: Fetch
): Promise<Map<string, PopulationPoint>> {
	const ids = unique(regionIds);
	const now = Date.now();
	const result = new Map<string, PopulationPoint>();
	const missing: string[] = [];
	for (const id of ids) {
		const hit = latestCache.get(id);
		if (hit && hit.expires > now) {
			if (hit.data) result.set(id, hit.data);
		} else missing.push(id);
	}
	if (!missing.length) return result;

	try {
		if (missing.length > BULK_THRESHOLD) {
			const all = await loadBulkLatest(fetch);
			for (const id of missing) {
				const point = all.get(id) ?? null;
				if (point) result.set(id, point);
				latestCache.set(id, { data: point, expires: now + CACHE_TTL });
			}
			return result;
		}
		const cutoff = latestCutoff();
		const batches = chunks(missing, CHUNK);
		const rows = await Promise.all(
			batches.map((batch) => fetchRows(fetch, { region: { _in: batch }, period: { _gte: cutoff } }))
		);
		const latest = latestOf(rows.flat());
		for (const id of missing) {
			const point = latest.get(id) ?? null;
			if (point) result.set(id, point);
			latestCache.set(id, { data: point, expires: now + CACHE_TTL });
		}
	} catch (err) {
		console.error('[population] latest fetch failed', err);
	}
	return result;
}

/** Most recent population of one region, or null */
export async function getRegionPopulation(
	regionId: string | null | undefined,
	fetch?: Fetch
): Promise<PopulationPoint | null> {
	if (!regionId) return null;
	return (await getLatestPopulation([regionId], fetch)).get(regionId) ?? null;
}

export type WithPopulation<T> = T & { population: number | null; populationYear: number | null };

/**
 * Regions with `population` (latest value from the population table) and `populationYear`.
 * Drop-in replacement for requesting the deprecated `regions.population` field.
 */
export async function withPopulation<T extends { id: string }>(
	regions: T[],
	fetch?: Fetch
): Promise<WithPopulation<T>[]> {
	const latest = await getLatestPopulation(
		regions.map((r) => r?.id),
		fetch
	);
	return regions.map((r) => {
		const point = r ? latest.get(r.id) : undefined;
		return { ...r, population: point?.value ?? null, populationYear: point?.year ?? null };
	});
}

/** Single-region variant of withPopulation */
export async function withRegionPopulation<T extends { id: string }>(
	region: T,
	fetch?: Fetch
): Promise<WithPopulation<T>>;
export async function withRegionPopulation<T extends { id: string }>(
	region: T | null | undefined,
	fetch?: Fetch
): Promise<WithPopulation<T> | null>;
export async function withRegionPopulation<T extends { id: string }>(
	region: T | null | undefined,
	fetch?: Fetch
): Promise<WithPopulation<T> | null> {
	if (!region) return null;
	const [out] = await withPopulation([region], fetch);
	return out;
}

/**
 * Population in a given year. `nearest: true` falls back to the closest available year
 * (earlier years preferred), e.g. for years the statistics office hasn't published yet.
 */
export function populationInYear(
	series: PopulationPoint[] | null | undefined,
	year: number,
	{ nearest = false }: { nearest?: boolean } = {}
): number | null {
	if (!series?.length) return null;
	const exact = series.find((p) => p.year === year);
	if (exact) return exact.value;
	if (!nearest) return null;
	let best: PopulationPoint | null = null;
	for (const p of series) {
		const d = Math.abs(p.year - year);
		const bestD = best ? Math.abs(best.year - year) : Infinity;
		if (d < bestD || (d === bestD && p.year < year)) best = p;
	}
	return best?.value ?? null;
}

/** `{ [year]: value }` lookup, the shape older chart code expects */
export function populationByYear(series: PopulationPoint[] | null | undefined): Record<number, number> {
	const out: Record<number, number> = {};
	for (const p of series ?? []) out[p.year] = p.value;
	return out;
}

// GET /api/weather/stations/[id] — daily measurements of one weather station.
//
// Stations reach back to 1775 (Wien Hohe Warte: ~46k days since 1900), so the browser
// used to download every column of every row straight from Directus, once per chart.
// This endpoint fetches only the five measured values, packs them into columns (day
// offsets instead of date strings) and keeps the result in a small LRU cache, so a page
// with several weather charts costs one Directus query per station every few hours.
import { error } from '@sveltejs/kit';
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { DATA_START, DATA_TABLE } from '$lib/weather/config';
import type { StationSeries } from '$lib/weather/types';
import type { RequestHandler } from './$types';

const TTL = 6 * 60 * 60 * 1000;
const MAX_ENTRIES = 40;
const DAY = 86400000;

const cache = new Map<string, { body: string; expires: number }>();
const inflight = new Map<string, Promise<string>>();

const num = (v: unknown): number | null => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));

async function load(id: string, fetch: typeof globalThis.fetch): Promise<string> {
	const directus = getDirectusInstance(fetch);
	const rows = (await directus.request(
		readItems(DATA_TABLE, {
			fields: ['date', 'tlmin', 'tlmax', 'tl_mittel', 'sh'],
			filter: { _and: [{ station: { _eq: id } }, { date: { _gte: DATA_START } }] },
			sort: ['date'],
			limit: -1
		})
	)) as Array<Record<string, any>>;

	const start = rows.length ? String(rows[0].date).slice(0, 10) : DATA_START;
	const t0 = Date.parse(start);
	const offsets: number[] = [];
	const series: StationSeries = { station: id, start, offsets: null, tmin: [], tmax: [], tmean: [], snow: [] };
	for (const r of rows) {
		offsets.push(Math.round((Date.parse(String(r.date).slice(0, 10)) - t0) / DAY));
		series.tmin.push(num(r.tlmin));
		series.tmax.push(num(r.tlmax));
		series.tmean.push(num(r.tl_mittel));
		series.snow.push(num(r.sh));
	}
	// Without gaps the offsets are just 0, 1, 2, … – leave them out
	if (!offsets.every((o, i) => o === i)) series.offsets = offsets;
	return JSON.stringify(series);
}

export const GET: RequestHandler = async ({ params, fetch }) => {
	const id = params.id;
	if (!/^\d{1,6}$/.test(id)) error(400, 'Ungültige Stations-ID');

	let entry = cache.get(id);
	if (!entry || entry.expires < Date.now()) {
		let pending = inflight.get(id);
		if (!pending) {
			pending = load(id, fetch).finally(() => inflight.delete(id));
			inflight.set(id, pending);
		}
		try {
			entry = { body: await pending, expires: Date.now() + TTL };
		} catch (e) {
			if (!entry) error(502, 'Wetterdaten konnten nicht geladen werden');
		}
	}
	// Refresh LRU position, evict the oldest entry
	cache.delete(id);
	cache.set(id, entry!);
	if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);

	return new Response(entry!.body, {
		headers: {
			'content-type': 'application/json',
			'cache-control': 'public, max-age=3600, stale-while-revalidate=86400'
		}
	});
};

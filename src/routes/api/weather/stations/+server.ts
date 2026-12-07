// GET /api/weather/stations — all weather stations of this site (DWD or GeoSphere)
import { error } from '@sveltejs/kit';
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { IS_DE, STATION_TABLE } from '$lib/weather/config';
import type { Station } from '$lib/weather/types';
import type { RequestHandler } from './$types';

const TTL = 6 * 60 * 60 * 1000;
let cache: { body: string; expires: number } | null = null;
let inflight: Promise<string> | null = null;

async function load(fetch: typeof globalThis.fetch): Promise<string> {
	const directus = getDirectusInstance(fetch);
	const rows = (await directus.request(
		readItems(STATION_TABLE, {
			fields: ['id', 'name', 'latitude', 'longitude', 'height', 'state', 'snow_coverage', IS_DE ? 'date_start' : 'start'],
			sort: ['name'],
			limit: -1
		})
	)) as Array<Record<string, any>>;

	const stations: Station[] = rows
		.filter((r) => r.latitude != null && r.longitude != null)
		.map((r) => ({
			id: String(r.id),
			name: r.name,
			latitude: Number(r.latitude),
			longitude: Number(r.longitude),
			height: Number(r.height ?? 0),
			state: r.state ?? '',
			snowCoverage: Number(r.snow_coverage ?? 0),
			start: (IS_DE ? r.date_start : r.start) ?? null
		}));
	return JSON.stringify(stations);
}

export const GET: RequestHandler = async ({ fetch }) => {
	if (!cache || cache.expires < Date.now()) {
		inflight ??= load(fetch).finally(() => (inflight = null));
		try {
			cache = { body: await inflight, expires: Date.now() + TTL };
		} catch (e) {
			// Serve stale data rather than failing when Directus is briefly unavailable
			if (!cache) error(502, 'Wetterstationen konnten nicht geladen werden');
		}
	}
	return new Response(cache!.body, {
		headers: {
			'content-type': 'application/json',
			'cache-control': 'public, max-age=3600, stale-while-revalidate=86400'
		}
	});
};

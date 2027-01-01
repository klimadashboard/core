/**
 * Loads the region name overrides (`regions_translations.name_in` / `name_article`) from
 * Directus and hands them to regionPhrase.ts. Only the few regions no rule gets right have
 * them ("im Saarland", "in der Steiermark", "in the Nuremberg Metropolitan Region"), so this
 * is one small request, cached for 10 minutes. Errors (e.g. fields not created yet) leave
 * the overrides empty: the rules alone still apply.
 */
import { setRegionNameOverrides, type RegionNameOverrides } from '$lib/utils/regionPhrase';

const URL =
	'https://base.klimadashboard.org/items/regions_translations' +
	'?filter[_or][0][name_in][_nnull]=true&filter[_or][1][name_article][_nnull]=true' +
	'&fields=languages_code,name,name_in,name_article,regions_id.name&limit=-1';
const TTL = 10 * 60 * 1000;

let cached: { data: Promise<RegionNameOverrides>; expires: number } | null = null;

async function fetchOverrides(fetch: typeof globalThis.fetch): Promise<RegionNameOverrides> {
	const res = await fetch(URL);
	if (!res.ok) throw new Error(`regions_translations ${res.status}`);
	const json = await res.json();
	const out: RegionNameOverrides = {};
	for (const row of json?.data ?? []) {
		const lang = row?.languages_code;
		if (!lang) continue;
		const override = { in: row.name_in ?? null, article: row.name_article ?? null };
		// Both the region's own name ("Nederland") and its translated one ("Niederlande")
		for (const name of [row?.regions_id?.name, row?.name]) {
			if (name) (out[lang] ??= {})[name] = override;
		}
	}
	return out;
}

export async function loadRegionNameOverrides(
	fetch: typeof globalThis.fetch
): Promise<RegionNameOverrides> {
	if (!cached || Date.now() > cached.expires) {
		const data = fetchOverrides(fetch).catch((err) => {
			console.warn('[regionPhrase] overrides not loaded:', (err as Error)?.message || err);
			cached = { data: Promise.resolve({}), expires: Date.now() + 60 * 1000 };
			return {} as RegionNameOverrides;
		});
		cached = { data, expires: Date.now() + TTL };
	}
	const overrides = await cached.data;
	setRegionNameOverrides(overrides);
	return overrides;
}

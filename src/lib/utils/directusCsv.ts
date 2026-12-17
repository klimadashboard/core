// CSV files kept in Directus (long tables: region, period, category, value, …)
import Papa from 'papaparse';

const DIRECTUS = 'https://base.klimadashboard.org';

/**
 * Rows of a Directus CSV file, values typed (numbers as numbers). The asset URL carries the file's
 * `modified_on`, so a file replaced in Directus is not served from the 30-day asset cache.
 */
export async function loadDirectusCsv<T>(fetch: typeof globalThis.fetch, fileId: string): Promise<T[]> {
	const meta = await fetch(`${DIRECTUS}/files/${fileId}?fields=modified_on`)
		.then((r) => (r.ok ? r.json() : null))
		.catch(() => null);
	const version = meta?.data?.modified_on ?? '';
	const res = await fetch(`${DIRECTUS}/assets/${fileId}${version ? `?v=${encodeURIComponent(version)}` : ''}`);
	if (!res.ok) throw new Error(`CSV ${res.status}`);
	return Papa.parse<T>((await res.text()).replace(/^﻿/, ''), {
		header: true,
		dynamicTyping: true,
		skipEmptyLines: true
	}).data;
}

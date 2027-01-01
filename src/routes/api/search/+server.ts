import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { search, type SearchHit, type SearchDoc } from '$lib/search/engine';
import { getSearchIndex } from '$lib/server/search/searchIndex';

const GROUP_LIMITS: Record<string, number> = {
	region: 6,
	topic: 8,
	company: 4,
	policy: 4
};

const groupOf = (type: SearchHit['type']) =>
	type === 'page' || type === 'chart' ? 'topic' : type;

export const GET: RequestHandler = async ({ url }) => {
	const q = (url.searchParams.get('q') ?? '').slice(0, 80);
	const lang = /^[a-z]{2}$/.test(url.searchParams.get('lang') ?? '') ? url.searchParams.get('lang')! : 'de';

	let entry;
	try {
		// The index is long-lived and shared across requests, so it uses the global fetch
		// rather than this request's fetch.
		entry = await getSearchIndex(fetch, lang);
	} catch (err) {
		console.error('[search] index unavailable:', (err as Error).message);
		return json({ error: 'unavailable' }, { status: 503 });
	}

	const headers = { 'cache-control': 'public, max-age=300' };

	if (!q.trim()) {
		return json({ q, groups: [], suggestions: entry.suggestions.map(strip) }, { headers });
	}

	const hits = search(entry.index, q, 200);
	const groups = new Map<string, { key: string; items: SearchHit[]; best: number }>();
	for (const hit of hits) {
		const key = groupOf(hit.type);
		const g = groups.get(key) ?? { key, items: [], best: hit.score };
		if (g.items.length < (GROUP_LIMITS[key] ?? 4)) g.items.push(hit);
		groups.set(key, g);
	}

	return json(
		{
			q,
			// Groups ordered by their best hit, so "Wien" leads with places, "PV" with topics.
			groups: [...groups.values()]
				.sort((a, b) => b.best - a.best)
				.map((g) => ({ key: g.key, total: hits.filter((h) => groupOf(h.type) === g.key).length, items: g.items.map(strip) }))
		},
		{ headers }
	);
};

function strip(doc: SearchDoc | SearchHit) {
	const { keywords, boost, ...rest } = doc as SearchHit;
	return { ...rest, score: 'score' in doc ? Math.round(doc.score) : undefined };
}

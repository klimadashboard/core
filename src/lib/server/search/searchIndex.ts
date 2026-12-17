// Builds and caches the in-memory search index from Directus (public data only).
// No third-party services: queries never leave our own server.
import { PUBLIC_VERSION } from '$env/static/public';
import { buildIndex, type IndexedDoc, type SearchDoc } from '$lib/search/engine';

const BASE = 'https://base.klimadashboard.org';
const FRESH_MS = 60 * 60 * 1000; // rebuild after 1h, serve stale meanwhile

type Fetch = typeof fetch;

interface CacheEntry {
	index: IndexedDoc[];
	suggestions: SearchDoc[];
	builtAt: number;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<CacheEntry>>();

async function getJson(fetchFn: Fetch, path: string): Promise<any[]> {
	const res = await fetchFn(`${BASE}/items/${path}`);
	if (!res.ok) throw new Error(`Directus ${res.status} for ${path.split('?')[0]}`);
	const body = await res.json();
	return body.data ?? [];
}

const ENTITIES: Record<string, string> = {
	auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß',
	amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', shy: '',
	ndash: '–', mdash: '—', bdquo: '„', ldquo: '“', rdquo: '”', hellip: '…', euro: '€'
};

const stripHtml = (s: string | null | undefined) =>
	(s ?? '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
		.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
		.replace(/&([a-zA-Z]+);/g, (m, name) => ENTITIES[name] ?? ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** "AT: Produktionsbasierte Emissionen" → "Produktionsbasierte Emissionen"; drops Handlebars. */
export function cleanChartTitle(title: string | null | undefined): string {
	return (title ?? '')
		.replace(/\{\{#if[^}]*\}\}.*?\{\{\/if\}\}/g, '')
		.replace(/\{\{[^}]*\}\}/g, '')
		.replace(/^(AT|DE|EU):\s*/i, '')
		.replace(/\s+/g, ' ')
		.trim();
}

const localePrefix = (lang: string) => (lang === 'de' ? '' : `/${lang}`);
const pickTranslation = (translations: any[] | undefined, lang: string) =>
	translations?.find((t) => t.languages_code === lang) ??
	translations?.find((t) => t.languages_code === 'de') ??
	translations?.[0];

function* chartsInBlocks(blocks: any[] | undefined): Generator<string> {
	for (const block of blocks ?? []) {
		const item = block?.item;
		if (!item || typeof item !== 'object') continue;
		for (const c of item.charts ?? []) if (c?.chart) yield c.chart;
		yield* chartsInBlocks(item.blocks);
	}
}

async function loadRegions(fetchFn: Fetch, lang: string): Promise<SearchDoc[]> {
	const countryFilter =
		PUBLIC_VERSION === 'org' ? '' : `&filter[country][_eq]=${PUBLIC_VERSION.toUpperCase()}`;
	const regions = await getJson(
		fetchFn,
		`regions?limit=-1${countryFilter}&fields=id,name,slug,layer,layer_label,country,population,postcodes,parents,visible`
	);
	const byId = new Map(regions.map((r) => [r.id, r]));
	// Same name as district and town (Mödling, Mödling): the town is what people usually mean.
	const layerRank: Record<string, number> = { country: 6, state: 5, district: 0, municipality: 5 };

	return regions
		.filter((r) => r.visible && r.name)
		.map((r) => {
			const parents = (r.parents ?? [])
				.map((p: any) => byId.get(p.id))
				.filter(Boolean) as any[];
			const district = parents.find((p) => p.layer === 'district');
			const state = parents.find((p) => p.layer === 'state');
			const pop = Number(r.population) || 0;
			return {
				id: r.id,
				type: 'region',
				title: r.name.trim(),
				subtitle: [...new Set([district?.name?.trim(), state?.name?.trim()])]
					.filter((n) => n && n !== r.name.trim())
					.join(' · '),
				url: `${localePrefix(lang)}/regions/${r.slug || r.id}`,
				keywords: [...(r.postcodes ?? []), r.slug?.replace(/-/g, ' ')].filter(Boolean),
				boost: (pop > 0 ? Math.log10(pop) * 4 - 6 : 0) + (layerRank[r.layer] ?? 0),
				meta: {
					layer: r.layer,
					layerLabel: r.layer_label,
					population: pop || null,
					country: r.country,
					postcode: r.postcodes?.length === 1 ? r.postcodes[0] : null
				}
			} satisfies SearchDoc;
		});
}

const SIBLING: Record<string, string> = { at: 'de', de: 'at' };

/**
 * Big cities and states of the sibling site (Wien on .de, München on .at),
 * linked to the other Klimadashboard and ranked below local places.
 */
async function loadSiblingRegions(fetchFn: Fetch, lang: string): Promise<SearchDoc[]> {
	const sibling = SIBLING[PUBLIC_VERSION];
	if (!sibling) return [];
	const regions = await getJson(
		fetchFn,
		`regions?limit=-1&filter[country][_eq]=${sibling.toUpperCase()}&filter[visible][_eq]=true` +
			`&filter[_or][0][layer][_eq]=state&filter[_or][1][population][_gte]=100000&filter[_or][1][layer][_eq]=municipality` +
			`&fields=id,name,slug,layer,layer_label,country,population,parents`
	);
	const states = new Map(regions.filter((r) => r.layer === 'state').map((r) => [r.id, r.name]));
	return regions
		.filter((r) => r.name && r.slug)
		.map((r) => {
			const state = (r.parents ?? []).map((p: any) => states.get(p.id)).find(Boolean);
			const pop = Number(r.population) || 0;
			return {
				id: r.id,
				type: 'region' as const,
				title: r.name,
				subtitle: state && state !== r.name ? state : undefined,
				url: `https://klimadashboard.${sibling}${localePrefix(lang)}/regions/${r.slug}`,
				boost: (pop > 0 ? Math.log10(pop) * 4 - 6 : 0) - 14,
				meta: {
					layer: r.layer,
					layerLabel: r.layer_label,
					population: pop || null,
					country: r.country,
					external: `klimadashboard.${sibling}`
				}
			};
		});
}

async function loadPagesAndCharts(fetchFn: Fetch, lang: string): Promise<SearchDoc[]> {
	const [pages, charts] = await Promise.all([
		getJson(
			fetchFn,
			`pages?limit=-1&filter[status][_eq]=published&filter[site][_eq]=${PUBLIC_VERSION}` +
				`&fields=id,site,translations.languages_code,translations.title,translations.slug,translations.heading,translations.tags,translations.description` +
				`,blocks.collection,blocks.item:block_chart.charts.chart,blocks.item:block_grid.blocks.item:block_chart.charts.chart`
		),
		getJson(
			fetchFn,
			`charts?limit=-1&filter[status][_eq]=published` +
				`&fields=id,site,translations.languages_code,translations.title,translations.text,translations.tags`
		)
	]);

	const docs: SearchDoc[] = [];
	const chartPage = new Map<string, { title: string; url: string }>();

	for (const page of pages) {
		const tr = pickTranslation(page.translations, lang);
		if (!tr?.slug || !tr.title) continue;
		if (tr.slug.startsWith('staging')) continue;
		const url = tr.slug === 'home' ? localePrefix(lang) || '/' : `${localePrefix(lang)}/${tr.slug}`;
		for (const chartId of chartsInBlocks(page.blocks)) {
			if (!chartPage.has(chartId)) chartPage.set(chartId, { title: tr.title, url });
		}
		if (tr.slug === 'home') continue;
		const parentSlug = tr.slug.includes('/') ? tr.slug.split('/')[0] : null;
		const parentTitle = parentSlug
			? pickTranslation(
					pages.find((p) => pickTranslation(p.translations, lang)?.slug === parentSlug)?.translations,
					lang
				)?.title
			: null;
		const description = stripHtml(tr.description);
		docs.push({
			id: page.id,
			type: 'page',
			title: tr.title,
			subtitle: parentTitle ?? undefined,
			url,
			keywords: [stripHtml(tr.heading), ...(Array.isArray(tr.tags) ? tr.tags : [])].filter(Boolean),
			text: description,
			boost: parentSlug ? 10 : 14,
			meta: { description: description.slice(0, 140) || null, depth: parentSlug ? 2 : 1 }
		});
	}

	for (const chart of charts) {
		const placed = chartPage.get(chart.id);
		// Only charts a reader can actually reach on this site.
		if (!placed && chart.site !== PUBLIC_VERSION) continue;
		const tr = pickTranslation(chart.translations, lang);
		const title = cleanChartTitle(tr?.title);
		if (!title) continue;
		const text = stripHtml(tr?.text);
		docs.push({
			id: chart.id,
			type: 'chart',
			title,
			subtitle: placed?.title,
			url: placed ? `${placed.url}#chart-${chart.id}` : `${localePrefix(lang)}/charts/${chart.id}`,
			keywords: Array.isArray(tr?.tags) ? tr.tags : [],
			text,
			boost: 8,
			meta: { description: text.slice(0, 140) || null }
		});
	}

	// The same chart title can be placed on two pages – keep one.
	const seen = new Set<string>();
	return docs.filter((d) => {
		const key = `${d.type}:${d.title.toLowerCase()}:${d.subtitle ?? ''}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

async function loadCompanies(fetchFn: Fetch, lang: string): Promise<SearchDoc[]> {
	const companies = await getJson(
		fetchFn,
		`companies?limit=-1&filter[status][_eq]=published&fields=id,name,logo,climate_neutrality_goal,member_sbt`
	);
	return companies
		.filter((c) => c.name)
		.map((c) => ({
			id: c.id,
			type: 'company',
			title: c.name,
			url: `${localePrefix(lang)}/companies/${c.id}`,
			// "Verbund AG" → also findable as "Verbund"; legal forms are noise.
			keywords: [c.name.replace(/\b(AG|SE|GmbH|plc|Holding)\b/g, ''), 'unternehmen'],
			boost: 10,
			meta: {
				logo: c.logo ? `${BASE}/assets/${c.logo}?width=80&height=80&fit=contain` : null,
				goal: /^\d{4}$/.test(String(c.climate_neutrality_goal)) ? c.climate_neutrality_goal : null,
				sbt: !!c.member_sbt
			}
		}));
}

async function loadPolicies(fetchFn: Fetch, lang: string): Promise<SearchDoc[]> {
	const policies = await getJson(
		fetchFn,
		`policies?limit=-1&filter[status][_neq]=hidden&fields=id,status,translations.languages_code,translations.title`
	);
	return policies
		.map((p) => ({ p, tr: pickTranslation(p.translations, lang) }))
		.filter(({ tr }) => tr?.title)
		.map(({ p, tr }) => ({
			id: p.id,
			type: 'policy' as const,
			title: tr.title,
			url: `${localePrefix(lang)}/policies/${p.id}`,
			keywords: ['massnahmen'],
			boost: 6,
			meta: { status: p.status }
		}));
}

async function build(fetchFn: Fetch, lang: string): Promise<CacheEntry> {
	const isAT = PUBLIC_VERSION === 'at';
	const results = await Promise.allSettled([
		loadRegions(fetchFn, lang),
		loadSiblingRegions(fetchFn, lang),
		loadPagesAndCharts(fetchFn, lang),
		isAT ? loadCompanies(fetchFn, lang) : Promise.resolve([]),
		isAT ? loadPolicies(fetchFn, lang) : Promise.resolve([])
	]);
	const docs: SearchDoc[] = [];
	for (const r of results) {
		if (r.status === 'fulfilled') docs.push(...r.value);
		else console.error('[search] source failed:', r.reason?.message ?? r.reason);
	}
	if (!docs.length) throw new Error('search index empty');

	// Shown before the user types: top-level topics and the biggest places.
	const suggestions = [
		...docs.filter((d) => d.type === 'page' && d.meta?.depth === 1).slice(0, 6),
		...docs
			.filter((d) => d.type === 'region' && d.meta?.layer === 'municipality' && !d.meta?.external)
			.sort((a, b) => Number(b.meta?.population ?? 0) - Number(a.meta?.population ?? 0))
			.slice(0, 4)
	];

	return { index: buildIndex(docs), suggestions, builtAt: Date.now() };
}

export async function getSearchIndex(fetchFn: Fetch, lang: string): Promise<CacheEntry> {
	const key = `${PUBLIC_VERSION}:${lang}`;
	const cached = cache.get(key);
	const refresh = () => {
		if (!inflight.has(key)) {
			const p = build(fetchFn, lang)
				.then((entry) => {
					cache.set(key, entry);
					return entry;
				})
				.finally(() => inflight.delete(key));
			inflight.set(key, p);
		}
		return inflight.get(key)!;
	};

	if (cached) {
		if (Date.now() - cached.builtAt > FRESH_MS) refresh().catch(() => {});
		return cached;
	}
	return refresh();
}

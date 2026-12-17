// Pure, dependency-free search engine used by /api/search.
// Kept free of SvelteKit imports so it can be unit-tested with plain node.

export type SearchType = 'region' | 'page' | 'chart' | 'company' | 'policy' | 'university';

export interface SearchDoc {
	id: string;
	type: SearchType;
	title: string;
	subtitle?: string;
	url: string;
	/** Extra searchable terms (postcodes, tags, synonyms, parent names …). */
	keywords?: string[];
	/** Body text (descriptions) – matched with low weight, never fuzzy. */
	text?: string;
	/** Additive ranking boost (type weight, population …). */
	boost?: number;
	/** Display-only data passed through to the client. */
	meta?: Record<string, unknown>;
}

interface IndexedDoc extends SearchDoc {
	normTitle: string;
	titleTokens: string[];
	keywordNorms: string[];
	keywordTokens: string[];
	textTokens: string[];
}

export interface SearchHit extends SearchDoc {
	score: number;
	match: 'exact' | 'prefix' | 'word' | 'contains' | 'keyword' | 'fuzzy';
}

/**
 * Canonical form for matching: lowercase, umlauts folded (ä → a, and the
 * transliteration "ae" → a as well, so "Mödling", "Moedling" and "Modling"
 * all meet), ß → ss, punctuation → space.
 */
export function normalize(input: string | null | undefined): string {
	if (!input) return '';
	return input
		.toLowerCase()
		.replace(/ß/g, 'ss')
		.replace(/ae/g, 'a')
		.replace(/oe/g, 'o')
		.replace(/ue/g, 'u')
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080))
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
}

const tokenize = (s: string) => (s ? s.split(' ').filter(Boolean) : []);

/** Optimal-string-alignment distance with early exit once `max` is exceeded. */
export function editDistance(a: string, b: string, max: number): number {
	if (Math.abs(a.length - b.length) > max) return max + 1;
	const prevPrev: number[] = new Array(b.length + 1);
	let prev: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const cur: number[] = [i];
		let rowMin = i;
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
				v = Math.min(v, prevPrev[j - 2] + 1);
			}
			cur[j] = v;
			if (v < rowMin) rowMin = v;
		}
		if (rowMin > max) return max + 1;
		for (let j = 0; j <= b.length; j++) prevPrev[j] = prev[j];
		prev = cur;
	}
	return prev[b.length];
}

// Short words get no typo budget: "graz" must not turn into "graf…".
const allowedTypos = (len: number) => (len >= 8 ? 2 : len >= 5 ? 1 : 0);

/**
 * Typo distance between a query token and a document token. Also compares
 * against the document token's prefix, so a half-typed, misspelled word
 * ("stutga") still finds "stuttgart".
 */
function fuzzyTokenDistance(q: string, t: string): number {
	const max = allowedTypos(q.length);
	// First letter must match: typos rarely start a word, and it skips ~95 % of comparisons.
	if (!max || q[0] !== t[0] || /^\d+$/.test(q)) return Infinity;
	let best = editDistance(q, t, max);
	if (t.length > q.length) {
		for (const len of [q.length, q.length + 1]) {
			if (len <= t.length) best = Math.min(best, editDistance(q, t.slice(0, len), max));
		}
	}
	return best <= max ? best : Infinity;
}

/**
 * Topic synonym groups. At index time every document whose title or
 * keywords contain a term of a group gets the whole group as keywords, so
 * "Photovoltaik" finds "PV-Ausbau" and "Auto" finds "PKW-Dichte".
 */
export const SYNONYM_GROUPS: string[][] = [
	['pv', 'photovoltaik', 'solar', 'solarstrom', 'solarenergie', 'sonnenstrom', 'solarpotential', 'photovoltaics'],
	['wind', 'windkraft', 'windenergie', 'windrad', 'windrader', 'windkraftanlagen', 'wind power'],
	['warmepumpe', 'warmepumpen', 'heizung', 'heizungen', 'heizen', 'heizungswende', 'gasheizungen', 'olheizungen', 'heating', 'heat pump'],
	['auto', 'autos', 'pkw', 'e auto', 'elektroauto', 'elektromobilitat', 'neuzulassungen', 'fahrzeuge', 'car', 'cars', 'ev'],
	['emissionen', 'treibhausgase', 'treibhausgasemissionen', 'thg', 'co2', 'ghg', 'emissions', 'klimagase'],
	['klimaneutral', 'klimaneutralitat', 'netto null', 'net zero', 'klimaziel', 'klimaziele'],
	['erneuerbare', 'erneuerbare energien', 'erneuerbaren', 'okostrom', 'ee', 'renewables', 'renewable'],
	['strom', 'elektrizitat', 'stromproduktion', 'stromverbrauch', 'electricity'],
	['temperatur', 'hitze', 'hitzetage', 'erwarmung', 'erderwarmung', 'temperature', 'heat'],
	['opnv', 'opnv angebot', 'offentlicher verkehr', 'nahverkehr', 'ov', 'offis', 'bus', 'bahn', 'public transport'],
	['fahrrad', 'radverkehr', 'rad', 'bike', 'cycling'],
	['budget', 'co2 budget', 'thg budget', 'treibhausgasbudget', 'carbon budget'],
	['gas', 'erdgas', 'lng', 'gasverbrauch', 'gasimporte', 'natural gas'],
	['kohle', 'coal'],
	['ol', 'erdol', 'rohol', 'oil'],
	['fossile', 'fossil', 'fossile energien'],
	['schnee', 'snow', 'weisse weihnachten'],
	['gletscher', 'glacier', 'glaciers'],
	['batteriespeicher', 'speicher', 'stromspeicher', 'battery', 'batteries'],
	['flachenverbrauch', 'flacheninanspruchnahme', 'bodenversiegelung', 'versiegelung', 'zersiedelung', 'land use'],
	['unternehmen', 'firmen', 'konzerne', 'companies', 'company'],
	['hochschulen', 'universitaten', 'uni', 'unis', 'fachhochschule', 'universities', 'university'],
	['co2 preis', 'co2 bepreisung', 'ets', 'emissionshandel', 'carbon price', 'co2 price'],
	['gesundheit', 'sterbefalle', 'hitzetote', 'health'],
	['mobilitat', 'verkehr', 'transport', 'mobility'],
	['massnahmen', 'klimapolitik', 'politik', 'policies', 'policy'],
	['energie', 'energy']
].map((group) => group.map(normalize));

function expandSynonyms(normTexts: string[]): string[] {
	const tokens = new Set(normTexts.flatMap(tokenize));
	const joined = ' ' + normTexts.join(' ') + ' ';
	const out = new Set<string>();
	for (const group of SYNONYM_GROUPS) {
		const hit = group.some((term) =>
			term.includes(' ') ? joined.includes(' ' + term + ' ') : tokens.has(term)
		);
		if (hit) group.forEach((t) => out.add(t));
	}
	return [...out];
}

export function buildIndex(docs: SearchDoc[]): IndexedDoc[] {
	return docs.map((doc) => {
		const normTitle = normalize(doc.title);
		const baseKeywords = (doc.keywords ?? []).map(normalize).filter(Boolean);
		// Place names are proper nouns: never expand them ("Windhagen" is not about wind).
		const synonyms = doc.type === 'region' ? [] : expandSynonyms([normTitle, ...baseKeywords]);
		const keywordNorms = [...new Set([...baseKeywords, ...synonyms])];
		return {
			...doc,
			normTitle,
			titleTokens: tokenize(normTitle),
			keywordNorms,
			keywordTokens: [...new Set(keywordNorms.flatMap(tokenize))],
			textTokens: [...new Set(tokenize(normalize(doc.text)))].filter((t) => t.length >= 4)
		};
	});
}

function scoreDoc(doc: IndexedDoc, q: string, qTokens: string[], fuzzy: boolean): SearchHit | null {
	let score = 0;
	let match: SearchHit['match'] = 'fuzzy';
	const set = (s: number, m: SearchHit['match']) => {
		if (s > score) {
			score = s;
			match = m;
		}
	};

	const title = doc.normTitle;
	if (title === q) set(100, 'exact');
	else if (title.startsWith(q)) set(86 - Math.min(10, (title.length - q.length) / 3), 'prefix');

	// Every query token is the start of a title word ("neu wien" → "Wiener Neustadt").
	if (qTokens.every((qt) => doc.titleTokens.some((t) => t.startsWith(qt)))) {
		set(qTokens.length > 1 ? 74 : 70, 'word');
	}
	if (score < 50 && q.length >= 3 && title.includes(q)) set(48, 'contains');

	// Keywords: postcodes, tags, synonyms, parent region names.
	if (doc.keywordNorms.includes(q)) set(66, 'keyword');
	else if (
		q.length >= 2 &&
		qTokens.every((qt) => doc.keywordTokens.some((t) => t.startsWith(qt)) || doc.titleTokens.some((t) => t.startsWith(qt)))
	) {
		set(54, 'keyword');
	}

	// Full text: every (meaningful) query word appears in the description.
	if (score < 40 && doc.textTokens.length && qTokens.every((qt) => qt.length >= 4 && doc.textTokens.some((t) => t.startsWith(qt)))) {
		set(40, 'contains');
	}

	// Typo tolerance: each query token must be close to some title or keyword token.
	if (fuzzy && score < 54) {
		let total = 0;
		let ok = true;
		for (const qt of qTokens) {
			let best = Infinity;
			for (const t of doc.titleTokens) best = Math.min(best, fuzzyTokenDistance(qt, t));
			let kwBest = Infinity;
			if (best > 0) for (const t of doc.keywordTokens) kwBest = Math.min(kwBest, fuzzyTokenDistance(qt, t));
			const d = Math.min(best, kwBest + 1);
			if (!isFinite(d)) {
				ok = false;
				break;
			}
			total += d;
		}
		if (ok && 44 - total * 8 >= 25) set(44 - total * 8, 'fuzzy');
	}

	if (score <= 0) return null;
	const { normTitle, titleTokens, keywordNorms, keywordTokens, textTokens, text, ...rest } = doc;
	return { ...rest, score: score + (doc.boost ?? 0), match };
}

export function search(index: IndexedDoc[], query: string, limit = 50): SearchHit[] {
	const q = normalize(query);
	if (!q) return [];
	const qTokens = tokenize(q);
	const hits: SearchHit[] = [];
	const missed: IndexedDoc[] = [];
	for (const doc of index) {
		const hit = scoreDoc(doc, q, qTokens, false);
		if (hit) hits.push(hit);
		else missed.push(doc);
	}
	// Typo matches are a fallback (and the expensive part): only look for them
	// when there is no solid real match, and only among the docs that missed.
	const solid = hits.some((h) => h.match !== 'contains');
	if (!solid && hits.length < 3) {
		for (const doc of missed) {
			const hit = scoreDoc(doc, q, qTokens, true);
			if (hit) hits.push(hit);
		}
	}
	const result = hits;
	result.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'de'));
	return result.slice(0, limit);
}

export type { IndexedDoc };

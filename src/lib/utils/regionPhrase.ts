/**
 * Region names in running text, with the article German needs:
 * "in der Metropolregion Nürnberg", "im Landkreis Fürth", "im Rhein-Sieg-Kreis",
 * "im Märkischen Kreis" – but "in Bayern", "in München".
 *
 * Two sources, the first that knows wins:
 * 1. Overrides from Directus (`regions_translations.name_in` / `name_article`, per language),
 *    for names no rule gets right: "im Saarland", "in der Steiermark", "in den Niederlanden",
 *    "in the Nuremberg Metropolitan Region". Loaded once by the root layout
 *    (see regionPhrase.server.ts) and set here with setRegionNameOverrides().
 * 2. Rules on the region's name and layer label (Landkreis, Kreis, Bezirk, Metropolregion …).
 *
 * The input is the name as shown, optionally with the layer label in brackets – the form
 * the charts already build for `{{regionName}}` ("Fürth (Landkreis)", "Salzburg (Bundesland)").
 *
 * Chart texts in Directus keep writing "in {{regionName}}": resolveRegionPhrases() turns
 * "in/für/von {{regionName}}" into the right phrase before the placeholders are filled,
 * so no CMS text has to change and older deployments keep working with the same texts.
 */

export interface RegionNameOverride {
	/** Complete "in" phrase: "in der Metropolregion Nürnberg", "im Saarland" */
	in?: string | null;
	/** Name with article, nominative: "die Metropolregion Nürnberg", "das Saarland" */
	article?: string | null;
}

/** language code → region name (as in `regions.name`) → override */
export type RegionNameOverrides = Record<string, Record<string, RegionNameOverride>>;

export interface RegionPhrases {
	/** "in der Metropolregion Nürnberg" */
	inRegion: string;
	/** "In der Metropolregion Nürnberg" (sentence start) */
	InRegion: string;
	/** "für die Metropolregion Nürnberg" */
	forRegion: string;
	/** "von der Metropolregion Nürnberg", "vom Landkreis Fürth" */
	fromRegion: string;
	/** "die Metropolregion Nürnberg", "der Landkreis Fürth", "Bayern" (nominative) */
	theRegion: string;
	/** "Die Metropolregion Nürnberg" (sentence start) */
	TheRegion: string;
}

type Gender = 'm' | 'f' | 'n' | 'pl';

let overrides: RegionNameOverrides = {};

export function setRegionNameOverrides(value: RegionNameOverrides | null | undefined): void {
	if (value && typeof value === 'object') overrides = value;
}

export function getRegionNameOverrides(): RegionNameOverrides {
	return overrides;
}

/** "Fürth (Landkreis)" → { name: "Fürth", label: "Landkreis" } */
export function splitDisplayName(displayName: string): { name: string; label: string | null } {
	const m = displayName.trim().match(/^(.*\S)\s+\(([^()]+)\)$/);
	return m ? { name: m[1], label: m[2] } : { name: displayName.trim(), label: null };
}

const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Labels whose regions are named with the label in front: "im Landkreis Fürth" */
const LABEL_PREFIXED: Record<string, Gender> = {
	Landkreis: 'm',
	Kreis: 'm',
	Bezirk: 'm'
};

/** Names that bring their own article, by their first word */
const PREFIX_GENDER: Array<[RegExp, Gender]> = [
	[/^(Metropolregion|Region|Städteregion)\s/, 'f'],
	[/^(Regionalverband|Landschaftsverband|Zweckverband)\s/, 'm']
];

/**
 * Grammar for a German region name: gender (null: no article) and the noun phrase
 * in nominative and dative (they differ only for "Märkischer Kreis" → "Märkischen Kreis").
 */
function germanGrammar(
	name: string,
	label: string | null,
	layer: string | null | undefined
): { gender: Gender | null; nom: string; dat: string; acc: string } | null {
	for (const [re, gender] of PREFIX_GENDER) {
		if (re.test(name)) return { gender, nom: name, dat: name, acc: name };
	}
	if (layer === 'metropolitan_region' || label === 'Metropolregion') {
		return { gender: 'f', nom: name, dat: name, acc: name };
	}
	// "Märkischer Kreis", "Rheinisch-Bergischer Kreis": adjective + Kreis
	const adj = name.match(/^(.*\S)er (Kreis)$/);
	if (adj) {
		return {
			gender: 'm',
			nom: `${adj[1]}e Kreis`,
			dat: `${adj[1]}en Kreis`,
			acc: `${adj[1]}en Kreis`
		};
	}
	// "Rhein-Sieg-Kreis", "Eifelkreis Bitburg-Prüm", "Rhein-Kreis Neuss"
	if (/kreis(\s|$)/i.test(name)) return { gender: 'm', nom: name, dat: name, acc: name };
	// "Graz(Stadt)", "Stadt Linz", "Villach Stadt": Austrian cities as Bezirke
	if (/Stadt/.test(name)) return null;
	if (label && LABEL_PREFIXED[label]) {
		const phrase = `${label} ${name}`;
		return { gender: LABEL_PREFIXED[label], nom: phrase, dat: phrase, acc: phrase };
	}
	return null;
}

const ARTICLES: Record<Gender, { nom: string; acc: string; in: string; from: string }> = {
	m: { nom: 'der', acc: 'den', in: 'im', from: 'vom' },
	f: { nom: 'die', acc: 'die', in: 'in der', from: 'von der' },
	n: { nom: 'das', acc: 'das', in: 'im', from: 'vom' },
	pl: { nom: 'die', acc: 'die', in: 'in den', from: 'von den' }
};

/** "in der X" → "von der X", "im X" → "vom X", "in X" → "von X" */
function fromInPhrase(inPhrase: string): string {
	return inPhrase
		.replace(/^im\s/, 'vom ')
		.replace(/^in\s/, 'von ');
}

/** "der X" → "den X"; other articles are the same in the accusative */
function accusativeFromArticle(article: string): string {
	return article.replace(/^der\s/, 'den ');
}

export interface RegionPhraseInput {
	/** Display name, optionally with "(Layer label)" */
	name: string;
	/** Directus `layer`, if known (helps for regions whose label is not in the name) */
	layer?: string | null;
	/** Directus `layer_label`, if not already in brackets in `name` */
	layer_label?: string | null;
}

/**
 * All phrases for one region in one language.
 * Accepts a display name ("Fürth (Landkreis)") or a region record ({ name, layer, layer_label }).
 */
export function regionPhrases(
	region: string | RegionPhraseInput | null | undefined,
	lang: string = 'de'
): RegionPhrases {
	const input: RegionPhraseInput =
		typeof region === 'string' ? { name: region } : (region ?? { name: '' });
	const displayName = (input.name ?? '').trim();
	const split = splitDisplayName(displayName);
	const name = split.name;
	const label = split.label ?? input.layer_label ?? null;
	const l = lang === 'en' ? 'en' : 'de';

	const override = overrides[l]?.[name] ?? overrides[l]?.[displayName];
	const build = (inP: string, theP: string, forP: string, fromP: string): RegionPhrases => ({
		inRegion: inP,
		InRegion: capitalize(inP),
		forRegion: forP,
		fromRegion: fromP,
		theRegion: theP,
		TheRegion: capitalize(theP)
	});

	if (!displayName) return build('', '', '', '');

	// Rules
	let inP: string, theP: string, forP: string, fromP: string;
	const grammar = l === 'de' ? germanGrammar(name, label, input.layer) : null;
	if (grammar?.gender) {
		const a = ARTICLES[grammar.gender];
		inP = `${a.in} ${grammar.dat}`;
		theP = `${a.nom} ${grammar.nom}`;
		forP = `für ${a.acc} ${grammar.acc}`;
		fromP = `${a.from} ${grammar.dat}`;
	} else if (l === 'en') {
		[inP, theP, forP, fromP] = [`in ${displayName}`, displayName, `for ${displayName}`, `of ${displayName}`];
	} else {
		[inP, theP, forP, fromP] = [`in ${displayName}`, displayName, `für ${displayName}`, `von ${displayName}`];
	}

	// Overrides from Directus; a missing form is derived from the given one
	if (override?.article) {
		theP = override.article;
		if (l === 'en') {
			forP = `for ${theP}`;
			fromP = `of ${theP}`;
			if (!override.in) inP = `in ${theP}`;
		} else {
			forP = `für ${accusativeFromArticle(theP)}`;
			// "der/das X" → "im X"; "die X" → "in der X" (plurals need name_in: "in den Niederlanden")
			if (!override.in) inP = theP.replace(/^(der|das)\s/, 'im ').replace(/^die\s/, 'in der ');
		}
	}
	if (override?.in) {
		inP = override.in;
		if (l === 'de') fromP = fromInPhrase(inP);
	}
	return build(inP, theP, forP, fromP);
}

/** Shorthand: "in der Metropolregion Nürnberg" */
export function inRegion(
	region: string | RegionPhraseInput | null | undefined,
	lang: string = 'de'
): string {
	return regionPhrases(region, lang).inRegion;
}

/**
 * Add inRegion, InRegion, forRegion, fromRegion, theRegion, TheRegion to chart placeholders,
 * derived from `regionName` (+ optional `regionLayer` / `regionLayerLabel`) in the page
 * language, unless the chart sets them itself.
 */
export function withRegionPhrases<T extends Record<string, any>>(
	placeholders: T,
	lang: string = 'de'
): T & Partial<RegionPhrases> {
	const name = placeholders?.regionName;
	if (typeof name !== 'string' || !name) return placeholders;
	// Charts whose regionName is the bare name ("Fürth") pass layer and label separately
	const layer = placeholders.regionLayer;
	const label = placeholders.regionLayerLabel;
	const input: RegionPhraseInput = {
		name,
		layer: typeof layer === 'string' ? layer : null,
		layer_label: typeof label === 'string' ? label : null
	};
	return { ...regionPhrases(input, lang), ...placeholders };
}

/**
 * "in {{regionName}}" → "{{inRegion}}", "In {{regionName}}" → "{{InRegion}}",
 * "für {{regionName}}" → "{{forRegion}}", "von {{regionName}}" → "{{fromRegion}}"
 * (also "f&uuml;r" from the rich text editor). Only when the preposition directly
 * precedes the placeholder, so "{{regionName}} hat …" stays as it is.
 */
export function resolveRegionPrepositions(text: string): string {
	if (!text || !text.includes('{{regionName}}')) return text;
	const space = String.raw`(?:\s|&nbsp;)+`;
	const marker = (key: string, preposition: string) =>
		/^[A-ZÄÖÜ]/.test(preposition) ? capitalizeMarker(key) : `{{${key}}}`;
	return text
		.replace(new RegExp(String.raw`\b(in|In)${space}\{\{regionName\}\}`, 'g'), (_, p: string) =>
			p === 'In' ? '{{InRegion}}' : '{{inRegion}}'
		)
		.replace(
			new RegExp(String.raw`(?<![\w&;])(für|Für|f&uuml;r|F&uuml;r)${space}\{\{regionName\}\}`, 'g'),
			(_, p: string) => marker('forRegion', p)
		)
		.replace(new RegExp(String.raw`\b(von|Von)${space}\{\{regionName\}\}`, 'g'), (_, p: string) =>
			marker('fromRegion', p)
		);
}

/**
 * Fill `{regionName}` / `{{regionName}}` in a text (region config, UI translations) with
 * the right phrase: "Klimawende in {regionName}" → "Klimawende in der Metropolregion Nürnberg".
 * A bare placeholder becomes the display name as before.
 */
export function fillRegionName(
	text: string | null | undefined,
	region: string | RegionPhraseInput | null | undefined,
	lang: string = 'de'
): string {
	if (!text) return '';
	const doubled = text.replace(/(?<!\{)\{regionName\}(?!\})/g, '{{regionName}}');
	if (!doubled.includes('{{regionName}}')) return text;
	const displayName = typeof region === 'string' ? region : (region?.name ?? '');
	const values: Record<string, string> = { ...regionPhrases(region, lang), regionName: displayName };
	return resolveRegionPrepositions(doubled).replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
		const v = lookupPlaceholder(values, key);
		return v === undefined || v === null ? match : String(v);
	});
}

/** Sentence-start forms without a dedicated placeholder: resolved via the __cap suffix */
function capitalizeMarker(key: string): string {
	return `{{${key}__cap}}`;
}

/**
 * Placeholder lookup that understands the `__cap` suffix used by resolveRegionPrepositions
 * ("Für {{regionName}}" → "{{forRegion__cap}}" → "Für die Metropolregion …").
 */
export function lookupPlaceholder(
	placeholders: Record<string, any>,
	key: string
): string | number | boolean | null | undefined {
	if (key.endsWith('__cap')) {
		const v = placeholders[key.slice(0, -5)];
		return typeof v === 'string' ? capitalize(v) : v;
	}
	return placeholders[key];
}

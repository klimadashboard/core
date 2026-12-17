/**
 * Main navigation model.
 *
 * Editors maintain `sites.translations.navigation_primary` in Directus as a flat
 * list of categories (`{ title, links: [{ label, link }] }`). This module turns
 * that list into two kinds of entries:
 *
 * - **Topics** (Emissionen, Energie, …): categories as they are, shown together
 *   in one "Themen" mega menu.
 * - **Sections** (Regionen, Unternehmen, Maßnahmen, Hochschulen, …): areas with
 *   many sub-pages. A category becomes a section when one of its links points to
 *   a route in SECTIONS below. The section brings a description, an icon and an
 *   "all" link; the category's other links are shown as highlights.
 *
 * To add a new area (e.g. universities), add an entry to SECTIONS and link its
 * index page from a navigation category in Directus.
 *
 * Categories are merged by title / section, so a category entered twice in
 * Directus shows up only once.
 */

export type NavMedia =
	| { kind: 'outline'; d: string }
	| { kind: 'logo'; src: string }
	| { kind: 'icon'; svg: string };

export type NavLink = { label: string; href: string; external: boolean; media?: NavMedia };

export type TopicIcon =
	| 'emissions'
	| 'impacts'
	| 'energy'
	| 'mobility'
	| 'society'
	| 'health'
	| 'price'
	| 'about'
	| 'generic';

export type NavTopic = { title: string; icon: TopicIcon; links: NavLink[] };

/** First path segment (de and en slugs) → topic icon. */
const TOPIC_ICONS: Record<string, TopicIcon> = {
	emissionen: 'emissions',
	emissions: 'emissions',
	auswirkungen: 'impacts',
	impacts: 'impacts',
	energie: 'energy',
	energy: 'energy',
	mobilitaet: 'mobility',
	mobility: 'mobility',
	gesellschaft: 'society',
	society: 'society',
	gesundheit: 'health',
	health: 'health',
	'co2-preis': 'price',
	'co2-price': 'price'
};

function topicIcon(links: NavLink[]): TopicIcon {
	if (links.length && links.every((l) => l.external)) return 'about';
	const counts = new Map<TopicIcon, number>();
	for (const l of links) {
		if (l.external) continue;
		const icon = TOPIC_ICONS[normalizePath(l.href).split('/')[1]];
		if (icon) counts.set(icon, (counts.get(icon) ?? 0) + 1);
	}
	return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'generic';
}

export type SectionIcon = 'regions' | 'companies' | 'policies' | 'universities';

export type NavSection = {
	key: string;
	title: string;
	description: string;
	icon: SectionIcon;
	allHref: string;
	allLabel: string;
	highlights: NavLink[];
	/** Path prefixes (without language prefix) that belong to this section. */
	paths: string[];
};

export type NavModel = {
	topics: NavTopic[];
	sections: NavSection[];
	/** Site with a single category and no sections (e.g. klimadashboard.org): plain links. */
	flat: NavLink[] | null;
};

type RawCategory = { title?: string | null; links?: { label?: string; link?: string }[] | null };

type SectionDef = {
	key: string;
	icon: SectionIcon;
	/** Index routes of the section, first one is the default "all" link. */
	indexPaths: string[];
	/** Detail routes; a link below these marks the category as this section too. */
	detailPrefixes: string[];
	text: Record<string, { description: string; all: string }>;
};

const SECTIONS: SectionDef[] = [
	{
		key: 'regions',
		icon: 'regions',
		indexPaths: ['/regions', '/regionen'],
		detailPrefixes: ['/regions/'],
		text: {
			de: {
				description: 'Klimadaten für Bundesländer, Städte und Gemeinden.',
				all: 'Alle Regionen'
			},
			en: { description: 'Climate data for states, cities and municipalities.', all: 'All regions' }
		}
	},
	{
		key: 'companies',
		icon: 'companies',
		indexPaths: ['/unternehmen', '/companies'],
		detailPrefixes: ['/companies/'],
		text: {
			de: { description: 'Emissionen und Klimaziele großer Unternehmen.', all: 'Alle Unternehmen' },
			en: { description: 'Emissions and climate targets of major companies.', all: 'All companies' }
		}
	},
	{
		key: 'policies',
		icon: 'policies',
		indexPaths: ['/policies', '/massnahmen'],
		detailPrefixes: ['/policies/'],
		text: {
			de: {
				description: 'Klimapolitische Maßnahmen und wie weit sie umgesetzt sind.',
				all: 'Alle Maßnahmen'
			},
			en: { description: 'Climate policies and how far they have been implemented.', all: 'All policies' }
		}
	},
	{
		key: 'universities',
		icon: 'universities',
		indexPaths: ['/hochschulen', '/universities'],
		detailPrefixes: ['/hochschulen/', '/universities/'],
		text: {
			de: { description: 'Emissionen und Klimaschutz an Hochschulen.', all: 'Alle Hochschulen' },
			en: { description: 'Emissions and climate action at universities.', all: 'All universities' }
		}
	}
];

const UI_TEXT: Record<string, Record<string, string>> = {
	de: { topics: 'Themen', menu: 'Menü', back: 'Zurück', highlights: 'Highlights', close: 'Menü schließen', newTab: 'öffnet in neuem Tab', current: 'aktueller Bereich' },
	en: { topics: 'Topics', menu: 'Menu', back: 'Back', highlights: 'Highlights', close: 'Close menu', newTab: 'opens in a new tab', current: 'current section' }
};

/** UI strings; a Directus translation with key `nav_<key>` wins over the built-in text. */
export function navText(key: string, lang: string, translations?: Record<string, string>): string {
	return translations?.[`nav_${key}`] || (UI_TEXT[lang] ?? UI_TEXT.en)[key] || UI_TEXT.de[key];
}

const LANG_PREFIX = /^\/(en)(?=\/|$)/;

/** Path without language prefix, trailing slash, query or hash; lowercased and decoded. */
export function normalizePath(href: string): string {
	let path = href.split(/[?#]/)[0];
	try {
		path = decodeURIComponent(path);
	} catch {
		/* keep as is */
	}
	path = path.replace(LANG_PREFIX, '').replace(/\/+$/, '');
	return (path || '/').toLowerCase();
}

const isExternal = (href: string) => /^https?:\/\//.test(href);

function findSection(links: NavLink[]): SectionDef | undefined {
	for (const link of links) {
		if (link.external) continue;
		const path = normalizePath(link.href);
		const def = SECTIONS.find(
			(s) => s.indexPaths.includes(path) || s.detailPrefixes.some((p) => path.startsWith(p))
		);
		if (def) return def;
	}
	return undefined;
}

function cleanLinks(raw: RawCategory['links'], media?: Record<string, NavMedia>): NavLink[] {
	return (raw ?? [])
		.filter((l) => l?.link && l?.label)
		.map((l) => {
			const href = l.link!.trim();
			const external = isExternal(href);
			const m = external ? undefined : media?.[normalizePath(href)];
			return { label: l.label!.trim(), href, external, ...(m ? { media: m } : {}) };
		});
}

function mergeLinks(target: NavLink[], add: NavLink[]) {
	for (const link of add) {
		if (!target.some((l) => l.href === link.href)) target.push(link);
	}
}

export function buildNavigation(
	categories: RawCategory[] | null | undefined,
	lang: string,
	translations?: Record<string, string>,
	media?: Record<string, NavMedia>
): NavModel {
	const topics: NavTopic[] = [];
	const sections: NavSection[] = [];

	for (const category of categories ?? []) {
		const title = category?.title?.trim() ?? '';
		const links = cleanLinks(category?.links, media);
		const def = findSection(links);

		if (!def) {
			const existing = topics.find((t) => t.title === title);
			if (existing) mergeLinks(existing.links, links);
			else if (title || links.length) topics.push({ title, icon: 'generic', links });
			continue;
		}

		const text = def.text[lang] ?? def.text.en;
		let section = sections.find((s) => s.key === def.key);
		if (!section) {
			section = {
				key: def.key,
				title: title || text.all,
				description: translations?.[`nav_${def.key}_description`] || text.description,
				icon: def.icon,
				allHref: lang === 'de' ? def.indexPaths[0] : `/${lang}${def.indexPaths[0]}`,
				allLabel: text.all,
				highlights: [],
				paths: [...def.indexPaths, ...def.detailPrefixes]
			};
			sections.push(section);
		}

		for (const link of links) {
			const isIndex = !link.external && def.indexPaths.includes(normalizePath(link.href));
			if (isIndex) {
				// Editors' own "Alle Regionen" link wins over the built-in default.
				section.allHref = link.href;
				section.allLabel = link.label;
			} else {
				mergeLinks(section.highlights, [link]);
			}
		}
	}

	for (const topic of topics) topic.icon = topicIcon(topic.links);

	const flat = sections.length === 0 && topics.length <= 1 ? (topics[0]?.links ?? []) : null;
	return { topics: flat ? [] : topics, sections, flat };
}

/** Whether `pathname` lies inside a section (its routes or one of its highlights). */
export function isInSection(section: NavSection, pathname: string): boolean {
	const path = normalizePath(pathname);
	return (
		section.paths.some((p) => path === p || (p.endsWith('/') && path.startsWith(p))) ||
		section.highlights.some((l) => !l.external && normalizePath(l.href) === path)
	);
}

/** Whether `pathname` is one of the topic pages. */
export function isInTopics(topics: NavTopic[], pathname: string): boolean {
	const path = normalizePath(pathname);
	if (path === '/') return false;
	return topics.some((t) =>
		t.links.some((l) => {
			if (l.external) return false;
			const p = normalizePath(l.href);
			return p !== '/' && (path === p || path.startsWith(p + '/'));
		})
	);
}

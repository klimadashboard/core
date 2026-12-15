/**
 * Fetch region page configuration with hierarchy inheritance
 *
 * Walks up the region hierarchy (e.g., Vienna → Austria) until it finds a config.
 * Returns null if no config is found anywhere in the hierarchy.
 */

import { readItems, readItem } from '@directus/sdk';
import getDirectusInstance from './directus';
import { PUBLIC_VERSION } from '$env/static/public';

/**
 * Charts left out of every region page of a version, whatever the Directus config lists
 * (PKW-Flächenverbrauch: hidden on all German dashboards)
 */
const HIDDEN_CHARTS: Record<string, string[]> = {
	de: ['b2b7fffc-48ed-4d5a-8d62-1e52114ea8b3']
};

/** Charts whose component was removed, left out on every version (Temperaturrekorde) */
const REMOVED_CHARTS = ['fdae7172-2cac-4aa3-aee7-21be3d921383'];

/** Drop the version's hidden charts; rows and sections left empty go too */
function withoutHiddenCharts(sections: ResolvedSection[]): ResolvedSection[] {
	const hidden = new Set([...REMOVED_CHARTS, ...(HIDDEN_CHARTS[PUBLIC_VERSION.toLowerCase()] || [])]);
	if (!hidden.size) return sections;
	return sections
		.map((section) => {
			const rows = section.rows
				.map((row) => {
					const charts = row.charts.filter((c) => !hidden.has(c.id));
					return { ...row, key: charts.map((c) => c.id).join('|'), charts };
				})
				.filter((row) => row.charts.length);
			return { ...section, rows, charts: rows.flatMap((row) => row.charts) };
		})
		.filter((section) => section.charts.length);
}

export interface RegionPageConfigTranslation {
	languages_code: string;
	intro_text: string | null;
	explore_map_label: string | null;
	scroll_for_more_label: string | null;
	how_would_it_be_better_label: string | null;
}

export interface RegionPageConfigLayout {
	show_intro?: boolean;
	show_map?: boolean;
	show_illustrations?: boolean;
	show_statistics?: boolean;
}

export interface SectionTranslation {
	languages_code: string;
	title: string | null;
	description: string | null;
}

export interface SectionChart {
	charts_id: string;
	span: number;
	sort: number;
}

export interface Section {
	id: number;
	section_id: string;
	sort: number;
	icon: string | null;
	block: string | null;
	translations: SectionTranslation[];
	charts: SectionChart[];
}

/** Text per language code ({ de: '…', en: '…' }) */
export type LocalizedText = Record<string, string | undefined>;

/**
 * Column `page_layout` (JSON) of regions_config: the region page as it is shown, with sections,
 * rows of charts (several charts in one row are switched between) and charts that fold out.
 * When it is empty, the page is built from the older `sections` relation.
 */
export interface PageLayout {
	version?: number;
	/** Key figures at the top; `kind` picks how the tile is computed, `chart` the chart it links to */
	intro_tiles?: Array<{ kind: string; chart: string; types_chart?: string }>;
	/** Shorter chart names for the menu and the switches */
	chart_labels?: Record<string, LocalizedText>;
	sections?: Array<{
		id: string;
		icon?: string | null;
		block?: string | null;
		title?: LocalizedText;
		description?: LocalizedText;
		/** Question in the topic overview; the keyword in **bold** */
		question?: LocalizedText | null;
		rows?: Array<{ charts: string[]; collapsed?: boolean }>;
	}>;
}

export interface RegionPageConfig {
	id: string;
	region: string;
	layout: RegionPageConfigLayout;
	translations: RegionPageConfigTranslation[];
	sections?: Section[];
	page_layout?: PageLayout | null;
}

export interface ResolvedRow {
	/** Chart ids joined with '|'; unique within the page */
	key: string;
	charts: Array<{ id: string; span: number }>;
	/** Shown folded, as a card that opens the chart */
	collapsed: boolean;
}

export interface ResolvedSection {
	id: string;
	title: string;
	description: string;
	icon: string | null;
	block: string | null;
	/** All charts of the section, in page order (also for older consumers) */
	charts: Array<{ id: string; span: number }>;
	rows: ResolvedRow[];
	/** Question for the topic overview, keyword in **bold**; empty without one */
	question: string;
}

export interface ResolvedIntroTile {
	kind: string;
	chart: string;
	types_chart?: string;
}

export interface ResolvedRegionConfig {
	intro_text: string;
	explore_map_label: string;
	scroll_for_more_label: string;
	how_would_it_be_better_label: string;
	layout: RegionPageConfigLayout;
	sections: ResolvedSection[];
	intro_tiles: ResolvedIntroTile[];
	/** Shorter chart names for the menu and switches, in the page language */
	chart_labels: Record<string, string>;
	/** The region ID where the config was found (for debugging) */
	source_region: string;
}

// ---------------------------------------------------------------------------
// In-memory TTL cache for region configs.
// Region configs rarely change and the hierarchy walk is expensive.
// ---------------------------------------------------------------------------
const configCache = new Map<string, { data: ResolvedRegionConfig | null; expires: number }>();
const CONFIG_TTL = 30 * 60 * 1000; // 30 minutes

/** Text in `lang`, else German, else any */
function pick(text: LocalizedText | null | undefined, lang: string): string {
	if (!text) return '';
	return text[lang] || text.de || Object.values(text).find(Boolean) || '';
}

/** Sections, tiles and chart labels from the `page_layout` column */
function resolvePageLayout(layout: PageLayout, lang: string) {
	const sections: ResolvedSection[] = (layout.sections || []).map((section) => {
		const rows: ResolvedRow[] = (section.rows || [])
			.filter((row) => row.charts?.length)
			.map((row) => ({
				key: row.charts.join('|'),
				charts: row.charts.map((id) => ({ id, span: 12 })),
				collapsed: !!row.collapsed
			}));
		return {
			id: section.id,
			title: pick(section.title, lang) || section.id,
			description: pick(section.description, lang),
			icon: section.icon || null,
			block: section.block || null,
			charts: rows.flatMap((row) => row.charts),
			rows,
			question: pick(section.question, lang)
		};
	});
	const chart_labels = Object.fromEntries(
		Object.entries(layout.chart_labels || {})
			.map(([id, text]) => [id, pick(text, lang)])
			.filter(([, label]) => label)
	);
	return { sections, intro_tiles: layout.intro_tiles || [], chart_labels };
}

/**
 * Get the region page config for a given region, walking up the hierarchy if needed
 */
export async function getRegionConfig(
	regionId: string,
	lang: string = 'de',
	fetch?: typeof globalThis.fetch
): Promise<ResolvedRegionConfig | null> {
	const cacheKey = `${regionId}-${lang}`;
	const cached = configCache.get(cacheKey);
	if (cached && Date.now() < cached.expires) return cached.data;

	const directus = getDirectusInstance(fetch);

	// Country IDs for fallback (states don't have country in their parents array)
	const COUNTRY_AT = '3373d6d8-5fa2-4d5a-ac0b-790e69982f81';
	const COUNTRY_DE = '3d5acf1a-8120-44d1-966b-62c21fa5d331';

	let currentRegionId: string | null = regionId;
	const visitedRegions = new Set<string>();
	let lastRegionCountry: string | null = null;
	// Set when the hierarchy walk hit a backend error. "No config" is then not a
	// fact about the data, so it must not be cached — otherwise one 503 pins the
	// region to the default config for a full TTL.
	let walkFailed = false;

	// Walk up the hierarchy
	while (currentRegionId && !visitedRegions.has(currentRegionId)) {
		visitedRegions.add(currentRegionId);

		try {
			// Try to find a config for this region
			const configs = await directus.request(
				readItems('regions_config', {
					filter: { region: { _eq: currentRegionId } },
					fields: [
						'id',
						'region',
						'layout',
						'translations.*',
						'sections.id',
						'sections.section_id',
						'sections.sort',
						'sections.icon',
						'sections.block',
						'sections.translations.*',
						'sections.charts.charts_id',
						'sections.charts.span',
						'sections.charts.sort',
						'page_layout'
					],
					limit: 1,
					deep: {
						sections: {
							_sort: ['sort']
						}
					}
				})
			);

			if (configs && configs.length > 0) {
				const config = configs[0] as RegionPageConfig;

				// Find translation for current language, fallback to first available
				const translation =
					config.translations?.find((t) => t.languages_code === lang) ||
					config.translations?.find((t) => t.languages_code?.startsWith(lang)) ||
					config.translations?.[0];

				// Resolve sections with translations
				const resolvedSections: ResolvedSection[] = (config.sections || []).map((section) => {
					const sectionTrans =
						section.translations?.find((t) => t.languages_code === lang) ||
						section.translations?.find((t) => t.languages_code?.startsWith(lang)) ||
						section.translations?.[0];

					// Sort charts by sort order and map to simple format
					const sortedCharts = [...(section.charts || [])]
						.sort((a, b) => (a.sort || 0) - (b.sort || 0))
						.map((c) => ({ id: c.charts_id, span: c.span || 12 }));

					return {
						id: section.section_id,
						title: sectionTrans?.title || section.section_id,
						description: sectionTrans?.description || '',
						icon: section.icon,
						block: section.block,
						charts: sortedCharts,
						// One chart per row, none folded
						rows: sortedCharts.map((c) => ({ key: c.id, charts: [c], collapsed: false })),
						question: ''
					};
				});
				// The newer `page_layout` column replaces the sections relation when it is filled
				const pageLayout = config.page_layout?.sections?.length
					? resolvePageLayout(config.page_layout, lang)
					: null;

				if (translation) {
					const result: ResolvedRegionConfig = {
						intro_text: translation.intro_text || '',
						explore_map_label: translation.explore_map_label || '',
						scroll_for_more_label: translation.scroll_for_more_label || '',
						how_would_it_be_better_label: translation.how_would_it_be_better_label || '',
						layout: config.layout || {},
						sections: withoutHiddenCharts(pageLayout?.sections || resolvedSections),
						intro_tiles: pageLayout?.intro_tiles || [],
						chart_labels: pageLayout?.chart_labels || {},
						source_region: currentRegionId
					};
					configCache.set(cacheKey, { data: result, expires: Date.now() + CONFIG_TTL });
					return result;
				}
			}

			// No config found, get parent region(s) and country
			const region = (await directus.request(
				readItem('regions', currentRegionId, { fields: ['parents', 'country'] })
			)) as { parents: Array<{ id: string; layer: string }> | null; country: string | null } | null;

			// Track the country for fallback
			if (region?.country) {
				lastRegionCountry = region.country;
			}

			// Get the first parent's ID (if any)
			currentRegionId = region?.parents?.[0]?.id || null;

			// If no parent found but we have a country, try the country as final fallback
			if (!currentRegionId && lastRegionCountry) {
				const countryId =
					lastRegionCountry === 'AT' ? COUNTRY_AT : lastRegionCountry === 'DE' ? COUNTRY_DE : null;
				if (countryId && !visitedRegions.has(countryId)) {
					currentRegionId = countryId;
				}
			}
		} catch (error) {
			walkFailed = true;
			const status =
				(error as { response?: { status?: number }; status?: number })?.response?.status ??
				(error as { status?: number })?.status;
			console.error(
				`Error fetching config for region ${currentRegionId}:`,
				status ? `HTTP ${status}` : error
			);
			// Try to continue with parent if possible
			try {
				const region = (await directus.request(
					readItem('regions', currentRegionId, { fields: ['parents', 'country'] })
				)) as {
					parents: Array<{ id: string; layer: string }> | null;
					country: string | null;
				} | null;
				if (region?.country) {
					lastRegionCountry = region.country;
				}
				currentRegionId = region?.parents?.[0]?.id || null;
			} catch {
				currentRegionId = null;
			}
		}
	}

	// No config found anywhere in hierarchy — cache this too, but only if the
	// walk actually completed. After a backend error we retry on the next render.
	if (!walkFailed) {
		configCache.set(cacheKey, { data: null, expires: Date.now() + CONFIG_TTL });
	}
	return null;
}

/**
 * Default config values (used as fallback when no config exists in Directus)
 */
export function getDefaultConfig(lang: string = 'de'): ResolvedRegionConfig {
	if (lang === 'en') {
		return {
			intro_text:
				'The Klimadashboard {regionName} shows the effects of the climate crisis in your region and accompanies the implementation of the energy and mobility transition and other climate protection measures in your area.',
			explore_map_label: 'Explore data map',
			scroll_for_more_label: 'Scroll for more data',
			how_would_it_be_better_label: 'How could it be better?',
			layout: {
				show_intro: true,
				show_map: true,
				show_illustrations: true,
				show_statistics: true
			},
			sections: [],
			intro_tiles: [],
			chart_labels: {},
			source_region: 'default'
		};
	}

	return {
		intro_text:
			'Das Klimadashboard {regionName} zeigt die Auswirkungen der Klimakrise in deiner Region und begleitet die Umsetzung der Energie- und Mobilitätswende und weitere Klimaschutzmaßnahmen bei dir vor Ort.',
		explore_map_label: 'Datenlandkarte erkunden',
		scroll_for_more_label: 'Scrollen für mehr Daten',
		how_would_it_be_better_label: "Wie wär's besser?",
		layout: {
			show_intro: true,
			show_map: true,
			show_illustrations: true,
			show_statistics: true
		},
		sections: [],
		intro_tiles: [],
		chart_labels: {},
		source_region: 'default'
	};
}

/**
 * Get region config with fallback to defaults
 */
export async function getRegionConfigWithFallback(
	regionId: string,
	lang: string = 'de',
	fetch?: typeof globalThis.fetch
): Promise<ResolvedRegionConfig> {
	const config = await getRegionConfig(regionId, lang, fetch);
	return config || getDefaultConfig(lang);
}

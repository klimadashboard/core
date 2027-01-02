import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { formatNumber } from '$lib/utils/formatters';
import type { ChartData, ChartFetchParams, TableColumn } from '$lib/components/charts/types';

// ── Types (mirror the Directus collections `universities` / `universities_emissions`) ──

export interface FaqItem {
	question: string;
	answer: string | null;
}

export interface University {
	id: number;
	slug: string;
	name: string;
	short_name: string | null;
	city: string | null;
	website: string | null;
	sustainability_url: string | null;
	students: number | null;
	staff: number | null;
	/** Staff in full-time equivalents */
	staff_fte: number | null;
	exam_active_studies: number | null;
	net_floor_area_m2: number | null;
	/** Year of all these figures (students to net_floor_area_m2) */
	headcount_year: number | null;
	description: string | null;
	challenges: string[] | null;
	faq: FaqItem[] | null;
}

export type AccountingType = 'location_based' | 'market_based';

export interface EmissionRow {
	id: number;
	university: number;
	year: number;
	category: string;
	subcategory: string;
	scope: number | null;
	/** null = identical for both accounting methods */
	type: AccountingType | null;
	/** null = not reported */
	value: number | null;
	unit: string;
	climcalc_version: string | null;
	is_estimate: boolean;
	note: string | null;
	source: string | null;
	source_link: string | null;
	reviewed: string | null;
}

export interface UniversityData {
	universities: University[];
	emissions: EmissionRow[];
}

// ── Labels & colours ────────────────────────────────────────────────────────

/** Display order of categories; colours follow the sector palette from the Tailwind config. */
export const CATEGORIES: Array<{ key: string; label: string; color: string }> = [
	{ key: 'energy', label: 'Energie', color: '#BD3737' },
	{ key: 'mobility', label: 'Mobilität', color: '#F5AF4A' },
	{ key: 'construction', label: 'Gebäudebau', color: '#4880A8' },
	{ key: 'materials', label: 'Materialeinsatz', color: '#08306B' },
	{ key: 'canteen', label: 'Mensen', color: '#65987D' }
];

export const SUBCATEGORY_LABELS: Record<string, string> = {
	electricity: 'Strom',
	pv_self_consumption: 'PV-Strom (Eigenverbrauch)',
	heat: 'Wärme (Brennstoffe)',
	district_heating: 'Fernwärme',
	district_cooling: 'Fernkälte',
	other_fuels: 'Sonstige Treibstoffe',
	business_travel: 'Dienstreisen (Mitarbeitende)',
	commuting: 'Pendeln (Studierende & Mitarbeitende)',
	commuting_staff: 'Pendeln (Mitarbeitende)',
	commuting_students: 'Pendeln (Studierende)',
	staff_exchange: 'Auslandsaufenthalte Mitarbeitende',
	student_exchange: 'Auslandsaufenthalte Studierende',
	fleet: 'Eigener Fuhrpark',
	paper: 'Papier',
	it_equipment: 'IT-Geräte',
	refrigerants: 'Kältemittel',
	building_construction: 'Gebäudebau',
	canteen: 'Mensen'
};

export interface InfoText {
	label: string;
	info: string;
}

/**
 * Info texts of the "?" boxes in the breakdown chart, per key: the sub-sector keys plus
 * `scopes` (explanation next to the Sektor/Scope switch).
 * Edited in Directus (collection `universities_subcategories`, fields `label` and `info`);
 * missing texts show "Erklärung folgt.". Never throws: without texts the chart still works.
 */
export async function fetchSubcategoryInfo(
	fetchFn: typeof globalThis.fetch
): Promise<Record<string, InfoText>> {
	try {
		const directus = getDirectusInstance(fetchFn);
		const items = (await directus.request(
			readItems('universities_subcategories', { fields: ['key', 'label', 'info'], limit: -1 })
		)) as Array<{ key: string; label: string | null; info: string | null }>;
		return Object.fromEntries(
			items
				.filter((i) => i.info?.trim())
				.map((i) => [i.key, { label: i.label ?? '', info: i.info!.trim() }])
		);
	} catch (e) {
		console.error('[universityEmissions] info texts not available:', e);
		return {};
	}
}

export const ACCOUNTING_LABELS: Record<AccountingType, string> = {
	location_based: 'Standortbasiert',
	market_based: 'Marktbasiert'
};

export const SCOPE_LABELS: Record<number, string> = {
	1: 'Scope 1',
	2: 'Scope 2',
	3: 'Scope 3'
};

// ── Data loading ────────────────────────────────────────────────────────────

export async function fetchUniversityData(
	fetchFn: typeof globalThis.fetch
): Promise<UniversityData> {
	const directus = getDirectusInstance(fetchFn);

	const [universities, emissions] = await Promise.all([
		directus.request(
			readItems('universities', {
				fields: [
					'id',
					'slug',
					'name',
					'short_name',
					'city',
					'website',
					'sustainability_url',
					'students',
					'staff',
					'staff_fte',
					'exam_active_studies',
					'net_floor_area_m2',
					'headcount_year',
					'description',
					'challenges',
					'faq'
				],
				sort: ['name'],
				limit: -1
			})
		),
		directus.request(
			readItems('universities_emissions', {
				fields: [
					'id',
					'university',
					'year',
					'category',
					'subcategory',
					'scope',
					'type',
					'value',
					'unit',
					'climcalc_version',
					'is_estimate',
					'note',
					'source',
					'source_link',
					'reviewed'
				],
				sort: ['year', 'category', 'subcategory'],
				limit: -1
			})
		)
	]);

	// The universities collection also holds universities without emission data (e.g. from the
	// modal split import); the emission charts only offer universities that have emission rows.
	const withEmissions = new Set((emissions as EmissionRow[]).map((e) => e.university));
	return {
		universities: (universities as University[]).filter((u) => withEmissions.has(u.id)),
		emissions: emissions as EmissionRow[]
	};
}

// ── Aggregation helpers (pure, shared by index.svelte and ChartData) ────────

/** Does a row apply to the chosen accounting method? Rows without `type` apply to both. */
export const matchesAccounting = (row: EmissionRow, accounting: AccountingType) =>
	row.type === null || row.type === accounting;

/** True when the university reports separate location- and market-based figures. */
export const hasBothAccountings = (rows: EmissionRow[]) =>
	rows.some((r) => r.type === 'location_based') && rows.some((r) => r.type === 'market_based');

export const availableYears = (rows: EmissionRow[]) =>
	[...new Set(rows.map((r) => r.year))].sort((a, b) => a - b);

/** Pandemic years: marked in the chart and not used as the base of a comparison */
export const COVID_YEARS = [2020, 2021];

/**
 * Year the newest one is compared with: the first year outside the pandemic (e.g. WU: 2022, not
 * 2021). If only the newest year is left, the first year with data.
 */
export function comparisonBaseYear(years: number[]): number | undefined {
	return years.slice(0, -1).find((y) => !COVID_YEARS.includes(y)) ?? years[0];
}

/** Reported total for a year ("Summe" rows) or null when the university reports none. */
export function yearTotal(
	rows: EmissionRow[],
	year: number,
	accounting: AccountingType
): number | null {
	const row = rows.find(
		(r) =>
			r.year === year &&
			r.category === 'total' &&
			matchesAccounting(r, accounting) &&
			r.value !== null
	);
	return row ? row.value : null;
}

/** Sum of the detail rows of a category in a year (not-reported values count as 0). */
export function categoryTotal(
	rows: EmissionRow[],
	year: number,
	category: string,
	accounting: AccountingType
): number {
	return rows
		.filter(
			(r) =>
				r.year === year &&
				r.category === category &&
				matchesAccounting(r, accounting) &&
				r.value !== null
		)
		.reduce((sum, r) => sum + (r.value ?? 0), 0);
}

export const isCommuting = (subcategory: string) => subcategory.startsWith('commuting');

/**
 * First year with a new commuting survey method, or null. Recorded in the notes of the commuting
 * rows as "Methodenbruch 2023/2024: Pendeln …" (the note itself is internal and not shown).
 * Only returned if the rows hold years before and after the change, i.e. if it affects a comparison.
 */
export function commutingMethodChange(rows: EmissionRow[]): number | null {
	const years = availableYears(rows);
	const changes = rows
		.filter((r) => isCommuting(r.subcategory))
		.map((r) => Number(/Methodenbruch \d{4}\/(\d{4})/.exec(r.note ?? '')?.[1]));
	return changes.find((y) => y > years[0] && y <= years[years.length - 1]) ?? null;
}

/** Sources of a year's rows (universities_emissions.source / source_link), unique, link optional */
export function sourcesOf(rows: EmissionRow[], year: number | null): Array<{ label: string; href: string | null }> {
	const seen = new Map<string, { label: string; href: string | null }>();
	for (const r of rows) {
		if (r.year !== year || (!r.source && !r.source_link)) continue;
		const href = r.source_link || null;
		const label = r.source || (href ? new URL(href).hostname : '');
		const key = `${label}|${href}`;
		if (label && !seen.has(key)) seen.set(key, { label, href });
	}
	return [...seen.values()];
}

/**
 * Fills {placeholders} in a university text (universities.description) from the emission data,
 * so figures in the text stay in sync with the charts. Newest year vs. comparisonBaseYear:
 *   {year} {first_year}
 *   {total_market} {total_location}            e.g. "43.534 t CO₂e"
 *   {reduction_market} {reduction_location}     change as an amount, e.g. "30 %"
 *   {change_market} {change_location}           change with sign, e.g. "−30 %"
 *   {commuting_emissions}                       staff + student commuting, e.g. "7.224 t CO₂e"
 * Unknown placeholders and figures without data are left unchanged, so gaps stay visible.
 */
export function fillUniversityPlaceholders(text: string, rows: EmissionRow[]): string {
	const years = availableYears(rows);
	const year = years.at(-1);
	const first = comparisonBaseYear(years);
	if (year === undefined || first === undefined) return text;

	const t = (v: number | null) => (v === null ? null : `${formatNumber(v, 0)} t CO₂e`);
	const pct = (acc: AccountingType, signed: boolean) => {
		const now = yearTotal(rows, year, acc);
		const then = yearTotal(rows, first, acc);
		if (now === null || !then || year === first) return null;
		const p = ((now - then) / then) * 100;
		const sign = signed ? (p < 0 ? '−' : p > 0 ? '+' : '') : '';
		return `${sign}${formatNumber(Math.abs(p), 0)} %`;
	};
	const commuting = rows
		.filter(
			(r) =>
				r.year === year &&
				(r.subcategory === 'commuting_staff' || r.subcategory === 'commuting_students') &&
				r.value !== null
		)
		.reduce((s, r) => s + (r.value ?? 0), 0);

	const values: Record<string, string | null> = {
		year: String(year),
		first_year: String(first),
		total_market: t(yearTotal(rows, year, 'market_based')),
		total_location: t(yearTotal(rows, year, 'location_based')),
		reduction_market: pct('market_based', false),
		reduction_location: pct('location_based', false),
		change_market: pct('market_based', true),
		change_location: pct('location_based', true),
		commuting_emissions: commuting > 0 ? t(commuting) : null
	};
	return text.replace(/\{(\w+)\}/g, (m, key) => values[key] ?? m);
}

/** Sum per GHG-Protocol scope; rows without a scope (clarification pending) are returned separately. */
export function scopeTotals(rows: EmissionRow[], year: number, accounting: AccountingType) {
	const detail = rows.filter(
		(r) =>
			r.year === year &&
			r.category !== 'total' &&
			matchesAccounting(r, accounting) &&
			r.value !== null
	);
	const totals: Record<number, number> = { 1: 0, 2: 0, 3: 0 };
	let unassigned = 0;
	for (const r of detail) {
		if (r.scope && totals[r.scope] !== undefined) totals[r.scope] += r.value ?? 0;
		else unassigned += r.value ?? 0;
	}
	return { totals, unassigned };
}

// ── ChartData for the Card (table download, placeholders, source) ───────────

const tableColumns: TableColumn[] = [
	{ key: 'university', label: 'Hochschule', align: 'left' },
	{ key: 'year', label: 'Jahr', align: 'left' },
	{ key: 'category', label: 'Kategorie', align: 'left' },
	{ key: 'subcategory', label: 'Quelle', align: 'left' },
	{ key: 'scope', label: 'Scope', align: 'right', format: (v) => (v ? String(v) : '–') },
	{
		key: 'type',
		label: 'Bilanzierung',
		align: 'left',
		format: (v) => (v ? ACCOUNTING_LABELS[v as AccountingType] : 'beide')
	},
	{
		key: 'value',
		label: 'Emissionen (t CO₂e)',
		align: 'right',
		format: (v) => (typeof v === 'number' ? formatNumber(v, 0) : 'nicht berichtet')
	}
];

/** "A", "A und B", "A, B und C" */
const joinDe = (items: string[]) =>
	items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} und ${items.at(-1)}`;

/** Placeholders for the three largest sectors and sub-sectors of a year (reported values only) */
function topPlaceholders(rows: EmissionRow[], year: number | undefined, accounting: AccountingType) {
	if (year === undefined) return { topCategories: '', topSubcategories: '' };
	const categories = CATEGORIES.map((c) => ({ label: c.label, value: categoryTotal(rows, year, c.key, accounting) }))
		.filter((c) => c.value > 0)
		.sort((a, b) => b.value - a.value)
		.slice(0, 3);
	const subTotals = new Map<string, number>();
	for (const r of rows) {
		if (r.year !== year || r.category === 'total' || r.value === null || !matchesAccounting(r, accounting)) continue;
		// Staff and student commuting count as one sub-sector, as in the breakdown chart's default view
		const key = r.subcategory.startsWith('commuting_') ? 'commuting' : r.subcategory;
		subTotals.set(key, (subTotals.get(key) ?? 0) + r.value);
	}
	const subs = [...subTotals.entries()]
		.filter(([, v]) => v > 0)
		.sort((a, b) => b[1] - a[1])
		.slice(0, 3)
		.map(([k]) => SUBCATEGORY_LABELS[k] ?? k);
	return {
		topCategories: joinDe(categories.map((c) => c.label)),
		topCategory1: categories[0]?.label ?? '',
		topCategory2: categories[1]?.label ?? '',
		topCategory3: categories[2]?.label ?? '',
		topSubcategories: joinDe(subs),
		topSubcategory1: subs[0] ?? '',
		topSubcategory2: subs[1] ?? '',
		topSubcategory3: subs[2] ?? ''
	};
}

export function buildChartData(
	university: University,
	allRows: EmissionRow[],
	accounting: AccountingType,
	selectedYear?: number | null
): ChartData {
	const rows = allRows.filter((r) => r.university === university.id);
	const years = availableYears(rows);
	const year = selectedYear && years.includes(selectedYear) ? selectedYear : years.at(-1);
	const first = comparisonBaseYear(years);
	const total = year !== undefined ? yearTotal(rows, year, accounting) : null;
	const firstTotal = first !== undefined ? yearTotal(rows, first, accounting) : null;
	// Relative change since the comparison base year (null if not comparable, e.g. because the
	// commuting survey method changed in between: then the heading leaves the change out)
	const change =
		total !== null && firstTotal && year !== first && commutingMethodChange(rows) === null
			? (total - firstTotal) / firstTotal
			: null;

	const flat = rows.map((r) => ({
		...r,
		university: university.name,
		category: CATEGORIES.find((c) => c.key === r.category)?.label ?? 'Summe',
		subcategory: SUBCATEGORY_LABELS[r.subcategory] ?? 'Summe'
	}));

	const reviewed = rows.map((r) => r.reviewed).filter(Boolean) as string[];
	// Card source line (rendered as HTML): sources of the shown year, linked where a link is known
	const esc = (s: string) =>
		s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	const sources = sourcesOf(rows, year ?? null).map(({ label, href }) =>
		href
			? `<a class="underline" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`
			: esc(label)
	);

	return {
		hasData: rows.length > 0,
		raw: rows,
		table: {
			columns: tableColumns,
			rows: flat,
			filename: `emissionen-${university.slug}`
		},
		// Used in the CMS heading, e.g.
		// {{university}} stößt {{total}} t CO₂e im Jahr {{year}} aus{{#if hasReduction}}, eine Reduktion von −{{changePercent}} % seit {{firstYear}}{{/if}}{{#if hasIncrease}}, eine Zunahme von +{{changePercent}} % seit {{firstYear}}{{/if}}.
		// ({{#if}} blocks cannot be nested, hence two flags.)
		placeholders: {
			university: university.name,
			universityShort: university.short_name ?? university.name,
			year: year ?? '',
			total: total !== null ? formatNumber(total, 0) : '–',
			firstYear: first ?? '',
			changePercent: change !== null ? formatNumber(Math.abs(change) * 100, 0) : '',
			hasReduction: change !== null && change <= 0,
			hasIncrease: change !== null && change > 0,
			students: university.students !== null ? formatNumber(university.students, 0) : '–',
			staff: university.staff !== null ? formatNumber(university.staff, 0) : '–',
			// Largest sectors / sub-sectors of the shown year, e.g.
			// "Die meisten Emissionen kamen aus {{topSubcategories}}." → "Fernwärme, Dienstreisen und Strom"
			...topPlaceholders(rows, year, accounting)
		},
		meta: {
			source: sources.join(', ') || undefined,
			updateDate: reviewed.sort().at(-1)
		}
	};
}

export async function fetchChartData({ fetch }: ChartFetchParams): Promise<ChartData | null> {
	const { universities, emissions } = await fetchUniversityData(fetch);
	if (!universities.length) return null;
	return buildChartData(universities[0], emissions, 'market_based');
}

import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { formatNumber } from '$lib/utils/formatters';
import type { ChartData, ChartFetchParams, TableColumn } from '$lib/components/charts/types';

// ── Types (mirror the Directus collection `universities_modal_split`) ──

export type Mode = 'foot' | 'bike' | 'public_transport' | 'car_motorcycle';
export type Group = 'students' | 'staff' | 'total';

export interface ModalSplitRow {
	year: number;
	respondent_group: Group;
	mode: Mode;
	/** percent; null = not available */
	value: number | null;
	note: string | null;
	source: string | null;
	source_link: string | null;
	university: {
		id: number;
		slug: string;
		name: string;
		short_name: string | null;
		/** may the website name this university? Only these can be selected. */
		show_name: boolean | null;
	};
}

export interface UniversityRef {
	slug: string;
	name: string;
	short_name: string | null;
}

/** One bar: a university's modal split for one respondent group */
export interface GroupSplit {
	group: Group;
	year: number;
	values: Record<Mode, number | null>;
	/** foot + bike + public transport (percent) */
	sustainable: number;
	note: string | null;
}

// ── Labels & colours (same palette and icons as the modalSplit chart) ──

export const MODES: Array<{ key: Mode; label: string; icon: string; color: string }> = [
	{ key: 'foot', label: 'Zu Fuß', icon: 'on_foot', color: '#0369a1' },
	{ key: 'bike', label: 'Fahrrad', icon: 'bicycle', color: '#0891b2' },
	{ key: 'public_transport', label: 'Öffentlicher Verkehr', icon: 'public_transport', color: '#ca8a04' },
	{ key: 'car_motorcycle', label: 'Auto/Motorrad', icon: 'car', color: '#be185d' }
];

export const GROUP_LABELS: Record<Group, string> = {
	students: 'Studierende',
	staff: 'Bedienstete',
	total: 'Gesamt'
};

// ── Data loading ──

export async function fetchModalSplitData(fetchFn: typeof globalThis.fetch): Promise<ModalSplitRow[]> {
	const directus = getDirectusInstance(fetchFn);
	const rows = await directus.request(
		readItems('universities_modal_split', {
			fields: [
				'year',
				'respondent_group',
				'mode',
				'value',
				'note',
				'source',
				'source_link',
				'university.id',
				'university.slug',
				'university.name',
				'university.short_name',
				'university.show_name'
			],
			limit: -1
		})
	);
	return rows as unknown as ModalSplitRow[];
}

// ── Helpers ──

/** Universities the website may name (show_name), sorted by name – the only ones that can be selected */
export function namedUniversities(rows: ModalSplitRow[]): UniversityRef[] {
	const unis = new Map<string, UniversityRef>();
	for (const r of rows) {
		if (r.university.show_name) unis.set(r.university.slug, r.university);
	}
	return [...unis.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Survey of a group in one year – by default the newest (a university may report several survey years) */
const splitOf = (list: ModalSplitRow[], group: Group, year?: number): GroupSplit | null => {
	const ofGroup = list.filter((r) => r.respondent_group === group);
	if (!ofGroup.length) return null;
	const pick = year ?? Math.max(...ofGroup.map((r) => r.year));
	const own = ofGroup.filter((r) => r.year === pick);
	if (!own.length) return null;
	const values = Object.fromEntries(MODES.map((m) => [m.key, null])) as Record<Mode, number | null>;
	for (const r of own) values[r.mode] = r.value;
	return {
		group,
		year: own[0].year,
		values,
		sustainable: (values.foot ?? 0) + (values.bike ?? 0) + (values.public_transport ?? 0),
		note: own.find((r) => r.note)?.note ?? null
	};
};

/** Bars of one university: students and staff, or one combined bar if only "total" is reported */
export function universitySplits(rows: ModalSplitRow[], slug: string): GroupSplit[] {
	const list = rows.filter((r) => r.university.slug === slug);
	return (['students', 'staff', 'total'] as Group[])
		.map((g) => splitOf(list, g))
		.filter((s): s is GroupSplit => s !== null);
}

/** All surveys of one group of a university, newest first (for comparing survey years) */
export function groupHistory(rows: ModalSplitRow[], slug: string, group: Group): GroupSplit[] {
	const list = rows.filter((r) => r.university.slug === slug && r.respondent_group === group);
	return [...new Set(list.map((r) => r.year))]
		.sort((a, b) => b - a)
		.map((y) => splitOf(list, group, y))
		.filter((s): s is GroupSplit => s !== null);
}

/** Split for a group, falling back to the combined value ("total") */
const forGroup = (splits: GroupSplit[], group: 'students' | 'staff') =>
	splits.find((s) => s.group === group) ?? splits.find((s) => s.group === 'total') ?? null;

/** Average over all universities (each university counts once) for a group */
function averages(rows: ModalSplitRow[], group: 'students' | 'staff') {
	const slugs = [...new Set(rows.map((r) => r.university.slug))];
	const splits = slugs
		.map((slug) => forGroup(universitySplits(rows, slug), group))
		.filter((s): s is GroupSplit => s !== null);
	const avg = (pick: (s: GroupSplit) => number | null) => {
		const vals = splits.map(pick).filter((v): v is number => v !== null);
		return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
	};
	return {
		car: avg((s) => s.values.car_motorcycle),
		publicTransport: avg((s) => s.values.public_transport),
		sustainable: avg((s) => s.sustainable)
	};
}

// ── ChartData for the Card (table download, placeholders, source) ──

const pct = (v: unknown) => (typeof v === 'number' ? `${formatNumber(v, 0)} %` : '–');
const num = (v: number | null | undefined) => (v === null || v === undefined ? '–' : formatNumber(v, 0));

const tableColumns: TableColumn[] = [
	{ key: 'university', label: 'Hochschule', align: 'left' },
	{ key: 'group', label: 'Gruppe', align: 'left' },
	{ key: 'year', label: 'Erhebungsjahr', align: 'left' },
	{ key: 'foot', label: 'Zu Fuß', align: 'right', format: pct },
	{ key: 'bike', label: 'Fahrrad', align: 'right', format: pct },
	{ key: 'public_transport', label: 'Öffentlicher Verkehr', align: 'right', format: pct },
	{ key: 'car_motorcycle', label: 'Auto/Motorrad', align: 'right', format: pct }
];

/**
 * Card data for the selected university (falls back to the first named one).
 * Placeholders for the CMS heading/text, e.g.
 *   "{{bikePublicTransportFootStudents}} % der {{respondents}} der {{universityShort}} kamen {{year}} zu Fuß, mit dem Rad oder den Öffis."
 */
export function buildChartData(rows: ModalSplitRow[], slug?: string | null): ChartData {
	const named = namedUniversities(rows);
	const uni = named.find((u) => u.slug === slug) ?? named[0] ?? null;
	const splits = uni ? universitySplits(rows, uni.slug) : [];
	const students = forGroup(splits, 'students');
	const staff = forGroup(splits, 'staff');
	const avgStudents = averages(rows, 'students');
	const avgStaff = averages(rows, 'staff');
	// Download table and raw data: all survey years (the chart shows older ones on request)
	const surveys = uni ? splits.flatMap((s) => groupHistory(rows, uni.slug, s.group)) : [];
	const uniRows = uni ? rows.filter((r) => r.university.slug === uni.slug) : [];
	const sources = [...new Set(uniRows.map((r) => r.source).filter(Boolean))];

	return {
		hasData: splits.length > 0,
		raw: uniRows,
		table: {
			columns: tableColumns,
			rows: surveys.map((s) => ({
				university: uni?.name,
				group: GROUP_LABELS[s.group],
				year: s.year,
				...s.values
			})),
			filename: `modal-split-${uni?.slug ?? 'hochschule'}`
		},
		placeholders: {
			// selected university
			university: uni?.name ?? '',
			universityShort: uni?.short_name ?? uni?.name ?? '',
			// newest survey year of the selected university (changes with the selection)
			newestYear: splits.length ? Math.max(...splits.map((s) => s.year)) : '',
			year: splits.length ? Math.max(...splits.map((s) => s.year)) : '',
			// whom the "…Students" values describe ("… % der {{respondents}}"): some universities
			// only report one combined value for students and staff
			respondents: students?.group === 'total' ? 'Studierenden & Mitarbeiter:innen' : 'Studierenden',
			footStudents: num(students?.values.foot),
			bikeStudents: num(students?.values.bike),
			publicTransportStudents: num(students?.values.public_transport),
			carStudents: num(students?.values.car_motorcycle),
			bikePublicTransportFootStudents: num(students?.sustainable),
			footStaff: num(staff?.values.foot),
			bikeStaff: num(staff?.values.bike),
			publicTransportStaff: num(staff?.values.public_transport),
			carStaff: num(staff?.values.car_motorcycle),
			bikePublicTransportFootStaff: num(staff?.sustainable),
			// for comparison: average over all universities (each counts once)
			universities: new Set(rows.map((r) => r.university.slug)).size,
			avgCarStudents: num(avgStudents.car),
			avgPublicTransportStudents: num(avgStudents.publicTransport),
			avgBikePublicTransportFootStudents: num(avgStudents.sustainable),
			avgCarStaff: num(avgStaff.car),
			avgPublicTransportStaff: num(avgStaff.publicTransport),
			avgBikePublicTransportFootStaff: num(avgStaff.sustainable)
		},
		meta: { source: sources.join(', ') || undefined }
	};
}

export async function fetchChartData({ fetch }: ChartFetchParams): Promise<ChartData | null> {
	const rows = await fetchModalSplitData(fetch);
	if (!rows.length) return null;
	return buildChartData(rows);
}

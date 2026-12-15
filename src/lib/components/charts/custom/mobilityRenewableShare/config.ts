// Share of renewable energy in transport (Eurostat SHARES, Directus collection `mobility`), home country vs. others.
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { PUBLIC_VERSION } from '$env/static/public';
import { formatNumber } from '$lib/utils/formatters';
import type { ChartData, ChartFetchParams } from '$lib/components/charts/types';
import { EU_TARGET } from './constants';

export const HOME_ID = /^[a-z]{2}$/i.test(PUBLIC_VERSION ?? '') ? PUBLIC_VERSION.toUpperCase() : 'DE';
export const SOURCE = 'Eurostat SHARES';
export const NOTE = `EU-Ziel: mindestens ${EU_TARGET.value} % erneuerbare Energie im Verkehr bis ${EU_TARGET.year} – ${EU_TARGET.legalBasis}.`;

export type MobilityRow = {
	period: string | null;
	region: string | null;
	value: number | null;
};

type Country = {
	id: string;
	name_de: string | null;
};

export type YearRow = { year: number } & Record<string, number | null>;

/**
 * Pivots the long-format rows from the `mobility` table into one row per year
 * with one column per region (country code). Missing values stay `null`.
 */
export function pivotByYear(rows: MobilityRow[], regions: string[]): YearRow[] {
	const byYear = new Map<number, YearRow>();
	for (const r of rows) {
		if (!r.region || !regions.includes(r.region)) continue;
		const year = Number(r.period);
		if (!Number.isFinite(year)) continue;
		if (!byYear.has(year)) {
			const empty = { year } as YearRow;
			for (const id of regions) empty[id] = null;
			byYear.set(year, empty);
		}
		byYear.get(year)![r.region] = r.value ?? null;
	}
	return [...byYear.values()].sort((a, b) => a.year - b.year);
}

/** Latest year with a value for the given region */
export function latestPoint(rows: YearRow[], region: string): { year: number; value: number } | null {
	for (let i = rows.length - 1; i >= 0; i--) {
		const v = rows[i][region];
		if (v != null && Number.isFinite(v)) return { year: rows[i].year, value: v };
	}
	return null;
}

export async function loadRenewableShare(fetchFn: typeof fetch) {
	const directus = getDirectusInstance(fetchFn);
	const [mobility, countries] = await Promise.all([
		directus.request(
			readItems('mobility', {
				filter: { category: { _eq: 'share_renewable' } },
				fields: ['period', 'region', 'value'],
				limit: -1
			})
		),
		directus.request(readItems('countries', { fields: ['id', 'name_de'], limit: -1 }))
	]);
	const rows = mobility as MobilityRow[];
	const withData = new Set(rows.map((r) => r.region));
	const countryNames: Record<string, string> = {};
	for (const c of countries as Country[]) {
		if (withData.has(c.id)) countryNames[c.id] = c.name_de ?? c.id;
	}
	return { rows, countryNames };
}

// ---------- placeholders for the CMS text ----------
// {{latestYear}} {{latestValue}}  latest year and share of the home country · {{target}} EU target (%)
// {{countriesAhead}}           "Schweden, Finnland und die Niederlande"  (the top 3, highest first)
// {{countriesAheadMoreCount}}  "2" if more than 3 countries are ahead, otherwise empty
// {{countriesAheadCount}}      "3"   all EU countries ahead
// {{euAverage}}                "11,2"  EU-27 average in the same year
// e.g. "… hatten {{latestYear}} {{countriesAhead}}{{#if countriesAheadMoreCount}} und {{countriesAheadMoreCount}} weitere{{/if}}
//       einen höheren Anteil als Österreich."
const EU_MEMBERS = new Set([
	'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'EL', 'GR', 'ES', 'FI', 'FR', 'HR', 'HU', 'IE', 'IT',
	'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'
]);
// names that need an article in a sentence ("… und die Niederlande")
const WITH_ARTICLE: Record<string, string> = {
	Niederlande: 'die Niederlande',
	Slowakei: 'die Slowakei',
	'Tschechische Republik': 'die Tschechische Republik'
};
const joinNames = (names: string[]) =>
	names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`;

export function textPlaceholders(rows: MobilityRow[], countryNames: Record<string, string>): Record<string, string> {
	const homeLatest = latestPoint(pivotByYear(rows, [HOME_ID]), HOME_ID);
	if (!homeLatest) return {};
	const year = String(homeLatest.year);
	const ahead = rows
		.filter((r) => String(r.period) === year && r.region && EU_MEMBERS.has(r.region) && r.region !== HOME_ID)
		.filter((r) => r.value != null && Number(r.value) > homeLatest.value)
		.sort((a, b) => Number(b.value) - Number(a.value))
		.map((r) => countryNames[r.region!] ?? r.region!);
	const euAverage = rows.find((r) => String(r.period) === year && (r.region === 'EU27_2020' || r.region === 'EU'));
	return {
		latestYear: year,
		latestValue: formatNumber(homeLatest.value, 1),
		target: String(EU_TARGET.value),
		countriesAhead: joinNames(ahead.slice(0, 3).map((n) => WITH_ARTICLE[n] ?? n)),
		countriesAheadMoreCount: ahead.length > 3 ? String(ahead.length - 3) : '',
		countriesAheadCount: String(ahead.length),
		euAverage: euAverage?.value != null ? formatNumber(Number(euAverage.value), 1) : ''
	};
}

/** table of the shown countries + placeholders; index.svelte calls it with the current selection */
export function buildChartData(
	rows: MobilityRow[],
	countryNames: Record<string, string>,
	ids: string[] = [HOME_ID]
): ChartData {
	const cell = (v: any) => (typeof v === 'number' ? formatNumber(v, 1) : '–');
	const tableRows = pivotByYear(rows, ids);
	return {
		raw: tableRows,
		table: {
			columns: [
				{ key: 'year', label: 'Jahr', align: 'left' },
				...ids.map((id) => ({ key: id, label: `${countryNames[id] ?? id} (%)`, align: 'right' as const, format: cell }))
			],
			rows: tableRows,
			filename: 'erneuerbare_im_verkehr'
		},
		placeholders: textPlaceholders(rows, countryNames),
		meta: { source: SOURCE, note: NOTE }
	};
}

export async function fetchChartData({ fetch }: ChartFetchParams): Promise<ChartData | null> {
	const { rows, countryNames } = await loadRenewableShare(fetch);
	return rows.length ? buildChartData(rows, countryNames) : null;
}

import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import type { ChartData, TableColumn } from '../../types';
import { formatNumber, formatDate } from '$lib/utils/formatters';

export type Country = 'AT' | 'DE';
export type Unit = 'pct' | 'twh';

export const COUNTRY_LABEL: Record<Country, string> = { AT: 'Österreich', DE: 'Deutschland' };
/** Strategic gas reserve of the Republic of Austria – part of the Austrian storage total. */
export const AT_STRATEGIC_RESERVE_TWH = 20;
/** Years before the previous one that form the comparison range */
export const RANGE_YEARS = 5;

export interface StorageRow {
	country: Country;
	date: string;
	full: number | null;
	gas_in_storage: number | null;
	working_gas_volume: number | null;
}

/** One point per calendar day (leap-year grid, so 29 Feb has its own slot). */
export interface DayPoint {
	x: number;
	month: number;
	day: number;
	current: number | null;
	previous: number | null;
	rangeMin: number | null;
	rangeMax: number | null;
}

export interface StorageSeries {
	country: Country;
	unit: Unit;
	currentYear: number;
	previousYear: number;
	rangeFrom: number;
	rangeTo: number;
	points: DayPoint[];
	latest: StorageRow | null;
	sameDayLastYear: StorageRow | null;
}

const REF_YEAR = 2000; // leap year
const MS_DAY = 86_400_000;

export function dayIndex(date: string): number {
	const [, m, d] = date.split('-').map(Number);
	return Math.round((Date.UTC(REF_YEAR, m - 1, d) - Date.UTC(REF_YEAR, 0, 1)) / MS_DAY);
}

export function dayFromIndex(x: number): { month: number; day: number } {
	const d = new Date(Date.UTC(REF_YEAR, 0, 1) + x * MS_DAY);
	return { month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** x positions of the first day of each month, for axis labels */
export const MONTH_STARTS = Array.from({ length: 12 }, (_, i) =>
	Math.round((Date.UTC(REF_YEAR, i, 1) - Date.UTC(REF_YEAR, 0, 1)) / MS_DAY)
);

export async function loadStorage(fetchFn: typeof fetch, years = RANGE_YEARS + 2): Promise<StorageRow[]> {
	const from = `${new Date().getFullYear() - years + 1}-01-01`;
	const directus = getDirectusInstance(fetchFn);
	const rows = (await directus.request(
		readItems('gas_storage', {
			filter: { date: { _gte: from } },
			fields: ['country', 'date', 'full', 'gas_in_storage', 'working_gas_volume'],
			sort: ['date'],
			limit: -1
		})
	)) as StorageRow[];
	return rows.map((r) => ({ ...r, date: r.date.slice(0, 10) }));
}

const value = (r: StorageRow, unit: Unit) => (unit === 'pct' ? r.full : r.gas_in_storage);

export function buildSeries(rows: StorageRow[], country: Country, unit: Unit): StorageSeries | null {
	const own = rows.filter((r) => r.country === country && value(r, unit) != null);
	if (!own.length) return null;

	const latest = own[own.length - 1];
	const currentYear = Number(latest.date.slice(0, 4));
	const previousYear = currentYear - 1;
	const rangeTo = previousYear - 1;
	const rangeFrom = rangeTo - RANGE_YEARS + 1;

	const points: DayPoint[] = Array.from({ length: 366 }, (_, x) => ({
		x,
		...dayFromIndex(x),
		current: null,
		previous: null,
		rangeMin: null,
		rangeMax: null
	}));
	for (const r of own) {
		const year = Number(r.date.slice(0, 4));
		const p = points[dayIndex(r.date)];
		const v = value(r, unit)!;
		if (year === currentYear) p.current = v;
		else if (year === previousYear) p.previous = v;
		else if (year >= rangeFrom && year <= rangeTo) {
			p.rangeMin = p.rangeMin == null ? v : Math.min(p.rangeMin, v);
			p.rangeMax = p.rangeMax == null ? v : Math.max(p.rangeMax, v);
		}
	}
	// 29 Feb exists only in leap years: bridge it so lines and band have no notch
	const feb29 = points[dayIndex('2000-02-29')];
	const feb28 = points[dayIndex('2000-02-28')];
	const mar1 = points[dayIndex('2000-03-01')];
	for (const k of ['current', 'previous'] as const)
		if (feb29[k] == null && feb28[k] != null && mar1[k] != null) feb29[k] = (feb28[k]! + mar1[k]!) / 2;
	if (feb28.rangeMin != null) {
		feb29.rangeMin = Math.min(feb29.rangeMin ?? Infinity, feb28.rangeMin);
		feb29.rangeMax = Math.max(feb29.rangeMax ?? -Infinity, feb28.rangeMax!);
	}

	const lastYearDate = `${previousYear}${latest.date.slice(4)}`;
	const sameDayLastYear = own.find((r) => r.date === lastYearDate) ?? null;

	return { country, unit, currentYear, previousYear, rangeFrom, rangeTo, points, latest, sameDayLastYear };
}

export const fmtPct = (v: number | null | undefined) => (v == null ? '–' : `${formatNumber(v, 1)} %`);
export const fmtTwh = (v: number | null | undefined) => (v == null ? '–' : `${formatNumber(v, 1)} TWh`);

export function buildStorageChartData(rows: StorageRow[], country: Country): ChartData | null {
	const own = rows.filter((r) => r.country === country);
	if (!own.length) return null;
	const latest = own[own.length - 1];
	const pct = buildSeries(rows, country, 'pct');
	const lastYear = pct?.sameDayLastYear;

	const columns: TableColumn[] = [
		{ key: 'date', label: 'Gastag', align: 'left', format: (v) => formatDate(String(v)) },
		{ key: 'full', label: 'Füllstand (%)', align: 'right', format: (v) => (v == null ? '–' : formatNumber(Number(v), 2)) },
		{ key: 'gas_in_storage', label: 'Speicherstand (TWh)', align: 'right', format: (v) => (v == null ? '–' : formatNumber(Number(v), 2)) },
		{ key: 'working_gas_volume', label: 'Speicherkapazität (TWh)', align: 'right', format: (v) => (v == null ? '–' : formatNumber(Number(v), 1)) }
	];
	const tableRows = [...own].reverse();

	return {
		raw: own,
		table: { columns, rows: tableRows, filename: `gasspeicher_${country.toLowerCase()}` },
		placeholders: {
			country: COUNTRY_LABEL[country],
			lastDate: formatDate(latest.date),
			lastFull: formatNumber(latest.full ?? NaN, 1),
			lastTwh: formatNumber(latest.gas_in_storage ?? NaN, 1),
			capacityTwh: formatNumber(latest.working_gas_volume ?? NaN, 0),
			lastYearFull: lastYear ? formatNumber(lastYear.full ?? NaN, 1) : null,
			diffToLastYear:
				lastYear?.full != null && latest.full != null ? formatNumber(latest.full - lastYear.full, 1) : null
		},
		meta: { source: 'GIE AGSI+', updateDate: formatDate(latest.date) }
	};
}

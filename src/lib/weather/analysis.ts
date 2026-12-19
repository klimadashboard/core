// Pure computations on daily station data, shared by the weather charts.
// Rows are sorted by date; dates are compared as strings (YYYY-MM-DD / MM-DD), which is
// far cheaper than parsing them on every pass.

import { IS_DE, REFERENCE_PERIODS } from './config';
import type { DailyRow } from './types';

// ---------------------------------------------------------------------------
// Climate indices (Sommertage, Hitzetage, …)
// Colours keep 4.5:1 contrast with white text (card headers).
// ---------------------------------------------------------------------------

export interface ClimateIndex {
	key: string;
	label: string;
	/** Dative plural for "Anzahl an …" */
	labelDative: string;
	description: string;
	color: string;
	field: 'tmin' | 'tmax' | 'snow';
	test: (d: DailyRow) => boolean;
}

const tmax = (d: DailyRow) => d.tmax ?? NaN;
const tmin = (d: DailyRow) => d.tmin ?? NaN;

/** Snow cover day (at least 1 cm): a climate index tile on .de, the snow chart's count everywhere */
export const SNOW_COVER_INDEX: ClimateIndex = {
	key: 'snowCoverDay',
	label: 'Schneedeckentage',
	labelDative: 'Schneedeckentagen',
	description: 'mindestens 1 cm Schnee',
	color: '#3F72A3',
	field: 'snow',
	test: (d) => (d.snow ?? 0) >= 1
};

export const CLIMATE_INDICES: ClimateIndex[] = [
	{ key: 'summerDay', label: 'Sommertage', labelDative: 'Sommertagen', description: 'mindestens 25 °C', color: '#AD5A1C', field: 'tmax', test: (d) => tmax(d) >= 25 },
	{ key: 'heatDay', label: 'Hitzetage', labelDative: 'Hitzetagen', description: 'mindestens 30 °C', color: '#C2412B', field: 'tmax', test: (d) => tmax(d) >= 30 },
	...(!IS_DE
		? [{ key: 'extremeHeatDay', label: 'Wüstentage', labelDative: 'Wüstentagen', description: 'mindestens 35 °C', color: '#B91C1C', field: 'tmax' as const, test: (d: DailyRow) => tmax(d) >= 35 }]
		: []),
	{ key: 'tropicalNight', label: 'Tropennächte', labelDative: 'Tropennächten', description: 'nicht kühler als 20 °C', color: '#B33965', field: 'tmin', test: (d) => tmin(d) >= 20 },
	{ key: 'frostDay', label: 'Frosttage', labelDative: 'Frosttagen', description: 'zwischenzeitlich unter 0 °C', color: '#237886', field: 'tmin', test: (d) => tmin(d) < 0 },
	...(IS_DE ? [SNOW_COVER_INDEX] : []),
	{ key: 'iceDay', label: 'Eistage', labelDative: 'Eistagen', description: 'nie über 0 °C', color: '#004989', field: 'tmax', test: (d) => tmax(d) < 0 }
];

export const getIndex = (key: string) => CLIMATE_INDICES.find((i) => i.key === key) ?? CLIMATE_INDICES[0];

// ---------------------------------------------------------------------------
// Calendar helpers
// ---------------------------------------------------------------------------

export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysInYear = (y: number) => (isLeap(y) ? 366 : 365);
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const daysInMonth = (y: number, m: number) => (m === 2 && isLeap(y) ? 29 : MONTH_DAYS[m - 1]);

/** Days from 1 January up to and including MM-DD */
export function dayOfYear(year: number, md: string): number {
	const [m, d] = md.split('-').map(Number);
	let n = d;
	for (let i = 1; i < m; i++) n += daysInMonth(year, i);
	return m === 2 && d === 29 && !isLeap(year) ? n - 1 : n;
}

export const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** "D.M." for an MM-DD string */
export const formatMd = (md: string) => `${+md.slice(3, 5)}.${+md.slice(0, 2)}.`;
/** "D. Monat YYYY" for a YYYY-MM-DD string */
export const formatDateLong = (date: string) => `${+date.slice(8, 10)}. ${MONTH_NAMES[+date.slice(5, 7) - 1]} ${date.slice(0, 4)}`;

/** Reference periods fully covered by the data */
export function availablePeriods(rows: DailyRow[]): Array<[number, number]> {
	if (!rows.length) return [];
	const first = rows[0].date;
	const lastYear = rows[rows.length - 1].year;
	return REFERENCE_PERIODS.filter(([start, end]) => first <= `${start}-01-01` && end < lastYear);
}

// ---------------------------------------------------------------------------
// Climate index counts per year
// ---------------------------------------------------------------------------

export interface YearCount {
	year: number;
	/** Days meeting the index, null without any valid measurement */
	value: number | null;
	/** Days without a measurement of the index field */
	missing: number;
	incomplete: boolean;
	/** Year still running (last year in the data) */
	current: boolean;
	/** Finished year without data or with too many missing days: drawn as 0 with a gap marker */
	gap: boolean;
	/** Value to plot (0 for gaps) */
	plot: number;
}

/** Years with more missing days than this count as incomplete */
export const MAX_MISSING_DAYS = 5;

/**
 * Days per year meeting `index`. With `untilMd` only days up to that day of the year count
 * (to compare a running year with earlier years up to the same day).
 */
export function countPerYear(rows: DailyRow[], index: ClimateIndex, untilMd: string | null = null): YearCount[] {
	if (!rows.length) return [];
	const byYear = new Map<number, { count: number; valid: number }>();
	for (const d of rows) {
		if (untilMd && d.md > untilMd) continue;
		let e = byYear.get(d.year);
		if (!e) byYear.set(d.year, (e = { count: 0, valid: 0 }));
		if (d[index.field] == null) continue;
		e.valid++;
		if (index.test(d)) e.count++;
	}
	const last = rows[rows.length - 1];
	const result: YearCount[] = [];
	for (let year = rows[0].year; year <= last.year; year++) {
		const e = byYear.get(year) ?? { count: 0, valid: 0 };
		const current = year === last.year;
		const cutoff = current ? last.md : untilMd;
		const expected = cutoff ? dayOfYear(year, cutoff) : daysInYear(year);
		const missing = Math.max(0, expected - e.valid);
		const value = e.valid ? e.count : null;
		const incomplete = missing > MAX_MISSING_DAYS;
		const gap = !current && (value == null || incomplete);
		result.push({ year, value, missing, incomplete, current, gap, plot: gap ? 0 : (value ?? 0) });
	}
	// Start at the first year with measurements; later years without data stay on the axis as gaps
	const first = result.findIndex((r) => r.value != null);
	return first === -1 ? [] : result.slice(first);
}

/** Consecutive gap years merged into runs, each marked once along the x axis */
export function gapRuns(rows: Array<{ year: number; gap: boolean }>): Array<{ start: number; end: number }> {
	const runs: Array<{ start: number; end: number }> = [];
	for (const r of rows) {
		if (!r.gap) continue;
		const last = runs[runs.length - 1];
		if (last && last.end === r.year - 1) last.end = r.year;
		else runs.push({ start: r.year, end: r.year });
	}
	return runs;
}

// ---------------------------------------------------------------------------
// Recent events (headline)
// ---------------------------------------------------------------------------

export interface RecentEvent {
	kind: 'heatWave' | 'heatDay' | 'summerDay' | 'frostDay' | 'none';
	day?: DailyRow;
	/** Consecutive heat days up to the last measurement */
	streak?: number;
	/** How many such days this year so far, including `day` */
	countThisYear?: number;
	/** Days between the event and the last measurement */
	daysAgo?: number;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** What happened lately at the station, for the headline of the climate index chart */
export function recentEvent(rows: DailyRow[]): RecentEvent {
	if (!rows.length) return { kind: 'none' };
	const last = rows[rows.length - 1];
	const heat = getIndex('heatDay');
	const summer = getIndex('summerDay');
	const frost = getIndex('frostDay');

	let streak = 0;
	for (let i = rows.length - 1; i >= 0 && heat.test(rows[i]); i--) streak++;

	const findLast = (test: (d: DailyRow) => boolean) => {
		for (let i = rows.length - 1; i >= 0 && rows[i].year >= last.year - 1; i--) if (test(rows[i])) return rows[i];
		return undefined;
	};
	const countYear = (test: (d: DailyRow) => boolean, year: number) => {
		let n = 0;
		for (let i = rows.length - 1; i >= 0 && rows[i].year >= year; i--) if (rows[i].year === year && test(rows[i])) n++;
		return n;
	};

	if (streak > 2) return { kind: 'heatWave', day: last, streak, countThisYear: countYear(heat.test, last.year) };

	const RECENT = 10;
	const lastHeat = findLast(heat.test);
	if (lastHeat && daysBetween(lastHeat.date, last.date) < RECENT)
		return { kind: 'heatDay', day: lastHeat, countThisYear: countYear(heat.test, lastHeat.year), daysAgo: daysBetween(lastHeat.date, last.date) };

	const lastSummer = findLast(summer.test);
	if (lastSummer && daysBetween(lastSummer.date, last.date) < RECENT)
		return { kind: 'summerDay', day: lastSummer, countThisYear: countYear(summer.test, lastSummer.year), daysAgo: daysBetween(lastSummer.date, last.date) };

	const lastFrost = findLast(frost.test);
	if (lastFrost && daysBetween(lastFrost.date, last.date) < RECENT)
		return { kind: 'frostDay', day: lastFrost, countThisYear: countYear(frost.test, lastFrost.year), daysAgo: daysBetween(lastFrost.date, last.date) };

	return { kind: 'none' };
}

// ---------------------------------------------------------------------------
// Mean temperature: annual means and anomalies
// ---------------------------------------------------------------------------

export type Resolution = 'year' | 'season' | 'month';

export const SEASONS = [
	{ key: 0, label: 'Winter', months: [12, 1, 2] },
	{ key: 1, label: 'Frühling', months: [3, 4, 5] },
	{ key: 2, label: 'Sommer', months: [6, 7, 8] },
	{ key: 3, label: 'Herbst', months: [9, 10, 11] }
];

/**
 * Period a day belongs to: the year itself, the year in which a season ends
 * (December counts to the following winter), or the year of a month.
 * Returns null when the day isn't part of the requested season/month.
 */
function periodYear(d: DailyRow, resolution: Resolution, part: number): number | null {
	if (resolution === 'year') return d.year;
	if (resolution === 'month') return d.month === part ? d.year : null;
	if (!SEASONS[part].months.includes(d.month)) return null;
	return part === 0 && d.month === 12 ? d.year + 1 : d.year;
}

function expectedDays(year: number, resolution: Resolution, part: number): number {
	if (resolution === 'year') return daysInYear(year);
	if (resolution === 'month') return daysInMonth(year, part);
	return SEASONS[part].months.reduce((s, m) => s + daysInMonth(m === 12 ? year - 1 : year, m), 0);
}

export interface PeriodMean {
	year: number;
	label: string;
	mean: number | null;
	/** Share of days with a mean temperature */
	coverage: number;
}

/** Share of days a period needs to be counted */
export const MIN_COVERAGE = 0.9;

/** Mean temperature per year for the whole year, one season or one month; only finished periods */
export function periodMeans(rows: DailyRow[], resolution: Resolution, part = 0): PeriodMean[] {
	if (!rows.length) return [];
	const acc = new Map<number, { sum: number; n: number }>();
	for (const d of rows) {
		if (d.tmean == null) continue;
		const y = periodYear(d, resolution, part);
		if (y == null) continue;
		let e = acc.get(y);
		if (!e) acc.set(y, (e = { sum: 0, n: 0 }));
		e.sum += d.tmean;
		e.n++;
	}
	const last = rows[rows.length - 1];
	const result: PeriodMean[] = [];
	for (const [year, { sum, n }] of [...acc].sort((a, b) => a[0] - b[0])) {
		if (!periodFinished(year, resolution, part, last)) continue;
		const coverage = n / expectedDays(year, resolution, part);
		const label =
			resolution === 'year'
				? String(year)
				: resolution === 'month'
					? `${MONTH_NAMES[part - 1]} ${year}`
					: part === 0
						? `Winter ${year - 1}/${String(year).slice(2)}`
						: `${SEASONS[part].label} ${year}`;
		result.push({ year, label, mean: coverage >= MIN_COVERAGE ? sum / n : null, coverage });
	}
	return result;
}

function periodFinished(year: number, resolution: Resolution, part: number, last: DailyRow): boolean {
	const lastMonth = resolution === 'year' ? 12 : resolution === 'month' ? part : SEASONS[part].months[2];
	const endMd = `${String(lastMonth).padStart(2, '0')}-${daysInMonth(year, lastMonth)}`;
	return `${year}-${endMd}` <= last.date;
}

export interface Anomaly extends PeriodMean {
	/** Difference to the reference mean in °C */
	anomaly: number | null;
}

export function anomalies(means: PeriodMean[], [start, end]: [number, number]) {
	const ref = means.filter((m) => m.year >= start && m.year <= end && m.mean != null);
	const reference = ref.length >= 20 ? ref.reduce((s, m) => s + (m.mean ?? 0), 0) / ref.length : null;
	const values: Anomaly[] = means.map((m) => ({
		...m,
		anomaly: reference != null && m.mean != null ? m.mean - reference : null
	}));
	return { reference, values };
}

/** Rolling mean over `window` consecutive years (null where data is missing) */
export function rollingMean(means: PeriodMean[], window: number): Array<{ year: number; value: number | null }> {
	const byYear = new Map(means.map((m) => [m.year, m.mean]));
	return means.map(({ year }) => {
		if (year - window + 1 < means[0].year) return { year, value: null };
		let sum = 0;
		let n = 0;
		for (let y = year - window + 1; y <= year; y++) {
			const v = byYear.get(y);
			if (v != null) {
				sum += v;
				n++;
			}
		}
		return { year, value: n >= window * 0.8 ? sum / n : null };
	});
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

export function topDays(rows: DailyRow[], field: 'tmax' | 'tmin', order: 'desc' | 'asc', n = 10): DailyRow[] {
	const valid = rows.filter((d) => d[field] != null);
	valid.sort((a, b) => (order === 'desc' ? b[field]! - a[field]! : a[field]! - b[field]!));
	return valid.slice(0, n);
}

export interface YearExtreme {
	year: number;
	/** The year's most extreme value of the field, null without measurements */
	value: number | null;
	/** Day on which it was measured */
	date: string | null;
	/** More than MAX_MISSING_DAYS × 3 days missing: the extreme may be missed */
	incomplete: boolean;
	/** The running year (measured up to the last day of data) */
	current: boolean;
}

/** Each year's highest (order 'desc') or lowest ('asc') value of a field, every year on the axis */
export function yearExtremes(rows: DailyRow[], field: 'tmax' | 'tmin', order: 'desc' | 'asc'): YearExtreme[] {
	if (!rows.length) return [];
	const byYear = new Map<number, { best: DailyRow | null; valid: number }>();
	for (const d of rows) {
		let e = byYear.get(d.year);
		if (!e) byYear.set(d.year, (e = { best: null, valid: 0 }));
		const v = d[field];
		if (v == null) continue;
		e.valid++;
		if (!e.best || (order === 'desc' ? v > e.best[field]! : v < e.best[field]!)) e.best = d;
	}
	const last = rows[rows.length - 1];
	const result: YearExtreme[] = [];
	for (let year = rows[0].year; year <= last.year; year++) {
		const e = byYear.get(year);
		const current = year === last.year;
		const expected = current ? dayOfYear(year, last.md) : daysInYear(year);
		const missing = Math.max(0, expected - (e?.valid ?? 0));
		result.push({
			year,
			value: e?.best?.[field] ?? null,
			date: e?.best?.date ?? null,
			incomplete: missing > MAX_MISSING_DAYS * 3,
			current
		});
	}
	return result;
}

/** Day of the year (ignoring the year) on which a test was first met, across all years */
export function earliestInYear(rows: DailyRow[], test: (d: DailyRow) => boolean): DailyRow | null {
	let best: DailyRow | null = null;
	for (const d of rows) if (test(d) && (!best || d.md < best.md)) best = d;
	return best;
}

export function latestInYear(rows: DailyRow[], test: (d: DailyRow) => boolean): DailyRow | null {
	let best: DailyRow | null = null;
	for (const d of rows) if (test(d) && (!best || d.md > best.md)) best = d;
	return best;
}

// ---------------------------------------------------------------------------
// Snow: winters (July–June)
// ---------------------------------------------------------------------------

export interface Winter {
	/** Year the winter starts in (2020 for 2020/21) */
	year: number;
	label: string;
	/** Days with at least 1 cm snow cover */
	snowDays: number;
	/** Sum of daily increases in snow height (approximate fresh snow), cm */
	freshSnow: number;
	/** Highest snow height, cm */
	maxHeight: number;
	/**
	 * Finished winter in which a core month (November–April) misses the WMO completeness
	 * criteria for snow: drawn as 0 with a gap marker
	 */
	gap: boolean;
	/** Value to plot (0 for gaps) */
	plot: number;
	current: boolean;
}

export const winterLabel = (year: number) => `${year}/${String(year + 1).slice(2)}`;

const CORE_MONTHS = [11, 12, 1, 2, 3, 4];

/**
 * Snow per winter (July–June), from the first winter with snow measurements to the running one;
 * winters without (enough) measurements stay on the axis as gaps. `monthValid` tells whether a
 * month meets the WMO completeness criteria for snow (see climateNormals.ts).
 */
export function winters(rows: DailyRow[], monthValid: (year: number, month: number) => boolean): Winter[] {
	if (!rows.length) return [];
	const acc = new Map<number, { snowDays: number; fresh: number; max: number; measured: number; prev: number | null }>();
	for (const d of rows) {
		const year = d.month >= 7 ? d.year : d.year - 1;
		let e = acc.get(year);
		if (!e) acc.set(year, (e = { snowDays: 0, fresh: 0, max: 0, measured: 0, prev: null }));
		if (d.snow == null) {
			e.prev = null;
			continue;
		}
		e.measured++;
		if (d.snow >= 1) e.snowDays++;
		if (d.snow > e.max) e.max = d.snow;
		if (e.prev != null && d.snow > e.prev) e.fresh += d.snow - e.prev;
		e.prev = d.snow;
	}
	const last = rows[rows.length - 1];
	const currentYear = last.month >= 7 ? last.year : last.year - 1;
	const firstYear = [...acc].filter(([, e]) => e.measured).map(([y]) => y).sort((a, b) => a - b)[0];
	if (firstYear == null) return [];
	const result: Winter[] = [];
	for (let year = firstYear; year <= currentYear; year++) {
		const e = acc.get(year);
		const current = year === currentYear;
		const gap = !current && (!e?.measured || CORE_MONTHS.some((m) => !monthValid(m >= 7 ? year : year + 1, m)));
		const snowDays = e?.snowDays ?? 0;
		result.push({
			year,
			label: winterLabel(year),
			snowDays,
			freshSnow: Math.round(e?.fresh ?? 0),
			maxHeight: e?.max ?? 0,
			gap,
			plot: gap ? 0 : snowDays,
			current
		});
	}
	return result;
}

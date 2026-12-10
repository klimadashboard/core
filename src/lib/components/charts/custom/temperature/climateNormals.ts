/**
 * Reference values (climate normals) for day counts such as summer days, heat days or frost days,
 * following WMO-No. 1203 "WMO Guidelines on the Calculation of Climate Normals" (2017 edition):
 *
 * - 4.3.1 (d) / 4.4.1 (d): the value of a single month is the share of observed days on which the
 *   event occurred. The month is missing if 11 or more days, or 5 or more consecutive days, are missing.
 * - 4.4.2: a monthly normal needs valid monthly values in at least 80 % of the years (24 of 30),
 *   with no additional consecutive-years criterion.
 * - 4.3.2 (c): the monthly normal is the mean share × the days in the month (February: 28.25).
 * - 4.3.3 (b): the annual normal is the sum of the 12 monthly normals; it is missing if any
 *   monthly normal is missing.
 */

export type DailyRow = Record<string, any>;
export type Period = [number, number];
export type IsDay = (key: string, d: DailyRow) => boolean;

type MonthStat = {
	observed: Record<string, number>;
	valid: Record<string, boolean>;
	events: Record<string, number>;
};
export type MonthlyStats = Map<number, MonthStat>;

// Field a day needs to be counted for each index
export const FIELD_BY_TYPE: Record<string, string> = {
	summerDay: 'tlmax',
	heatDay: 'tlmax',
	extremeHeatDay: 'tlmax',
	iceDay: 'tlmax',
	tropicalNight: 'tlmin',
	frostDay: 'tlmin',
	snowCoverDay: 'sh'
};
const FIELDS = ['tlmax', 'tlmin', 'sh'];
const TYPE_KEYS = Object.keys(FIELD_BY_TYPE);

// WMO standard (1961–1990, 1991–2020) and reference normals offered for comparison
export const REFERENCE_PERIODS: Period[] = [
	[1961, 1990],
	[1971, 2000],
	[1981, 2010],
	[1991, 2020]
];

const MAX_MISSING_DAYS = 10;
const MAX_CONSECUTIVE_MISSING_DAYS = 4;
const MIN_YEAR_SHARE = 0.8;
const NORMAL_MONTH_DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const monthKey = (year: number, month: number) => year * 12 + (month - 1);
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export const fieldForType = (typeKey: string): string => FIELD_BY_TYPE[typeKey] ?? 'tlmax';

/** Observed days, WMO validity and event counts for every month of the station record */
export function monthlyStats(rows: DailyRow[], isDay: IsDay): MonthlyStats {
	const raw = new Map<number, { present: Record<string, Uint8Array>; events: Record<string, number> }>();
	for (const d of rows) {
		const date = String(d.date);
		const year = Number(date.slice(0, 4));
		const month = Number(date.slice(5, 7));
		const day = Number(date.slice(8, 10));
		const key = monthKey(year, month);
		let entry = raw.get(key);
		if (!entry) {
			const size = daysInMonth(year, month);
			entry = {
				present: Object.fromEntries(FIELDS.map((f) => [f, new Uint8Array(size)])),
				events: Object.fromEntries(TYPE_KEYS.map((k) => [k, 0]))
			};
			raw.set(key, entry);
		}
		for (const f of FIELDS) {
			if (d[f] != null) entry.present[f][day - 1] = 1;
		}
		for (const k of TYPE_KEYS) {
			if (d[fieldForType(k)] != null && isDay(k, d)) entry.events[k]++;
		}
	}

	const stats: MonthlyStats = new Map();
	for (const [key, entry] of raw) {
		const observed: Record<string, number> = {};
		const valid: Record<string, boolean> = {};
		for (const f of FIELDS) {
			let count = 0;
			let run = 0;
			let longestGap = 0;
			for (const present of entry.present[f]) {
				if (present) {
					count++;
					run = 0;
				} else {
					run++;
					longestGap = Math.max(longestGap, run);
				}
			}
			const missing = entry.present[f].length - count;
			observed[f] = count;
			valid[f] = missing <= MAX_MISSING_DAYS && longestGap <= MAX_CONSECUTIVE_MISSING_DAYS;
		}
		stats.set(key, { observed, valid, events: entry.events });
	}
	return stats;
}

const minYears = ([start, end]: Period) => Math.ceil(MIN_YEAR_SHARE * (end - start + 1));

function validYears(stats: MonthlyStats, field: string, [start, end]: Period, month: number): number {
	let count = 0;
	for (let year = start; year <= end; year++) {
		if (stats.get(monthKey(year, month))?.valid[field]) count++;
	}
	return count;
}

/** True if every calendar month has valid values in at least 80 % of the period's years */
export function periodAvailable(stats: MonthlyStats, field: string, period: Period): boolean {
	for (let month = 1; month <= 12; month++) {
		if (validYears(stats, field, period, month) < minYears(period)) return false;
	}
	return true;
}

/**
 * Normal number of days per year for an index, or up to the given 'MM-DD' cutoff
 * (whole months before it, plus the cutoff month pro rata). Null if any month misses the criteria.
 */
export function countNormal(
	stats: MonthlyStats,
	typeKey: string,
	period: Period,
	cutoff?: string
): number | null {
	const field = fieldForType(typeKey);
	const [lastMonth, lastDay] = cutoff ? cutoff.split('-').map(Number) : [12, 31];
	let sum = 0;
	for (let month = 1; month <= lastMonth; month++) {
		const shares: number[] = [];
		for (let year = period[0]; year <= period[1]; year++) {
			const s = stats.get(monthKey(year, month));
			if (s?.valid[field] && s.observed[field] > 0) shares.push(s.events[typeKey] / s.observed[field]);
		}
		if (shares.length < minYears(period)) return null;
		const meanShare = shares.reduce((a, b) => a + b, 0) / shares.length;
		const days =
			month === lastMonth
				? Math.min(lastDay, NORMAL_MONTH_DAYS[month - 1])
				: NORMAL_MONTH_DAYS[month - 1];
		sum += meanShare * days;
	}
	return sum;
}

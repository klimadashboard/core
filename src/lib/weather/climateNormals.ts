/**
 * Reference values (climate normals) for day counts such as summer days, heat days, frost days
 * or snow cover days, following WMO-No. 1203 "WMO Guidelines on the Calculation of Climate
 * Normals" (2017 edition). Same method as the legacy temperature chart
 * (charts/custom/temperature/climateNormals.ts on main):
 *
 * - 4.3.1 (d) / 4.4.1 (d): the value of a single month is the share of observed days on which the
 *   event occurred. The month is missing if 11 or more days, or 5 or more consecutive days, are missing.
 * - 4.4.2: a monthly normal needs valid monthly values in at least 80 % of the years (24 of 30),
 *   with no additional consecutive-years criterion.
 * - 4.3.2 (c): the monthly normal is the mean share × the days in the month (February: 28.25).
 * - 4.3.3 (b): the annual normal is the sum of the 12 monthly normals; it is missing if any
 *   monthly normal is missing.
 */

import { REFERENCE_PERIODS } from './config';
import { CLIMATE_INDICES, SNOW_COVER_INDEX, daysInMonth, type ClimateIndex } from './analysis';
import type { DailyRow } from './types';

export type Period = [number, number];
export type Field = ClimateIndex['field'];

type MonthStat = {
	observed: Record<Field, number>;
	valid: Record<Field, boolean>;
	events: Record<string, number>;
};
export type MonthlyStats = Map<number, MonthStat>;

const FIELDS: Field[] = ['tmax', 'tmin', 'snow'];
// Every index the charts count; snow cover days are only a climate index tile on .de
const INDICES: ClimateIndex[] = CLIMATE_INDICES.some((i) => i.key === SNOW_COVER_INDEX.key)
	? CLIMATE_INDICES
	: [...CLIMATE_INDICES, SNOW_COVER_INDEX];

const MAX_MISSING_DAYS = 10;
const MAX_CONSECUTIVE_MISSING_DAYS = 4;
const MIN_YEAR_SHARE = 0.8;
const NORMAL_MONTH_DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const monthKey = (year: number, month: number) => year * 12 + (month - 1);

/** Observed days, WMO validity and event counts for every month of the station record */
export function monthlyStats(rows: DailyRow[]): MonthlyStats {
	const raw = new Map<number, { present: Record<Field, Uint8Array>; events: Record<string, number> }>();
	for (const d of rows) {
		const key = monthKey(d.year, d.month);
		let entry = raw.get(key);
		if (!entry) {
			const size = daysInMonth(d.year, d.month);
			entry = {
				present: { tmax: new Uint8Array(size), tmin: new Uint8Array(size), snow: new Uint8Array(size) },
				events: Object.fromEntries(INDICES.map((i) => [i.key, 0]))
			};
			raw.set(key, entry);
		}
		const day = +d.date.slice(8, 10);
		for (const f of FIELDS) if (d[f] != null) entry.present[f][day - 1] = 1;
		for (const i of INDICES) if (d[i.field] != null && i.test(d)) entry.events[i.key]++;
	}

	const stats: MonthlyStats = new Map();
	for (const [key, entry] of raw) {
		const observed = {} as Record<Field, number>;
		const valid = {} as Record<Field, boolean>;
		for (const f of FIELDS) {
			let count = 0;
			let run = 0;
			let longestGap = 0;
			for (const present of entry.present[f]) {
				if (present) {
					count++;
					run = 0;
				} else {
					longestGap = Math.max(longestGap, ++run);
				}
			}
			observed[f] = count;
			valid[f] = entry.present[f].length - count <= MAX_MISSING_DAYS && longestGap <= MAX_CONSECUTIVE_MISSING_DAYS;
		}
		stats.set(key, { observed, valid, events: entry.events });
	}
	return stats;
}

/** True if the month meets the WMO completeness criteria for the field */
export const monthValid = (stats: MonthlyStats, field: Field, year: number, month: number): boolean =>
	!!stats.get(monthKey(year, month))?.valid[field];

const minYears = ([start, end]: Period) => Math.ceil(MIN_YEAR_SHARE * (end - start + 1));

/** True if every calendar month has valid values in at least 80 % of the period's years */
export function periodAvailable(stats: MonthlyStats, field: Field, period: Period): boolean {
	for (let month = 1; month <= 12; month++) {
		let count = 0;
		for (let year = period[0]; year <= period[1]; year++) if (monthValid(stats, field, year, month)) count++;
		if (count < minYears(period)) return false;
	}
	return true;
}

/** Reference periods (oldest first) that meet the WMO criteria for all given fields */
export const referencePeriods = (stats: MonthlyStats, fields: Field[]): Period[] =>
	REFERENCE_PERIODS.filter((p) => fields.every((f) => periodAvailable(stats, f, p)));

/**
 * Normal number of days per year for an index, or up to the given 'MM-DD' cutoff
 * (whole months before it, plus the cutoff month pro rata). Null if any month misses the criteria.
 */
export function countNormal(stats: MonthlyStats, index: ClimateIndex, period: Period, cutoff?: string | null): number | null {
	const [lastMonth, lastDay] = cutoff ? cutoff.split('-').map(Number) : [12, 31];
	let sum = 0;
	for (let month = 1; month <= lastMonth; month++) {
		const shares: number[] = [];
		for (let year = period[0]; year <= period[1]; year++) {
			const s = stats.get(monthKey(year, month));
			if (s?.valid[index.field] && s.observed[index.field] > 0) shares.push(s.events[index.key] / s.observed[index.field]);
		}
		if (shares.length < minYears(period)) return null;
		const meanShare = shares.reduce((a, b) => a + b, 0) / shares.length;
		const days = month === lastMonth ? Math.min(lastDay, NORMAL_MONTH_DAYS[month - 1]) : NORMAL_MONTH_DAYS[month - 1];
		sum += meanShare * days;
	}
	return sum;
}

// $lib/components/charts/custom/storageExplorer/config.ts

import type { Region } from '$lib/utils/getRegion';
import { getAggregateCodes } from '$lib/utils/regionAggregation';
import type { TableColumn, ChartData } from '$lib/components/charts/types';
import { formatNumber } from '$lib/utils/formatters';
import { tickStep } from 'd3-array';

// ============================================================================
// TYPES
// ============================================================================

export type ViewMode = 'yearly' | 'cumulative';
export type MetricMode = 'power' | 'units';

export interface StorageCategory {
	key: string;
	label: string;
	color: string;
}

export interface StoragePeriodData {
	period: number | string;
	[key: string]: number | string | undefined;
}

export interface StorageApiResponse {
	by_period: StoragePeriodData[];
	categories: string[];
	update_date: string | null;
}

// ============================================================================
// CONSTANTS
// ============================================================================

/** Category display config — order matters for stacking (battery types only) */
export const categoryConfigs: StorageCategory[] = [
	{ key: 'heimspeicher', label: 'Heimspeicher', color: '#22c55e' },
	{ key: 'gewerbespeicher', label: 'Gewerbespeicher', color: '#3b82f6' },
	{ key: 'grossspeicher', label: 'Großspeicher', color: '#f97316' }
];

/** Earliest period to include for monthly data */
export const MONTHLY_START = '2020-01';

/** Number of recent months where late registrations are expected */
export const LATE_REGISTRATION_MONTHS = 3;

export type CapacityUnit = [divisor: number, label: string];

/**
 * One unit for a set of capacities (kWh) shown side by side, chosen by the smallest non-zero
 * value so none reads "0,12 GWh" next to "1.430 MWh".
 */
export function capacityUnit(values: number[]): CapacityUnit {
	const positive = values.filter((v) => v > 0);
	const min = positive.length ? Math.min(...positive) : 0;
	return min >= 1e6 ? [1e6, 'GWh'] : min >= 1e3 ? [1e3, 'MWh'] : [1, 'kWh'];
}

/**
 * Capacity (kWh) in German notation, in the given unit or – on its own, e.g. a total – the
 * one that fits its size. (formatCapacity in $lib/utils/formatters writes a decimal point.)
 */
export function formatCapacityDe(value: number, unit: CapacityUnit = capacityUnit([value])): string {
	const [div, label] = unit;
	const x = value / div;
	return `${formatNumber(x, div === 1 || x >= 100 ? 0 : x >= 10 ? 1 : 2)} ${label}`;
}

/** Top of the late-registration note above the plot (two lines of 10 px), = the charts' top margin */
export const NOTE_SPACE = 28;

/**
 * Upper y bound rounded up to the next axis tick (AxisY draws 5 ticks), so the topmost grid
 * line sits at the top of the plot. Chart's own .nice() uses ~10 ticks and can stop between
 * two grid lines (2.31 → 2.4 with lines at 2 and 2.5), leaving an empty band above the data.
 */
export function niceTop(max: number): number {
	const step = tickStep(0, max, 5);
	return step > 0 ? Math.ceil(max / step) * step : max;
}

/** Format a period value for display: "2020-01" → "Jan '20", number → "2020" */
export function formatPeriodLabel(period: number | string): string {
	if (typeof period === 'number') return String(period);
	const [year, month] = period.split('-');
	if (!year || !month) return String(period);
	const monthNames = [
		'Jan',
		'Feb',
		'Mär',
		'Apr',
		'Mai',
		'Jun',
		'Jul',
		'Aug',
		'Sep',
		'Okt',
		'Nov',
		'Dez'
	];
	return `${monthNames[parseInt(month, 10) - 1]} '${year.slice(2)}`;
}

/**
 * Sum monthly rows into years (rows must be sorted ascending): `added_*` fields are
 * summed, `cumulative_*` fields keep the value at the end of the year.
 */
export function aggregateToYears(rows: StoragePeriodData[]): StoragePeriodData[] {
	const years = new Map<number, StoragePeriodData>();
	for (const row of rows) {
		const year = periodYear(row.period);
		const agg = years.get(year) ?? { period: year };
		for (const [field, value] of Object.entries(row)) {
			if (field === 'period' || typeof value !== 'number') continue;
			agg[field] = field.includes('_cumulative_')
				? value
				: ((agg[field] as number | undefined) ?? 0) + value;
		}
		years.set(year, agg);
	}
	return [...years.values()];
}

/** Convert a period to a numeric value for linear scales: "2020-01" → timestamp */
export function periodToNumber(period: number | string): number {
	if (typeof period === 'number') return period;
	const [year, month] = period.split('-').map(Number);
	return new Date(year!, (month ?? 1) - 1, 1).getTime();
}

/** Map from API prefix to our config key */
function normalizeKey(apiKey: string): string {
	return apiKey.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue');
}

/** Get category config by normalized API key */
export function getCategoryConfig(apiKey: string): StorageCategory | undefined {
	const normalized = normalizeKey(apiKey);
	return categoryConfigs.find((c) => c.key === normalized);
}

/** Get active categories from the API response (only those with data) */
export function getActiveCategories(data: StoragePeriodData[]): StorageCategory[] {
	if (data.length === 0) return [];

	const activePrefixes = new Set<string>();

	for (const row of data) {
		for (const key of Object.keys(row)) {
			if (key === 'period') continue;
			// Extract prefix: e.g. "heimspeicher_added_power_kw" → "heimspeicher"
			const prefix = key.replace(/_(added|cumulative|removed)_(power_kw|capacity_kwh|units)$/, '');
			if (prefix !== key) {
				activePrefixes.add(prefix);
			}
		}
	}

	return categoryConfigs.filter((c) => activePrefixes.has(c.key));
}

/** Get value for a category from a row */
export function getValue(row: StoragePeriodData, categoryKey: string, metric: string): number {
	const key = `${categoryKey}_${metric}`;
	const val = row[key];
	return typeof val === 'number' ? val : 0;
}

// ============================================================================
// VIEW CONFIGURATION
// ============================================================================

export function getViewLabels(): Record<ViewMode, string> {
	return {
		yearly: 'Jährlicher Zubau',
		cumulative: 'Kumulativ'
	};
}

export function getViewIcons(): Record<ViewMode, string> {
	return {
		yearly: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
		cumulative: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`
	};
}

export function getMetricLabels(): Record<MetricMode, string> {
	return {
		power: 'Kapazität',
		units: 'Anzahl Anlagen'
	};
}

export function getMetricIcons(): Record<MetricMode, string> {
	return {
		power: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>`,
		units: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="6" height="10" rx="1"/><rect x="9" y="3" width="6" height="14" rx="1"/><rect x="16" y="5" width="6" height="12" rx="1"/></svg>`
	};
}

/** Get the data field suffix for a given view + metric combination */
export function getMetricField(viewMode: ViewMode, metricMode: MetricMode): string {
	const prefix = viewMode === 'yearly' ? 'added' : 'cumulative';
	const suffix = metricMode === 'power' ? 'capacity_kwh' : 'units';
	return `${prefix}_${suffix}`;
}

// ============================================================================
// DATA FETCHING
// ============================================================================

export async function fetchStorageData(
	region: Region | null,
	group: 'year' | 'month' = 'year'
): Promise<StorageApiResponse> {
	// The whole country is the endpoint's default: it knows no "de" and returns nothing for it
	const regionCode =
		region?.layer === 'country'
			? null
			: ((await getAggregateCodes(region)) ?? (region?.codeShort || region?.code));

	let url = `https://base.klimadashboard.org/get-storage-growth?group=${group}`;
	if (regionCode) url += `&region=${regionCode}`;

	const response = await fetch(url);
	if (!response.ok) throw new Error(`HTTP ${response.status}`);

	return await response.json();
}

// ============================================================================
// TABLE & CHART DATA
// ============================================================================

export function getTableColumns(activeCategories: StorageCategory[]): TableColumn[] {
	const cols: TableColumn[] = [{ key: 'period', label: 'Zeitraum', align: 'left' as const }];

	for (const cat of activeCategories) {
		cols.push({
			key: `${cat.key}_added_capacity_kwh`,
			label: `${cat.label} Zubau (kWh)`,
			align: 'right' as const,
			format: (v: number) => formatNumber(v)
		});
		cols.push({
			key: `${cat.key}_cumulative_capacity_kwh`,
			label: `${cat.label} Kumuliert (kWh)`,
			align: 'right' as const,
			format: (v: number) => formatNumber(v)
		});
	}

	return cols;
}

/** Returns a human-readable capacity string, auto-selecting kWh or MWh */
function formatCapacity(kwh: number): string {
	if (kwh >= 5000) return `${formatNumber(Math.round(kwh / 1000))} MWh`;
	return `${formatNumber(Math.round(kwh))} kWh`;
}

function formatUpdateDate(updateDate: string | null): string {
	if (!updateDate) return '';
	try {
		const date = new Date(updateDate);
		return date.toLocaleDateString('de-DE', {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric'
		});
	} catch {
		return updateDate;
	}
}

/** Extract the year from either a numeric period (2020) or a monthly string ("2020-01") */
function periodYear(period: number | string): number {
	if (typeof period === 'number') return period;
	return parseInt(period.split('-')[0]!, 10);
}

export function getPlaceholders(
	data: StoragePeriodData[],
	region: Region | null,
	activeCategories: StorageCategory[],
	updateDate: string | null
): Record<string, string | number> {
	const currentYear = new Date().getFullYear();
	const lastRow = data[data.length - 1];

	// Total cumulative across all categories
	let totalCumulativePower = 0;
	let totalCumulativeCapacity = 0;
	let totalCumulativeUnits = 0;

	for (const cat of activeCategories) {
		totalCumulativePower += getValue(lastRow || {}, cat.key, 'cumulative_power_kw');
		totalCumulativeCapacity += getValue(lastRow || {}, cat.key, 'cumulative_capacity_kwh');
		totalCumulativeUnits += getValue(lastRow || {}, cat.key, 'cumulative_units');
	}

	// This-year totals and best-year: aggregate monthly rows by year
	let totalAddedPowerThisYear = 0;
	let totalAddedCapacityThisYear = 0;
	let totalAddedUnitsThisYear = 0;
	const addedCapacityByYear: Record<number, number> = {};

	for (const row of data) {
		const year = periodYear(row.period);
		if (!addedCapacityByYear[year]) addedCapacityByYear[year] = 0;
		for (const cat of activeCategories) {
			const cap = getValue(row, cat.key, 'added_capacity_kwh');
			addedCapacityByYear[year] += cap;
			if (year === currentYear) {
				totalAddedPowerThisYear += getValue(row, cat.key, 'added_power_kw');
				totalAddedCapacityThisYear += cap;
				totalAddedUnitsThisYear += getValue(row, cat.key, 'added_units');
			}
		}
	}

	// Capacity at start of 2020: find the first row of 2020 and subtract its added value
	const first2020Row = data.find((d) => periodYear(d.period) === 2020);
	let startCapacity = 0;
	if (first2020Row) {
		for (const cat of activeCategories) {
			startCapacity +=
				getValue(first2020Row, cat.key, 'cumulative_capacity_kwh') -
				getValue(first2020Row, cat.key, 'added_capacity_kwh');
		}
	}

	// Best year: highest added capacity, excluding current (incomplete) year
	let bestYear = 0;
	let bestYearCapacity = 0;
	for (const [year, capacity] of Object.entries(addedCapacityByYear)) {
		const y = parseInt(year, 10);
		if (y === currentYear) continue;
		if (capacity > bestYearCapacity) {
			bestYearCapacity = capacity;
			bestYear = y;
		}
	}

	return {
		regionName: region?.name || 'Deutschland',
		// layer + label: withRegionPhrases() builds "im Landkreis Fürth" in the page language
		regionLayer: region?.layer ?? '',
		regionLayerLabel: region?.layer_label ?? '',
		currentYear,
		totalCumulativePowerKw: Math.round(totalCumulativePower),
		totalCumulativePowerMW: formatNumber(Math.round(totalCumulativePower / 1000)),
		totalCumulativeCapacity: formatCapacity(totalCumulativeCapacity),
		totalCumulativeUnits: formatNumber(totalCumulativeUnits),
		totalAddedPowerThisYearKw: Math.round(totalAddedPowerThisYear),
		totalAddedCapacityThisYear: formatCapacity(totalAddedCapacityThisYear),
		totalAddedUnitsThisYear: formatNumber(totalAddedUnitsThisYear),
		noUnitsThisYear: totalAddedUnitsThisYear === 0 ? 1 : 0,
		singleUnitThisYear: totalAddedUnitsThisYear === 1 ? 1 : 0,
		multipleUnitsThisYear: totalAddedUnitsThisYear > 1 ? 1 : 0,
		startCapacity: formatCapacity(startCapacity),
		bestYear,
		bestYearCapacity: formatCapacity(bestYearCapacity),
		updateDate: formatUpdateDate(updateDate)
	};
}

export function buildChartData(
	data: StoragePeriodData[],
	region: Region | null,
	activeCategories: StorageCategory[],
	updateDate: string | null,
	viewMode: ViewMode = 'yearly',
	/** Rows for the table/download, e.g. years for the bar view; placeholders always use `data` */
	tableRows: StoragePeriodData[] = data
): ChartData {
	return {
		raw: tableRows,
		table: {
			columns: getTableColumns(activeCategories),
			rows: tableRows,
			filename: `speicher-${viewMode === 'cumulative' ? 'kumuliert' : 'zubau-jaehrlich'}`
		},
		placeholders: getPlaceholders(data, region, activeCategories, updateDate),
		meta: {
			updateDate: updateDate || '',
			region
		},
		map: { energy: 'storage' }
	};
}

export { formatNumber };

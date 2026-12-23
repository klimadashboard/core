// $lib/components/charts/custom/carsDensity/config.ts

import type { Region } from '$lib/utils/getRegion';
import { withLayerLabel } from '$lib/utils/getRegion';
import type { TableColumn, ChartData, ChartFetchParams } from '$lib/components/charts/types';
import { readItem } from '@directus/sdk';
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { getRegions } from '$lib/utils/regions';
import { PUBLIC_VERSION } from '$env/static/public';
import { formatNumber as formatInt } from '$lib/utils/formatters';
import { PRIVACY_THRESHOLD } from '$lib/components/charts/utils/privacyFilter';
import { getAggregateMembers } from '$lib/utils/regionAggregation';
import {
	getPopulationSeries,
	getRegionPopulationSeries,
	populationInYear,
	withPopulation,
	withRegionPopulation,
	type PopulationPoint
} from '$lib/utils/population';
import { regionPhrases } from '$lib/utils/regionPhrase';

/**
 * Population year that goes with a car stock period: the population figure closest to the
 * stock's Stichtag. DE: stock on 01.01.YYYY ↔ population on 31.12.(YYYY−1), which counts for
 * year YYYY−1 in the population table. AT: stock on 31.12.YYYY ↔ population at the start of
 * YYYY+1 (population Stichtag 1.1.).
 */
const populationYearFor = (period: string | number): number =>
	PUBLIC_VERSION === 'de' ? Number(period) - 1 : Number(period) + 1;

// =============================================================================
// Types
// =============================================================================

export interface RawMobilityRecord {
	period: string;
	region: string;
	category: 'Privat' | 'Firmen' | 'Insgesamt';
	value: number;
	source?: string;
}

export interface RegionShape {
	code: string;
	code_short?: string;
	name: string;
	layer: string;
	layer_label?: string | null;
	country: string;
	population: number;
	center?: [number, number];
	parents?: Array<{ layer: string; id: string }>;
	id?: string;
}

export interface TimeSeriesPoint {
	period: string;
	value: number | null;
}

export interface RegionWithData extends RegionShape {
	cars: TimeSeriesPoint[];
	carsPer1000Inhabitants: TimeSeriesPoint[];
	/** Population used for the density of each period (shown in the table) */
	populationSeries?: TimeSeriesPoint[];
	carsPrivateShare: TimeSeriesPoint[];
	carsCompanyShare: TimeSeriesPoint[];
}

export interface CarDensityData {
	region: RegionWithData;
	national: RegionWithData;
	periods: string[];
	source: string;
	country: RegionShape;
	/** Whether any values were suppressed for data privacy */
	hasPrivacySuppression?: boolean;
}

// =============================================================================
// Color Configuration
// =============================================================================

/** Colors with light/dark mode variants for accessibility */
export const colors = {
	cars: { light: '#84112E', dark: '#FF8595' },
	carsLight: { light: '#B5173F', dark: '#F08CA3' },
	private: { light: '#B04C21', dark: '#E8844D' },
	privateLight: { light: '#D75D28', dark: '#F5A86A' },
	company: { light: '#DA9B34', dark: '#F5C563' },
	companyLight: { light: '#E5B870', dark: '#FFD88A' }
};

/** Helper to get color based on current theme */
export function getColor(
	colorKey: keyof typeof colors,
	isDark: boolean
): string {
	return isDark ? colors[colorKey].dark : colors[colorKey].light;
}

// =============================================================================
// Data Fetching
// =============================================================================

/** Fetch and process mobility data for a specific region */
export async function fetchData(
	fetchFn: typeof fetch,
	inputRegion: Region | null
): Promise<CarDensityData> {
	const directus = getDirectusInstance(fetchFn);
	const countryCode = PUBLIC_VERSION.toUpperCase();

	// Determine region code from Region object
	const regionCode = inputRegion
		? PUBLIC_VERSION === 'at'
			? inputRegion.code
			: (inputRegion.codeShort ?? inputRegion.code)
		: null;

	// German Bundesland / Deutschland: sum the Kreise directly
	if (
		countryCode === 'DE' &&
		inputRegion &&
		(inputRegion.layer === 'state' || inputRegion.layer === 'country')
	) {
		const summed = await fetchGermanDistrictSum(fetchFn, inputRegion);
		if (summed) return summed;
	}

	// Österreich and its Bundesländer: all Gemeinde rows (also old Gemeinde codes), for Österreich
	// the official total since 1937 where there is one
	if (
		countryCode === 'AT' &&
		inputRegion &&
		(inputRegion.layer === 'country' || inputRegion.layer === 'state')
	) {
		const austria = await fetchAustrianTotal(fetchFn, inputRegion);
		if (austria) return austria;
	}

	// Build filter for mobility data - only fetch for specific region if provided
	const mobilityFilter: any = {
		country: { _eq: countryCode },
		category: { _in: ['Privat', 'Firmen', 'Insgesamt'] }
	};

	// If we have a specific region, only fetch data for that region
	// Otherwise fetch all for national aggregate
	if (regionCode) {
		mobilityFilter.region = { _eq: regionCode };
	}

	const fetchRows = (filter: any) =>
		directus.request(
			readItems<RawMobilityRecord>('mobility_cars', {
				filter,
				fields: ['period', 'region', 'category', 'value', 'source'],
				limit: -1
			})
		);

	// Kreisfreie Stadt (AGS xxxxx000): same area as its Kreis, whose series (KBA FZ 1.2) is longer
	// and more current than the municipal one (FZ 3), so use the Kreis rows when there are any
	const districtCode =
		countryCode === 'DE' && inputRegion?.layer === 'municipality' && /^\d{5}000$/.test(regionCode ?? '')
			? regionCode!.slice(0, 5)
			: null;
	const districtData = districtCode
		? await fetchRows({ ...mobilityFilter, region: { _eq: districtCode } })
		: [];

	// Fetch mobility data (filtered if region specified)
	let rawData = districtData.length ? districtData : await fetchRows(mobilityFilter);

	// If no direct data found for region, try to aggregate from child municipalities
	// This handles cases like Vienna (state) where data exists at Bezirk level
	if (inputRegion && regionCode && rawData.length === 0) {
		const aggregatedResult = await fetchAggregatedFromChildren(fetchFn, inputRegion, countryCode);
		if (aggregatedResult) {
			return aggregatedResult;
		}
	}

	// Extract metadata
	const sources = Array.from(new Set(rawData.map((d) => d.source).filter(Boolean)));
	const source = sources.join(', ');

	// Get periods from data (use 'Insgesamt' as primary, fall back to any category)
	const periods = Array.from(
		new Set(
			rawData
				.filter((d) => d.category === 'Insgesamt')
				.map((d) => d.period)
		)
	).sort((a, b) => Number(a) - Number(b));

	// If we have a specific region, we can build the data directly
	if (inputRegion && regionCode && rawData.length > 0) {
		// Track privacy suppression
		const privacyTracker = { hasPrivacySuppression: false };

		// Build region data from the filtered results
		const popSeries = await getRegionPopulationSeries(inputRegion.id, fetchFn);
		const regionWithData = buildRegionWithDataFromRaw(
			inputRegion,
			rawData,
			privacyTracker,
			popSeries
		);

		// For national comparison, we need to fetch national stats separately
		// Use a lightweight approach - just get the country-level data if available
		const national = await fetchNationalData(fetchFn, countryCode, periods);

		// Get country shape for metadata
		const countryShape: RegionShape = {
			code: countryCode,
			name: countryCode === 'DE' ? 'Deutschland' : 'Österreich',
			layer: 'country',
			country: countryCode,
			population: national.population
		};

		return {
			region: regionWithData,
			national,
			periods,
			source,
			country: countryShape,
			hasPrivacySuppression: privacyTracker.hasPrivacySuppression
		};
	}

	// Fallback: No specific region - need to compute national aggregate
	// This is the slower path, but only used when no region is specified
	return fetchNationalAggregate(fetchFn, countryCode, source);
}

/** Municipalities whose parents include `parentRegion` */
async function fetchChildMunicipalities(
	fetchFn: typeof fetch,
	parentRegion: Region,
	countryCode: string
): Promise<RegionShape[]> {
	const directus = getDirectusInstance(fetchFn);

	// Find all municipalities in this country
	const allMunicipalities = await directus.request(
		readItems('regions', {
			filter: {
				layer: { _eq: 'municipality' },
				country: { _eq: countryCode }
			},
			fields: ['id', 'code', 'code_short', 'name', 'layer', 'country', 'parents'],
			limit: -1
		})
	) as RegionShape[];

	// Filter to municipalities that have the parent region as a parent
	// IMPORTANT: Exclude municipalities with the same name as the parent
	// (to avoid including aggregate entries like Wien 90001)
	const parentNameLower = parentRegion.name?.toLowerCase() || '';
	const children = allMunicipalities.filter((m) => {
		const muniNameLower = m.name?.toLowerCase() || '';
		// Exclude same-name municipalities
		if (parentNameLower && muniNameLower === parentNameLower) {
			return false;
		}
		// Check if this municipality has the parent region as a parent
		return (
			Array.isArray(m.parents) &&
			m.parents.some((p: any) => p.id === parentRegion.id)
		);
	});
	return (await withPopulation(children as (RegionShape & { id: string })[], fetchFn)).map(
		(m) => ({ ...m, population: m.population ?? 0 })
	);
}

/** Fetch and aggregate data from child municipalities when no direct data exists */
async function fetchAggregatedFromChildren(
	fetchFn: typeof fetch,
	parentRegion: Region,
	countryCode: string
): Promise<CarDensityData | null> {
	const directus = getDirectusInstance(fetchFn);

	// Aggregate regions (Metropolregion) sum their member districts
	const childMunicipalities =
		((await getAggregateMembers(parentRegion, fetchFn)) as RegionShape[] | null) ??
		(await fetchChildMunicipalities(fetchFn, parentRegion, countryCode));

	if (childMunicipalities.length === 0) {
		return null;
	}

	// Get all codes for child municipalities
	const childCodes = childMunicipalities
		.flatMap((m) => [m.code, m.code_short].filter(Boolean))
		.filter((c): c is string => !!c);

	// Fetch mobility data for all child municipalities
	const rawData = await directus.request(
		readItems<RawMobilityRecord>('mobility_cars', {
			filter: {
				country: { _eq: countryCode },
				category: { _in: ['Privat', 'Firmen', 'Insgesamt'] },
				region: { _in: childCodes }
			},
			fields: ['period', 'region', 'category', 'value', 'source'],
			limit: -1
		})
	);

	if (rawData.length === 0) {
		return null;
	}

	// Population of the children per year (historic values from the population table)
	const childSeries = await getPopulationSeries(
		childMunicipalities.map((m) => m.id),
		fetchFn
	);
	const populationAt = (year: number) =>
		childMunicipalities.reduce(
			(sum, m) =>
				sum +
				(populationInYear(childSeries.get(m.id ?? ''), year, { nearest: true }) ??
					m.population ??
					0),
			0
		);
	const totalPopulation = childMunicipalities.reduce((sum, m) => sum + (m.population || 0), 0);
	return buildAggregate(fetchFn, parentRegion, rawData, totalPopulation, countryCode, populationAt);
}

/**
 * German Bundesland / Deutschland: no own rows in mobility_cars, so sum the Kreise
 * (5-digit AGS; a Bundesland's Kreise start with its 2-digit code). Going through
 * the Gemeinden instead would mean a query with thousands of codes.
 */
/** Code of the national total rows in mobility_cars (the region code of Deutschland) */
const NATIONAL_CODE_DE = 'de';

/**
 * Kreis rows, but for every period with an official national total (region 'de') that total
 * instead: the Kreise miss the cars the KBA assigns to no Zulassungsbezirk ("Sonstige").
 */
function preferNationalTotal(
	rows: RawMobilityRecord[],
	kreisRows: RawMobilityRecord[]
): RawMobilityRecord[] {
	const national = rows.filter((r) => r.region === NATIONAL_CODE_DE && r.category === 'Insgesamt');
	const covered = new Set(national.map((r) => r.period));
	return [...national, ...kreisRows.filter((r) => !covered.has(r.period))];
}

async function fetchGermanDistrictSum(
	fetchFn: typeof fetch,
	parentRegion: Region
): Promise<CarDensityData | null> {
	const directus = getDirectusInstance(fetchFn);
	const filter: any = {
		country: { _eq: 'DE' },
		category: { _in: ['Privat', 'Firmen', 'Insgesamt'] }
	};
	if (parentRegion.layer === 'state') filter.region = { _starts_with: parentRegion.code };

	const rows = await directus.request(
		readItems<RawMobilityRecord>('mobility_cars', {
			filter,
			fields: ['period', 'region', 'category', 'value', 'source'],
			limit: -1
		})
	);
	const kreisRows = rows.filter((r) => /^\d{5}$/.test(r.region)); // Kreise only, no Gemeinde rows
	// Deutschland: the official national total where available (it also counts the cars the
	// KBA assigns to no Kreis, "Sonstige"), the sum of the Kreise for the other years
	const rawData =
		parentRegion.layer === 'country' ? preferNationalTotal(rows, kreisRows) : kreisRows;

	if (rawData.length === 0) return null;
	const series = await getRegionPopulationSeries(parentRegion.id, fetchFn);
	const populationAt = (year: number) =>
		populationInYear(series, year, { nearest: true }) ?? parentRegion.population ?? 0;
	return buildAggregate(
		fetchFn,
		parentRegion,
		rawData,
		parentRegion.population ?? 0,
		'DE',
		populationAt
	);
}

/** Code of Austria's total rows in mobility_cars (the region code of Österreich) */
const NATIONAL_CODE_AT = 'at';

/** Source of Austria's population before 1982 in the population table */
const POPULATION_SOURCE_AT = 'STATISTIK AUSTRIA, Demographisches Jahrbuch 2023 (Bevölkerung)';

/**
 * Österreich / Bundesland: the sum of all Gemeinde rows by code (5-digit Gemeindekennziffer, whose
 * first digit is the Bundesland), so Gemeinden that no longer exist count too – matching only
 * today's Gemeinden misses e.g. ~355,000 Styrian cars in 2014 (merger of 2015). For Österreich the
 * official total (region 'at', STATcube "Fahrzeugbestand ab 1937") replaces the sum where there
 * is one. Privat/Firmen shares come from the Gemeinde rows. Population per year from the region's
 * population series (1.1. of the year after the stock's 31.12.).
 */
async function fetchAustrianTotal(
	fetchFn: typeof fetch,
	region: Region
): Promise<CarDensityData | null> {
	const directus = getDirectusInstance(fetchFn);
	const isState = region.layer === 'state';
	if (isState && !/^\d$/.test(region.code ?? '')) return null;
	const filter: any = {
		country: { _eq: 'AT' },
		// AT has only Gemeinde rows (5 digits) and the national total ('at');
		// Directus has no regex filter for strings, so they are split below
		category: { _in: ['Privat', 'Firmen', 'Insgesamt'] }
	};
	if (isState) filter.region = { _starts_with: region.code };
	const rows = await directus.request(
		readItems<RawMobilityRecord>('mobility_cars', {
			filter,
			fields: ['period', 'region', 'category', 'value', 'source'],
			limit: -1
		})
	);
	const gemeindeRows = rows.filter((r) => /^\d{5}$/.test(r.region));
	const officialRows = isState
		? []
		: rows.filter(
				(r) => r.region === NATIONAL_CODE_AT && r.category === 'Insgesamt' && r.value != null
			);
	if (!gemeindeRows.length && !officialRows.length) return null;

	const series = await getRegionPopulationSeries(region.id, fetchFn);
	const populationAt = (year: number) => populationInYear(series, year, { nearest: true }) ?? 0;
	const data = await buildAggregate(
		fetchFn,
		region,
		gemeindeRows,
		series.at(-1)?.value ?? region.population ?? 0,
		'AT',
		populationAt,
		officialRows
	);
	// The population before 1982 was taken from the yearbook, so it is named as a source too
	const usesYearbook = data.periods.some((p) => populationYearFor(p) < 1982);
	return usesYearbook ? { ...data, source: `${data.source}, ${POPULATION_SOURCE_AT}` } : data;
}

/** Sum records of several child regions into one region's time series */
async function buildAggregate(
	fetchFn: typeof fetch,
	parentRegion: Region,
	rawData: RawMobilityRecord[],
	totalPopulation: number,
	countryCode: string,
	/** Population of a year; defaults to totalPopulation for every year */
	populationAt: (year: number) => number = () => totalPopulation,
	/**
	 * Official totals ('Insgesamt' rows of the region itself): replace the sum of the children
	 * in their periods and add periods without child rows. Shares still come from the children.
	 */
	officialTotals: RawMobilityRecord[] = []
): Promise<CarDensityData> {
	const official = new Map(officialTotals.map((r) => [r.period, r.value]));

	// Extract metadata
	const sources = Array.from(
		new Set([...rawData, ...officialTotals].map((d) => d.source).filter(Boolean))
	);
	const source = sources.join(', ');

	// Get all periods (use 'Insgesamt' as primary, fall back to any category)
	const periods = Array.from(
		new Set([
			...rawData.filter((d) => d.category === 'Insgesamt').map((d) => d.period),
			...official.keys()
		])
	).sort((a, b) => Number(a) - Number(b));

	// Group data by municipality code
	const dataByCode = new Map<string, RawMobilityRecord[]>();
	for (const record of rawData) {
		if (!dataByCode.has(record.region)) {
			dataByCode.set(record.region, []);
		}
		dataByCode.get(record.region)!.push(record);
	}


	// Aggregate data across all periods
	const cars: TimeSeriesPoint[] = periods.map((p) => {
		const officialValue = official.get(p);
		if (officialValue != null) return { period: p, value: officialValue };
		let sum = 0;
		for (const [code, records] of dataByCode) {
			const val = records.find((r) => r.period === p && r.category === 'Insgesamt')?.value;
			if (val != null) sum += val;
		}
		return { period: p, value: sum };
	});

	const populationSeries: TimeSeriesPoint[] = periods.map((p) => {
		const population = populationAt(populationYearFor(p));
		return { period: p, value: population > 0 ? population : null };
	});
	const carsPer1000Inhabitants: TimeSeriesPoint[] = periods.map((p, i) => {
		const total = cars.find((c) => c.period === p)?.value ?? 0;
		const population = populationSeries[i].value;
		return {
			period: p,
			value: population ? (total / population) * 1000 : null
		};
	});

	const carsPrivateShare: TimeSeriesPoint[] = periods.map((p) => {
		let privatSum = 0;
		let totalSum = 0;
		let hasPrivat = false;
		for (const [code, records] of dataByCode) {
			const privat = records.find((r) => r.period === p && r.category === 'Privat')?.value;
			const total = records.find((r) => r.period === p && r.category === 'Insgesamt')?.value;
			if (privat != null) {
				privatSum += privat;
				hasPrivat = true;
			}
			if (total != null) totalSum += total;
		}
		// No 'Privat' rows at all (e.g. DE districts) → unknown, not 0 %
		return { period: p, value: hasPrivat && totalSum > 0 ? (privatSum / totalSum) * 100 : null };
	});

	const carsCompanyShare: TimeSeriesPoint[] = periods.map((p) => {
		let firmenSum = 0;
		let totalSum = 0;
		let hasFirmen = false;
		for (const [code, records] of dataByCode) {
			const firmen = records.find((r) => r.period === p && r.category === 'Firmen')?.value;
			const total = records.find((r) => r.period === p && r.category === 'Insgesamt')?.value;
			if (firmen != null) {
				firmenSum += firmen;
				hasFirmen = true;
			}
			if (total != null) totalSum += total;
		}
		// No 'Firmen' rows at all (e.g. DE districts) → unknown, not 0 %
		return { period: p, value: hasFirmen && totalSum > 0 ? (firmenSum / totalSum) * 100 : null };
	});

	const regionWithData: RegionWithData = {
		code: parentRegion.code,
		code_short: parentRegion.codeShort,
		name: parentRegion.name,
		layer: parentRegion.layer,
		layer_label: (parentRegion as any).layer_label ?? null,
		country: countryCode,
		population: totalPopulation,
		center: parentRegion.center as [number, number] | undefined,
		cars,
		carsPer1000Inhabitants,
		populationSeries,
		carsPrivateShare,
		carsCompanyShare
	};

	// Fetch national data for comparison
	const national = await fetchNationalData(fetchFn, countryCode, periods);

	// Get country shape for metadata
	const countryShape: RegionShape = {
		code: countryCode,
		name: countryCode === 'DE' ? 'Deutschland' : 'Österreich',
		layer: 'country',
		country: countryCode,
		population: national.population
	};

	return {
		region: regionWithData,
		national,
		periods,
		source,
		country: countryShape
	};
}

/** Build RegionWithData from raw mobility records and Region object */
function buildRegionWithDataFromRaw(
	inputRegion: Region,
	rawData: RawMobilityRecord[],
	privacyTracker?: { hasPrivacySuppression: boolean },
	popSeries?: PopulationPoint[]
): RegionWithData {
	const periods = Array.from(new Set(rawData.map((d) => d.period))).sort(
		(a, b) => Number(a) - Number(b)
	);

	// Helper to apply privacy filter
	const filterValue = (value: number | undefined): number | null => {
		if (value == null) return null;
		if (value > 0 && value <= PRIVACY_THRESHOLD) {
			if (privacyTracker) privacyTracker.hasPrivacySuppression = true;
			return 0;
		}
		return value;
	};

	const cars = periods.map((p) => {
		const total = rawData.find((d) => d.category === 'Insgesamt' && d.period === p)?.value;
		const filtered = filterValue(total);
		return { period: p, value: filtered };
	});

	const population = inputRegion.population ?? 0;

	// Population closest to the stock Stichtag of each period, falling back to the latest figure
	const populationSeries = periods.map((p) => {
		const pop = populationInYear(popSeries, populationYearFor(p), { nearest: true }) ?? population;
		return { period: p, value: pop > 0 ? pop : null };
	});
	const carsPer1000Inhabitants = periods.map((p, i) => {
		const total = cars.find((c) => c.period === p)?.value ?? null;
		const pop = populationSeries[i].value;
		return {
			period: p,
			value: total != null && pop ? (total / pop) * 1000 : null
		};
	});

	const carsPrivateShare = periods.map((p) => {
		const privatRaw = rawData.find((d) => d.category === 'Privat' && d.period === p)?.value;
		const totalRaw = rawData.find((d) => d.category === 'Insgesamt' && d.period === p)?.value;
		const privat = filterValue(privatRaw);
		const total = filterValue(totalRaw);
		return { period: p, value: privat != null && total ? (privat / total) * 100 : null };
	});

	const carsCompanyShare = periods.map((p) => {
		const firmenRaw = rawData.find((d) => d.category === 'Firmen' && d.period === p)?.value;
		const totalRaw = rawData.find((d) => d.category === 'Insgesamt' && d.period === p)?.value;
		const firmen = filterValue(firmenRaw);
		const total = filterValue(totalRaw);
		return { period: p, value: firmen != null && total ? (firmen / total) * 100 : null };
	});

	return {
		code: inputRegion.code,
		code_short: inputRegion.codeShort,
		name: inputRegion.name,
		layer: inputRegion.layer,
		layer_label: inputRegion.layer_label ?? null,
		country: '',
		population,
		center: inputRegion.center as [number, number] | undefined,
		cars,
		carsPer1000Inhabitants,
		populationSeries,
		carsPrivateShare,
		carsCompanyShare
	};
}

/**
 * National comparison series: the 'Insgesamt' rows of all 5-digit codes (DE: Kreise,
 * AT: Gemeinden — so no Gemeinde/Kreis double counting) summed per year, divided by the
 * country's population from the population table. Empty when the data cannot be loaded.
 */
async function fetchNationalData(
	fetchFn: typeof fetch,
	countryCode: string,
	periods: string[]
): Promise<RegionWithData> {
	const directus = getDirectusInstance(fetchFn);
	const name = countryCode === 'DE' ? 'Deutschland' : 'Österreich';

	try {
		const [rows, countries] = await Promise.all([
			directus.request(
				readItems('mobility_cars', {
					filter: { country: { _eq: countryCode }, category: { _eq: 'Insgesamt' } },
					fields: ['period', 'region', 'value'],
					limit: -1
				})
			) as Promise<Pick<RawMobilityRecord, 'period' | 'region' | 'value'>[]>,
			directus.request(
				readItems('regions', {
					filter: { layer: { _eq: 'country' }, country: { _eq: countryCode } },
					fields: ['id'],
					limit: 1
				})
			) as Promise<{ id: string }[]>
		]);

		const totals = new Map<string, number>();
		const nationalCode = countryCode.toLowerCase();
		for (const r of rows) {
			if (!/^\d{5}$/.test(r.region) || r.value == null) continue;
			totals.set(r.period, (totals.get(r.period) ?? 0) + r.value);
		}
		// The official national total (incl. "Sonstige") replaces the Kreis sum where available
		for (const r of rows) {
			if (r.region === nationalCode && r.value != null) totals.set(r.period, r.value);
		}
		const series = await getRegionPopulationSeries(countries[0]?.id, fetchFn);

		if (totals.size > 0 && series.length > 0) {
			const latestPopulation = series[series.length - 1].value;
			return {
				code: 'ALL',
				name,
				layer: 'national',
				country: countryCode,
				population: latestPopulation,
				cars: periods.map((p) => ({ period: p, value: totals.get(p) ?? null })),
				carsPer1000Inhabitants: periods.map((p) => {
					const cars = totals.get(p);
					const population = populationInYear(series, populationYearFor(p), { nearest: true });
					return {
						period: p,
						value: cars != null && population ? (cars / population) * 1000 : null
					};
				}),
				carsPrivateShare: periods.map((p) => ({ period: p, value: null })),
				carsCompanyShare: periods.map((p) => ({ period: p, value: null }))
			};
		}
	} catch (e) {
		console.warn('[CarDensity] National series unavailable:', e);
	}

	// No national figures: leave the comparison empty rather than showing estimates
	const none = periods.map((p) => ({ period: p, value: null }));
	return {
		code: 'ALL',
		name,
		layer: 'national',
		country: countryCode,
		population: 0,
		cars: none,
		carsPer1000Inhabitants: none,
		carsPrivateShare: none,
		carsCompanyShare: none
	};
}

/** Fetch full national aggregate (slower, used when no region specified) */
async function fetchNationalAggregate(
	fetchFn: typeof fetch,
	countryCode: string,
	source: string
): Promise<CarDensityData> {
	const directus = getDirectusInstance(fetchFn);

	// Fetch all mobility data
	const rawData = await directus.request(
		readItems<RawMobilityRecord>('mobility_cars', {
			filter: {
				country: { _eq: countryCode },
				category: { _in: ['Privat', 'Firmen', 'Insgesamt'] }
			},
			fields: ['period', 'region', 'category', 'value', 'source'],
			limit: -1
		})
	);

	const periods = Array.from(
		new Set(
			rawData
				.filter((d) => d.category === 'Insgesamt')
				.map((d) => d.period)
		)
	).sort((a, b) => Number(a) - Number(b));

	// Load region shapes
	const allShapes = await getRegions();
	const country = allShapes.find((r) => r.country === countryCode && r.layer === 'country');
	if (!country) throw new Error(`No country metadata found for code "${countryCode}"`);

	const muniShapes = allShapes.filter(
		(r) => r.country === countryCode && r.layer === 'municipality'
	);

	// Helper: get all mobility records for a shape
	const byShape = (shape: RegionShape) =>
		rawData.filter(
			(d) => d.region === shape.code || (shape.code_short && d.region === shape.code_short)
		);

	// Enrich municipalities
	const municipalities: RegionWithData[] = muniShapes.map((shape) =>
		enrichRegionWithData(shape, byShape(shape))
	);

	// Compute national aggregate
	const national = getRegionData(municipalities, null, country, periods);

	return {
		region: national,
		national,
		periods,
		source,
		country
	};
}

/** Enrich a single region shape with calculated data */
function enrichRegionWithData(shape: RegionShape, regionData: RawMobilityRecord[]): RegionWithData {
	const uniqPeriods = Array.from(new Set(regionData.map((d) => d.period))).sort(
		(a, b) => Number(a) - Number(b)
	);

	const cars = uniqPeriods.map((p) => {
		const total = regionData.find((d) => d.category === 'Insgesamt' && d.period === p)?.value;
		return { period: p, value: total ?? null };
	});

	const carsPer1000Inhabitants = uniqPeriods.map((p) => {
		const total = cars.find((c) => c.period === p)?.value ?? null;
		return {
			period: p,
			value:
				total != null && shape.population ? (total / shape.population) * 1000 : null
		};
	});

	const carsPrivateShare = uniqPeriods.map((p) => {
		const privat = regionData.find((d) => d.category === 'Privat' && d.period === p)?.value;
		const total = regionData.find((d) => d.category === 'Insgesamt' && d.period === p)?.value;
		return { period: p, value: privat != null && total ? (privat / total) * 100 : null };
	});

	const carsCompanyShare = uniqPeriods.map((p) => {
		const firmen = regionData.find((d) => d.category === 'Firmen' && d.period === p)?.value;
		const total = regionData.find((d) => d.category === 'Insgesamt' && d.period === p)?.value;
		return { period: p, value: firmen != null && total ? (firmen / total) * 100 : null };
	});

	return { ...shape, cars, carsPer1000Inhabitants, carsPrivateShare, carsCompanyShare };
}

/** Aggregate a region from child regions */
function aggregateRegion(
	shape: RegionShape,
	childRows: RegionWithData[],
	periods: string[]
): RegionWithData {
	const popSum = childRows.reduce((s, c) => s + (c.population ?? 0), 0);

	const cars = periods.map((p) => {
		const sum = childRows.reduce((acc, r) => {
			const v = r.cars.find((d) => d.period === p)?.value ?? 0;
			return acc + v;
		}, 0);
		return { period: p, value: sum };
	});

	const carsPer1000Inhabitants = periods.map((p) => {
		const total = cars.find((d) => d.period === p)?.value ?? 0;
		return {
			period: p,
			value: popSum > 0 ? (total / popSum) * 1000 : null
		};
	});

	const carsPrivateShare = periods.map((p) => {
		let privatAbs = 0;
		let totalAbs = 0;
		for (const r of childRows) {
			const share = r.carsPrivateShare.find((d) => d.period === p)?.value;
			const abs = r.cars.find((d) => d.period === p)?.value;
			if (share != null && abs != null) {
				privatAbs += (share / 100) * abs;
				totalAbs += abs;
			}
		}
		return { period: p, value: totalAbs > 0 ? (privatAbs / totalAbs) * 100 : null };
	});

	const carsCompanyShare = periods.map((p) => {
		let firmenAbs = 0;
		let totalAbs = 0;
		for (const r of childRows) {
			const share = r.carsCompanyShare.find((d) => d.period === p)?.value;
			const abs = r.cars.find((d) => d.period === p)?.value;
			if (share != null && abs != null) {
				firmenAbs += (share / 100) * abs;
				totalAbs += abs;
			}
		}
		return { period: p, value: totalAbs > 0 ? (firmenAbs / totalAbs) * 100 : null };
	});

	return {
		...shape,
		population: popSum,
		cars,
		carsPer1000Inhabitants,
		carsPrivateShare,
		carsCompanyShare
	};
}

/** Get data for a specific region or national aggregate */
function getRegionData(
	regions: RegionWithData[],
	selCode: string | null,
	country: RegionShape,
	periods: string[]
): RegionWithData {
	// When a specific region is requested, return it
	if (selCode) {
		const found = regions.find((r) => r.code === selCode || r.code_short === selCode);
		if (found) return found;
	}

	// National aggregation (avoid double counting)
	const base = regions.filter((r) => r.layer === 'municipality').length
		? regions.filter((r) => r.layer === 'municipality')
		: regions.filter((r) => r.layer === 'district').length
			? regions.filter((r) => r.layer === 'district')
			: regions;

	const allPeriods =
		periods.length > 0
			? periods
			: Array.from(new Set(base.flatMap((r) => r.cars.map((d) => d.period)))).sort(
					(a, b) => Number(a) - Number(b)
				);

	return {
		code: 'ALL',
		name: country?.name ?? '',
		population: country.population,
		layer: 'national',
		country: '',
		center: [10.45, 51.1657],

		cars: allPeriods.map((p) => {
			const sum = base.reduce((acc, r) => {
				const val = r.cars.find((d) => d.period === p)?.value;
				return acc + (val ?? 0);
			}, 0);
			return { period: p, value: sum };
		}),

		carsPer1000Inhabitants: allPeriods.map((p) => {
			const totalCars = base.reduce((sum, r) => {
				const val = r.cars.find((d) => d.period === p)?.value;
				return sum + (val ?? 0);
			}, 0);
			return {
				period: p,
				value: country.population > 0 ? (totalCars / country.population) * 1000 : null
			};
		}),

		carsPrivateShare: allPeriods.map((p) => {
			let totalPrivat = 0;
			let total = 0;
			for (const r of base) {
				const share = r.carsPrivateShare.find((d) => d.period === p)?.value;
				const abs = r.cars.find((d) => d.period === p)?.value;
				if (share != null && abs != null) {
					totalPrivat += (share / 100) * abs;
					total += abs;
				}
			}
			return { period: p, value: total > 0 ? (totalPrivat / total) * 100 : null };
		}),

		carsCompanyShare: allPeriods.map((p) => {
			let totalFirmen = 0;
			let total = 0;
			for (const r of base) {
				const share = r.carsCompanyShare.find((d) => d.period === p)?.value;
				const abs = r.cars.find((d) => d.period === p)?.value;
				if (share != null && abs != null) {
					totalFirmen += (share / 100) * abs;
					total += abs;
				}
			}
			return { period: p, value: total > 0 ? (totalFirmen / total) * 100 : null };
		})
	};
}

// =============================================================================
// Fetch All Regions (for Map component)
// =============================================================================

export interface AllRegionsData {
	regions: RegionWithData[];
	periods: string[];
	source: string;
	country: RegionShape;
}

/** Fetch all regions data (for map visualization) */
export async function fetchAllRegions(fetchFn: typeof fetch): Promise<AllRegionsData> {
	const directus = getDirectusInstance(fetchFn);
	const countryCode = PUBLIC_VERSION.toUpperCase();

	// Fetch raw mobility data
	const rawData = await directus.request(
		readItems<RawMobilityRecord>('mobility_cars', {
			filter: {
				country: { _eq: countryCode },
				category: { _in: ['Privat', 'Firmen', 'Insgesamt'] }
			},
			fields: ['period', 'region', 'category', 'value', 'source'],
			limit: -1
		})
	);

	// Extract metadata
	const sources = Array.from(new Set(rawData.map((d) => d.source).filter(Boolean)));
	const source = sources.join(', ');
	const periods = Array.from(
		new Set(
			rawData
				.filter((d) => d.category === 'Insgesamt')
				.map((d) => d.period)
		)
	).sort((a, b) => Number(a) - Number(b));

	// Load region shapes
	const allShapes = await getRegions();
	const country = allShapes.find((r) => r.country === countryCode && r.layer === 'country');
	if (!country) throw new Error(`No country metadata found for code "${countryCode}"`);

	const muniShapes = allShapes.filter(
		(r) => r.country === countryCode && r.layer === 'municipality'
	);
	const districtShapes = allShapes.filter(
		(r) => r.country === countryCode && r.layer === 'district'
	);

	// Helper: get all mobility records for a shape
	const byShape = (shape: RegionShape) =>
		rawData.filter(
			(d) => d.region === shape.code || (shape.code_short && d.region === shape.code_short)
		);

	// Enrich municipalities
	const municipalities: RegionWithData[] = muniShapes.map((shape) =>
		enrichRegionWithData(shape, byShape(shape))
	);

	// Helper to find child municipalities of a district
	const getChildren = (districtId: string) =>
		muniShapes.filter(
			(m) =>
				Array.isArray(m.parents) &&
				m.parents.some((p: any) => p.layer === 'district' && p.id === districtId)
		);

	// Districts: prefer figures reported for the district itself. DE reports car
	// numbers per Kreis (5-digit AGS) and has no municipality-level rows at all, so
	// aggregating from children would report 0 cars for every German district. AT
	// reports per municipality and has no district-level rows, so it still falls
	// through to the aggregation below.
	const districts: RegionWithData[] = districtShapes.map((shape) => {
		const ownRows = byShape(shape);
		if (ownRows.length) return enrichRegionWithData(shape, ownRows);

		const children = getChildren(shape.id!);
		const childRows = children
			.map((c) => municipalities.find((m) => m.code === c.code))
			.filter((x): x is RegionWithData => !!x);

		return aggregateRegion(shape, childRows, periods);
	});

	// Combine all regions
	const regions: RegionWithData[] = [...municipalities, ...districts];

	return {
		regions,
		periods,
		source,
		country
	};
}

// =============================================================================
// Data Processing Helpers
// =============================================================================

/** Get the latest period's data */
export function getLatestData(
	region: RegionWithData,
	periods: string[]
): {
	period: string;
	cars: number | null;
	carsPer1000: number | null;
	privateShare: number | null;
	companyShare: number | null;
} {
	const latestPeriod = periods[periods.length - 1];

	return {
		period: latestPeriod,
		cars: region.cars.find((d) => d.period === latestPeriod)?.value ?? null,
		carsPer1000:
			region.carsPer1000Inhabitants.find((d) => d.period === latestPeriod)?.value ?? null,
		privateShare: region.carsPrivateShare.find((d) => d.period === latestPeriod)?.value ?? null,
		companyShare: region.carsCompanyShare.find((d) => d.period === latestPeriod)?.value ?? null
	};
}

export type CarShares = { period: string; privateShare: number; companyShare: number };

/**
 * Private/company split of every year that has one, oldest first (Austria: 2014/2019/2024; the
 * stock series since 1937 has totals only). Leaves out years in which a small Gemeinde's figure
 * is suppressed: the two shares then do not add up to 100 %.
 */
export function getShares(region: RegionWithData, periods: string[]): CarShares[] {
	const shareIn = (series: TimeSeriesPoint[], period: string) =>
		series.find((d) => d.period === period)?.value ?? null;
	return periods.flatMap((period) => {
		const privateShare = shareIn(region.carsPrivateShare, period);
		const companyShare = shareIn(region.carsCompanyShare, period);
		if (privateShare == null || companyShare == null) return [];
		if (Math.abs(privateShare + companyShare - 100) > 0.1) return [];
		return [{ period, privateShare, companyShare }];
	});
}

// =============================================================================
// Table Configuration
// =============================================================================

/** Get table columns */
export function getTableColumns(withShares = true): TableColumn[] {
	const columns: TableColumn[] = [
		{ key: 'period', label: 'Jahr', align: 'left' },
		{
			key: 'cars',
			label: PUBLIC_VERSION === 'de' ? 'Pkw gesamt (Stichtag 01.01.)' : 'Pkw gesamt',
			align: 'right',
			format: (v) => (typeof v === 'number' ? v.toLocaleString('de-DE') : '–')
		},
		{
			key: 'population',
			label: PUBLIC_VERSION === 'de' ? 'Einwohner:innen (31.12. Vorjahr)' : 'Einwohner:innen',
			align: 'right',
			format: (v) => (typeof v === 'number' ? v.toLocaleString('de-DE') : '–')
		},
		{
			key: 'carsPer1000',
			label: 'Pkw pro 1.000 EW',
			align: 'right',
			// unrounded in the data, whole cars as in the chart
			format: (v) => (typeof v === 'number' ? formatInt(v) : '–')
		},
		{
			key: 'privateShare',
			label: 'Privat (%)',
			align: 'right',
			format: (v) => (typeof v === 'number' ? `${v.toFixed(1)}%` : '–')
		},
		{
			key: 'companyShare',
			label: 'Firmen (%)',
			align: 'right',
			format: (v) => (typeof v === 'number' ? `${v.toFixed(1)}%` : '–')
		}
	];
	// Without any private/company figures (DE Kreise) the two share columns stay hidden
	return withShares
		? columns
		: columns.filter((c) => c.key !== 'privateShare' && c.key !== 'companyShare');
}

/** Build table rows from region data */
export function buildTableRows(
	region: RegionWithData,
	periods: string[]
): Array<{
	period: string;
	cars: number | null;
	population: number | null;
	carsPer1000: number | null;
	privateShare: number | null;
	companyShare: number | null;
}> {
	return periods.map((period) => ({
		period,
		cars: region.cars.find((d) => d.period === period)?.value ?? null,
		population: region.populationSeries?.find((d) => d.period === period)?.value ?? null,
		carsPer1000: region.carsPer1000Inhabitants.find((d) => d.period === period)?.value ?? null,
		privateShare: region.carsPrivateShare.find((d) => d.period === period)?.value ?? null,
		companyShare: region.carsCompanyShare.find((d) => d.period === period)?.value ?? null
	}));
}

// =============================================================================
// Placeholders & Text Generation
// =============================================================================

/** Generate placeholders for titles/descriptions */
export function getPlaceholders(
	data: CarDensityData,
	region?: Region | null
): Record<string, string | number> {
	const { region: regionData, national, periods } = data;
	const latest = getLatestData(regionData, periods);
	const nationalLatest = getLatestData(national, periods);
	// AT: the split can be older than the latest total; DE only shows it for the latest year
	const shares = PUBLIC_VERSION === 'at' ? getShares(regionData, periods).at(-1) : latest;

	// Calculate trend (first vs last period)
	const firstPeriod = periods[0];
	const firstCars = regionData.cars.find((d) => d.period === firstPeriod)?.value ?? 0;
	const lastCars = latest.cars ?? 0;
	const carsTrend = firstCars > 0 ? ((lastCars - firstCars) / firstCars) * 100 : 0;

	// Calculate recent trend (last 2–3 periods) for heading description
	const recentPeriods = periods.slice(-3);
	const recentValues = recentPeriods
		.map((p) => regionData.cars.find((d) => d.period === p)?.value)
		.filter((v): v is number => v != null);
	let trendDescription = 'konstant geblieben';
	if (recentValues.length >= 2) {
		const first = recentValues[0];
		const last = recentValues[recentValues.length - 1];
		const recentChange = first > 0 ? ((last - first) / first) * 100 : 0;
		if (recentChange > 5) trendDescription = 'gestiegen';
		else if (recentChange > 2) trendDescription = 'leicht gestiegen';
		else if (recentChange < -5) trendDescription = 'gesunken';
		else if (recentChange < -2) trendDescription = 'leicht gesunken';
	}

	// Cars per 10 people (for pictogram)
	const carsPerTen = (latest.carsPer1000 ?? 0) / 100;

	// Comparison to national
	const per1000 = latest.carsPer1000 ?? 0;
	const nationalPer1000 = nationalLatest.carsPer1000 ?? 0;
	const vsNational = per1000 - nationalPer1000;
	const vsNationalPercent = nationalPer1000 > 0 ? (per1000 / nationalPer1000 - 1) * 100 : 0;

	// Format numbers for display in text templates
	// Densities are unrounded in the data; texts show whole cars
	const formatNumber = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 0 });
	const formatPercent = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

	const baseName = region?.name ?? regionData.name;
	const layerLabel = (region as any)?.layer_label || '';
	// Build regionName with layer_label suffix for disambiguation (e.g., "Salzburg (Bundesland)")
	const regionName = layerLabel && region?.layer !== 'country'
		? withLayerLabel(baseName, layerLabel)
		: baseName;
	const countryName = data.country?.name ?? (PUBLIC_VERSION === 'at' ? 'Österreich' : 'Deutschland');
	const nationalCarsPerTen = nationalPer1000 / 100;

	// ---- Texts of the density view (heading / text in Directus), German and English ----
	// Change since the first year with a value and gap to the country average, computed from the
	// unrounded densities and rounded to one decimal as in the chart ("+2,7 % seit 2020"); the sign
	// of the rounded value picks the wording. The comparison is empty for the country itself, so the templates read well there.
	const round1 = (v: number) => Math.round(v * 10) / 10;
	const densityFirst = regionData.carsPer1000Inhabitants.find(
		(d): d is { period: string; value: number } => d.value != null
	);
	const changePct = round1(
		densityFirst && densityFirst.value > 0 ? (per1000 / densityFirst.value - 1) * 100 : 0
	);
	const gapPct = round1(vsNationalPercent);
	const hasNational = region?.layer !== 'country' && nationalPer1000 > 0;
	const isDe = PUBLIC_VERSION === 'de';

	const pctDe = (v: number) => `${formatPercent(Math.abs(v))} %`;
	const nationalAverageDe = `${countryName}-Durchschnitt`;
	// From +100 % on (Österreich since 1937: ~+11,000 %) a factor reads better than a percentage
	const factor = densityFirst && densityFirst.value > 0 ? per1000 / densityFirst.value : 0;
	const useFactor = changePct >= 100;
	const densityTrendDescription = useFactor
		? `auf das ${formatNumber(factor)}-Fache gestiegen`
		: changePct > 0
			? `um ${pctDe(changePct)} gestiegen`
			: changePct < 0
				? `um ${pctDe(changePct)} gesunken`
				: 'gleich geblieben';
	// " – 8,0 % mehr als im Deutschland-Durchschnitt (589)", to append to a sentence
	const vsNationalSuffix = !hasNational
		? ''
		: gapPct === 0
			? ` – genauso viele wie im ${nationalAverageDe}`
			: ` – ${pctDe(gapPct)} ${gapPct > 0 ? 'mehr' : 'weniger'} als im ${nationalAverageDe} (${formatNumber(nationalPer1000)})`;
	const vsNationalSentence = !hasNational
		? ''
		: gapPct === 0
			? `Damit entspricht die Pkw-Dichte genau dem ${nationalAverageDe}.`
			: `Damit liegt die Pkw-Dichte ${pctDe(gapPct)} ${gapPct > 0 ? 'über' : 'unter'} dem ${nationalAverageDe} von ${formatNumber(nationalPer1000)} Pkw pro 1.000 Einwohner:innen.`;

	const formatEn = (n: number, digits = 0) =>
		n.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
	const pctEn = (v: number) => `${formatEn(Math.abs(v), 1)}%`;
	const countryNameEn = PUBLIC_VERSION === 'at' ? 'Austria' : 'Germany';
	const densityTrendDescriptionEn = useFactor
		? `risen ${formatEn(factor)}-fold`
		: changePct > 0
			? `risen by ${pctEn(changePct)}`
			: changePct < 0
				? `fallen by ${pctEn(changePct)}`
				: 'remained unchanged';
	const vsNationalSentenceEn = !hasNational
		? ''
		: gapPct === 0
			? `This is exactly the ${countryNameEn} average.`
			: `This is ${pctEn(gapPct)} ${gapPct > 0 ? 'above' : 'below'} the ${countryNameEn} average of ${formatEn(nationalPer1000)} cars per 1,000 inhabitants.`;

	return {
		regionName,
		layerLabel,
		population: regionData.population,
		totalPopulation: formatNumber(regionData.population),
		latestPeriod: latest.period,
		totalCars: formatNumber(latest.cars ?? 0),
		totalCarsRaw: latest.cars ?? 0,
		carsPer1000: Math.round(per1000),
		carsPerTen: Math.round(carsPerTen * 10) / 10,
		privateShare: shares?.privateShare ?? 0,
		companyShare: shares?.companyShare ?? 0,
		privateShareFormatted: formatPercent(shares?.privateShare ?? 0),
		companyShareFormatted: formatPercent(shares?.companyShare ?? 0),
		shareYear: shares?.period ?? '',
		nationalCarsPer1000: Math.round(nationalPer1000),
		nationalCarsPerTen: Math.round(nationalCarsPerTen * 10) / 10,
		nationalPrivateShare: nationalLatest.privateShare ?? 0,
		nationalCompanyShare: nationalLatest.companyShare ?? 0,
		countryName,
		source: shortenSource(data.source),
		vsNational,
		vsNationalPercent,
		carsTrend,
		trendDescription,
		// Density view, German
		densityFirstYear: densityFirst?.period ?? '',
		carsPer1000Formatted: formatNumber(per1000),
		densityTrendDescription,
		vsNationalSuffix,
		vsNationalSentence,
		latestStichtag: isDe ? `1. Januar ${latest.period}` : latest.period,
		// Density view, English
		countryNameEn,
		carsPer1000En: formatEn(per1000),
		totalCarsEn: formatEn(latest.cars ?? 0),
		totalPopulationEn: formatEn(regionData.population ?? 0),
		densityTrendDescriptionEn,
		vsNationalSentenceEn,
		latestStichtagEn: isDe ? `1 January ${latest.period}` : latest.period,
		// A single year (Gemeinden): no trend, the comparison with the country instead
		title:
			densityFirst && densityFirst.period !== latest.period
				? `${regionPhrases(regionName).InRegion} kommen ${formatNumber(per1000)} Pkw auf 1.000 Einwohner:innen. Seit ${densityFirst.period} ist die Pkw-Dichte ${densityTrendDescription}.`
				: `${regionPhrases(regionName).InRegion} kommen ${formatNumber(per1000)} Pkw auf 1.000 Einwohner:innen${vsNationalSuffix}.`,
		dataYearStart: periods[0],
		dataYearEnd: latest.period
	};
}

// =============================================================================
// ChartData Builder
// =============================================================================

/**
 * Shorter source line for Austria: names STATISTIK AUSTRIA once and joins the years of the
 * "Bestand <year>" tables. Other sources (DE) stay as they are.
 */
function shortenSource(source: string): string {
	const publisher = 'STATISTIK AUSTRIA';
	if (!source?.startsWith(publisher)) return source;
	const datasets = source
		.split(/STATISTIK AUSTRIA,?\s*/)
		.map((part) => part.replace(/,\s*$/, '').trim())
		.filter(Boolean);
	const stockYear = /^Bestand (\d{4})$/;
	const years = datasets.flatMap((d) => d.match(stockYear)?.[1] ?? []).sort();
	const others = datasets.filter((d) => !stockYear.test(d));
	const parts = [...(years.length ? [`Kfz-Bestand ${years.join('/')}`] : []), ...others];
	return parts.length ? `${publisher}: ${parts.join(', ')}` : publisher;
}

/** Build ChartData object for Card integration */
export function buildChartData(data: CarDensityData, region?: Region | null, privacyNote?: string): ChartData {
	const { region: regionData, source, hasPrivacySuppression } = data;
	const placeholders = getPlaceholders(data, region);

	// Derive periods from actual cars data to ensure consistency with the line chart
	const periods = regionData.cars
		.filter((d) => d.value != null)
		.map((d) => d.period)
		.sort((a, b) => Number(a) - Number(b));

	const tableRows = buildTableRows(regionData, periods);

	// Stock date of the latest period (DE: 1 January), also shown after the source
	const latestPeriod = periods[periods.length - 1];
	const updateDate = latestPeriod ? `${latestPeriod}-01-01` : new Date().toISOString();
	const stand = latestPeriod
		? ` (Stand: ${PUBLIC_VERSION === 'de' ? `01.01.${latestPeriod}` : latestPeriod})`
		: '';

	return {
		raw: tableRows,
		table: {
			columns: getTableColumns(
				tableRows.some((row) => row.privateShare != null || row.companyShare != null)
			),
			rows: tableRows,
			filename: 'car_density'
		},
		placeholders,
		meta: {
			updateDate,
			source: source ? `${shortenSource(source)}${stand}` : source,
			region: region ?? ({ name: regionData.name, id: regionData.code } as any),
			note: hasPrivacySuppression ? privacyNote : undefined
		},
		hasData: tableRows.length > 0 && tableRows.some((row) => row.cars != null),
		allowDataDownload: PUBLIC_VERSION !== 'at'
	};
}

/**
 * Region for server-side rendering, shaped like fetchRegion's: with codeShort (German
 * Gemeinden are stored under their 8-digit code) and parents; no region means the country.
 */
export async function loadRegionForSsr(
	regionId: string | null | undefined,
	fetchFn: typeof fetch
): Promise<Region | null> {
	const directus = getDirectusInstance(fetchFn);
	const fields = ['id', 'code', 'code_short', 'name', 'layer', 'layer_label', 'country', 'center', 'parents'];
	const row = (
		regionId
			? await directus.request(readItem('regions', regionId, { fields }))
			: (
					await directus.request(
						readItems('regions', {
							filter: { layer: { _eq: 'country' }, country: { _eq: PUBLIC_VERSION.toUpperCase() } },
							fields,
							limit: 1
						})
					)
				)[0]
	) as (Region & { code_short?: string }) | undefined;
	if (!row) return null;
	const { code_short, ...region } = row;
	return withRegionPopulation({ ...region, codeShort: code_short ?? undefined } as Region, fetchFn);
}

export async function fetchChartData({
	regionId,
	fetch: fetchFn
}: ChartFetchParams): Promise<ChartData | null> {
	const region = await loadRegionForSsr(regionId, fetchFn);
	if (!region) return null;

	const data = await fetchData(fetchFn, region);
	if (!data.region || data.region.cars.length === 0) return null;

	return buildChartData(data, region);
}

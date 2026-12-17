// $lib/components/charts/custom/carsArea/config.ts

import type { Region } from '$lib/utils/getRegion';
import { withLayerLabel } from '$lib/utils/getRegion';
import type { TableColumn, ChartData, ChartFetchParams } from '$lib/components/charts/types';
import { readItem, readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { formatNumber } from '$lib/utils/formatters';
import { getLatestPopulation } from '$lib/utils/population';
import { getRegionContext } from '$lib/utils/regionContext';
import { isAggregateRegion } from '$lib/utils/regionAggregation';
import { PUBLIC_VERSION } from '$env/static/public';
import {
	fetchData,
	getLatestData,
	getColor,
	type CarDensityData
} from '$lib/components/charts/custom/carsDensity/config';
import { withRegionPopulation } from '$lib/utils/population';
import { regionPhrases } from '$lib/utils/regionPhrase';

// Re-export shared utilities
export { fetchData, getColor, type CarDensityData };

// =============================================================================
// Constants
// =============================================================================

/** Football pitch: 105m x 68m = 7,140 sqm (still used by the CMS heading's placeholders) */
export const PITCH_AREA_SQM = 7140;
export const SQM_PER_CAR = 11.5;

/** Parking stall footprint: 2.3 m x 5 m = 11.5 m² (no aisles or driveways) */
export const STALL_W = 2.3;
export const STALL_D = 5;

/** Average living space per dwelling in Germany 2023 (Umweltbundesamt) */
export const SQM_PER_APARTMENT = 92.2;
export const APARTMENT_SOURCE = 'Umweltbundesamt (Wohnfläche je Wohnung 2023)';

/** How many parking stalls fit into one average apartment (92.2 / 11.5 ≈ 8) */
export const STALLS_PER_APARTMENT = Math.round(SQM_PER_APARTMENT / SQM_PER_CAR);

/** Apartment count rounded for headlines: hundreds from 10,000, tens from 1,000, else whole */
export const roundApartments = (n: number) => {
	const step = n >= 10_000 ? 100 : n >= 1_000 ? 10 : 1;
	return Math.round(n / step) * step;
};

// =============================================================================
// Reference city for stage 3: the parking area as a square over a real town
// =============================================================================

export interface ReferenceCity {
	name: string;
	/** km² */
	area: number;
	/** [lon, lat] */
	center: [number, number];
	/** GeoJSON MultiPolygon coordinates, [lon, lat] */
	outline: number[][][][];
}

/** The square should fit into the town with some room around it */
const FIT = 1.25;

/**
 * The most populous Gemeinde of the region that the parking square fits into
 * (Metropolregion Nürnberg → Nürnberg, Bayern → München, Deutschland → Berlin).
 * Falls back to the region's largest Gemeinde when none is big enough.
 */
export async function fetchReferenceCity(
	fetchFn: typeof fetch,
	region: Region | null,
	parkingKm2: number
): Promise<ReferenceCity | null> {
	if (!region) return null;
	const directus = getDirectusInstance(fetchFn);

	// Gemeinden are matched by AGS prefix (Directus can't filter on `parents`)
	let prefixes: string[] = [];
	if (region.layer === 'state' || region.layer === 'district' || region.layer === 'municipality') {
		prefixes = [region.code];
	} else if (isAggregateRegion(region)) {
		const ctx = await getRegionContext({ id: region.id });
		prefixes = (ctx?.peers.flatMap((g) => g.regions) ?? []).map((r) => r.code).filter(Boolean);
		if (!prefixes.length) return null;
	} else if (region.layer !== 'country') return null;

	const base = {
		layer: { _eq: 'municipality' },
		country: { _eq: region.country ?? 'DE' },
		...(prefixes.length ? { _or: prefixes.map((p) => ({ code: { _starts_with: p } })) } : {})
	};
	const query = (filter: object, extra: object = {}) =>
		directus.request(
			readItems('regions', { fields: ['id', 'name', 'area'], limit: -1, filter, ...extra } as never)
		) as Promise<{ id: string; name: string; area: number }[]>;

	let candidates = await query({ ...base, area: { _gte: parkingKm2 * FIT } });
	if (!candidates.length) candidates = await query(base, { sort: ['-area'], limit: 1 });
	if (!candidates.length) return null;

	const population = await getLatestPopulation(candidates.map((c) => c.id), fetchFn);
	const best = candidates.reduce((a, b) =>
		(population.get(b.id)?.value ?? 0) > (population.get(a.id)?.value ?? 0) ? b : a
	);

	const row = (await directus.request(
		readItem('regions', best.id, { fields: ['name', 'area', 'center', 'outline'] } as never)
	)) as { name: string; area: number; center: [string, string]; outline: { type: string; coordinates: any } };
	const shape = row?.outline;
	if (!shape?.coordinates || !row.center) return null;

	return {
		name: row.name,
		area: row.area,
		center: [Number(row.center[0]), Number(row.center[1])],
		outline: shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates
	};
}

/** Parking area relative to the town: '14 %' or '1,2-mal', plus the phrases around it */
export function cityShare(parkingKm2: number, city: ReferenceCity) {
	const share = parkingKm2 / city.area;
	// 'der Fläche Nürnbergs'; names ending in s/x/z keep 'von' ('der Fläche von Wels')
	const of = /[sßxz]$/.test(city.name) ? `von ${city.name}` : `${city.name}s`;
	const value =
		share >= 1 ? `${formatNumber(share, 1)}-mal` : `${formatNumber(share * 100, share < 0.1 ? 1 : 0)} %`;
	return {
		value,
		/** '14 % der Fläche Nürnbergs' */
		long: share >= 1 ? `${value} die Fläche ${of}` : `${value} der Fläche ${of}`,
		/** '14 % von Nürnberg' */
		short: share >= 1 ? `${value} ${city.name}` : `${value} von ${city.name}`
	};
}

// =============================================================================
// Placeholders & Text Generation
// =============================================================================

/** Generate placeholders for CMS heading template */
export function getPlaceholders(
	data: CarDensityData,
	region?: Region | null,
	city?: ReferenceCity | null
): Record<string, string | number> {
	const { region: regionData, periods, source } = data;
	const latest = getLatestData(regionData, periods);

	const totalCars = latest.cars ?? 0;
	const parkingAreaSqm = totalCars * SQM_PER_CAR;
	const footballPitches = parkingAreaSqm / PITCH_AREA_SQM;
	const apartments = parkingAreaSqm / SQM_PER_APARTMENT;
	const share = city ? cityShare(parkingAreaSqm / 1_000_000, city) : null;

	const baseName = region?.name ?? regionData.name;
	const layerLabel = (region as any)?.layer_label || '';
	// Build regionName with layer_label suffix for disambiguation (e.g., "Salzburg (Bundesland)")
	const regionName = layerLabel && region?.layer !== 'country'
		? withLayerLabel(baseName, layerLabel)
		: baseName;

	return {
		regionName,
		layerLabel,
		totalCars: formatNumber(totalCars),
		totalCarsRaw: totalCars,
		totalArea: formatNumber(parkingAreaSqm),
		parkingAreaSqm: formatNumber(parkingAreaSqm),
		footballFields: formatNumber(Math.round(footballPitches)),
		footballPitches: formatNumber(Math.round(footballPitches)),
		footballPitchesRaw: Math.round(footballPitches * 10) / 10,
		apartments: formatNumber(roundApartments(apartments)),
		apartmentsRaw: Math.round(apartments),
		apartmentsExact: formatNumber(Math.round(apartments)),
		// stage 3: the parking area as a share of the region's reference town
		cityName: city?.name ?? '',
		cityShare: share?.value ?? '',
		cityShareText: share?.long ?? '',
		areaKm2: formatNumber(parkingAreaSqm / 1_000_000, 1),
		sqmPerApartment: formatNumber(SQM_PER_APARTMENT, 1),
		stallsPerApartment: STALLS_PER_APARTMENT,
		latestPeriod: latest.period,
		sqmPerCar: SQM_PER_CAR,
		pitchAreaSqm: formatNumber(PITCH_AREA_SQM),
		source: source || '',
		title: `Die ${formatNumber(totalCars)} Autos ${regionPhrases(regionName).inRegion} stehen auf so viel Fläche wie rund ${formatNumber(roundApartments(apartments))} Durchschnittswohnungen.`
	};
}

// =============================================================================
// Table Configuration
// =============================================================================

/** Table columns for area chart data */
function getTableColumns(): TableColumn[] {
	return [
		{ key: 'label', label: 'Kennzahl', align: 'left' },
		{ key: 'value', label: 'Wert', align: 'right' }
	];
}

// =============================================================================
// ChartData Builder
// =============================================================================

/** Build ChartData for Card integration */
export function buildChartData(
	data: CarDensityData,
	region?: Region | null,
	privacyNote?: string,
	city?: ReferenceCity | null
): ChartData {
	const { periods, source, region: regionData, hasPrivacySuppression } = data;
	const latest = getLatestData(regionData, periods);
	const placeholders = getPlaceholders(data, region, city);

	const totalCars = latest.cars ?? 0;
	const parkingAreaSqm = totalCars * SQM_PER_CAR;
	const apartments = parkingAreaSqm / SQM_PER_APARTMENT;

	const tableRows = [
		{ label: 'Autos gesamt (Stichtag)', value: formatNumber(totalCars) },
		{ label: 'Fläche je Stellplatz (m²)', value: formatNumber(SQM_PER_CAR, 1) },
		{ label: 'Parkfläche gesamt (m²)', value: formatNumber(parkingAreaSqm) },
		{ label: 'Wohnfläche je Durchschnittswohnung (m²)', value: formatNumber(SQM_PER_APARTMENT, 1) },
		{ label: 'Entspricht Durchschnittswohnungen', value: formatNumber(Math.round(apartments)) },
		...(city
			? [{ label: `Anteil an der Fläche von ${city.name}`, value: cityShare(parkingAreaSqm / 1_000_000, city).value }]
			: [])
	];

	const latestPeriod = periods[periods.length - 1];
	const updateDate = latestPeriod ? `${latestPeriod}-12-31` : new Date().toISOString();

	return {
		raw: tableRows,
		table: {
			columns: getTableColumns(),
			rows: tableRows,
			filename: 'car_area'
		},
		placeholders,
		meta: {
			updateDate,
			source: source ? `${source}, ${APARTMENT_SOURCE}` : APARTMENT_SOURCE,
			region: region ?? ({ name: regionData.name, id: regionData.code } as any),
			note: hasPrivacySuppression ? privacyNote : undefined
		},
		hasData: totalCars > 0,
		allowDataDownload: PUBLIC_VERSION !== 'at'
	};
}

export async function fetchChartData({
	regionId,
	fetch: fetchFn
}: ChartFetchParams): Promise<ChartData | null> {
	let region: Region | null = null;

	if (regionId) {
		const directus = getDirectusInstance(fetchFn);
		region = (await directus.request(
			readItem('regions', regionId, {
				fields: ['id', 'code', 'name', 'layer', 'layer_label', 'country', 'center']
			})
		)) as Region;
		region = await withRegionPopulation(region, fetchFn);
	}

	const data = await fetchData(fetchFn, region);
	if (!data.region || data.region.cars.length === 0) return null;

	const cars = getLatestData(data.region, data.periods).cars ?? 0;
	const city = await fetchReferenceCity(fetchFn, region, (cars * SQM_PER_CAR) / 1_000_000).catch(() => null);
	return buildChartData(data, region, undefined, city);
}

// $lib/components/charts/custom/carsArea/config.ts

import type { Region } from '$lib/utils/getRegion';
import { withLayerLabel } from '$lib/utils/getRegion';
import type { TableColumn, ChartData, ChartFetchParams } from '$lib/components/charts/types';
import { readItem } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { formatNumber } from '$lib/utils/formatters';
import { PUBLIC_VERSION } from '$env/static/public';
import {
	fetchData,
	getLatestData,
	getColor,
	type CarDensityData
} from '$lib/components/charts/custom/carsDensity/config';
import { withRegionPopulation } from '$lib/utils/population';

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
// Placeholders & Text Generation
// =============================================================================

/** Generate placeholders for CMS heading template */
export function getPlaceholders(
	data: CarDensityData,
	region?: Region | null
): Record<string, string | number> {
	const { region: regionData, periods, source } = data;
	const latest = getLatestData(regionData, periods);

	const totalCars = latest.cars ?? 0;
	const parkingAreaSqm = totalCars * SQM_PER_CAR;
	const footballPitches = parkingAreaSqm / PITCH_AREA_SQM;
	const apartments = parkingAreaSqm / SQM_PER_APARTMENT;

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
		areaKm2: formatNumber(parkingAreaSqm / 1_000_000, 1),
		sqmPerApartment: formatNumber(SQM_PER_APARTMENT, 1),
		stallsPerApartment: STALLS_PER_APARTMENT,
		latestPeriod: latest.period,
		sqmPerCar: SQM_PER_CAR,
		pitchAreaSqm: formatNumber(PITCH_AREA_SQM),
		source: source || '',
		title: `Die ${formatNumber(totalCars)} Autos in ${regionName} stehen auf so viel Fläche wie rund ${formatNumber(roundApartments(apartments))} Durchschnittswohnungen.`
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
	privacyNote?: string
): ChartData {
	const { periods, source, region: regionData, hasPrivacySuppression } = data;
	const latest = getLatestData(regionData, periods);
	const placeholders = getPlaceholders(data, region);

	const totalCars = latest.cars ?? 0;
	const parkingAreaSqm = totalCars * SQM_PER_CAR;
	const apartments = parkingAreaSqm / SQM_PER_APARTMENT;

	const tableRows = [
		{ label: 'Autos gesamt (Stichtag)', value: formatNumber(totalCars) },
		{ label: 'Fläche je Stellplatz (m²)', value: formatNumber(SQM_PER_CAR, 1) },
		{ label: 'Parkfläche gesamt (m²)', value: formatNumber(parkingAreaSqm) },
		{ label: 'Wohnfläche je Durchschnittswohnung (m²)', value: formatNumber(SQM_PER_APARTMENT, 1) },
		{ label: 'Entspricht Durchschnittswohnungen', value: formatNumber(Math.round(apartments)) }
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
				fields: ['id', 'code', 'name', 'layer', 'layer_label', 'center']
			})
		)) as Region;
		region = await withRegionPopulation(region, fetchFn);
	}

	const data = await fetchData(fetchFn, region);
	if (!data.region || data.region.cars.length === 0) return null;

	return buildChartData(data, region);
}

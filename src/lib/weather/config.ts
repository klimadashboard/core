// Shared configuration for all weather station charts (temperature, snow, …).
// klimadashboard.de uses DWD stations, every other site (at, org) uses GeoSphere Austria.

import { PUBLIC_VERSION } from '$env/static/public';

export const IS_DE = PUBLIC_VERSION === 'de';

export const STATION_TABLE = IS_DE ? 'de_dwd_stations' : 'at_geosphere_stations';
export const DATA_TABLE = IS_DE ? 'de_dwd_data' : 'at_geosphere_data';

export const COUNTRY_NAME = IS_DE ? 'Deutschland' : 'Österreich';

export const DATA_SOURCE = IS_DE
	? { name: 'DWD', url: 'https://www.dwd.de/DE/klimaumwelt/cdc/cdc_node.html' }
	: { name: 'GeoSphere Austria', url: 'https://www.geosphere.at' };

/** Station shown when nothing else (URL, region, previous choice) picks one */
export const DEFAULT_STATION_ID = IS_DE ? '403' : '105'; // Berlin-Dahlem (FU) / Wien Hohe Warte

/** Quick picks offered in the station picker outside of region pages */
export const SUGGESTED_STATION_IDS = IS_DE ? ['403', '3379', '722', '3032'] : ['105', '30', '39', '213'];

/** Stations whose snow measurements cover at least this share (%) count as snow stations */
export const SNOW_COVERAGE_MIN = 90;

/** Daily data before this date is not loaded (some stations go back to the 18th century) */
export const DATA_START = '1900-01-01';

/** WMO climate reference periods, oldest first */
export const REFERENCE_PERIODS: Array<[number, number]> = [
	[1961, 1990],
	[1971, 2000],
	[1981, 2010],
	[1991, 2020]
];

/** URL parameter carrying the selected station (old links used `weatherStation`) */
export const STATION_PARAM = 'station';
export const LEGACY_STATION_PARAM = 'weatherStation';

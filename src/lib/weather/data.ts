// Client-side loading of weather stations and their daily data.
// Every chart on a page shares these promises, so each station is fetched once per page view.

import type { DailyRow, Station, StationSeries } from './types';

const DAY = 86400000;

let stationsPromise: Promise<Station[]> | null = null;
const rowsPromises = new Map<string, Promise<DailyRow[]>>();

async function getJson<T>(url: string): Promise<T> {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return res.json();
}

export function loadStations(): Promise<Station[]> {
	stationsPromise ??= getJson<Station[]>('/api/weather/stations').catch((e) => {
		stationsPromise = null; // allow a retry
		throw e;
	});
	return stationsPromise;
}

/** Daily rows from the compact column form of /api/weather/stations/[id] (also used on the server) */
export function decodeSeries(series: StationSeries): DailyRow[] {
	const t0 = Date.parse(series.start);
	const n = series.tmean.length;
	const rows: DailyRow[] = new Array(n);
	for (let i = 0; i < n; i++) {
		const date = new Date(t0 + (series.offsets ? series.offsets[i] : i) * DAY).toISOString().slice(0, 10);
		rows[i] = {
			date,
			year: +date.slice(0, 4),
			month: +date.slice(5, 7),
			md: date.slice(5, 10),
			tmin: series.tmin[i],
			tmax: series.tmax[i],
			tmean: series.tmean[i],
			snow: series.snow[i]
		};
	}
	return rows;
}

/** Daily rows of a station, sorted by date */
export function loadStationRows(stationId: string): Promise<DailyRow[]> {
	let p = rowsPromises.get(stationId);
	if (!p) {
		p = getJson<StationSeries>(`/api/weather/stations/${encodeURIComponent(stationId)}`)
			.then(decodeSeries)
			.catch((e) => {
				rowsPromises.delete(stationId);
				throw e;
			});
		rowsPromises.set(stationId, p);
	}
	return p;
}

/** Great-circle distance in km */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
	const toRad = (x: number) => (x * Math.PI) / 180;
	const dLat = toRad(lat2 - lat1);
	const dLon = toRad(lon2 - lon1);
	const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
	return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Stations sorted by distance to a point, nearest first */
export function stationsByDistance(
	stations: Station[],
	lat: number,
	lng: number
): Array<{ station: Station; km: number }> {
	return stations
		.map((station) => ({ station, km: distanceKm(lat, lng, station.latitude, station.longitude) }))
		.sort((a, b) => a.km - b.km);
}

export function isSnowStation(s: Station, min: number): boolean {
	return s.snowCoverage >= min;
}

// The weather station shared by every weather chart and station picker on a page.
//
// Picking a station anywhere (standalone picker, dropdown inside a chart, map) updates
// all charts. The first chart to mount resolves the initial station:
//   1. ?station= in the URL (also the old ?weatherStation=), e.g. for embeds and shared links
//   2. the station nearest to the region (region dashboards, ?region= embeds)
//   3. the station the reader picked last time
//   4. the site default (Wien Hohe Warte / Berlin-Dahlem)
// Only an explicit choice by the reader is written back to the URL and localStorage.

import { writable, get } from 'svelte/store';
import { browser } from '$app/environment';
import { replaceState } from '$app/navigation';
import { DEFAULT_STATION_ID, LEGACY_STATION_PARAM, STATION_PARAM } from './config';
import { loadStations, stationsByDistance } from './data';
import type { Station } from './types';

export type SelectionReason = 'url' | 'region' | 'stored' | 'default' | 'user' | 'location';

export interface StationSelection {
	station: Station;
	reason: SelectionReason;
	/** Distance to the region center or the reader's location */
	km?: number;
}

const STORAGE_KEY = 'kd_weather_station';

export const stationSelection = writable<StationSelection | null>(null);

let initPromise: Promise<void> | null = null;

function readStored(): string | null {
	try {
		return localStorage.getItem(STORAGE_KEY);
	} catch {
		return null;
	}
}

/** Region centers come as [lng, lat] strings */
export function parseCenter(center: unknown): { lat: number; lng: number } | null {
	if (!Array.isArray(center) || center.length !== 2) return null;
	const [lng, lat] = center.map(Number);
	return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/**
 * Resolve the initial station once per page. Later calls return the same promise.
 * `center` is the region center ([lng, lat]) of the chart's region, if any.
 */
export function initStation(center?: unknown): Promise<void> {
	if (!browser) return Promise.resolve();
	initPromise ??= (async () => {
		const stations = await loadStations();
		if (get(stationSelection)) return; // picked while loading
		const byId = (id: string | null) => (id ? stations.find((s) => s.id === id) : undefined);

		const params = new URL(window.location.href).searchParams;
		const fromUrl = byId(params.get(STATION_PARAM) ?? params.get(LEGACY_STATION_PARAM));
		if (fromUrl) return stationSelection.set({ station: fromUrl, reason: 'url' });

		const point = parseCenter(center);
		if (point && stations.length) {
			const [nearest] = stationsByDistance(stations, point.lat, point.lng);
			return stationSelection.set({ station: nearest.station, reason: 'region', km: nearest.km });
		}

		const stored = byId(readStored());
		if (stored) return stationSelection.set({ station: stored, reason: 'stored' });

		const fallback = byId(DEFAULT_STATION_ID) ?? stations[0];
		if (fallback) stationSelection.set({ station: fallback, reason: 'default' });
	})().catch((e) => {
		initPromise = null;
		throw e;
	});
	return initPromise;
}

/** Called when the reader picks a station: updates all charts, the URL and the stored choice */
export function selectStation(station: Station, reason: SelectionReason = 'user', km?: number) {
	stationSelection.set({ station, reason, km });
	if (!browser) return;
	try {
		localStorage.setItem(STORAGE_KEY, station.id);
	} catch {
		/* storage unavailable */
	}
	try {
		const url = new URL(window.location.href);
		url.searchParams.delete(LEGACY_STATION_PARAM);
		url.searchParams.set(STATION_PARAM, station.id);
		replaceState(url, {});
	} catch {
		/* router not ready yet */
	}
}

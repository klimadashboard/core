import type { ChartFetchParams, ChartData, TableColumn } from '$lib/components/charts/types';
import getDirectusInstance from '$lib/utils/directus';
import { readItems } from '@directus/sdk';
import { formatNumber, formatPercent } from '$lib/utils/formatters';

export interface Incident {
	date_start: string | null;
	lat: number | null;
	/** comma-separated line names, e.g. "9,42" */
	lines: string | null;
}

export interface YearShare {
	year: number;
	total: number;
	geocoded: number;
	/** share of geocoded incidents, 0–100; null without incidents */
	share: number | null;
}

const VIENNA_YEAR = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Vienna', year: 'numeric' });

export async function loadIncidents(fetchFn: typeof fetch): Promise<Incident[]> {
	const directus = getDirectusInstance(fetchFn);
	const items = await directus.request(
		readItems('mobility_tram_parking', {
			limit: -1,
			fields: ['date_start', 'lat', 'lines'],
			// Exclude Wiener Linien "stoerungkurz" entries (incident_id like
			// "R1620-160") -- one duplicate per affected stop, see tramParkingChart.
			filter: { incident_id: { _nstarts_with: 'R' } }
		})
	);
	return items as Incident[];
}

function incidentLines(incident: Incident): string[] {
	const lines = (incident.lines ?? '').split(',').map((l) => l.trim());
	return [...new Set(lines.filter(Boolean))];
}

/** Same rule as the line dropdown of the tramParking map */
function lineGroup(line: string): string {
	if (/^N\d/i.test(line)) return 'Nachtbus';
	if (/^\d+[A-Z]$/i.test(line)) return 'Bus';
	return 'Bim';
}

/** Below this many incidents a share says little */
export const MIN_INCIDENTS = 10;

/** Dropdown options: lines with enough incidents overall, by type, most incidents first */
export function buildLineOptions(
	incidents: Incident[]
): { value: string; label: string; group: string }[] {
	const counts = new Map<string, number>();
	for (const inc of incidents) {
		if (!inc.date_start) continue;
		for (const line of incidentLines(inc)) counts.set(line, (counts.get(line) ?? 0) + 1);
	}
	const groupOrder = ['Bim', 'Bus', 'Nachtbus'];
	const lines = [...counts.entries()]
		.filter(([, n]) => n >= MIN_INCIDENTS)
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de', { numeric: true }))
		.map(([line, n]) => ({
			value: line,
			label: `Linie ${line} - (${formatNumber(n, 0)} Meldungen)`,
			group: lineGroup(line)
		}))
		.sort((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group));
	return [{ value: '', label: 'Alle Linien', group: 'Übersicht' }, ...lines];
}

/**
 * Incidents per year and how many of them could be geocoded (same rule as the map: lat set).
 * With a line, only its incidents count; years without any stay in the result (share null),
 * so the x axis is the same for every line.
 */
export function buildShares(incidents: Incident[], line = ''): YearShare[] {
	const byYear = new Map<number, { total: number; geocoded: number }>();
	for (const inc of incidents) {
		if (!inc.date_start) continue;
		const year = Number(VIENNA_YEAR.format(new Date(inc.date_start)));
		const entry = byYear.get(year) ?? { total: 0, geocoded: 0 };
		byYear.set(year, entry);
		if (line && !incidentLines(inc).includes(line)) continue;
		entry.total += 1;
		if (inc.lat != null) entry.geocoded += 1;
	}
	return [...byYear.entries()]
		.sort(([a], [b]) => a - b)
		.map(([year, { total, geocoded }]) => ({
			year,
			total,
			geocoded,
			share: total ? (geocoded / total) * 100 : null
		}));
}

/**
 * `rows` fill the table; the placeholders always describe all lines (`allRows`), so texts
 * written for the overall numbers stay correct when a line is selected.
 */
export function buildChartData(
	rows: YearShare[],
	allRows: YearShare[] = rows,
	line = ''
): ChartData | null {
	if (!rows.length || !allRows.length) return null;

	const columns: TableColumn[] = [
		{ key: 'year', label: 'Jahr', align: 'left' },
		{
			key: 'total',
			label: line ? `Vorfälle Linie ${line}` : 'Vorfälle',
			align: 'right',
			format: (v) => formatNumber(v as number, 0)
		},
		{
			key: 'geocoded',
			label: 'davon verortet',
			align: 'right',
			format: (v) => formatNumber(v as number, 0)
		},
		{
			key: 'share',
			label: 'Anteil verortet',
			align: 'right',
			format: (v) => formatPercent(v as number, 1)
		}
	];

	const total = allRows.reduce((s, r) => s + r.total, 0);
	const geocoded = allRows.reduce((s, r) => s + r.geocoded, 0);
	const latest = allRows[allRows.length - 1];

	return {
		raw: rows,
		table: {
			columns,
			rows,
			filename: `falschparker-wien-anteil-verortet${line ? `-linie-${line.toLowerCase()}` : ''}`
		},
		placeholders: {
			total: formatNumber(total, 0),
			geocoded: formatNumber(geocoded, 0),
			shareAll: formatPercent(total ? (geocoded / total) * 100 : 0, 0),
			latestYear: latest.year,
			latestShare: formatPercent(latest.share ?? 0, 0)
		},
		meta: { source: 'Wiener Linien Störungsmeldungen | f59.at, eigene Berechnungen' }
	};
}

export async function fetchChartData({
	fetch: fetchFn
}: ChartFetchParams): Promise<ChartData | null> {
	try {
		return buildChartData(buildShares(await loadIncidents(fetchFn)));
	} catch (e) {
		console.error('tramParkingGeocoded fetchChartData error:', e);
		return null;
	}
}

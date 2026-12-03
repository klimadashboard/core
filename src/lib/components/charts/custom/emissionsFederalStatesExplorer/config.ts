// Bundesländer-Emissionsexplorer (AT): data loading and table, shared by the server snapshot and index.svelte.
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import type { ChartData, ChartFetchParams } from '$lib/components/charts/types';

const SOURCE = 'BLI 2025 (1990-2023)';
export const SECTORS = [
	{ value: 'Gesamt', label: 'Alle Sektoren', key: null },
	{ value: 'Energie', label: 'Energie', key: 'energy' },
	{ value: 'Industrie', label: 'Industrie', key: 'industry' },
	{ value: 'Verkehr', label: 'Verkehr', key: 'traffic' },
	{ value: 'Gebäude', label: 'Gebäude', key: 'buildings' },
	{ value: 'Landwirtschaft', label: 'Landwirtschaft', key: 'agriculture' },
	{ value: 'Müll', label: 'Abfallwirtschaft', key: 'waste' },
	{ value: 'F-Gase', label: 'Fluorierte Gase', key: 'fluorinated' }
];

export type StatesData = {
	/** category -> state -> year -> t CO2eq */
	data: Record<string, Record<string, Record<number, number>>>;
	years: number[];
	/** state -> year -> inhabitants (Statistik Austria, as of 1 January) */
	population: Record<string, Record<number, number>>;
};

export async function loadStatesData(fetchFn: typeof fetch): Promise<StatesData> {
	const directus = getDirectusInstance(fetchFn);
	const rows = (await directus.request(
		readItems('emissions_data', {
			filter: {
				_and: [{ country: { _eq: 'AT' } }, { source: { _eq: SOURCE } }, { type: { _eq: 'Gesamt' } }]
			},
			fields: ['year', 'value', 'region.id', 'region.name', 'category.label'],
			limit: -1
		})
	)) as {
		year: number;
		value: number | null;
		region: { id: string; name: string } | null;
		category: { label: string } | null;
	}[];

	// population per state and year (optional: per-capita view is hidden without it)
	const nameById = new Map(rows.filter((r) => r.region).map((r) => [r.region!.id, r.region!.name]));
	const population: StatesData['population'] = {};
	try {
		const pop = (await directus.request(
			readItems('population', {
				filter: { region: { _in: [...nameById.keys()] } },
				fields: ['region', 'period', 'value'],
				limit: -1
			})
		)) as { region: string; period: string; value: number | null }[];
		for (const p of pop) {
			const name = nameById.get(p.region);
			const year = Number(String(p.period).slice(0, 4));
			if (!name || !p.value || !Number.isFinite(year)) continue;
			(population[name] ??= {})[year] = p.value;
		}
	} catch {
		// per-capita view stays hidden
	}

	// only the seven sectors; the data also holds a "KSG" sum row that must not be added again
	const sectorLabels = new Set(SECTORS.filter((s) => s.key).map((s) => s.value));
	const data: StatesData['data'] = { Gesamt: {} };
	for (const r of rows) {
		const state = r.region?.name;
		const cat = r.category?.label;
		if (!state || !cat || !sectorLabels.has(cat) || r.value == null) continue;
		((data[cat] ??= {})[state] ??= {})[r.year] = r.value;
		const total = (data.Gesamt[state] ??= {});
		total[r.year] = (total[r.year] ?? 0) + r.value;
	}
	const years = [...new Set(rows.map((r) => r.year))].sort((a, b) => a - b);
	return { data, years, population };
}

/** table for the card: one row per year, one column per state (t CO2eq) */
export function buildChartData({ data, years }: StatesData, sector: string): ChartData {
	const series = data[sector] ?? {};
	const names = Object.keys(series).sort((a, b) => a.localeCompare(b, 'de'));
	const fmt = (v: any) => (typeof v === 'number' ? Math.round(v).toLocaleString('de-AT') : '–');
	const rows = years.map((year) => ({
		year,
		...Object.fromEntries(names.map((n) => [n, series[n][year] ?? null]))
	}));
	const sectorLabel = SECTORS.find((s) => s.value === sector)?.label ?? sector;
	return {
		raw: rows,
		table: {
			columns: [
				{ key: 'year', label: 'Jahr', align: 'left' },
				...names.map((n) => ({ key: n, label: `${n} (t)`, align: 'right' as const, format: fmt }))
			],
			rows,
			filename: `emissionen_bundeslaender_${sector.toLowerCase().replace(/[^a-z]+/g, '_')}`
		},
		placeholders: { sector: sectorLabel, firstYear: String(years[0]), lastYear: String(years.at(-1)) },
		meta: { source: `Umweltbundesamt, Bundesländer Luftschadstoff-Inventur (BLI 2025), ${years[0]}–${years.at(-1)}` }
	};
}

export async function fetchChartData({ fetch }: ChartFetchParams): Promise<ChartData | null> {
	const states = await loadStatesData(fetch);
	return states.years.length ? buildChartData(states, 'Gesamt') : null;
}

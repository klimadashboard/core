// $lib/components/charts/custom/renewablesJobs/config.ts
// Gross employment in renewable energies per German state, 2016–2025 (GWS 2026 for the Bertelsmann
// Stiftung), from a CSV in Directus files (long table: region, country, period, category, value,
// unit, source, update). Categories: wind, solar, hydro, ambient_heat (Wärmepumpen), biomass, total;
// plus <tech>_per_1000 for the last year (jobs per 1,000 employees), not used here.
// Data exist for the 16 states and Germany. Every page shows all states (ranking, map) and the
// state of the page region (line chart): a state itself, else the state among its parents,
// else (country, regions across states) Germany.
import type { ChartData, ChartFetchParams, TableColumn } from '$lib/components/charts/types';
import Papa from 'papaparse';
import { readItem, readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { getFallbackParentIds } from '$lib/utils/regionAggregation';
import { formatNumber } from '$lib/utils/formatters';

const DIRECTUS = 'https://base.klimadashboard.org';
const DEFAULT_CSV = '270021f7-7c6d-4c9c-ba7a-d8e5a4d2f70c';
const COUNTRY_DE = '3d5acf1a-8120-44d1-966b-62c21fa5d331';

export const TECHS = ['wind', 'solar', 'hydro', 'ambient_heat', 'biomass'] as const;
export type Tech = (typeof TECHS)[number];
export type Values = Record<Tech | 'total', number>;

export interface TechConfig {
	key: Tech;
	label: string;
	color: string;
	/** variant for dark mode (only where the base colour lacks contrast on a dark background) */
	colorDark: string;
}

/** Order as in the source legend; colours as on the regional dashboards (Solar-/Wind-/Biomasse-Ausbau,
 * Wärmepumpe orange so it stands apart from the two greens), the same in dark mode except Wärmepumpe */
export const TECH_CONFIG: TechConfig[] = [
	{ key: 'wind', label: 'Windenergie', color: '#003B80', colorDark: '#003B80' },
	{ key: 'solar', label: 'Solarenergie', color: '#E0A906', colorDark: '#E0A906' },
	{ key: 'hydro', label: 'Wasserkraft', color: '#11707F', colorDark: '#11707F' },
	{ key: 'ambient_heat', label: 'Wärmepumpe', color: '#EA580C', colorDark: '#F97316' },
	{ key: 'biomass', label: 'Biomasse', color: '#4A7A22', colorDark: '#4A7A22' }
];

export interface StateSeries {
	id: string;
	name: string;
	/** values per year */
	years: Map<number, Values>;
}

export interface JobsData {
	years: number[];
	/** the 16 states, alphabetical */
	states: StateSeries[];
	germany: StateSeries;
	/** state of the page region, or Germany when there is none */
	focus: StateSeries;
	/** the page region's own state id (for highlighting); null on country pages */
	focusStateId: string | null;
	source: string;
	update: string;
}

type Row = { region: string; period: number; category: string; value: number; source: string; update: string };

/** Changes are shown against 2021 (first year of the GWS comparison), else the first year */
export const baseYear = (years: number[]) => (years.includes(2021) ? 2021 : years[0]);

type RegionRef = { id: string; layer?: string; parents?: Array<{ id: string; layer: string }> | null };

const empty = (): Values => ({ wind: 0, solar: 0, hydro: 0, ambient_heat: 0, biomass: 0, total: 0 });

async function loadCsv(fetch: typeof globalThis.fetch, file: string): Promise<Row[]> {
	// version from modified_on so a replaced file isn't served from the cache
	let v = '';
	try {
		const meta = await fetch(`${DIRECTUS}/files/${file}?fields=modified_on`);
		if (meta.ok) v = (await meta.json())?.data?.modified_on ?? '';
	} catch {
		/* unversioned */
	}
	const res = await fetch(`${DIRECTUS}/assets/${file}${v ? `?v=${encodeURIComponent(v)}` : ''}`);
	if (!res.ok) throw new Error(`CSV ${res.status}`);
	const text = await res.text();
	return Papa.parse<Row>(text.replace(/^﻿/, ''), {
		header: true,
		dynamicTyping: true,
		skipEmptyLines: true
	}).data;
}

/** State id for the page region: the state itself or the state among its parents */
function stateOf(region: RegionRef | null) {
	if (!region) return null;
	if (region.layer === 'state') return region.id;
	return region.parents?.find((p) => p.layer === 'state')?.id ?? null;
}

export async function loadJobs(
	fetch: typeof globalThis.fetch,
	regionId: string | null,
	csv?: string | null
): Promise<JobsData | null> {
	const directus = getDirectusInstance(fetch);
	const [rows, region] = await Promise.all([
		loadCsv(fetch, csv || DEFAULT_CSV),
		regionId
			? directus
					.request(readItem('regions', regionId, { fields: ['id', 'layer', 'country', 'parents'] }))
					.then((r) => r as unknown as RegionRef)
					.catch(() => null)
			: Promise.resolve(null)
	]);
	if (!rows.length) return null;

	const byRegion = new Map<string, Map<number, Values>>();
	for (const r of rows) {
		const cat = r.category as Tech | 'total';
		if (!(TECHS as readonly string[]).includes(cat) && cat !== 'total') continue;
		if (typeof r.value !== 'number') continue;
		let years = byRegion.get(r.region);
		if (!years) byRegion.set(r.region, (years = new Map()));
		let v = years.get(r.period);
		if (!v) years.set(r.period, (v = empty()));
		v[cat] = r.value;
	}
	if (!byRegion.has(COUNTRY_DE)) return null;

	const ids = [...byRegion.keys()];
	const names = (await directus.request(
		readItems('regions', { filter: { id: { _in: ids } }, fields: ['id', 'name'], limit: -1 })
	)) as Array<{ id: string; name: string }>;
	const nameOf = new Map(names.map((n) => [n.id, n.name]));

	const series = (id: string): StateSeries => ({
		id,
		name: nameOf.get(id) ?? (id === COUNTRY_DE ? 'Deutschland' : id),
		years: byRegion.get(id)!
	});
	const germany = series(COUNTRY_DE);
	const states = ids
		.filter((id) => id !== COUNTRY_DE)
		.map(series)
		.sort((a, b) => a.name.localeCompare(b.name, 'de'));

	// aggregate regions (Metropolregion) have no parents: the state most of their members lie in
	const focusStateId =
		stateOf(region) ??
		(regionId ? (await getFallbackParentIds(regionId, [], fetch))[0] : null) ??
		null;
	const focus = states.find((s) => s.id === focusStateId) ?? germany;
	const years = [...germany.years.keys()].sort((a, b) => a - b);

	return {
		years,
		states,
		germany,
		focus,
		focusStateId: focus === germany ? null : focus.id,
		source: rows[0].source ?? 'GWS',
		update: rows[0].update ?? ''
	};
}

/** Relative change of total jobs between two years, as a fraction */
export function change(s: StateSeries, from: number, to: number, key: Tech | 'total' = 'total') {
	const a = s.years.get(from)?.[key];
	const b = s.years.get(to)?.[key];
	return a && b != null ? b / a - 1 : null;
}

const fmtJobs = (v: number) => formatNumber(v, 0);
const fmtChange = (v: number | null) =>
	v == null ? '–' : `${v >= 0 ? '+' : '−'}${formatNumber(Math.abs(v) * 100, 1)} %`;
export { fmtJobs, fmtChange };

/** `focus`: the region the heading describes (the picker's choice; default the page region's state) */
export function buildChartData(data: JobsData, focus: StateSeries = data.focus): ChartData {
	const first = data.years[0];
	const last = data.years.at(-1)!;
	const changeFrom = baseYear(data.years);

	const rows = [...data.states, data.germany].flatMap((s) =>
		data.years.map((year) => {
			const v = s.years.get(year) ?? empty();
			return { region: s.name, year, ...v };
		})
	);
	const columns: TableColumn[] = [
		{ key: 'region', label: 'Region' },
		{ key: 'year', label: 'Jahr', align: 'right' },
		...TECH_CONFIG.map((t) => ({ key: t.key, label: t.label, align: 'right' as const, format: fmtJobs })),
		{ key: 'total', label: 'Gesamt', align: 'right', format: fmtJobs }
	];

	const ranked = [...data.states].sort(
		(a, b) => (b.years.get(last)?.total ?? 0) - (a.years.get(last)?.total ?? 0)
	);
	const focusLast = focus.years.get(last) ?? empty();
	const topTech = [...TECH_CONFIG].sort((a, b) => focusLast[b.key] - focusLast[a.key])[0];
	const rank = ranked.findIndex((s) => s.id === focus.id);

	return {
		raw: rows,
		table: { columns, rows, filename: 'beschaeftigung-erneuerbare-energien' },
		placeholders: {
			year: last,
			firstYear: first,
			changeFrom,
			stateName: focus.name,
			stateJobs: fmtJobs(focusLast.total),
			stateChange: fmtChange(change(focus, changeFrom, last)),
			stateRank: rank >= 0 ? rank + 1 : null,
			stateTopTech: topTech.label,
			stateTopTechJobs: fmtJobs(focusLast[topTech.key]),
			germanyJobs: fmtJobs(data.germany.years.get(last)?.total ?? 0),
			germanyChange: fmtChange(change(data.germany, changeFrom, last)),
			topState: ranked[0]?.name ?? '',
			topStateJobs: fmtJobs(ranked[0]?.years.get(last)?.total ?? 0)
		},
		meta: { source: data.source, updateDate: data.update }
	};
}

export async function fetchChartData({
	fetch,
	regionId,
	chartConfig
}: ChartFetchParams): Promise<ChartData | null> {
	try {
		const data = await loadJobs(fetch, regionId, chartConfig?.csv);
		return data ? buildChartData(data) : null;
	} catch (e) {
		console.error('[renewablesJobs]', e);
		return null;
	}
}

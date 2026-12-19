// $lib/components/charts/custom/renewablesValueAdded/config.ts
// Regional value added by wind and solar power per Kreis (BI, IÖW & IW Consult 2026), from the
// Directus table `economy_renewables` (indicator `value_added`; import:
// klimadashboard-flow/manual/import-economy-renewables.py). Categories wind, pv_rooftop,
// pv_groundmounted, total; scenario minimum or potential; years 2023 and 2033.
// Data exist for districts only; every other region is shown through its districts:
// - country, state, aggregate (Metropolregion, …): ranking of its districts (country: all of them)
// - district: ranking of the districts of its state, the district highlighted
// - municipality: as its district
// - state, and a city state's district or municipality: ranking of the states, the state highlighted
// Values are absolute (Mio. Euro), so regions are the sums of their districts.
import type { ChartData, ChartFetchParams, TableColumn } from '$lib/components/charts/types';
import { readItem, readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { districtComparison } from '$lib/utils/regionAggregation';
import { formatNumber } from '$lib/utils/formatters';

export const TECHS = ['wind', 'pv_rooftop', 'pv_groundmounted'] as const;
export type Tech = (typeof TECHS)[number];
export type Scenario = 'minimum' | 'potential';

export const TECH_LABELS: Record<Tech, string> = {
	wind: 'Windkraft',
	pv_rooftop: 'Photovoltaik Dach',
	pv_groundmounted: 'Photovoltaik Freifläche'
};
export const SCENARIO_LABELS: Record<Scenario, string> = {
	minimum: 'Mindestwert',
	potential: 'Potenzial'
};

type Parent = { id: string; layer: string };
/** values per technology plus total, in Mio. Euro */
export type Values = Record<Tech | 'total', number>;
/** key: `${period}_${scenario}` */
export type Series = Record<string, Values>;

export interface District {
	id: string;
	name: string;
	layerLabel: string | null;
	parents: Parent[];
	values: Series;
}

export interface Reference {
	id: string;
	name: string;
	layer: string;
	values: Series;
	count: number;
}

export interface ValueAddedData {
	periods: number[];
	source: string;
	unit: string;
	regionId: string;
	regionName: string;
	/** districts of the ranking */
	members: District[];
	/** states of the country: on the country page, on a state page and for a city state */
	states: Reference[];
	/** the state highlighted in the state ranking (a state page or a city state), else null */
	stateId: string | null;
	/** the region itself (unless a district), its parents with data and the country, largest last */
	references: Reference[];
	/** the page region itself if it is a district */
	district: District | null;
	/** all districts with data in the country (for ranks) */
	all: District[];
	/** number of districts with data in the country */
	total: number;
	/** set when the page region is shown through a district of another name */
	shownAs: string | null;
}

export const key = (period: number, scenario: Scenario) => `${period}_${scenario}`;
const empty = (): Values => ({ wind: 0, pv_rooftop: 0, pv_groundmounted: 0, total: 0 });

function sum(ds: District[]): Series {
	const out: Series = {};
	for (const d of ds)
		for (const [k, v] of Object.entries(d.values)) {
			const acc = (out[k] ??= empty());
			for (const f of Object.keys(acc) as (keyof Values)[]) acc[f] += v[f];
		}
	return out;
}
const membersOf = (all: District[], id: string) =>
	all.filter((d) => d.parents.some((p) => p.id === id));

/** values of any region picked in the drilldown: a Kreis itself, otherwise the sum of its Kreise */
export function valuesOf(data: ValueAddedData, id: string): Series | null {
	const district = data.all.find((d) => d.id === id);
	if (district) return district.values;
	const ref = [...data.references, ...data.states].find((r) => r.id === id);
	if (ref) return ref.values;
	const ds = membersOf(data.all, id);
	return ds.length ? sum(ds) : null;
}

/** rank of every district in the country (1 = highest total) for one period and scenario */
export function ranks(all: District[], period: number, scenario: Scenario): Map<string, number> {
	const k = key(period, scenario);
	return new Map(
		[...all]
			.sort((a, b) => (b.values[k]?.total ?? 0) - (a.values[k]?.total ?? 0))
			.map((d, i) => [d.id, i + 1])
	);
}

interface ValueRow {
	region: string;
	year: number;
	category: string;
	scenario: Scenario;
	value: number;
	unit: string;
	source: string;
}

export async function loadValueAdded(
	fetch: typeof globalThis.fetch,
	regionId: string | null
): Promise<ValueAddedData | null> {
	if (!regionId) return null;
	const directus = getDirectusInstance(fetch);

	const [parsed, page] = await Promise.all([
		directus.request(
			readItems('economy_renewables', {
				filter: { indicator: { _eq: 'value_added' }, value: { _nnull: true } },
				fields: ['region', 'year', 'category', 'scenario', 'value', 'unit', 'source'],
				limit: -1
			})
		) as Promise<ValueRow[]>,
		directus.request(
			readItem('regions', regionId, {
				fields: ['id', 'name', 'layer', 'country', 'parents', 'visible']
			})
		) as Promise<any>
	]);
	const rows = parsed.map((r) => ({ ...r, value: Number(r.value) }));
	if (!rows.length || !page) return null;

	// values per district
	const byRegion = new Map<string, Series>();
	for (const r of rows) {
		if (!(r.category in empty()) || (r.scenario !== 'minimum' && r.scenario !== 'potential'))
			continue;
		const series = byRegion.get(r.region) ?? {};
		byRegion.set(r.region, series);
		(series[key(r.year, r.scenario)] ??= empty())[r.category as keyof Values] = r.value;
	}
	const periods = [...new Set(rows.map((r) => r.year))].sort((a, b) => a - b);

	// all districts of the country (an `_in` filter with 400 ids makes the URL too long)
	const regions = (await directus.request(
		readItems('regions', {
			filter: { layer: { _eq: 'district' }, country: { _eq: page.country } },
			fields: ['id', 'name', 'layer_label', 'parents'],
			limit: -1
		})
	)) as any[];
	const all: District[] = regions
		.filter((r) => byRegion.has(r.id))
		.map((r) => ({
			id: r.id,
			name: r.name,
			layerLabel: r.layer_label,
			parents: r.parents ?? [],
			values: byRegion.get(r.id)!
		}));

	const scope = await districtComparison(fetch, page, all, (ds) => ({ values: sum(ds) }));
	if (!scope) return null;
	const { region, members, references, district, shownAs } = scope;

	// a state, or a city state (its state holds a single Kreis), is ranked among the states
	const ownState =
		region.layer === 'state'
			? region.id
			: region.layer === 'district' && members.length === 1
				? ((region.parents ?? []).find((p) => p.layer === 'state')?.id ?? null)
				: null;
	let states = scope.states;
	if (ownState && !states.length) {
		const stateRegions = (await directus.request(
			readItems('regions', {
				filter: { layer: { _eq: 'state' }, country: { _eq: page.country } },
				fields: ['id', 'name', 'layer'],
				limit: -1
			})
		)) as any[];
		states = stateRegions
			.map((s) => {
				const ds = membersOf(all, s.id);
				return { id: s.id, name: s.name, layer: s.layer, count: ds.length, values: sum(ds) };
			})
			.filter((s) => s.count);
	}
	const stateId = ownState && states.some((s) => s.id === ownState) ? ownState : null;

	return {
		periods,
		source: rows[0].source,
		unit: rows[0].unit,
		regionId: region.id,
		regionName: region.name,
		members,
		states,
		stateId,
		references,
		district,
		all,
		total: all.length,
		// a kreisfreie Stadt is its own Kreis: the note would only repeat the page name
		shownAs: shownAs && shownAs !== page.name ? shownAs : null
	};
}

const fmt = (v: number) => formatNumber(v, 1);

export function buildChartData(data: ValueAddedData): ChartData {
	const columns: TableColumn[] = [
		{ key: 'name', label: 'Region', align: 'left' },
		{ key: 'type', label: 'Art', align: 'left' },
		{ key: 'period', label: 'Jahr', align: 'right' },
		{ key: 'scenario', label: 'Szenario', align: 'left' },
		...TECHS.map((t) => ({
			key: t,
			label: `${TECH_LABELS[t]} (${data.unit})`,
			align: 'right' as const,
			format: fmt
		})),
		{ key: 'total', label: `Summe (${data.unit})`, align: 'right', format: fmt }
	];
	const rowsOf = (name: string, type: string, values: Series) =>
		data.periods.flatMap((p) =>
			(['minimum', 'potential'] as Scenario[]).map((s) => ({
				name,
				type,
				period: p,
				scenario: SCENARIO_LABELS[s],
				...(values[key(p, s)] ?? empty())
			}))
		);
	// the page's own Kreis first, then the sums (state, country), then the other Kreise
	const ownId = data.district?.id;
	const districtRows = (d: District) => rowsOf(d.name, d.layerLabel ?? 'Kreis', d.values);
	const rows = [
		...data.members.filter((d) => d.id === ownId).flatMap(districtRows),
		...data.references.flatMap((r) => rowsOf(r.name, `Summe von ${r.count} Kreisen`, r.values)),
		...data.members
			.filter((d) => d.id !== ownId)
			.sort((a, b) => a.name.localeCompare(b.name, 'de'))
			.flatMap(districtRows)
	];

	const now = data.periods[0];
	const future = data.periods.at(-1)!;
	const own = (data.district ?? data.references[0]).values;
	const rank = data.district ? ranks(data.all, now, 'minimum').get(data.district.id) : undefined;
	// a Kreis without a row for a period counts as zero rather than breaking the text
	const nowMin = own[key(now, 'minimum')] ?? empty();
	const nowPot = own[key(now, 'potential')] ?? empty();
	const futMin = own[key(future, 'minimum')] ?? empty();
	const futPot = own[key(future, 'potential')] ?? empty();
	const byNow = [...data.members].sort(
		(a, b) =>
			(b.values[key(now, 'minimum')]?.total ?? 0) - (a.values[key(now, 'minimum')]?.total ?? 0)
	);
	const top = byNow[0];
	// "Ansbach" is a Landkreis and a kreisfreie Stadt: name the kind where the name is ambiguous
	const topName =
		top.layerLabel && data.all.some((d) => d.name === top.name && d.id !== top.id)
			? `${top.name} (${top.layerLabel})`
			: top.name;
	const largestTech = TECHS.reduce((a, b) => (nowMin[b] > nowMin[a] ? b : a));

	return {
		raw: rows,
		table: { columns, rows, filename: `regionale-wertschoepfung-erneuerbare-${now}-${future}` },
		placeholders: {
			year: now,
			futureYear: future,
			source: data.source,
			unit: data.unit,
			regionName: data.regionName,
			min: fmt(nowMin.total),
			pot: fmt(nowPot.total),
			futureMin: fmt(futMin.total),
			futurePot: fmt(futPot.total),
			growth: nowMin.total ? formatNumber((futMin.total / nowMin.total - 1) * 100, 0) : '',
			largestTech: TECH_LABELS[largestTech],
			largestTechShare: nowMin.total
				? formatNumber((nowMin[largestTech] / nowMin.total) * 100, 0)
				: '',
			rank: rank ?? '',
			total: data.total,
			count: data.members.length,
			topRegion: topName,
			topValue: fmt(top?.values[key(now, 'minimum')]?.total ?? 0),
			// one flag per text variant (the CMS templates only know {{#if key}})
			isDistrict: !!data.district,
			isCountry: !data.district && data.references.length === 1,
			isRegion: !data.district && data.references.length > 1
		},
		meta: { source: data.source, updateDate: '2026' }
	};
}

export async function fetchChartData({
	fetch,
	regionId
}: ChartFetchParams): Promise<ChartData | null> {
	const data = await loadValueAdded(fetch, regionId);
	return data ? buildChartData(data) : null;
}

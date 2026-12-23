import getDirectusInstance from '$lib/utils/directus';
import { withLayerLabel } from '$lib/utils/getRegion';
import { aggregate, readItems } from '@directus/sdk';
import type { Region } from '$lib/utils/getRegion';
import type { ChartData, TableColumn, ChartFetchParams } from '$lib/components/charts/types';
import { isAggregateRegion } from '$lib/utils/regionAggregation';
import { withPopulation } from '$lib/utils/population';

export interface HeatingCategory {
	key: string;
	label: string;
	color: string;
	featured?: boolean;
}

export interface HeatingDataPoint {
	category: string;
	value: number;
	percentage: number | null;
	region_label?: string;
}

export interface RegionWithDistance {
	id: string;
	code: string;
	name: string;
	layer: string;
	layer_label?: string | null;
	country?: string;
	center: [string, string];
	population?: number;
	parents?: Array<{ id: string; layer: string }>;
	distance?: number;
}

const GAS_COLOR = '#118BD2';
const OIL_COLOR = '#9C3A03';

/** Gas and oil, the two heating types to replace: exchange cards, comparison rings, heading */
export const FOSSIL_TYPES = [
	{ key: 'gas', short: 'Gas', label: 'Gasheizungen', icon: 'flame', color: GAS_COLOR },
	{ key: 'heating oil', short: 'Öl', label: 'Ölheizungen', icon: 'drop', color: OIL_COLOR }
] as const;

export const categories: HeatingCategory[] = [
	{ key: 'gas', label: 'Gasheizungen', color: GAS_COLOR, featured: true },
	{
		key: 'district heating (various energy sources)',
		label: 'Fernwärme',
		color: '#BF1A5C',
		featured: true
	},
	{ key: 'heating oil', label: 'Heizöl', color: OIL_COLOR, featured: true },
	{ key: 'electricity (without heat pump)', label: 'Strom', color: '#EA2643' },
	{ key: 'wood, wood pellets', label: 'Holz', color: '#9F987A' },
	{
		key: 'solar/geothermal energy, heat pumps',
		label: 'Wärmepumpen, Solar-/Geothermie',
		color: '#047857',
		featured: true
	},
	{ key: 'no energy source (no heating)', label: 'Keine Heizung', color: '#6B7280' },
	{ key: 'coal', label: 'Kohle', color: '#374151' },
	{ key: 'biomass (excluding wood), biogas', label: 'Biomasse & Biogas', color: '#3F6212' }
];

export const cityRegions = ['091620000000', '110000000000', '020000000000'];

// Target year for climate goals (AT: 2040 Klimaneutralität, DE: 2045)
export const TARGET_YEAR_DE = 2045;
export const TARGET_YEAR_AT = 2040;
export const TARGET_YEAR = TARGET_YEAR_DE; // backwards compat default

export const CENSUS_DATE_DE = new Date('2022-05-15');

/** Get target year for a country */
export function getTargetYear(country?: string): number {
	return country === 'AT' ? TARGET_YEAR_AT : TARGET_YEAR_DE;
}

/** Get total days from a base date until target year */
export function getTotalDaysToTarget(country?: string, baseDate?: Date): number {
	const target = getTargetYear(country);
	const base = baseDate ?? CENSUS_DATE_DE;
	const targetDate = new Date(`${target}-01-01`);
	return Math.floor((targetDate.getTime() - base.getTime()) / (1000 * 60 * 60 * 24));
}

/** Format exchange rate per time unit */
export function formatExchangeRate(total: number, country?: string, baseDate?: Date): { value: number; unit: 'day' | 'month' | 'year' } {
	const totalDays = getTotalDaysToTarget(country, baseDate);
	const perDay = total / totalDays;
	const perMonth = perDay * 30.4375;
	const perYear = perDay * 365;

	if (perYear > 100) {
		if (perMonth > 60) {
			return { value: Math.round(perDay), unit: 'day' };
		}
		return { value: Math.round(perMonth), unit: 'month' };
	}
	return { value: Math.round(perYear), unit: 'year' };
}

/** Props for the gas and oil ExchangeCards */
export function getExchangeCards(data: HeatingDataPoint[], country?: string) {
	return FOSSIL_TYPES.map(({ color, icon, label, key }) => ({
		color,
		icon,
		label,
		rate: formatExchangeRate(data.find((d) => d.category === key)?.value ?? 0, country)
	}));
}

/** Get child municipalities for a district or an aggregate region (Metropolregion) */
function getChildMunicipalities(
	regions: RegionWithDistance[],
	parent: { id: string; layer: string }
): RegionWithDistance[] {
	return regions.filter(
		(r) =>
			r.layer === 'municipality' &&
			Array.isArray(r.parents) &&
			r.parents.some((p) => p.id === parent.id && p.layer === parent.layer)
	);
}

/** Whether census data for this region is summed from its municipalities */
function isSummedFromMunicipalities(region: RegionWithDistance): boolean {
	return region.layer === 'state' || region.layer === 'district' || isAggregateRegion(region);
}

/** Find parent state for an AT region */
function findParentState(
	regionObj: RegionWithDistance,
	allRegions: RegionWithDistance[]
): RegionWithDistance | null {
	// A state has its own data, and so has the country (Mikrozensus has a row for Österreich)
	if (regionObj.layer === 'state' || regionObj.layer === 'country') return regionObj;

	// Find parent state from parents array
	const stateParent = regionObj.parents?.find((p) => p.layer === 'state');
	if (stateParent) {
		return allRegions.find((r) => r.id === stateParent.id) ?? null;
	}

	// Fallback: for districts, look at child municipalities' parent states
	if (regionObj.layer === 'district') {
		const child = allRegions.find(
			(r) =>
				r.layer === 'municipality' &&
				r.parents?.some((p) => p.id === regionObj.id && p.layer === 'district')
		);
		if (child) {
			const childState = child.parents?.find((p) => p.layer === 'state');
			if (childState) return allRegions.find((r) => r.id === childState.id) ?? null;
		}
	}

	return null;
}

/** Get the region whose data is actually displayed (may differ from selected region).
 *  AT: data is at federal state level, so a municipality/district maps to its parent state.
 *  DE: municipality has its own data; districts aggregate child municipalities. */
export function getDataRegion(
	region: RegionWithDistance | null,
	allRegions: RegionWithDistance[]
): RegionWithDistance | null {
	if (!region) return null;
	if (region.country === 'AT') {
		return findParentState(region, allRegions) ?? region;
	}
	return region;
}

/** Fetch heating data for an AT region (mikrozensus, by federal state) */
async function fetchHeatingDataAT(
	regionObj: RegionWithDistance,
	allRegions: RegionWithDistance[],
	fetchFn: typeof fetch
): Promise<{ data: HeatingDataPoint[]; stateName: string; dataPeriod?: string }> {
	const state = findParentState(regionObj, allRegions);
	if (!state) return { data: [], stateName: '' };

	const directus = getDirectusInstance(fetchFn);

	// Query mikrozensus data for the parent state, latest year, absolute values
	const rawData = (await directus.request(
		readItems('energy_heating_systems', {
			filter: {
				source: { _eq: 'mikrozensus-statistik-austria' },
				region: { _eq: state.id },
				unit: { _eq: 'absolute' }
			},
			sort: ['-period'],
			limit: -1
		})
	)) as any[];

	if (rawData.length === 0) return { data: [], stateName: state.name };

	// Get the latest period only
	const latestPeriod = rawData[0].period;
	const latestData = rawData.filter((d) => d.period === latestPeriod);

	const total = latestData.find((d) => d.category === 'total')?.value ?? 0;
	const data = latestData.map((d) => ({
		category: d.category,
		value: d.value,
		percentage: total ? (d.value / total) * 100 : null,
		region_label: state.name
	}));

	return {
		data: data.sort((a, b) => (a.category === 'total' ? -1 : b.category === 'total' ? 1 : 0)),
		stateName: state.name,
		dataPeriod: latestPeriod
	};
}

/**
 * Label the Mikrozensus survey wave a period belongs to.
 * The survey runs every two years from July to June, so the period stored as
 * 2024-12-31 covers July 2023 – June 2024 and is published as "2023/2024".
 */
export function formatMikrozensusPeriod(period: string | null | undefined): string {
	if (!period) return '';
	const year = Number(String(period).slice(0, 4));
	if (!Number.isFinite(year)) return '';
	return `${year - 1}/${year}`;
}

/** Heating counts over time: region id → category → survey year → number of heatings */
export type HeatingHistory = Map<string, Map<string, Map<number, number>>>;

/** All Mikrozensus survey waves for Austria and its states (DE has a single census, so no history) */
export async function fetchHeatingHistoryAT(fetchFn: typeof fetch = fetch): Promise<HeatingHistory> {
	const rows = (await getDirectusInstance(fetchFn).request(
		readItems('energy_heating_systems', {
			filter: {
				source: { _eq: 'mikrozensus-statistik-austria' },
				unit: { _eq: 'absolute' }
			},
			fields: ['region', 'category', 'period', 'value'],
			sort: ['period'],
			limit: -1
		})
	)) as unknown as Array<{ region: string; category: string; period: string; value: number | null }>;

	const history: HeatingHistory = new Map();
	for (const { region, category, period, value } of rows) {
		if (value == null) continue;
		if (!history.has(region)) history.set(region, new Map());
		const byCategory = history.get(region)!;
		if (!byCategory.has(category)) byCategory.set(category, new Map());
		byCategory.get(category)!.set(Number(period.slice(0, 4)), Number(value));
	}
	return history;
}

/** Sum DE census heating counts per category, optionally limited to some municipalities.
 *  Directus sums server-side; the id list is chunked so each GET URL stays short
 *  (SEARCH would avoid that but is blocked by CORS in the browser). */
async function sumCensusByCategory(
	fetchFn: typeof fetch,
	municipalityIds?: string[]
): Promise<HeatingDataPoint[]> {
	const directus = getDirectusInstance(fetchFn);
	const source = { _eq: 'zensus-federal-statistical-office' };
	const chunks: (string[] | null)[] = [];
	if (!municipalityIds) chunks.push(null);
	else for (let i = 0; i < municipalityIds.length; i += 100) chunks.push(municipalityIds.slice(i, i + 100));

	const rows = (
		await Promise.all(
			chunks.map((ids) =>
				directus.request(
					aggregate('energy_heating_systems', {
						aggregate: { sum: ['value'] },
						groupBy: ['category'],
						query: { filter: ids ? { source, region: { _in: ids } } : { source } }
					})
				)
			)
		)
	).flat() as unknown as Array<{ category: string; sum: { value: string | null } }>;

	const sums = new Map<string, number>();
	for (const r of rows) sums.set(r.category, (sums.get(r.category) ?? 0) + (Number(r.sum.value) || 0));
	const total = sums.get('total') ?? 0;
	return [...sums].map(([category, value]) => ({
		category,
		value,
		percentage: total ? (value / total) * 100 : null
	}));
}

/** Fetch heating data for a region (DE: census per municipality, AT: mikrozensus per federal state) */
export async function fetchHeatingData(
	regionObj: RegionWithDistance | null,
	allRegions: RegionWithDistance[],
	fetchFn: typeof fetch = fetch
): Promise<{ data: HeatingDataPoint[]; dataPeriod?: string }> {
	if (!regionObj) return { data: [] };

	// AT regions: use mikrozensus data aggregated to federal state level
	if (regionObj.country === 'AT') {
		const { data, dataPeriod } = await fetchHeatingDataAT(regionObj, allRegions, fetchFn);
		return { data, dataPeriod };
	}

	// DE: the census covers every municipality, so the country sums the whole source;
	// states, districts and aggregate regions sum their municipalities
	if (regionObj.layer === 'country') return { data: await sumCensusByCategory(fetchFn) };
	if (!isSummedFromMunicipalities(regionObj)) return { data: await sumCensusByCategory(fetchFn, [regionObj.id]) };

	const muniIds = getChildMunicipalities(allRegions, regionObj).map((c) => c.id);
	return { data: muniIds.length ? await sumCensusByCategory(fetchFn, muniIds) : [] };
}

/** Build region label with aggregation info for districts / AT state-level */
export function buildRegionLabel(
	region: RegionWithDistance | null,
	allRegions: RegionWithDistance[]
): string {
	if (!region) return '';

	// AT regions: show state-level attribution
	if (region.country === 'AT') {
		const state = findParentState(region, allRegions);
		if (state && state.id !== region.id) {
			return `${region.name} – Daten für ${state.name} (Bundesland)`;
		}
		return region.name ?? '';
	}

	if (isSummedFromMunicipalities(region)) {
		const count = getChildMunicipalities(allRegions, region).length;
		return `${region.name} – aggregiert aus ${count} Gemeinden`;
	}
	return region.name ?? '';
}

/** Calculate distance between two points using Haversine formula */
export function getDistance(
	center1: [string, string],
	center2: [string, string]
): number {
	const R = 6371; // Earth's radius in km
	const lat1 = parseFloat(center1[1]);
	const lon1 = parseFloat(center1[0]);
	const lat2 = parseFloat(center2[1]);
	const lon2 = parseFloat(center2[0]);
	const dLat = (lat2 - lat1) * (Math.PI / 180);
	const dLon = (lon2 - lon1) * (Math.PI / 180);
	const a =
		Math.sin(dLat / 2) * Math.sin(dLat / 2) +
		Math.cos(lat1 * (Math.PI / 180)) *
			Math.cos(lat2 * (Math.PI / 180)) *
			Math.sin(dLon / 2) *
			Math.sin(dLon / 2);
	const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
	return R * c;
}

/** Get comparison regions — regions that have distinct data from the selected one.
 *  AT: always compares federal states (since data is at state level).
 *  DE: large cities compare with other major cities; every other region with its federal state
 *  and Germany (Germany itself with the federal states). */
export function getComparisonRegions(
	selectedRegion: RegionWithDistance | null,
	allRegions: RegionWithDistance[]
): RegionWithDistance[] {
	if (!selectedRegion) return [];

	// AT: compare at state level (data is per federal state)
	if (selectedRegion.country === 'AT') {
		const dataRegion = getDataRegion(selectedRegion, allRegions);
		const otherStates = allRegions.filter(
			(r) =>
				r.country === 'AT' &&
				r.layer === 'state' &&
				r.id !== dataRegion?.id
		);
		// Sort by distance from the selected region (or its parent state)
		const anchor = dataRegion ?? selectedRegion;
		return otherStates
			.map((r) => ({
				...r,
				distance: anchor.center ? getDistance(anchor.center, r.center) : Infinity
			}))
			.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
			.slice(0, 5);
	}

	// DE large cities: the other major cities
	if (isLargeCity(selectedRegion)) {
		return allRegions.filter(
			(d) => cityRegions.includes(d.code) && d.id !== selectedRegion.id
		);
	}

	// Germany: its federal states
	if (selectedRegion.layer === 'country') {
		return allRegions
			.filter((r) => r.layer === 'state' && r.country === selectedRegion.country)
			.sort((a, b) => a.name.localeCompare(b.name, 'de'));
	}

	// Everything else: its federal state (for a Metropolregion the one most of it lies in) and Germany
	const state =
		selectedRegion.layer === 'state'
			? null
			: isAggregateRegion(selectedRegion)
				? findMajorityState(selectedRegion, allRegions)
				: (allRegions.find(
						(r) =>
							r.layer === 'state' &&
							selectedRegion.parents?.some((p) => p.id === r.id)
					) ?? null);
	const country = allRegions.find(
		(r) => r.layer === 'country' && r.country === selectedRegion.country
	);
	return [state, country].filter((r): r is RegionWithDistance => !!r);
}

/** A city (kreisfreie Stadt, Stadt, city state) with more than 100,000 inhabitants */
function isLargeCity(region: RegionWithDistance): boolean {
	if (!region.population || region.population <= 100000) return false;
	return cityRegions.includes(region.code) || /stadt/i.test(region.layer_label ?? '');
}

/** The state most of an aggregate region's municipalities belong to */
function findMajorityState(
	region: RegionWithDistance,
	allRegions: RegionWithDistance[]
): RegionWithDistance | null {
	const counts = new Map<string, number>();
	for (const m of getChildMunicipalities(allRegions, region)) {
		const stateId = m.parents?.find((p) => p.layer === 'state')?.id;
		if (stateId) counts.set(stateId, (counts.get(stateId) ?? 0) + 1);
	}
	const topId = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
	return allRegions.find((r) => r.id === topId) ?? null;
}

const VISUALISED_COUNT = 6;

/** Process data for chart display */
export function processChartData(data: HeatingDataPoint[]): {
	visualised: HeatingDataPoint[];
	other: HeatingDataPoint[];
	total: number;
} {
	const totalEntry = data.find((d) => d.category === 'total');
	const total = totalEntry?.value ?? 0;

	const processed = data
		.filter((d) => d.category !== 'total')
		.map((d) => ({
			...d,
			percentage: total ? (d.value / total) * 100 : null
		}))
		.sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0));

	// Always the six largest types as rings, so every region shows the same 2×3 / 3×2 grid
	return {
		visualised: processed.slice(0, VISUALISED_COUNT),
		other: processed.slice(VISUALISED_COUNT),
		total
	};
}

/** Get category config by key */
export function getCategoryConfig(key: string): HeatingCategory | undefined {
	return categories.find((c) => c.key === key);
}

/** Format number for display */
export function formatNumber(value: number | null | undefined): string {
	if (value == null) return '–';
	return value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
}

/** Build table columns */
export function getTableColumns(): TableColumn[] {
	return [
		{ key: 'category', label: 'Energieträger', align: 'left' },
		{
			key: 'value',
			label: 'Anzahl',
			align: 'right',
			format: (v) => formatNumber(v)
		},
		{
			key: 'percentage',
			label: 'Anteil (%)',
			align: 'right',
			format: (v) => formatNumber(v)
		}
	];
}

/** Build table rows */
export function buildTableRows(data: HeatingDataPoint[]): Array<Record<string, any>> {
	return data
		.filter((d) => d.category !== 'total')
		.map((d) => {
			const cat = getCategoryConfig(d.category);
			return {
				category: cat?.label || d.category,
				value: d.value,
				percentage: d.percentage
			};
		})
		.sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0));
}

/** Get placeholders for text templates */
export function getPlaceholders(
	data: HeatingDataPoint[],
	region: RegionWithDistance | null,
	allRegions: RegionWithDistance[],
	dataPeriod?: string
): Record<string, string | number> {
	const processed = processChartData(data);
	const gasEntry = data.find((d) => d.category === 'gas');
	const oilEntry = data.find((d) => d.category === 'heating oil');
	const heatPumpEntry = data.find((d) => d.category === 'solar/geothermal energy, heat pumps');

	const country = region?.country;
	const gasRate = formatExchangeRate(gasEntry?.value ?? 0, country);
	const oilRate = formatExchangeRate(oilEntry?.value ?? 0, country);

	// Use the actual data region name (e.g. Steiermark, not Graz)
	const dataRegion = getDataRegion(region, allRegions);
	const layerLabel = (dataRegion as any)?.layer_label || (region as any)?.layer_label || '';

	const isAT = country === 'AT';
	const isDE = country === 'DE' || !country;

	const districtHeatingEntry = data.find(
		(d) => d.category === 'district heating (various energy sources)'
	);
	const woodEntry = data.find((d) => d.category === 'wood, wood pellets');
	const fossilPct =
		(gasEntry?.percentage ?? 0) + (oilEntry?.percentage ?? 0);

	// Build regionName with layer_label suffix for disambiguation (e.g., "Salzburg (Bundesland)")
	const baseName = dataRegion?.name || region?.name || '';
	const regionNameDisplay = layerLabel && region?.layer !== 'country'
		? withLayerLabel(baseName, layerLabel)
		: baseName;

	return {
		regionName: regionNameDisplay,
		layerLabel,
		regionLabel: buildRegionLabel(region, allRegions),
		total: processed.total,
		gasCount: gasEntry?.value ?? 0,
		gasPercentage: formatNumber(gasEntry?.percentage ?? 0),
		gasExchangeValue: gasRate.value,
		gasExchangeUnit: gasRate.unit,
		oilCount: oilEntry?.value ?? 0,
		oilPercentage: formatNumber(oilEntry?.percentage ?? 0),
		oilExchangeValue: oilRate.value,
		oilExchangeUnit: oilRate.unit,
		heatPumpCount: heatPumpEntry?.value ?? 0,
		heatPumpPercentage: formatNumber(heatPumpEntry?.percentage ?? 0),
		districtHeatingPercentage: formatNumber(districtHeatingEntry?.percentage ?? 0),
		woodPercentage: formatNumber(woodEntry?.percentage ?? 0),
		fossilPercentage: formatNumber(fossilPct),
		targetYear: getTargetYear(country),
		// Data vintage: AT = Mikrozensus survey wave, DE = Zensus reference date
		dataPeriod: isAT ? formatMikrozensusPeriod(dataPeriod) : '2022',
		dataYear: isAT ? (dataPeriod ? String(dataPeriod).slice(0, 4) : '') : '2022',
		// Country flags for conditional text blocks
		isAT: isAT ? 1 : 0,
		isDE: isDE ? 1 : 0
	};
}

/** Build ChartData for Card integration */
export function buildChartData(
	data: HeatingDataPoint[],
	region: RegionWithDistance | null,
	allRegions: RegionWithDistance[],
	dataPeriod?: string
): ChartData {
	const isAT = region?.country === 'AT';
	const dataRegion = getDataRegion(region, allRegions);
	const periodLabel = formatMikrozensusPeriod(dataPeriod);
	return {
		raw: data,
		table: {
			columns: getTableColumns(),
			rows: buildTableRows(data),
			filename: 'heating_systems'
		},
		placeholders: getPlaceholders(data, region, allRegions, dataPeriod),
		meta: {
			updateDate: isAT ? dataPeriod : '2024-06-26',
			source: isAT
				? `Statistik Austria, Mikrozensus Energieeinsatz der Haushalte${periodLabel ? ` ${periodLabel}` : ''}`
				: 'Statistisches Bundesamt (2024): Zensus 2022',
			region: region as any,
			dataRegion: dataRegion as any
		}
	};
}

export async function fetchChartData({
	regionId,
	fetch: fetchFn
}: ChartFetchParams): Promise<ChartData | null> {
	if (!regionId) return null;

	const directus = getDirectusInstance(fetchFn);

	const fields = ['id', 'code', 'name', 'layer', 'layer_label', 'country', 'center', 'parents'];
	// The shared list is the same request for every region (so the response cache serves it);
	// the requested region is added on its own if it is not in it (e.g. a Metropolregion not yet
	// public). States always: the AT data is per state, and some states (Wien, Salzburg) are not
	// launched yet but carry the data of their municipalities
	const shared = (await directus.request(
		readItems('regions', {
			fields,
			filter: { _or: [{ visible: { _eq: true } }, { layer: { _in: ['state', 'country'] } }] },
			limit: -1
		})
	)) as { id: string }[];
	const own = shared.some((r) => r.id === regionId)
		? []
		: ((await directus
				.request(readItems('regions', { fields, filter: { id: { _eq: regionId } }, limit: 1 }))
				.catch(() => [])) as { id: string }[]);
	const allRegions = (await withPopulation([...shared, ...own], fetchFn)) as unknown as (RegionWithDistance & {
		layer_label?: string;
	})[];

	const region = allRegions.find((r) => r.id === regionId) as RegionWithDistance | undefined;
	if (!region) return null;

	const { data, dataPeriod } = await fetchHeatingData(region, allRegions, fetchFn);
	if (!data || data.length === 0) return null;

	return buildChartData(data, region, allRegions, dataPeriod);
}

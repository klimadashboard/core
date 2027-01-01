import type { Region } from '$lib/utils/getRegion';
import type { ChartData, ChartFetchParams, TableColumn } from '$lib/components/charts/types';
import { formatNumber, formatPercent } from '$lib/utils/formatters';
import getDirectusInstance from '$lib/utils/directus';
import { readItem, readItems } from '@directus/sdk';

export interface EnergyCategory {
	key: string;
	label: string;
	color: string;
}

export interface FinalEnergyData {
	years: number[];
	categories: EnergyCategory[];
	/** MWh per `${year}|${category}` */
	values: Map<string, number>;
	source: string;
	updateDate: string | null;
}

/** First year shown; earlier balances are not displayed. */
export const FIRST_YEAR = 2017;

/** Display names overriding the Directus category labels (used by every view, table and text) */
const CARRIER_LABELS: Record<string, string> = {
	treibstoff_fossil: 'Fossile Kraftstoffe',
	treibstoff_biogen: 'Biogene Kraftstoffe'
};

/** Energy-carrier rows of the region's own balance from FIRST_YEAR on; regions without one show the empty state (no parent fallback). */
export async function fetchData(
	regionId: string | null,
	fetch: typeof globalThis.fetch
): Promise<FinalEnergyData | null> {
	if (!regionId) return null;
	const rows = (await getDirectusInstance(fetch).request(
		readItems('energy_final_consumption', {
			filter: {
				region: { _eq: regionId },
				year: { _gte: FIRST_YEAR },
				// rows with a sector are the carrier × sector matrix (fetchMatrix)
				sector: { _null: true },
				category: { dimension: { _eq: 'carrier' } }
			},
			fields: [
				'year',
				'value',
				'source',
				'update',
				'category.code',
				'category.label',
				'category.color',
				'category.sort'
			],
			sort: ['year', 'category.sort'],
			limit: -1
		})
	)) as any[];
	if (!rows.length) return null;

	const categories = new Map<string, EnergyCategory>();
	const values = new Map<string, number>();
	for (const r of rows) {
		const c = r.category;
		if (!categories.has(c.code))
			categories.set(c.code, {
				key: c.code,
				label: CARRIER_LABELS[c.code] ?? c.label,
				color: c.color
			});
		values.set(`${r.year}|${c.code}`, Number(r.value));
	}
	return {
		years: [...new Set(rows.map((r) => r.year as number))],
		categories: [...categories.values()],
		values,
		source: rows[0].source ?? '',
		updateDate:
			rows
				.map((r) => r.update)
				.filter(Boolean)
				.sort()
				.at(-1) ?? null
	};
}

export interface FinalEnergyMatrix {
	year: number;
	sectors: EnergyCategory[];
	/** MWh per `${sector}|${carrier}`; combinations absent from the balance are missing */
	values: Map<string, number>;
}

/**
 * Latest year of the region's carrier × sector split (BISKO balance): the rows of
 * energy_final_consumption that have a `sector`; null when the region has none.
 * Optional extra view: any load failure yields null instead of failing the chart.
 */
export async function fetchMatrix(
	regionId: string | null,
	fetch: typeof globalThis.fetch
): Promise<FinalEnergyMatrix | null> {
	if (!regionId) return null;
	const directus = getDirectusInstance(fetch);
	let rows: Array<{ year: number; category: string; sector: string; value: number | string }>;
	let sectorRows: any[];
	try {
		[rows, sectorRows] = (await Promise.all([
			directus.request(
				readItems('energy_final_consumption', {
					filter: {
						region: { _eq: regionId },
						year: { _gte: FIRST_YEAR },
						sector: { _nnull: true }
					},
					fields: ['year', 'category', 'sector', 'value'],
					limit: -1
				})
			),
			directus.request(
				readItems('energy_final_consumption_category', {
					filter: { dimension: { _eq: 'sector' } },
					fields: ['code', 'label', 'color', 'sort'],
					sort: ['sort']
				})
			)
		])) as [any[], any[]];
	} catch {
		return null;
	}
	rows = rows.filter((r) => Number.isFinite(Number(r.value)));
	if (!rows.length) return null;

	const year = Math.max(...rows.map((r) => r.year));
	const values = new Map<string, number>();
	for (const r of rows.filter((r) => r.year === year))
		values.set(`${r.sector}|${r.category}`, Number(r.value));

	// Column order and labels from the category collection; only sectors present in the data
	const sectors = sectorRows
		.filter((s) => [...values.keys()].some((k) => k.startsWith(`${s.code}|`)))
		.map((s) => ({ key: s.code, label: s.label, color: s.color }));
	return { year, sectors, values };
}

export function valueOf(data: FinalEnergyData, year: number, key: string) {
	return data.values.get(`${year}|${key}`) ?? 0;
}

export function totalOf(data: FinalEnergyData, year: number) {
	return data.categories.reduce((sum, c) => sum + valueOf(data, year, c.key), 0);
}

/**
 * Carriers counted as fossil for the headline share. Strom and Fernwärme are left out:
 * their generation mix is not part of this balance.
 */
const FOSSIL_CARRIERS = ['erdgas', 'heizoel', 'kohle', 'treibstoff_fossil'];

export function buildChartData(data: FinalEnergyData, region: Region | null): ChartData {
	const cats = data.categories;
	const mwh = (v: number) => formatNumber(v, 0);
	const columns: TableColumn[] = [
		{ key: 'year', label: 'Jahr', align: 'left' },
		...[...cats, { key: 'total', label: 'Gesamt' }].map((c) => ({
			key: c.key,
			label: `${c.label} (MWh)`,
			align: 'right' as const,
			format: mwh
		}))
	];
	const rows = data.years.map((year) => ({
		year,
		...Object.fromEntries(cats.map((c) => [c.key, valueOf(data, year, c.key)])),
		total: totalOf(data, year)
	}));

	const first = data.years[0];
	const last = data.years.at(-1)!;
	const firstTotal = totalOf(data, first);
	const lastTotal = totalOf(data, last);
	const change = firstTotal ? (lastTotal / firstTotal - 1) * 100 : 0;
	const fossilTotal = FOSSIL_CARRIERS.reduce((sum, key) => sum + valueOf(data, last, key), 0);
	const largest = [...cats].sort(
		(a, b) => valueOf(data, last, b.key) - valueOf(data, last, a.key)
	)[0];

	return {
		raw: rows,
		table: {
			columns,
			rows,
			filename: `endenergieverbrauch-energietraeger-${region?.name ?? ''}`
		},
		placeholders: {
			regionName: region?.name ?? '',
			// layer + label: withRegionPhrases() builds "im Landkreis Fürth" in the page language
			regionLayer: region?.layer ?? null,
			regionLayerLabel: region?.layer_label ?? null,
			firstYear: first,
			lastYear: last,
			firstTotalTWh: formatNumber(firstTotal / 1e6, 1),
			lastTotalTWh: formatNumber(lastTotal / 1e6, 1),
			changePercent: `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatPercent(Math.abs(change), 0)}`,
			fossilShare: lastTotal ? formatPercent((fossilTotal / lastTotal) * 100, 0) : '',
			fossilTWh: formatNumber(fossilTotal / 1e6, 1),
			largestCategory: largest?.label ?? '',
			largestCategoryTWh: largest ? formatNumber(valueOf(data, last, largest.key) / 1e6, 1) : ''
		},
		meta: { source: data.source, updateDate: data.updateDate ?? undefined, region }
	};
}

export async function fetchChartData({
	fetch,
	regionId
}: ChartFetchParams): Promise<ChartData | null> {
	const data = await fetchData(regionId, fetch);
	if (!data) return null;
	const region = (await getDirectusInstance(fetch).request(
		readItem('regions', regionId!, { fields: ['id', 'name', 'layer', 'layer_label'] })
	)) as Region;
	return buildChartData(data, region);
}

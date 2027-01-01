// $lib/components/charts/custom/renewableProductionAndGoalsAT/config.ts
import type { TableColumn, ChartData, ChartFetchParams } from '$lib/components/charts/types';
import { formatDate, formatNumber } from '$lib/utils/formatters';
import { PUBLIC_VERSION } from '$env/static/public';
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';

/** One measurement from `ee_produktion`, in long format */
export interface ProductionRow {
	/** ISO date (YYYY-MM-DD) */
	date: string;
	/** Directus energy type key, e.g. `windkraft` */
	type: string;
	/** Readable category label */
	category: string;
	/** Production in the period (daily for wind, monthly otherwise), TWh */
	value: number | null;
	/** Rolling 12-month production up to this date, TWh */
	rolling: number | null;
}

interface ApiRecord {
	DateTime: string;
	Type: string[] | string;
	value: number | null;
	Jahresproduktion: number | null;
}

export const categoryLabels: Record<string, string> = {
	windkraft: 'Windkraft',
	pv: 'Photovoltaik',
	wasserkraft: 'Wasserkraft',
	biomasse: 'Biomasse'
};

export async function fetchProduction(fetch: typeof globalThis.fetch): Promise<ProductionRow[]> {
	const directus = getDirectusInstance(fetch);
	const records = (await directus.request(
		readItems('ee_produktion', {
			filter: { Country: { _eq: PUBLIC_VERSION.toUpperCase() } },
			fields: ['DateTime', 'Type', 'value', 'Jahresproduktion'],
			sort: ['DateTime'],
			limit: -1
		})
	)) as ApiRecord[];

	return records
		.map((r) => {
			const type = Array.isArray(r.Type) ? r.Type[0] : r.Type;
			return {
				date: r.DateTime.slice(0, 10),
				type,
				category: categoryLabels[type] ?? type,
				value: r.value,
				rolling: r.Jahresproduktion
			};
		})
		.filter((r) => r.type && (r.value != null || r.rolling != null))
		.sort((a, b) => a.date.localeCompare(b.date) || a.category.localeCompare(b.category));
}

export function getTableColumns(): TableColumn[] {
	const num = (decimals: number) => (v: any) =>
		typeof v === 'number' ? formatNumber(v, decimals) : '–';
	return [
		{ key: 'date', label: 'Datum', align: 'left', format: (v) => formatDate(v) },
		{ key: 'category', label: 'Kategorie', align: 'left' },
		{ key: 'value', label: 'Produktion im Zeitraum (TWh)', align: 'right', format: num(3) },
		{
			key: 'rolling',
			label: 'Jahresproduktion (rollierend 12 Monate) (TWh)',
			align: 'right',
			format: num(2)
		}
	];
}

export function buildChartData(rows: ProductionRow[]): ChartData {
	const latest: Record<string, ProductionRow> = {};
	for (const r of rows) if (r.rolling != null) latest[r.type] = r;

	const placeholders: Record<string, string> = {};
	for (const [type, r] of Object.entries(latest)) {
		placeholders[`${type}Rolling`] = formatNumber(r.rolling as number, 2);
		placeholders[`${type}Date`] = formatDate(r.date);
	}

	return {
		raw: rows,
		table: {
			columns: getTableColumns(),
			rows,
			filename: 'erneuerbare-produktion'
		},
		placeholders,
		meta: {
			updateDate: rows.at(-1)?.date
		}
	};
}

export async function fetchChartData({ fetch }: ChartFetchParams): Promise<ChartData | null> {
	const rows = await fetchProduction(fetch);
	if (!rows.length) return null;
	return buildChartData(rows);
}

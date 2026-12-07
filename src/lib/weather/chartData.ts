// Helpers for the ChartData that weather charts hand to the Card (source line, table, placeholders)
import type { ChartData, TableColumn } from '$lib/components/charts/types';
import { DATA_SOURCE } from './config';
import type { DailyRow, Station } from './types';

const fmt = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;

export function slug(s: string): string {
	return s
		.toLowerCase()
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/ß/g, 'ss')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
}

export function weatherChartData(
	station: Station,
	rows: DailyRow[],
	{
		raw,
		columns,
		tableRows,
		filename,
		placeholders = {},
		note
	}: {
		raw: any[];
		columns: TableColumn[];
		tableRows: Record<string, any>[];
		filename: string;
		placeholders?: ChartData['placeholders'];
		note?: string;
	}
): ChartData {
	const first = rows[0]?.date;
	const last = rows[rows.length - 1]?.date;
	return {
		raw,
		hasData: raw.length > 0,
		table: { columns, rows: tableRows, filename: `${filename}-${slug(station.name)}` },
		placeholders: {
			stationName: station.name,
			stationHeight: station.height,
			stationId: station.id,
			...placeholders
		},
		meta: {
			source: `<a href="${DATA_SOURCE.url}" target="_blank" rel="noopener">${DATA_SOURCE.name}</a>, Station ${station.name} (${station.height} m, ID ${station.id})${first && last ? `, ${fmt(first)}–${fmt(last)}` : ''}`,
			updateDate: last,
			note
		}
	};
}

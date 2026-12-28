import type { ChartFetchParams, ChartData, TableColumn } from '$lib/components/charts/types';
import getDirectusInstance from '$lib/utils/directus';
import { readItems } from '@directus/sdk';
import { formatNumber } from '$lib/utils/formatters';

interface Incident {
	date_start: string | null;
}

export interface YearSeries {
	year: number;
	/**
	 * cumulative incidents per calendar day, index 0 = 1 Jan; shorter for the running
	 * year. Non-leap years carry the value of 28 Feb over 29 Feb.
	 */
	cases: number[];
}

/** Every year is laid out on the days of a leap year, so a day is the same date in all of them */
export const DAYS_PER_YEAR = 366;
export const LEAP_DAY = 60;

export function isLeapYear(year: number): boolean {
	return new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
}

export const MONTHS = [
	'Jän',
	'Feb',
	'Mär',
	'Apr',
	'Mai',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Okt',
	'Nov',
	'Dez'
];
/** first day of each month in a leap year, 1-based */
export const MONTH_STARTS = [1, 32, 61, 92, 122, 153, 183, 214, 245, 275, 306, 336];

/** 366 -> "31. Dez" */
export function formatDay(day: number): string {
	const month = MONTH_STARTS.findLastIndex((start) => start <= day);
	return `${day - MONTH_STARTS[month] + 1}. ${MONTHS[month]}`;
}

const VIENNA_DATE = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Europe/Vienna',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

/**
 * [year, day (1-366)] of a timestamp in Vienna local time. The day is looked up
 * in a leap year (2000) for every year, so 1 Mar is always day 61.
 */
function viennaYearDay(iso: string): [number, number] {
	const [y, m, d] = VIENNA_DATE.format(new Date(iso)).split('-').map(Number);
	return [y, Math.round((Date.UTC(2000, m - 1, d) - Date.UTC(2000, 0, 1)) / 86400000) + 1];
}

export async function loadIncidents(fetchFn: typeof fetch): Promise<Incident[]> {
	const directus = getDirectusInstance(fetchFn);
	const items = await directus.request(
		readItems('mobility_tram_parking', {
			limit: -1,
			fields: ['date_start'],
			// Exclude Wiener Linien "stoerungkurz" entries (incident_id like
			// "R1620-160") -- one duplicate per affected stop, see tramParkingChart.
			filter: { incident_id: { _nstarts_with: 'R' } }
		})
	);
	return items as Incident[];
}

export function buildSeries(incidents: Incident[], today = new Date()): YearSeries[] {
	const [currentYear, currentDay] = viennaYearDay(today.toISOString());
	const daily = new Map<number, number[]>();

	for (const inc of incidents) {
		if (!inc.date_start) continue;
		const [year, day] = viennaYearDay(inc.date_start);
		if (!daily.has(year)) daily.set(year, new Array(DAYS_PER_YEAR).fill(0));
		daily.get(year)![day - 1] += 1;
	}

	return [...daily.entries()]
		.sort(([a], [b]) => a - b)
		.map(([year, d]) => {
			const length = year === currentYear ? currentDay : DAYS_PER_YEAR;
			let sum = 0;
			return { year, cases: d.slice(0, length).map((v) => (sum += v)) };
		});
}

export function buildChartData(series: YearSeries[]): ChartData | null {
	if (!series.length) return null;

	const current = series[series.length - 1];
	const previous = series.find((s) => s.year === current.year - 1);
	const day = current.cases.length;

	const rows = series.map((s) => ({
		year: s.year,
		cases: s.cases.at(-1) ?? 0,
		casesToDate: s.cases[Math.min(day, s.cases.length) - 1] ?? 0
	}));

	const columns: TableColumn[] = [
		{ key: 'year', label: 'Jahr', align: 'left' },
		{
			key: 'cases',
			label: 'Vorfälle (Gesamtjahr)',
			align: 'right',
			format: (v) => formatNumber(v as number, 0)
		},
		{
			key: 'casesToDate',
			label: `Vorfälle bis ${formatDay(day)}`,
			align: 'right',
			format: (v) => formatNumber(v as number, 0)
		}
	];

	return {
		raw: rows,
		table: { columns, rows, filename: 'falschparker-wien-jahresverlauf' },
		placeholders: {
			currentYear: current.year,
			casesToDate: formatNumber(current.cases.at(-1) ?? 0, 0),
			previousYear: previous?.year ?? null,
			previousCasesToDate: previous ? formatNumber(previous.cases[day - 1] ?? 0, 0) : null
		},
		meta: { source: 'Wiener Linien Störungsmeldungen | f59.at' }
	};
}

export async function fetchChartData({
	fetch: fetchFn
}: ChartFetchParams): Promise<ChartData | null> {
	try {
		return buildChartData(buildSeries(await loadIncidents(fetchFn)));
	} catch (e) {
		console.error('tramParkingCumulative fetchChartData error:', e);
		return null;
	}
}

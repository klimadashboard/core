// $lib/components/charts/custom/windPipeline/config.ts
//
// Wind turbines on land by status: in operation, approved and planned for a year,
// not yet approved. Planned capacity is translated into households it could supply.
// All numbers come from Directus aggregates over energy_wind_units (MaStR + Goal100).

import type { Region } from '$lib/utils/getRegion';
import { withLayerLabel } from '$lib/utils/getRegion';
import type { ChartData, TableColumn } from '$lib/components/charts/types';
import { formatNumber } from '$lib/utils/formatters';
import { getAggregateCodes } from '$lib/utils/regionAggregation';
import { regionPhrases } from '$lib/utils/regionPhrase';

const UNITS_URL = 'https://base.klimadashboard.org/items/energy_wind_units';

const STATUS_PLANNED = '31';
const STATUS_OPERATING = '35,37'; // in Betrieb, vorübergehend stillgelegt
const STATUS_EVER_BUILT = '35,37,38';

/**
 * Households one MW of onshore wind supplies.
 * "20 Windräder (5 MW Onshore) versorgen 60.000 Haushalte" → 60,000 / 100 MW.
 * Override per chart with config `householdsPerMw`.
 */
export const HOUSEHOLDS_PER_MW = 600;
/** Average persons per household, to compare with the region's population. Config `personsPerHousehold`. */
export const PERSONS_PER_HOUSEHOLD = 2.0;
/** Years from the current one shown as their own row; later ones are summed up */
const YEARS_SHOWN = 3;

export type RowGroup = 'operating' | 'approved' | 'pending';

export interface Amount {
	units: number;
	power_kw: number;
}

export interface PipelineRow extends Amount {
	key: string;
	label: string;
	/** Shorter label for narrow screens */
	short: string;
	group: RowGroup;
	color: string;
	/** Approved units whose planned date has passed (only in the first planned row) */
	overdueUnits?: number;
}

export interface PipelineData {
	rows: PipelineRow[];
	operating: Amount;
	approved: Amount;
	pending: Amount;
	planned: Amount;
	/** Commissioned in the last 12 months (incl. units shut down since) */
	lastYear: Amount;
	region: Region | null;
}

export interface PipelineOptions {
	householdsPerMw: number;
	personsPerHousehold: number;
}

export function getOptions(config: Record<string, any> | null | undefined): PipelineOptions {
	const num = (v: unknown, fallback: number) =>
		typeof v === 'number' && v > 0 ? v : Number(v) > 0 ? Number(v) : fallback;
	return {
		householdsPerMw: num(config?.householdsPerMw, HOUSEHOLDS_PER_MW),
		personsPerHousehold: num(config?.personsPerHousehold, PERSONS_PER_HOUSEHOLD)
	};
}

export const COLORS = {
	operating: '#003B80',
	planned: ['#2F6FB8', '#5C93CF', '#8DB5E0', '#BDD5EE'],
	pending: '#9CA3AF'
};

export function households(powerKw: number, opts: PipelineOptions): number {
	return (powerKw / 1000) * opts.householdsPerMw;
}

/** Households living in the region, from its population */
export function regionHouseholds(region: Region | null, opts: PipelineOptions): number | null {
	const population = Number(region?.population);
	return population > 0 ? population / opts.personsPerHousehold : null;
}

/** "32,8 Mio." / "412.000" / "3.100": households rounded so they don't look exact */
export function formatHouseholds(n: number): string {
	if (n >= 1_000_000) return `${formatNumber(n / 1_000_000, n >= 10_000_000 ? 1 : 2)} Mio.`;
	if (n >= 10_000) return formatNumber(Math.round(n / 1000) * 1000);
	if (n >= 1_000) return formatNumber(Math.round(n / 100) * 100);
	return formatNumber(Math.round(n / 10) * 10);
}

/** Power with a German decimal comma: "1,43 GW", "155,7 MW", "800 kW" */
export function formatPowerDe(kw: number): string {
	const abs = Math.abs(kw);
	if (abs >= 1_000_000) return `${formatNumber(kw / 1_000_000, abs >= 10_000_000 ? 1 : 2)}\u202FGW`;
	if (abs >= 1_000) return `${formatNumber(kw / 1_000, abs >= 100_000 ? 0 : 1)}\u202FMW`;
	return `${formatNumber(kw)}\u202FkW`;
}

// ============================================================================
// DATA FETCHING
// ============================================================================

/** True where the MaStR unit table applies: Germany and its regions */
export function isGerman(region: Region | null): boolean {
	if (!region) return true;
	if (region.country && region.country.toUpperCase() !== 'DE') return false;
	if (region.layer === 'country' && region.code?.toLowerCase() !== 'de') return false;
	return true;
}

/** Gemeindeschlüssel prefixes of a region; [] = all of Germany; null = no data for this region */
async function regionCodes(region: Region | null, fetchFn: typeof fetch): Promise<string[] | null> {
	if (!isGerman(region)) return null;
	if (!region || region.layer === 'country' || !region.layer) return [];
	const aggregate = await getAggregateCodes(region, fetchFn);
	const list = aggregate ?? region.codeShort ?? region.code;
	const codes = (list || '').split(',').filter(Boolean);
	return codes.length ? codes : null;
}

async function aggregate(
	codes: string[],
	filters: Record<string, string>,
	groupBy: string | null,
	fetchFn: typeof fetch
): Promise<any[]> {
	const query = new URLSearchParams({
		'aggregate[count]': 'id',
		'aggregate[sum]': 'net_power_kw',
		'filter[offshore][_neq]': 'true',
		...filters
	});
	if (codes.length === 1) query.set('filter[region][_starts_with]', codes[0]);
	else codes.forEach((code, i) => query.set(`filter[_or][${i}][region][_starts_with]`, code));
	if (groupBy) query.set('groupBy[]', groupBy);

	const response = await fetchFn(`${UNITS_URL}?${query}`);
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	return (await response.json()).data || [];
}

const toAmount = (row: any): Amount => ({
	units: Number(row?.count?.id) || 0,
	power_kw: Number(row?.sum?.net_power_kw) || 0
});

const add = (a: Amount, b: Amount): Amount => ({
	units: a.units + b.units,
	power_kw: a.power_kw + b.power_kw
});

const ZERO: Amount = { units: 0, power_kw: 0 };

export async function fetchPipeline(
	region: Region | null,
	fetchFn: typeof fetch = fetch
): Promise<PipelineData | null> {
	const codes = await regionCodes(region, fetchFn);
	if (!codes) return null;

	const currentYear = new Date().getFullYear();
	// Last 12 months up to today: the current pace, also early in a year
	const today = new Date();
	const yearAgo = new Date(today);
	yearAgo.setFullYear(today.getFullYear() - 1);
	const isoDate = (d: Date) => d.toISOString().slice(0, 10);

	const [operatingRows, approvedRows, pendingRows, lastYearRows] = await Promise.all([
		aggregate(codes, { 'filter[status][_in]': STATUS_OPERATING }, null, fetchFn),
		aggregate(
			codes,
			{ 'filter[status][_eq]': STATUS_PLANNED, 'filter[approval_date][_nnull]': 'true' },
			'year(planned_commissioning_date)',
			fetchFn
		),
		aggregate(
			codes,
			{ 'filter[status][_eq]': STATUS_PLANNED, 'filter[approval_date][_null]': 'true' },
			null,
			fetchFn
		),
		aggregate(
			codes,
			{
				'filter[status][_in]': STATUS_EVER_BUILT,
				'filter[commissioning_date][_between]': `${isoDate(yearAgo)},${isoDate(today)}`
			},
			null,
			fetchFn
		)
	]);

	const operating = toAmount(operatingRows[0]);
	const pending = toAmount(pendingRows[0]);

	// Approved units by planned year: past dates count to the current year ("bis Ende …")
	const buckets: Amount[] = Array.from({ length: YEARS_SHOWN + 1 }, () => ({ ...ZERO }));
	let overdueUnits = 0;
	for (const row of approvedRows) {
		const amount = toAmount(row);
		if (!amount.units) continue;
		const year = Number(row.planned_commissioning_date_year);
		// Every planned unit has a date today; one without would be "later"
		const offset = Number.isFinite(year) && year > 0 ? year - currentYear : YEARS_SHOWN;
		if (offset < 0) overdueUnits += amount.units;
		const i = Math.min(Math.max(offset, 0), YEARS_SHOWN);
		buckets[i] = add(buckets[i], amount);
	}
	const approved = buckets.reduce(add, { ...ZERO });

	const rows: PipelineRow[] = [
		{
			key: 'operating',
			label: 'In Betrieb',
			short: 'In Betrieb',
			group: 'operating',
			color: COLORS.operating,
			...operating
		},
		...buckets.map((amount, i): PipelineRow => {
			const year = currentYear + i;
			const last = i === YEARS_SHOWN;
			return {
				key: last ? `from-${year}` : String(year),
				label:
					i === 0
						? `Genehmigt, Inbetriebnahme bis Ende ${year}`
						: last
							? `Genehmigt, Inbetriebnahme ab ${year}`
							: `Genehmigt, Inbetriebnahme ${year}`,
				short: i === 0 ? `bis Ende ${year}` : last ? `ab ${year}` : `im Jahr ${year}`,
				group: 'approved',
				color: COLORS.planned[i],
				...(i === 0 ? { overdueUnits } : {}),
				...amount
			};
		}),
		{
			key: 'pending',
			label: 'In Planung, noch ohne Genehmigung',
			short: 'In Planung',
			group: 'pending',
			color: COLORS.pending,
			...pending
		}
	];

	return {
		rows,
		operating,
		approved,
		pending,
		planned: add(approved, pending),
		lastYear: toAmount(lastYearRows[0]),
		region
	};
}

// ============================================================================
// CHART DATA
// ============================================================================

export function regionLabel(region: Region | null): string {
	const layerLabel = (region as any)?.layer_label || '';
	if (!region?.name) return 'Deutschland';
	return layerLabel && region.layer !== 'country'
		? withLayerLabel(region.name, layerLabel)
		: region.name;
}

/** "Das entspricht 48 % der rund 1,82 Mio. Haushalte in …" / "… 6,3-mal so viele Haushalte, wie es in … gibt." */
export function householdsComparison(planned: number, homes: number | null, regionName: string): string {
	if (!homes || planned <= 0) return '';
	const share = planned / homes;
	return share >= 1.05
		? `Das sind ${formatNumber(share, 1)}-mal so viele Haushalte, wie es ${regionPhrases(regionName).inRegion} gibt (rund ${formatHouseholds(homes)}).`
		: `Das entspricht ${formatNumber(share * 100)} % der rund ${formatHouseholds(homes)} Haushalte ${regionPhrases(regionName).inRegion}.`;
}

/** Years the planned capacity would take at the pace of the last 12 months */
export function yearsAtPace(data: PipelineData): number | null {
	if (data.lastYear.power_kw <= 0 || data.planned.power_kw <= 0) return null;
	return data.planned.power_kw / data.lastYear.power_kw;
}

export function getPlaceholders(
	data: PipelineData,
	opts: PipelineOptions
): Record<string, string | number> {
	const regionName = regionLabel(data.region);
	const plannedHouseholds = households(data.planned.power_kw, opts);
	const homes = regionHouseholds(data.region, opts);
	const pace = yearsAtPace(data);

	const headline = data.planned.units
		? `Die ${formatNumber(data.planned.units)} geplanten Windräder ${regionPhrases(regionName).inRegion} könnten mit ${formatPowerDe(data.planned.power_kw)} rund ${formatHouseholds(plannedHouseholds)} Haushalte mit Strom versorgen.`
		: `${regionPhrases(regionName).InRegion} sind aktuell keine Windräder in Planung.`;

	return {
		regionName,
		pipelineHeadline: headline,
		operatingUnits: formatNumber(data.operating.units),
		operatingPower: formatPowerDe(data.operating.power_kw),
		// heading: ", in Betrieb sind …" only where turbines are planned and some run already
		plannedAndOperating: data.planned.units > 0 && data.operating.power_kw > 0,
		plannedUnits: formatNumber(data.planned.units),
		plannedUnitsRaw: data.planned.units,
		plannedPower: formatPowerDe(data.planned.power_kw),
		plannedPowerRaw: data.planned.power_kw,
		plannedHouseholds: formatHouseholds(plannedHouseholds),
		plannedHouseholdsRaw: Math.round(plannedHouseholds),
		approvedUnits: formatNumber(data.approved.units),
		approvedPower: formatPowerDe(data.approved.power_kw),
		pendingUnits: formatNumber(data.pending.units),
		pendingPower: formatPowerDe(data.pending.power_kw),
		regionHouseholds: homes ? formatHouseholds(homes) : '',
		plannedHouseholdsShare: homes ? formatNumber((plannedHouseholds / homes) * 100) : '',
		householdsComparison: householdsComparison(plannedHouseholds, homes, regionName),
		lastYearPower: formatPowerDe(data.lastYear.power_kw),
		yearsAtPace: pace ? formatNumber(pace, 1) : '',
		householdsPerMw: formatNumber(opts.householdsPerMw),
		householdsPerTurbine: formatNumber(opts.householdsPerMw * 5)
	};
}

const COLUMNS: TableColumn[] = [
	{ key: 'status', label: 'Status', align: 'left' },
	{ key: 'units', label: 'Anlagen', align: 'right', format: (v) => formatNumber(v) },
	{ key: 'power_mw', label: 'Leistung (MW)', align: 'right', format: (v) => formatNumber(v, 1) },
	{ key: 'households', label: 'Haushalte (rechnerisch)', align: 'right', format: (v) => formatNumber(v) }
];

export function buildChartData(data: PipelineData, opts: PipelineOptions): ChartData {
	const rows = data.rows.map((r) => ({
		status: r.label,
		units: r.units,
		power_mw: r.power_kw / 1000,
		households: Math.round(households(r.power_kw, opts))
	}));
	return {
		raw: rows,
		table: { columns: COLUMNS, rows, filename: 'wind-pipeline' },
		placeholders: getPlaceholders(data, opts),
		meta: {
			source: 'Marktstammdatenregister der Bundesnetzagentur, Goal100',
			region: data.region
		},
		hasData: data.operating.units + data.planned.units > 0
	};
}

// $lib/components/charts/custom/carsHistoricLineChart/config.ts
import type { Region } from '$lib/utils/getRegion';
import { withLayerLabel } from '$lib/utils/getRegion';
import type {
	TableColumn,
	ChartData,
	ChartFetchParams,
	EmbedOptionDeclaration
} from '$lib/components/charts/types';
import { formatPeriodDate } from '$lib/utils/formatters';
import { PUBLIC_VERSION } from '$env/static/public';
import { filterCategoryValues } from '$lib/components/charts/utils/privacyFilter';
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import {
	compactSources,
	fetchCarRegistrations,
	fetchCarStock,
	firstWithData,
	LAYER_LABELS as layerLabels,
	OWNERSHIP_CATEGORIES,
	type CarRegionCandidate
} from '$lib/utils/mobilityCars';
import { categoryConfig as carTypeColors } from '$lib/components/charts/custom/carsTypes/config';
import { regionPhrases } from '$lib/utils/regionPhrase';

export type DataMode = 'neuzulassungen' | 'bestand';

export interface VehicleParams {
	mode?: DataMode;
}

export interface FetchResult {
	data: VehicleRawData[];
	categories: string[];
	updateDate: string;
	source: string;
	regionId: string;
	regionName: string;
	regionLayerLabel: string;
	/** Whether any category values were suppressed for data privacy */
	hasPrivacySuppression?: boolean;
}

export interface VehicleRawData {
	date: Date;
	/** Dynamic keys: category names for percentages (0-1), category_abs for absolute values */
	[key: string]: number | Date;
}

export interface SeriesConfig {
	key: string;
	label: string;
	color: string;
	/** Colour in dark mode (falls back to color) */
	colorDark?: string;
}

// Category configuration with colors and display order
// Colors chosen to work well in both light and dark modes
export const categoryConfig: Record<string, { label: string; color: string; order: number }> = {
	Benzin: { label: 'Benzin', color: '#F59E0B', order: 0 },
	Diesel: { label: 'Diesel', color: '#DB2777', order: 1 },
	'Hybrid (ohne Plug-in)': { label: 'Hybrid', color: '#38BDF8', order: 2 },
	Hybrid: { label: 'Hybrid', color: '#38BDF8', order: 2 },
	Elektro: { label: 'Elektro', color: '#10B981', order: 3 },
	'Plug-in-Hybrid': { label: 'Plug-in', color: '#8B5CF6', order: 4 },
	Sonstige: { label: 'Sonstige', color: '#94A3B8', order: 5 },
	Gas: { label: 'Gas', color: '#94A3B8', order: 6 },
	'Sonstige Kraftstoffarten': { label: 'Sonstige', color: '#94A3B8', order: 7 }
};

// Fallback colors (work in both light and dark modes)
export const categoryColors = ['#10B981', '#3B82F6', '#94A3B8', '#EF4444', '#F59E0B', '#FBBF24'];

// Categories to merge into "Sonstige"
const sonstigeCategories = ['Gas', 'Sonstige Kraftstoffarten'];

type SeriesResult = { data: VehicleRawData[]; categories: string[]; updateDate: string; source: string; regionName?: string; hasPrivacySuppression?: boolean };

const byOrder = (a: string, b: string) => (categoryConfig[a]?.order ?? 99) - (categoryConfig[b]?.order ?? 99);

/** One row per period: absolute values (`<cat>_abs`) and shares (`<cat>`), after the privacy filter */
function seriesOf(periods: string[], valuesAt: (period: string) => Record<string, number>, categories: string[]) {
	let hasPrivacySuppression = false;
	const data = periods.map((period) => {
		const { data: absolute, hasPrivacySuppression: suppressed } = filterCategoryValues(valuesAt(period));
		hasPrivacySuppression ||= suppressed;
		const total = categories.reduce((sum, c) => sum + (absolute[c] || 0), 0);
		const row: VehicleRawData = { date: new Date(period) };
		for (const c of categories) {
			row[`${c}_abs`] = absolute[c] || 0;
			row[c] = total > 0 ? (absolute[c] || 0) / total : 0;
		}
		return row;
	});
	return { data, hasPrivacySuppression };
}

/** Stock by drive type over time (gas and other fuels merged into "Sonstige") */
export async function fetchBestandData(region: CarRegionCandidate, fetchFn: typeof fetch = fetch): Promise<SeriesResult | null> {
	const stock = await fetchCarStock(region, fetchFn);
	if (!stock) return null;
	// Only periods with drive types: Stuttgart's yearly KBA rows hold just ownership totals between
	// its monthly series and would drop every line to 0 %
	const periods = Object.keys(stock.periods)
		.filter((p) => Object.keys(stock.periods[p]).some((c) => !OWNERSHIP_CATEGORIES.includes(c)))
		.sort();
	const found = new Set(periods.flatMap((p) => Object.keys(stock.periods[p])).filter((c) => !OWNERSHIP_CATEGORIES.includes(c)));
	const categories = [...found].filter((c) => !sonstigeCategories.includes(c)).sort(byOrder);
	if ([...found].some((c) => sonstigeCategories.includes(c)) && !categories.includes('Sonstige')) categories.push('Sonstige');
	if (!periods.length || !categories.length) return null;

	const { data, hasPrivacySuppression } = seriesOf(
		periods,
		(p) => {
			const v = stock.periods[p];
			return Object.fromEntries(
				categories.map((c) => [
					c,
					c === 'Sonstige' ? (v.Sonstige || 0) + sonstigeCategories.reduce((sum, s) => sum + (v[s] || 0), 0) : v[c] || 0
				])
			);
		},
		categories
	);
	// Summed Kreise: the source parts at least half of them name (drops single Kreise's extra data)
	const source = stock.summed
		? compactSources([...stock.sourceCounts].filter(([, n]) => n * 2 >= stock.districtCount).map(([p]) => p))
		: stock.rawSource;
	return {
		data,
		categories,
		updateDate: data.at(-1)!.date.toISOString(),
		source,
		regionName: stock.regionName,
		hasPrivacySuppression
	};
}

/** New registrations by drive type over time */
export async function fetchNeuzulassungenData(region: CarRegionCandidate, fetchFn: typeof fetch = fetch): Promise<SeriesResult | null> {
	const records = await fetchCarRegistrations(region.id, fetchFn);
	if (!records?.length) return null;
	const periods = [...new Set(records.map((r) => r.period))].sort();
	const categories = [...new Set(records.map((r) => r.category))].sort(byOrder);
	const { data, hasPrivacySuppression } = seriesOf(
		periods,
		(p) => Object.fromEntries(records.filter((r) => r.period === p).map((r) => [r.category, r.value || 0])),
		categories
	);
	return {
		data,
		categories,
		updateDate: data.at(-1)!.date.toISOString(),
		source: records[0]?.source || '',
		regionName: region.name,
		hasPrivacySuppression
	};
}

/** The most local candidate with data for the mode (the region itself, then its parents) */
export async function fetchDataWithFallback(
	regionCandidates: CarRegionCandidate[],
	params: VehicleParams,
	fetchFn: typeof fetch = fetch
): Promise<FetchResult | null> {
	const load = params.mode === 'neuzulassungen' ? fetchNeuzulassungenData : fetchBestandData;
	const result = await firstWithData(regionCandidates, async (c) => {
		const r = await load(c, fetchFn);
		return r && r.data.length > 0 ? r : null;
	});
	if (!result) return null;
	const { candidate, ...rest } = result;
	return {
		...rest,
		regionId: candidate.id,
		regionName: rest.regionName || candidate.name,
		regionLayerLabel: candidate.layer_label || ''
	};
}

/** Both modes for the candidates; the charts keep the results instead of loading them again */
export async function checkDataAvailabilityWithFallback(
	regionCandidates: CarRegionCandidate[],
	fetchFn: typeof fetch = fetch
): Promise<{ bestand: FetchResult | null; neuzulassungen: FetchResult | null }> {
	const [bestand, neuzulassungen] = await Promise.all([
		fetchDataWithFallback(regionCandidates, { mode: 'bestand' }, fetchFn),
		fetchDataWithFallback(regionCandidates, { mode: 'neuzulassungen' }, fetchFn)
	]);
	return { bestand, neuzulassungen };
}

/** Format percentage with German locale (comma as decimal separator) - includes % sign for text output */
function formatPercent(value: number): string {
	return (value * 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
}

/** Format percentage for table cells (without % sign, since it's in the column header) */
function formatPercentForTable(value: number): string {
	return (value * 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Format absolute number with German locale (dot as thousand separator) */
function formatAbsolute(value: number): string {
	return value.toLocaleString('de-DE');
}

/** Get table columns dynamically based on categories */
export function getTableColumns(categories: string[]): TableColumn[] {
	const categoryColumns: TableColumn[] = [];

	// For each category, add both absolute and percentage columns
	for (const cat of categories) {
		const label = categoryConfig[cat]?.label || cat;

		// Absolute value column
		categoryColumns.push({
			key: `${cat}_abs`,
			label: `${label} (Anzahl)`,
			align: 'right' as const,
			format: (v: number) => (v != null ? formatAbsolute(v) : '–')
		});

		// Percentage column
		categoryColumns.push({
			key: cat,
			label: `${label} (%)`,
			align: 'right' as const,
			format: (v: number) => (v != null ? formatPercentForTable(v) : '–')
		});
	}

	return [
		{
			key: 'date',
			label: 'Datum',
			align: 'left',
			format: (v) => (v instanceof Date ? v.toLocaleDateString('de-DE') : String(v))
		},
		...categoryColumns
	];
}

/** Generate placeholders for text templates */
export function getPlaceholders(
	data: VehicleRawData[],
	categories: string[],
	region: Region | null,
	mode: DataMode = 'neuzulassungen',
	regionLayerLabel?: string,
	source?: string
): Record<string, string | number> {
	const lastRow = data[data.length - 1];
	const currentYear = new Date().getFullYear();

	const latestValues: Record<string, string> = {};
	for (const cat of categories) {
		const value = lastRow?.[cat];
		if (typeof value === 'number') {
			latestValues[cat.replace(/[^a-zA-Z0-9]/g, '_')] = formatPercent(value);
		}
	}

	// Elektro share change: Bestand over the last 5 years, Neuzulassungen since the first value
	const lastYear = lastRow?.date instanceof Date ? lastRow.date.getFullYear() : currentYear;
	const startRow =
		mode === 'neuzulassungen'
			? data.find((d) => d.date instanceof Date && typeof d.Elektro === 'number')
			: data.find((d) => d.date instanceof Date && d.date.getFullYear() === lastYear - 5);
	const targetYear =
		mode === 'neuzulassungen' && startRow?.date instanceof Date
			? startRow.date.getFullYear()
			: lastYear - 5;
	const elektroStart = typeof startRow?.Elektro === 'number' ? startRow.Elektro : null;
	const elektroEnd = typeof lastRow?.Elektro === 'number' ? lastRow.Elektro : null;

	// Format percentages with German locale
	const elektroShareStart = elektroStart !== null ? formatPercent(elektroStart) : '–';
	const elektroShareEnd = elektroEnd !== null ? formatPercent(elektroEnd) : '–';

	// Determine change verb
	let changeVerb = '';
	if (elektroStart !== null && elektroEnd !== null) {
		changeVerb = elektroEnd >= elektroStart ? 'gestiegen' : 'gesunken';
	}

	// Mode label
	const modeLabel = mode === 'bestand' ? 'im Bestand' : 'bei den Neuzulassungen';

	// Build regionName with layer_label suffix for disambiguation (e.g., "Meißen (Landkreis)")
	const regionName = regionLayerLabel && region?.name && region?.layer !== 'country'
		? withLayerLabel(region.name, regionLayerLabel)
		: region?.name ?? '';

	// Calculate first and last year for data range
	const firstRow = data[0];
	const firstYear = firstRow?.date instanceof Date ? firstRow.date.getFullYear() : '';
	const dataYearStart = firstYear;
	const dataYearEnd = lastYear;

	return {
		regionName,
		layerLabel: regionLayerLabel || '',
		currentYear,
		lastUpdateDate: lastRow?.date instanceof Date
			? formatPeriodDate(lastRow.date)
			: '',
		categoryCount: categories.length,
		dataPointCount: data.length,
		elektroShareStart,
		elektroShareEnd,
		changeVerb,
		modeLabel,
		targetYear,
		dataYearStart,
		dataYearEnd,
		source: source || '',
		...latestValues
	};
}

/** Build series configs from categories; colours as in the Pkw-Antriebsarten chart (carsTypes) */
export function buildSeriesConfigs(categories: string[]): SeriesConfig[] {
	return categories.map((cat, i) => {
		const shared = carTypeColors[cat] ?? (cat === 'Sonstige Kraftstoffarten' ? carTypeColors.Sonstige : undefined);
		const color = shared?.color || categoryConfig[cat]?.color || categoryColors[i % categoryColors.length];
		return {
			key: cat,
			label: categoryConfig[cat]?.label || cat,
			color,
			colorDark: shared?.colorDark || color
		};
	});
}

/** Build ChartData object */
export function buildChartData(
	data: VehicleRawData[],
	categories: string[],
	updateDate: string,
	region: Region | null,
	mode: DataMode = 'neuzulassungen',
	hasData: boolean = true,
	availability?: { hasBestand: boolean; hasNeuzulassungen: boolean },
	source?: string,
	fallbackInfo?: { originalRegionName: string; dataRegionName: string; originalLayerLabel?: string; dataLayerLabel?: string; originalLayer?: string; dataLayer?: string },
	regionLayerLabel?: string,
	hasPrivacySuppression?: boolean,
	privacyNote?: string
): ChartData {
	const tableRows = data.map((d) => ({
		date: d.date,
		// Include both absolute values and percentages for each category
		...Object.fromEntries(
			categories.flatMap((cat) => [
				[`${cat}_abs`, d[`${cat}_abs`]], // Absolute value
				[cat, d[cat]] // Percentage
			])
		)
	}));

	// Build embed options if both modes are available
	const embedOptions =
		availability?.hasBestand && availability?.hasNeuzulassungen
			? [
					{
						key: 'mode',
						label: 'Datenansicht vorauswählen',
						choices: [
							{ value: 'neuzulassungen', label: 'Neuzulassungen' },
							{ value: 'bestand', label: 'Bestand' }
						],
						currentValue: mode
					}
				]
			: [];

	// Build source string, including fallback disclaimer if showing parent region data
	let sourceText = source || '';
	if (fallbackInfo) {
		// Always include layer labels to distinguish regions with the same name (e.g., "Wien (Bundesland)" vs "Wien (Gemeinde)")
		// Fall back to layerLabels map when CMS layer_label is empty
		const dataLabel = fallbackInfo.dataLayerLabel || (fallbackInfo.dataLayer && layerLabels[fallbackInfo.dataLayer]) || '';
		const originalLabel = fallbackInfo.originalLayerLabel || (fallbackInfo.originalLayer && layerLabels[fallbackInfo.originalLayer]) || '';
		const dataRegionDisplay = dataLabel
			? `${fallbackInfo.dataRegionName} (${dataLabel})`
			: fallbackInfo.dataRegionName;
		const originalRegionDisplay = originalLabel
			? `${fallbackInfo.originalRegionName} (${originalLabel})`
			: fallbackInfo.originalRegionName;
		const disclaimer = `Daten ${regionPhrases(dataRegionDisplay).forRegion} (nicht verfügbar ${regionPhrases(originalRegionDisplay).forRegion})`;
		sourceText = sourceText ? `${sourceText} | ${disclaimer}` : disclaimer;
	}

	return {
		hasData,
		raw: data,
		table: {
			columns: getTableColumns(categories),
			rows: tableRows,
			filename: mode === 'bestand' ? 'kfz-bestand' : 'neuzulassungen'
		},
		placeholders: getPlaceholders(data, categories, region, mode, fallbackInfo?.dataLayerLabel || regionLayerLabel, source),
		meta: {
			updateDate,
			source: sourceText,
			region,
			note: hasPrivacySuppression ? privacyNote : undefined
		},
		embedOptions,
		allowDataDownload: PUBLIC_VERSION !== 'at'
	};
}

/** Embed parameter `mode` — a hint; falls back to the available data mode for the region */
export const embedOptions: EmbedOptionDeclaration[] = [
	{
		key: 'mode',
		label: { de: 'Datenansicht vorauswählen', en: 'Preselect data view' },
		choices: [
			{ value: 'neuzulassungen', label: { de: 'Neuzulassungen', en: 'New registrations' } },
			{ value: 'bestand', label: { de: 'Bestand', en: 'Vehicle stock' } }
		],
		default: 'neuzulassungen'
	}
];


export async function fetchChartData({
	regionId,
	parentIds,
	fetch: fetchFn
}: ChartFetchParams): Promise<ChartData | null> {
	if (!regionId) return null;

	// Fetch region metadata including layer_label for disambiguation
	const allIds = [regionId, ...parentIds];
	const directus = getDirectusInstance(fetchFn);
	const regionsData = await directus.request(
		readItems('regions', {
			filter: { id: { _in: allIds } },
			fields: ['id', 'name', 'layer', 'layer_label'],
			limit: allIds.length
		})
	) as Array<{ id: string; name: string; layer: string; layer_label?: string }>;

	const regionMap = new Map(regionsData.map((r) => [r.id, r]));

	const candidates = allIds.map((id) => {
		const meta = regionMap.get(id);
		return {
			id,
			name: meta?.name || '',
			layer: meta?.layer || 'unknown',
			layer_label: meta?.layer_label || ''
		};
	});

	const result = await fetchDataWithFallback(candidates, { mode: 'bestand' }, fetchFn);
	if (!result || result.data.length === 0) return null;

	// Build a minimal region object for placeholder resolution
	const matchedCandidate = candidates.find((c) => c.id === result.regionId) || candidates[0];
	const ssrRegion = {
		id: result.regionId || regionId,
		name: result.regionName || matchedCandidate?.name || '',
		layer: matchedCandidate?.layer || 'unknown'
	} as Region;

	return buildChartData(
		result.data,
		result.categories,
		result.updateDate,
		ssrRegion,
		'bestand',
		true, // hasData
		undefined, // availability
		result.source,
		undefined, // fallbackInfo
		result.regionLayerLabel,
		result.hasPrivacySuppression
	);
}

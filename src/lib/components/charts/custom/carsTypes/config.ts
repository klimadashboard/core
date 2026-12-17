// $lib/components/charts/custom/carsTypes/config.ts
import type { Region } from '$lib/utils/getRegion';
import { withLayerLabel } from '$lib/utils/getRegion';
import type {
	TableColumn,
	ChartData,
	ChartFetchParams,
	EmbedOptionDeclaration
} from '$lib/components/charts/types';
import { formatDate, formatNumber, formatPeriodDate } from '$lib/utils/formatters';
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
import { regionPhrases } from '$lib/utils/regionPhrase';

export type DataMode = 'bestand' | 'neuzulassungen';

export interface VehicleParams {
	layer?: 'municipality' | 'district';
	mode?: DataMode;
}

export interface FetchResult {
	data: VehicleRawData;
	categories: string[];
	updateDate: string;
	source: string;
	regionId: string;
	regionName: string;
	regionLayerLabel: string;
	/** Whether any category values were suppressed for data privacy */
	hasPrivacySuppression?: boolean;
}

export interface VehicleShareData {
	key: string;
	label: string;
	color: string;
	share: number; // 0-1
	absolute: number;
	cells: number; // Number of cells in 100-cell grid
}

export interface VehicleRawData {
	year: number;
	total: number;
	categories: Record<string, number>; // Absolute values per category
	shares: Record<string, number>; // Share values (0-1) per category
}

// Category configuration with colors and order
// color = light mode; colorDark (optional) overrides it in dark mode
// Order: clean (left) to dirty (right), with "Sonstige" at the end
export const categoryConfig: Record<
	string,
	{ label: string; color: string; colorDark?: string; order: number }
> = {
	Elektro: { label: 'Elektro', color: '#059669', colorDark: '#10B981', order: 0 },
	'Plug-in-Hybrid': { label: 'Plug-in', color: '#0284C7', order: 1 },
	Hybrid: { label: 'Hybrid', color: 'oklch(40% 0.07 215)', colorDark: 'oklch(55% 0.05 210)', order: 2 },
	'Hybrid (ohne Plug-in)': { label: 'Hybrid', color: 'oklch(40% 0.07 215)', colorDark: 'oklch(55% 0.05 210)', order: 2 },
	Gas: { label: 'Gas', color: '#EF4444', order: 3 },
	Benzin: {
		label: 'Benzin',
		color: 'oklch(50% 0.01 60)',
		colorDark: 'oklch(70.7% 0.022 261.325)',
		order: 4
	},
	Diesel: { label: 'Diesel', color: 'oklch(52% 0.13 40)', colorDark: 'oklch(56% 0.13 40)', order: 5 },
	Sonstige: {
		label: 'Sonstige',
		color: 'oklch(60% 0.06 260)',
		colorDark: 'oklch(75% 0.06 260)',
		order: 99
	}
};

// Fallback colors (work in both light and dark modes)
export const fallbackColors = ['#10B981', '#3B82F6', '#94A3B8', '#EF4444', '#F59E0B'];

type ShareResult = Omit<FetchResult, 'regionId' | 'regionName' | 'regionLayerLabel'> & { regionName: string };

const byOrder = (a: string, b: string) => (categoryConfig[a]?.order ?? 99) - (categoryConfig[b]?.order ?? 99);

/** Absolute values and shares of the given categories, after the privacy filter */
function sharesOf(values: Record<string, number>, categories: string[], year: number) {
	const raw = Object.fromEntries(categories.map((c) => [c, values[c] || 0]));
	const { data: absolute, hasPrivacySuppression } = filterCategoryValues(raw);
	const total = Object.values(absolute).reduce((sum, v) => sum + v, 0);
	const shares = Object.fromEntries(categories.map((c) => [c, total > 0 ? absolute[c] / total : 0]));
	return { data: { year, total, categories: absolute, shares } as VehicleRawData, hasPrivacySuppression };
}

/** Stock by drive type in the latest period (1 January, or a later monthly value) */
async function fetchBestandData(region: CarRegionCandidate, fetchFn: typeof fetch): Promise<ShareResult | null> {
	const stock = await fetchCarStock(region, fetchFn);
	const periods = stock ? Object.keys(stock.periods).sort() : [];
	const latestPeriod = periods.at(-1);
	if (!stock || !latestPeriod) return null;
	const latest = stock.periods[latestPeriod];
	const latestYear = new Date(latestPeriod).getFullYear();

	// Only the sources relevant to the displayed year
	const parts = [...stock.sourceCounts.keys()];
	const source =
		stock.summed || parts.length > 1
			? compactSources(parts.some((p) => p.includes(String(latestYear))) ? parts.filter((p) => p.includes(String(latestYear))) : parts)
			: stock.rawSource;

	// No drive types (only ownership totals): null lets the next larger region step in
	const categories = Object.keys(latest).filter((k) => !OWNERSHIP_CATEGORIES.includes(k)).sort(byOrder);
	if (!categories.length) return null;

	const { data, hasPrivacySuppression } = sharesOf(latest, categories, latestYear);
	return {
		data,
		categories,
		updateDate: new Date(latestPeriod).toISOString(),
		regionName: stock.regionName,
		source,
		hasPrivacySuppression
	};
}

/** New registrations by drive type in the latest period */
async function fetchNeuzulassungenData(region: CarRegionCandidate, fetchFn: typeof fetch): Promise<ShareResult | null> {
	const records = await fetchCarRegistrations(region.id, fetchFn);
	const latestPeriod = records?.at(-1)?.period;
	if (!records || !latestPeriod) return null;
	const latest = records.filter((r) => r.period === latestPeriod);
	const categories = [...new Set(latest.map((r) => r.category))].sort(byOrder);
	const values = Object.fromEntries(latest.map((r) => [r.category, r.value || 0]));
	const date = new Date(latestPeriod);
	const { data, hasPrivacySuppression } = sharesOf(values, categories, date.getFullYear());
	return {
		data,
		categories,
		updateDate: date.toISOString(),
		regionName: region.name,
		source: records[0]?.source || '',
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
		return r && Object.keys(r.data.shares).length > 0 ? r : null;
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

export function buildWaffleData(data: VehicleRawData, categories: string[]): VehicleShareData[] {
	const result: VehicleShareData[] = [];

	// Separate categories into main (>1% share) and small (<=1% share)
	const mainCategories: string[] = [];
	let sonstigeShare = 0;
	let sonstigeAbsolute = 0;

	for (const cat of categories) {
		const share = data.shares[cat] || 0;
		if (share > 0.01) {
			mainCategories.push(cat);
		} else if (share > 0) {
			// Combine into Sonstige
			sonstigeShare += share;
			sonstigeAbsolute += data.categories[cat] || 0;
		}
	}

	// Calculate cells for each main category (round to nearest integer)
	const cellCounts: { key: string; cells: number; share: number }[] = [];

	for (const cat of mainCategories) {
		const share = data.shares[cat] || 0;
		const cells = Math.round(share * 100);
		cellCounts.push({ key: cat, cells, share });
	}

	// Add Sonstige if there are small categories
	if (sonstigeShare > 0) {
		const cells = Math.round(sonstigeShare * 100);
		cellCounts.push({ key: 'Sonstige', cells, share: sonstigeShare });
	}

	// Adjust for rounding errors (ensure total is exactly 100)
	const totalCells = cellCounts.reduce((sum, c) => sum + c.cells, 0);
	if (totalCells !== 100 && cellCounts.length > 0) {
		// Find the largest category and adjust
		const diff = 100 - totalCells;
		const largestIdx = cellCounts.reduce(
			(maxIdx, c, idx, arr) => (c.cells > arr[maxIdx].cells ? idx : maxIdx),
			0
		);
		cellCounts[largestIdx].cells += diff;
	}

	for (const { key, cells } of cellCounts) {
		const config = categoryConfig[key];
		if (key === 'Sonstige') {
			result.push({
				key,
				label: config?.label || 'Sonstige',
				color: config?.color || 'oklch(60% 0.06 260)',
				share: sonstigeShare,
				absolute: sonstigeAbsolute,
				cells
			});
		} else {
			result.push({
				key,
				label: config?.label || key,
				color: config?.color || fallbackColors[result.length % fallbackColors.length],
				share: data.shares[key] || 0,
				absolute: data.categories[key] || 0,
				cells
			});
		}
	}

	return result;
}

/** Build array of 100 cells for the waffle grid */
export function buildWaffleGrid(waffleData: VehicleShareData[]): string[] {
	const grid: string[] = [];

	for (const category of waffleData) {
		for (let i = 0; i < category.cells; i++) {
			grid.push(category.key);
		}
	}

	return grid;
}

/** Format percentage with German locale (comma as decimal separator) */
function formatPercent(value: number): string {
	return (
		(value * 100).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) +
		'%'
	);
}

/** Format an ISO date string as a period label depending on mode */
function formatPeriodLabel(updateDate: string, mode: DataMode): string {
	if (mode === 'neuzulassungen') {
		return formatPeriodDate(updateDate);
	}
	return String(new Date(updateDate).getUTCFullYear());
}

/** Get table columns */
export function getTableColumns(periodLabel?: string): TableColumn[] {
	return [
		{ key: 'label', label: 'Antriebsart', align: 'left' },
		{ key: 'absolute', label: periodLabel ? `Anzahl (${periodLabel})` : 'Anzahl', align: 'right', format: (v: number) => formatNumber(v, 0) },
		{
			key: 'share',
			label: 'Anteil (%)',
			align: 'right',
			format: (v: number) =>
				(v * 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
		}
	];
}

/** A word underlined in the colour of its category, light and dark (as in the heating title) */
function underlined(word: string, key: string): string {
	const c = categoryConfig[key];
	const light = c?.color || 'currentColor';
	return `<span class="underline underline-offset-4 decoration-[var(--c)] dark:decoration-[var(--cd)]" style="--c: ${light}; --cd: ${c?.colorDark || light}">${word}</span>`;
}

/** Generate dynamic title based on mode and electric share */
function generateTitle(waffleData: VehicleShareData[], regionName: string, mode: DataMode): string {
	const elektro = waffleData.find((c) => c.key === 'Elektro');
	const elektroShare = elektro?.share ?? 0;
	const elektroPercent = Math.round(elektroShare * 100);

	if (mode === 'bestand') {
		const benzin = waffleData.find((c) => c.key === 'Benzin');
		const diesel = waffleData.find((c) => c.key === 'Diesel');
		const fossilShare = (benzin?.share ?? 0) + (diesel?.share ?? 0);
		const fossilPercent = Math.round(fossilShare * 100);
		return `${regionPhrases(regionName).InRegion} fahren ${fossilPercent} % der Pkw mit ${underlined('Benzin', 'Benzin')} oder ${underlined('Diesel', 'Diesel')}, lediglich ${elektroPercent} % rein ${underlined('elektrisch', 'Elektro')}.`;
	}

	// For Neuzulassungen: dynamic phrasing based on electric share
	// Thresholds: exact fractions (50%, 33.33%, 25%, 20%, etc.)
	// "mehr als" for anything above the exact fraction
	const sharePercent = elektroShare * 100;

	if (sharePercent >= 50) {
		return `Mehr als jeder zweite Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent === 50) {
		return `Jeder zweite Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent >= 45) {
		return `Fast jeder zweite Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent >= 40) {
		return `Zwei von fünf Neuwagen ${regionPhrases(regionName).inRegion} sind E-Autos.`;
	} else if (sharePercent > 33.33) {
		return `Mehr als jeder dritte Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent >= 30) {
		return `Fast jeder dritte Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent > 25) {
		return `Mehr als jeder vierte Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent >= 23) {
		return `Fast jeder vierte Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent > 20) {
		return `Mehr als jeder fünfte Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent >= 18) {
		return `Fast jeder fünfte Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent > 16.67) {
		return `Mehr als jeder sechste Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent >= 14) {
		return `Fast jeder sechste Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent > 10) {
		return `Mehr als jeder zehnte Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else if (sharePercent >= 8) {
		return `Fast jeder zehnte Neuwagen ${regionPhrases(regionName).inRegion} ist ein E-Auto.`;
	} else {
		return `${elektroPercent}% der Neuwagen ${regionPhrases(regionName).inRegion} sind E-Autos.`;
	}
}

/** Generate placeholders for text templates */
export function getPlaceholders(
	data: VehicleRawData,
	waffleData: VehicleShareData[],
	regionName: string,
	mode: DataMode = 'bestand',
	source?: string,
	layerLabel?: string,
	updateDate?: string
): Record<string, string | number> {
	// Bestand in DE is a stock on a fixed Stichtag (1 January): show the exact date
	const lastUpdateDate = !updateDate
		? ''
		: mode === 'bestand' && PUBLIC_VERSION === 'de'
			? formatDate(updateDate)
			: formatPeriodDate(updateDate);
	const placeholders: Record<string, string | number> = {
		year: data.year,
		total: formatNumber(data.total, 0),
		totalRaw: data.total,
		regionName,
		layerLabel: layerLabel || '',
		source: source || '',
		lastUpdateDate,
		title: generateTitle(waffleData, regionName, mode)
	};

	// Add per-category placeholders
	for (const cat of waffleData) {
		const safeKey = cat.key.replace(/[^a-zA-Z0-9]/g, '_');
		// Use formatPercent for German locale formatting
		placeholders[`${safeKey}_share`] = formatPercent(cat.share);
		placeholders[`${safeKey}_shareRaw`] = cat.share;
		placeholders[`${safeKey}_absolute`] = formatNumber(cat.absolute, 0);
		placeholders[`${safeKey}_absoluteRaw`] = cat.absolute;
		placeholders[`${safeKey}_cells`] = cat.cells;
	}

	return placeholders;
}

/** Build ChartData object */
export function buildChartData(
	data: VehicleRawData,
	waffleData: VehicleShareData[],
	updateDate: string,
	regionName: string,
	region: Region | null,
	mode: DataMode = 'bestand',
	hasData: boolean = true,
	availability?: { hasBestand: boolean; hasNeuzulassungen: boolean },
	source?: string,
	fallbackInfo?: {
		originalRegionName: string;
		dataRegionName: string;
		originalLayerLabel?: string;
		dataLayerLabel?: string;
		originalLayer?: string;
		dataLayer?: string;
	},
	regionLayerLabel?: string,
	hasPrivacySuppression?: boolean,
	privacyNote?: string
): ChartData {
	// Transform waffleData to clean table rows
	const tableRows = waffleData.map((cat) => ({
		label: cat.label,
		absolute: cat.absolute,
		share: cat.share
	}));

	const modeLabel = mode === 'neuzulassungen' ? 'neuzulassungen' : 'bestand';

	// Build embed options if both modes are available
	const embedOptions =
		availability?.hasBestand && availability?.hasNeuzulassungen
			? [
					{
						key: 'mode',
						label: 'Datenansicht vorauswählen',
						choices: [
							{ value: 'bestand', label: 'Bestand' },
							{ value: 'neuzulassungen', label: 'Neuzulassungen' }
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

	// Build regionName with layer_label suffix for disambiguation (e.g., "Meißen (Landkreis)")
	const effectiveLayerLabel = fallbackInfo?.dataLayerLabel || regionLayerLabel || '';
	const displayRegionName =
		effectiveLayerLabel && regionName
			? withLayerLabel(regionName, effectiveLayerLabel)
			: regionName;

	return {
		hasData,
		// Wrap in array so Card.svelte's `hasData` check works (chartData.raw.length > 0)
		raw: [data],
		table: {
			columns: getTableColumns(formatPeriodLabel(updateDate, mode)),
			rows: tableRows,
			filename: `kfz-${modeLabel}-antriebsarten-${regionName.toLowerCase().replace(/\s+/g, '-')}`
		},
		placeholders: getPlaceholders(data, waffleData, displayRegionName, mode, source, effectiveLayerLabel, updateDate),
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

	const neuzulassungenResult = await fetchDataWithFallback(candidates, { mode: 'neuzulassungen' }, fetchFn);
	const activeMode: DataMode = neuzulassungenResult ? 'neuzulassungen' : 'bestand';
	const result = neuzulassungenResult ?? (await fetchDataWithFallback(candidates, { mode: 'bestand' }, fetchFn));
	if (!result) return null;

	const waffleData = buildWaffleData(result.data, result.categories);

	// Build a minimal region object for placeholder resolution
	const matchedCandidate = candidates.find((c) => c.id === result.regionId) || candidates[0];
	const ssrRegion = {
		id: result.regionId || regionId,
		name: result.regionName || matchedCandidate?.name || '',
		layer: matchedCandidate?.layer || 'unknown'
	} as Region;

	return buildChartData(
		result.data,
		waffleData,
		result.updateDate,
		result.regionName || '',
		ssrRegion,
		activeMode,
		true, // hasData
		undefined, // availability
		result.source,
		undefined, // fallbackInfo
		result.regionLayerLabel,
		result.hasPrivacySuppression
	);
}

// $lib/components/charts/custom/emissionsRegion/config.ts

import type { Region } from '$lib/utils/getRegion';
import type { TableColumn, ChartData, ChartFetchParams } from '$lib/components/charts/types';
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import {
	getFallbackParentIds,
	aggregatesLast,
	isShownOnPage,
	regionSwitcherLabel
} from '$lib/utils/regionAggregation';
import { t } from '$lib/utils/t';
import { formatPeriodDate } from '$lib/utils/formatters';
import { sectorLabel } from './sectorLabels';
import { computeTrend } from './trend';
import { getPopulationSeries, populationByYear as populationByYearLookup, withPopulation } from '$lib/utils/population';
import { nameHasLabel } from '$lib/utils/layerLabel';

export type Translations = Record<string, string>;

export interface EmissionsRawData {
	year: number;
	category: string;
	category_label?: string;
	category_color?: string;
	value: number;
	source: string;
	region?: string;
	update?: string;
	label?: string | null; // climate targets: own caption in the chart (optional field)
	country?: string;
	type?: string; // 'none' for nowcast data, 'net-zero' for non-zero targets that still represent climate neutrality (e.g. without LULUCF)
}

export function isNetZeroTarget(entry: EmissionsRawData): boolean {
	return entry.value === 0 || entry.type === 'net-zero';
}

export interface RegionResult {
	key: string;
	label: string;
	layer_label: string;
	name: string;
	data: EmissionsRawData[];
	categoryOrder: string[];
	population?: number;
	id: string;
}

export interface StackedBar {
	sector: string;
	label: string;
	color: string;
	value: number;
	start: number;
	end: number;
}

export interface YearGroup {
	year: number;
	sectors: Array<{
		sector: string;
		label: string;
		color: string;
		value: number;
	}>;
	total: number;
	stackedSectors: StackedBar[];
	nowcast?: number; // Total nowcast/forecast value for this year
}

// Threshold for displaying in megatons (1 million tons)
const MEGATON_THRESHOLD = 1_000_000;

/** Determine if values should be displayed in megatons based on max value */
export function shouldUseMegatons(data: EmissionsRawData[]): boolean {
	const maxValue = Math.max(...data.map((d) => d.value), 0);
	return maxValue >= MEGATON_THRESHOLD;
}

/** Convert tons to megatons */
export function toMegatons(value: number): number {
	return value / 1_000_000;
}

/** Transform data to megatons if needed */
export function transformToDisplayUnit(
	data: EmissionsRawData[],
	useMegatons: boolean
): EmissionsRawData[] {
	if (!useMegatons) return data;
	return data.map((d) => ({ ...d, value: toMegatons(d.value) }));
}

// Custom sector order for stacking (bottom to top) - keys for matching
export const customSectorOrderKeys = [
	'energie',
	'industrie',
	'gebäude',
	'mobilität',
	'landwirtschaft',
	'abfallwirtschaft und sonstiges'
];

// Legacy export for backwards compatibility
export const customSectorOrder = [
	'Energie',
	'Industrie',
	'Gebäude',
	'Mobilität',
	'Landwirtschaft',
	'Abfallwirtschaft und Sonstiges'
];

/** Fetch all emissions data for region candidates */
export async function fetchEmissionsData(
	regionCandidates: string[],
	fetchFn?: typeof globalThis.fetch
): Promise<{ results: RegionResult[]; populationByYear: Record<string, Record<number, number>> }> {
	if (regionCandidates.length === 0) {
		return { results: [], populationByYear: {} };
	}

	const directus = getDirectusInstance(fetchFn);

	// Fetch emissions
	const emissions = await directus.request(
		readItems('emissions_data', {
			filter: {
				_and: [
					{ region: { _in: regionCandidates } },
					{ value: { _gte: 0 } },
					{ category: { _neq: 'ksg' } },
					{ category: { _neq: 'Emissions|CO2' } },
					{
						_or: [
						{ category: { _neq: 'total' } },
						// Allow total with climate-target source (targets) or non-climate-target source (nowcast)
						{ category: { _eq: 'total' } }
					]
					},
					{
						_or: [
							{ category: { _neq: 'Emissions|Kyoto Gases' } },
							{ source: { _eq: 'climate-target' } }
						]
					},
					{
						_or: [{ type: { _null: true } }, { type: { _nin: ['EH', 'KSG'] } }]
					}
				]
			},
			limit: -1,
			sort: ['year']
		})
	);

	// Fetch region metadata
	const regions: any[] = await withPopulation(
		(await directus.request(
			readItems('regions', {
				filter: { id: { _in: regionCandidates } },
				fields: ['id', 'name', 'layer', 'layer_label', 'visible']
			})
		)) as { id: string }[],
		fetchFn
	);

	// Fetch category metadata
	const categories = await directus.request(
		readItems('emissions_category', {
			fields: ['code', 'label', 'color'],
			limit: -1
		})
	);

	// Population per region and year (population table)
	const populationSeries = await getPopulationSeries(regionCandidates, fetchFn);
	const populationByYear: Record<string, Record<number, number>> = {};
	for (const [regionId, series] of populationSeries) {
		populationByYear[regionId] = populationByYearLookup(series);
	}

	// Build category map and order
	const categoryMap = new Map((categories ?? []).map((c: any) => [c.code, c]));
	const labelToCodeMap = buildLabelToCodeMap(categories as any[]);
	const categoryOrder = buildCategoryOrder(categories as any[], labelToCodeMap);

	// Enrich emissions with category info
	const enriched = (emissions as any[]).map((e) => {
		const cat = categoryMap.get(e.category);
		return {
			...e,
			category_label: sectorLabel(e.category, cat?.label),
			category_color: cat?.color ?? '#ccc'
		};
	});

	// Group by region
	// regionCandidates[0] is the page region; unlaunched aggregate regions stay off other pages
	const results = (regions as any[])
		.filter((region) => isShownOnPage(region, regionCandidates[0]))
		.map((region) => {
			const regionData = enriched.filter((d) => d.region === region.id);
			if (regionData.length > 0) {
				return {
					key: region.layer,
					label: regionSwitcherLabel(region),
					layer_label: region.layer_label,
					name: region.name,
					data: regionData,
					categoryOrder,
					population: region.population ?? undefined,
					id: region.id
				};
			}
			return null;
		})
		.filter((r): r is RegionResult => r !== null);

	return { results, populationByYear };
}

function buildLabelToCodeMap(
	categories: Array<{ code: string; label?: string }>
): Map<string, string> {
	const map = new Map<string, string>();

	categories?.forEach((cat) => {
		if (cat.label) {
			const labelLower = cat.label.toLowerCase();
			map.set(labelLower, cat.code);

			if (labelLower.includes('abfall')) map.set('abfallwirtschaft und sonstiges', cat.code);
			if (labelLower.includes('landnutzung')) map.set('landwirtschaft', cat.code);
			if (labelLower.includes('transport') || labelLower.includes('verkehr'))
				map.set('mobilität', cat.code);
			if (labelLower.includes('building') || labelLower.includes('gebäude'))
				map.set('gebäude', cat.code);
			if (labelLower.includes('industrial') || labelLower.includes('industrie'))
				map.set('industrie', cat.code);
			if (labelLower.includes('energy') || labelLower.includes('energie'))
				map.set('energie', cat.code);
		}
	});

	return map;
}

function buildCategoryOrder(
	categories: Array<{ code: string; label?: string }>,
	labelToCodeMap: Map<string, string>
): string[] {
	const orderedCodes = customSectorOrder
		.map((label) => labelToCodeMap.get(label.toLowerCase()))
		.filter((code): code is string => !!code);

	const remainingCodes = (categories ?? [])
		.map((c) => c.code)
		.filter((code) => !orderedCodes.includes(code));

	return [...orderedCodes, ...remainingCodes];
}

/** Transform data for per-capita display (data is in tons, result is in tons per capita) */
export function transformForPerCapita(
	data: EmissionsRawData[],
	populationByYear: Record<number, number>,
	fallbackPopulation?: number
): EmissionsRawData[] {
	return data.map((d) => {
		const yearPopulation = populationByYear[d.year];
		const population = yearPopulation || fallbackPopulation;

		if (population) {
			return {
				...d,
				value: d.value / population
			};
		}
		return d;
	});
}

/** Sort category order by first-year absolute value (descending: biggest first = bottom of stack) */
export function sortCategoryOrderByFirstYear(data: EmissionsRawData[], categoryOrder: string[]): string[] {
	const barData = data.filter((d) => d.source !== 'climate-target' && d.category !== 'total');
	const years = [...new Set(barData.map((d) => d.year))].sort((a, b) => a - b);
	const firstYear = years[0];
	if (firstYear == null) return categoryOrder;

	return [...categoryOrder].sort((a, b) => {
		const aValue = barData.find((d) => d.year === firstYear && d.category === a)?.value ?? 0;
		const bValue = barData.find((d) => d.year === firstYear && d.category === b)?.value ?? 0;
		return bValue - aValue;
	});
}

/** Group and stack data by year (excludes climate-target and nowcast totals from sector bars) */
export function groupAndStack(data: EmissionsRawData[], categoryOrder: string[]): YearGroup[] {
	// Exclude climate-target and all total data from sector bars
	const barData = data.filter(
		(d) => d.source !== 'climate-target' && d.category !== 'total'
	);
	// Extract nowcast total data (category: 'total' with non-climate-target source)
	const nowcastData = data.filter((d) => d.category === 'total' && d.source !== 'climate-target');

	const years = [...new Set([...barData.map((d) => d.year), ...nowcastData.map((d) => d.year)])].sort(
		(a, b) => a - b
	);

	return years.map((year) => {
		const sectors = categoryOrder.map((cat) => {
			const match = barData.find((d) => d.year === year && d.category === cat);
			return {
				sector: cat,
				label: match?.category_label ?? cat,
				color: match?.category_color ?? '#ccc',
				value: match?.value ?? 0
			};
		});

		const total = sectors.reduce((sum, s) => sum + s.value, 0);

		let yOffset = 0;
		const stackedSectors = sectors.map((s) => {
			const start = yOffset;
			yOffset += s.value;
			return { ...s, start, end: yOffset };
		});

		// Get nowcast value for this year if available
		const nowcastEntry = nowcastData.find((d) => d.year === year);
		const nowcast = nowcastEntry?.value;

		return { year, sectors, total, stackedSectors, nowcast };
	});
}

/** Get climate targets from data (data is in tons) */
export function getClimateTargets(
	data: EmissionsRawData[],
	populationByYear: Record<number, number>,
	fallbackPopulation?: number,
	showPerCapita: boolean = false
): EmissionsRawData[] {
	return data
		.filter((d) => d.source === 'climate-target')
		.map((d) => {
			if (showPerCapita) {
				const yearPopulation = populationByYear[d.year];
				const population = yearPopulation || fallbackPopulation;
				if (population) {
					return { ...d, value: d.value / population };
				}
			}
			return d;
		})
		.sort((a, b) => a.year - b.year);
}

/** Get displayed categories for legend/switch (excludes 'total' nowcast category) */
export function getDisplayedCategories(
	data: EmissionsRawData[],
	categoryOrder: string[]
): Array<{ key: string; label: string; color: string }> {
	const barData = data.filter((d) => d.source !== 'climate-target' && d.category !== 'total');

	return categoryOrder
		.map((cat) => {
			const d = barData.find((item) => item.category === cat);
			return d
				? { key: cat, label: d.category_label || cat, color: d.category_color || '#6b7280' }
				: null;
		})
		.filter(
			(item): item is { key: string; label: string; color: string } =>
				item !== null && !item.label.toLowerCase().includes('kyoto')
		);
}

/** Calculate change statistics for emissions data */
function calculateChangeStats(
	tableData: EmissionsRawData[],
	translations: Translations
): {
	changeVerb: string;
	changePercentage: string;
	lastYear: number | null;
	sectorIncrease: string;
} {
	const years = [...new Set(tableData.map((d) => d.year))].sort((a, b) => a - b);

	if (years.length < 2) {
		return {
			changeVerb: '',
			changePercentage: '',
			lastYear: years[0] ?? null,
			sectorIncrease: ''
		};
	}

	const lastYear = years[years.length - 1];
	const previousYear = years[years.length - 2];

	// Calculate totals for previous and last year (year-over-year change)
	const previousYearTotal = tableData
		.filter((d) => d.year === previousYear)
		.reduce((sum, d) => sum + d.value, 0);
	const lastYearTotal = tableData
		.filter((d) => d.year === lastYear)
		.reduce((sum, d) => sum + d.value, 0);

	// Calculate overall change (year-over-year)
	const totalChange = lastYearTotal - previousYearTotal;
	const changePercent = previousYearTotal > 0 ? Math.abs(totalChange / previousYearTotal) * 100 : 0;
	const changeVerb =
		totalChange < 0
			? t(translations, 'domain.verb.decreased')
			: t(translations, 'domain.verb.increased');
	const formattedPercent = changePercent.toLocaleString('de-DE', {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1
	});
	const changePercentage = `${formattedPercent}%`;

	// Find sectors that increased
	const categories = [...new Set(tableData.map((d) => d.category))];
	const sectorChanges: Array<{ category: string; label: string; color: string; change: number; sectorShareOfTotal: number; increasePercent: number }> =
		[];

	categories.forEach((category) => {
		const previousValue =
			tableData.find((d) => d.year === previousYear && d.category === category)?.value ?? 0;
		const lastValue =
			tableData.find((d) => d.year === lastYear && d.category === category)?.value ?? 0;
		const change = lastValue - previousValue;

		if (change > 0) {
			const categoryData = tableData.find((d) => d.category === category);
			const label = categoryData?.category_label ?? category;
			const color = categoryData?.category_color ?? '#6b7280';
			// Calculate sector's share of total and increase percentage
			const sectorShareOfTotal = lastYearTotal > 0 ? (lastValue / lastYearTotal) * 100 : 0;
			const increasePercent = previousValue > 0 ? (change / previousValue) * 100 : 0;
			sectorChanges.push({ category, label, color, change, sectorShareOfTotal, increasePercent });
		}
	});

	// Sort by change (biggest increase first) and get the top one
	// Only consider sectors that are >10% of total and increased by >5%
	const significantSectorChanges = sectorChanges.filter(
		(s) => s.sectorShareOfTotal > 10 && s.increasePercent > 5
	);
	significantSectorChanges.sort((a, b) => b.change - a.change);
	const biggestIncrease = significantSectorChanges[0];

	// Build sectorIncrease sentence - only if overall emissions fell
	let sectorIncrease = '';
	if (biggestIncrease && totalChange < 0) {
		const styledSector = `<span style="text-decoration: underline; text-decoration-color: ${biggestIncrease.color}; text-underline-offset: 4px; text-decoration-thickness: 0.1em;">${biggestIncrease.label}</span>`;
		// Full sentence: "Im Sektor {sector} sind die Emissionen gestiegen." / "In the {sector} sector, emissions rose."
		sectorIncrease = t(translations, 'domain.emissions.sectorIncreased').replace('{sector}', styledSector);
	}

	return {
		changeVerb,
		changePercentage,
		lastYear,
		sectorIncrease
	};
}

/** Context about the page region (stable, not affected by user toggling layers) */
export interface PageRegionContext {
	name: string;
	layer: string;
	parents?: Array<{ id: string; layer: string; name?: string; layer_label?: string }>;
}

/** Compute static info-text placeholders from the page region's data */
export function computeInfoTextPlaceholders(
	results: RegionResult[],
	pageRegion: PageRegionContext | null
): Record<string, string | number | boolean> {
	if (results.length === 0) return {};

	// Match the result that belongs to the page region (by name), fall back to first result
	const regionName = pageRegion?.name ?? results[0].name;
	const pageResult = results.find((r) => r.name === regionName) ?? results[0];

	const rawData = pageResult.data.filter(
		(d) => d.source !== 'climate-target' && d.category !== 'total'
	);
	const years = [...new Set(rawData.map((d) => d.year))].sort((a, b) => a - b);
	const firstYear = years[0];
	const lastYear = years[years.length - 1];

	// Totals for first and last year (in raw tons)
	const firstYearTotal = firstYear != null
		? rawData.filter((d) => d.year === firstYear).reduce((sum, d) => sum + d.value, 0)
		: 0;
	const lastYearTotal = lastYear != null
		? rawData.filter((d) => d.year === lastYear).reduce((sum, d) => sum + d.value, 0)
		: 0;

	// Format as millions of tons with one decimal
	const fmt = (v: number) =>
		(v / 1_000_000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

	// Total reduction from first to last year
	const reductionPercent =
		firstYearTotal > 0
			? (((firstYearTotal - lastYearTotal) / firstYearTotal) * 100)
			: 0;
	const fmtReduction = Math.abs(reductionPercent).toLocaleString('de-DE', {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1
	});

	// State name: either the region itself (if it's a state) or the parent state
	const pageLayer = pageRegion?.layer ?? '';
	const isState = pageLayer === 'state' || pageLayer === 'bundesland';

	// Look up parent state - first try from pageRegion.parents, then from results
	const parentStateFromParents = pageRegion?.parents?.find(
		(p) => p.layer === 'state' || p.layer === 'bundesland' || p.layer_label === 'Bundesland'
	);
	// Also check results for state-level data (has full name)
	const parentStateFromResults = results.find(
		(r) => r.layer_label === 'Bundesland' || r.key === 'state' || r.key === 'bundesland'
	);
	// Use name from results if available (more reliable), otherwise from parents
	const stateName = isState
		? (pageRegion?.name ?? '')
		: (parentStateFromResults?.name ?? parentStateFromParents?.name ?? '');

	const isCity = pageLayer === 'municipality' || pageLayer === 'district';
	const hasParentState = !!(stateName && !isState);

	// Climate target data from the page region's result specifically
	const climateTargetEntries = pageResult.data
		.filter((d) => d.source === 'climate-target')
		.sort((a, b) => a.year - b.year);
	const lastTarget = climateTargetEntries[climateTargetEntries.length - 1];
	const hasClimateTargetStatic = !!lastTarget;
	const climateTargetYear = lastTarget?.year?.toString() ?? '';
	const climateTargetValue = lastTarget
		? isNetZeroTarget(lastTarget)
			? 'Klimaneutralität'
			: `${fmt(lastTarget.value)} Millionen Tonnen CO₂-Äquivalente`
		: '';

	// Reduction percentage from first data year to climate target
	const climateTargetReduction = lastTarget && firstYearTotal > 0
		? (((firstYearTotal - lastTarget.value) / firstYearTotal) * 100).toLocaleString('de-DE', {
				minimumFractionDigits: 0,
				maximumFractionDigits: 0
			})
		: '';

	return {
		firstYear: firstYear?.toString() ?? '',
		firstYearTotal: fmt(firstYearTotal),
		lastYearTotal: fmt(lastYearTotal),
		totalReduction: fmtReduction,
		stateName,
		isCity,
		isState,
		hasParentState,
		hasClimateTargetStatic,
		climateTargetYear,
		climateTargetValue,
		climateTargetReduction
	};
}

/** Climate-neutrality year by law: Klimaschutzgesetz (DE) 2045, Regierungsprogramm (AT) 2040 */
/** Year of the national climate-neutrality target (DE: KSG 2021, AT: government programme) */
export const NEUTRALITY_YEAR: Record<string, number> = { DE: 2045, AT: 2040 };

/**
 * Headline placeholders from the shown region's own data (raw tons, so per capita and Mt do not
 * change them). The Directus heading switches on `headlineV2`; main does not set it and keeps
 * its old heading. Several years: change since the first year plus, where the 5-year trend
 * does not reach zero by the national neutrality year, `trendSentence`. One year: the largest sector.
 */
export function headlinePlaceholders(data: EmissionsRawData[]): Record<string, string | boolean> {
	const sectors = data.filter((d) => d.source !== 'climate-target' && d.category !== 'total');
	const totals = new Map<number, number>();
	for (const d of sectors) totals.set(d.year, (totals.get(d.year) ?? 0) + d.value);
	const years = [...totals.keys()].sort((a, b) => a - b);
	if (!years.length) return { headlineV2: true, hasClimateTarget: false };

	const first = years[0];
	const last = years[years.length - 1];
	const pct = (v: number) =>
		v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

	if (years.length === 1) {
		const largest = [...sectors].sort((a, b) => b.value - a.value)[0];
		const total = totals.get(last) ?? 0;
		return {
			headlineV2: true,
			// the old heading's neutrality sentence is not part of the new one
			hasClimateTarget: false,
			singleDataYear: true,
			dataYear: String(last),
			largestSector: largest?.category_label ?? largest?.category ?? '',
			largestSectorShare: total > 0 ? `${pct((largest.value / total) * 100)} %` : ''
		};
	}

	const firstTotal = totals.get(first) ?? 0;
	const lastTotal = totals.get(last) ?? 0;
	const change = firstTotal > 0 ? ((lastTotal - firstTotal) / firstTotal) * 100 : 0;

	const country = (data.find((d) => (d as any).country) as any)?.country as string | undefined;
	const neutralityYear = NEUTRALITY_YEAR[country ?? 'DE'];
	const trend = computeTrend(
		years.map((year) => ({ year, total: totals.get(year) ?? 0 })),
		last,
		2100,
		'5'
	);
	const trendLate = !!trend && neutralityYear && (trend.zeroYear === null || trend.zeroYear > neutralityYear);

	return {
		headlineV2: true,
		hasClimateTarget: false,
		multiYear: true,
		sinceYear: String(first),
		dataYear: String(last),
		changeSince: pct(Math.abs(change)),
		changeDirection: change > 0 ? 'über' : 'unter',
		trendSentence: trendLate
			? `Setzt sich der Trend der letzten fünf Jahre fort, würde Klimaneutralität allerdings erst nach ${neutralityYear} erreicht.`
			: ''
	};
}

/** Build ChartData for Card integration */
export function buildChartData(
	data: EmissionsRawData[],
	region: RegionResult,
	showPerCapita: boolean,
	useMegatons: boolean,
	translations: Translations,
	climateNeutralityText: string | null = null,
	infoTextPlaceholders: Record<string, string | number | boolean> = {},
	isHorizontal: boolean = false,
	singleYear: number | null = null,
	sortedCategoryOrder: string[] = []
): ChartData {
	const unit = showPerCapita ? 't CO₂eq/Kopf' : useMegatons ? 'Mt CO₂eq' : 't CO₂eq';
	// Exclude climate-target and nowcast (total category) from table/statistics data
	const tableData = data.filter((d) => d.source !== 'climate-target' && d.category !== 'total');

	// Get unique categories and years
	// Sort categories by the chart's sort order (sortedCategoryOrder) for consistent table display
	const allCategories = [
		...new Set(tableData.map((d) => d.category_label).filter((c): c is string => !!c))
	];
	// Build a map from category label to category code for sorting
	const labelToCode = new Map(tableData.map((d) => [d.category_label, d.category]));
	// Sort by the order in sortedCategoryOrder (biggest first = bottom of chart = top of table)
	const categories = allCategories.sort((a, b) => {
		const aCode = labelToCode.get(a) || '';
		const bCode = labelToCode.get(b) || '';
		const aIdx = sortedCategoryOrder.indexOf(aCode);
		const bIdx = sortedCategoryOrder.indexOf(bCode);
		// If both are in sortedCategoryOrder, sort by their position (reversed for table)
		if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
		// If only one is in the order, prioritize it
		if (aIdx !== -1) return -1;
		if (bIdx !== -1) return 1;
		// Otherwise sort alphabetically
		return a.localeCompare(b);
	});
	const years = [...new Set(tableData.map((d) => d.year))].sort((a, b) => a - b);

	// Check if we have sufficient data to display
	const hasData = tableData.length > 0 && years.length > 0;

	// Build wide format rows (years as rows, categories as columns)
	const wideRows = years.map((year) => {
		const row: Record<string, any> = { year };
		categories.forEach((category) => {
			const dataPoint = tableData.find((d) => d.year === year && d.category_label === category);
			row[category] = dataPoint?.value ?? null;
		});
		return row;
	});

	// Build columns for wide format
	const wideColumns: TableColumn[] = [
		{ key: 'year', label: t(translations, 'table.year'), align: 'left' },
		...categories.map((category) => ({
			key: category,
			label: `${category} (${unit})`,
			align: 'right' as const,
			format: (v: any) =>
				typeof v === 'number' ? v.toLocaleString('de-DE', { maximumFractionDigits: 2 }) : '–'
		}))
	];

	// Get source and update date from data (use latest non-climate-target year)
	const latestYearData = years.length > 0
		? tableData.filter((d) => d.year === years[years.length - 1])
		: tableData;
	const dataSource = latestYearData[0]?.source || tableData[0]?.source || 'Emissions data';
	const updateDate = latestYearData[0]?.update || tableData[0]?.update || new Date().toISOString();

	// Calculate change statistics
	const changeStats = calculateChangeStats(tableData, translations);

	// Build regionName with layer_label suffix for disambiguation (e.g., "Salzburg (Bundesland)"),
	// but not when the name already says it ("Metropolregion Nürnberg", not "… (Metropolregion)")
	const regionName =
		region.layer_label &&
		region.key !== 'country' &&
		!nameHasLabel(region.name, region.layer_label)
			? `${region.name} (${region.layer_label})`
			: region.name;

	return {
		raw: data,
		hasData,
		table: {
			columns: wideColumns,
			rows: wideRows,
			filename: 'emissions_by_sector'
		},
		placeholders: {
			regionName,
			layerLabel: region.layer_label,
			unit,
			changeVerb: changeStats.changeVerb,
			changePercentage: changeStats.changePercentage,
			lastYear: changeStats.lastYear?.toString() ?? '',
			sectorIncrease: changeStats.sectorIncrease,
			climateNeutrality: climateNeutralityText ?? '',
			hasClimateTarget: !!climateNeutralityText,
			hasSectorIncrease: changeStats.sectorIncrease !== '',
			isHorizontal,
			isSingleYear: isHorizontal,
			singleYear: singleYear?.toString() ?? '',
			source: dataSource,
			lastUpdateDate: formatPeriodDate(updateDate),
			...infoTextPlaceholders,
			...headlinePlaceholders(region.data)
		},
		meta: {
			updateDate,
			source: dataSource,
			region: { name: region.name, id: region.id } as any
		}
	};
}

export async function fetchChartData({
	regionId,
	parentIds,
	translations,
	fetch: fetchFn
}: ChartFetchParams): Promise<ChartData | null> {
	if (!regionId) return null;

	const regionCandidates = [regionId, ...(await getFallbackParentIds(regionId, parentIds, fetchFn))];
	const { results } = await fetchEmissionsData(regionCandidates, fetchFn);
	if (!results || results.length === 0) return null;

	const region = aggregatesLast(results, regionId)[0];
	const useMegatons = shouldUseMegatons(region.data);
	const sortedCategoryOrder = sortCategoryOrderByFirstYear(region.data, region.categoryOrder);
	const infoTextPlaceholders = computeInfoTextPlaceholders([region], null);

	return buildChartData(
		region.data,
		region,
		false, // showPerCapita
		useMegatons,
		translations,
		null, // climateNeutralityText
		infoTextPlaceholders,
		false, // isHorizontal
		null, // singleYear
		sortedCategoryOrder
	);
}

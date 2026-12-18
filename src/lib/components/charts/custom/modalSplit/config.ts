// $lib/components/charts/custom/modalSplit/config.ts

import type { Region } from '$lib/utils/getRegion';
import { withLayerLabel } from '$lib/utils/getRegion';
import type {
	TableColumn,
	ChartData,
	ChartFetchParams,
	EmbedOptionDeclaration
} from '$lib/components/charts/types';
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { getAggregateMembers, weightedMeanRows } from '$lib/utils/regionAggregation';
import { t } from '$lib/utils/t';
import { formatPeriodDate } from '$lib/utils/formatters';

export type Translations = Record<string, string>;

export interface ModalSplitParams {
	regionId?: string;
	regionCandidates?: string[];
	/** Measurement basis to show (default: trips, or the first type the region has) */
	type?: string;
}

export interface ModalSplitRawData {
	year: number;
	category: string;
	value: number;
	region?: string;
	type?: string;
	source?: string;
	update?: string;
}

/**
 * What the shares are shares of (`mobility_modal_split.type`).
 * Order = preference: passenger_km is shown whenever a region has it; trips only
 * as a fallback for regions without km data. Rows without a type are trips.
 */
export const typeOrder = ['passenger_km', 'trips'];
export const DEFAULT_TYPE = 'trips';

/** Translated label of a measurement basis ("Anteil der Wege", ...) */
export function getTypeLabel(type: string, translations: Translations): string {
	const keys: Record<string, string> = {
		trips: 'domain.transport.shareOfTrips',
		passenger_km: 'domain.transport.shareOfPassengerKm'
	};
	return keys[type] ? t(translations, keys[type]) : type;
}

/** Types present in `data`, in preference order */
export function getAvailableTypes(data: ModalSplitRawData[]): string[] {
	const present = new Set(data.map((d) => d.type || DEFAULT_TYPE));
	return [...present].sort((a, b) => {
		const ia = typeOrder.indexOf(a);
		const ib = typeOrder.indexOf(b);
		return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
	});
}

/** The requested type if the data has it, else the preferred one */
export function resolveType(data: ModalSplitRawData[], requested?: string | null): string {
	const types = getAvailableTypes(data);
	if (requested && types.includes(requested)) return requested;
	return types[0] ?? DEFAULT_TYPE;
}

/**
 * Source(s) and latest update date of the rows shown. Editions of one study are named once with
 * their years: "Mobilität in Deutschland (MiD) 2017, Kreisdaten" and "… 2023, Kreisdaten" become
 * "Mobilität in Deutschland (2017 & 2023)"; other sources are kept as they are.
 */
export function getSourceInfo(data: ModalSplitRawData[]): { source: string; updateDate: string } {
	const sources = [...new Set(data.map((d) => d.source).filter(Boolean))] as string[];
	const studies = new Map<string, number[]>();
	const other: string[] = [];
	for (const source of sources) {
		const m = source.match(/^(.*?)\s*(?:\([^)]*\))?\s*((?:19|20)\d{2})\b(?:\s*,.*)?$/);
		if (!m) {
			other.push(source);
			continue;
		}
		studies.set(m[1], [...(studies.get(m[1]) ?? []), Number(m[2])]);
	}
	const named = [...studies].map(
		([name, years]) => `${name} (${[...new Set(years)].sort().join(' & ')})`
	);
	const updates = data.map((d) => d.update).filter(Boolean).sort();
	return { source: [...named, ...other].join('; '), updateDate: updates.at(-1) ?? '' };
}

/** Rows of one measurement basis */
export function filterByType(data: ModalSplitRawData[], type: string): ModalSplitRawData[] {
	return data.filter((d) => (d.type || DEFAULT_TYPE) === type);
}

// Category definitions - order determines left-to-right position in the "street"
// Pedestrians on sidewalk -> bikes -> public transport -> cars
export const categoryOrder = [
	'on_foot',
	'bicycle',
	'e_bike',
	'public_transport',
	'car_passenger',
	'car_driver',
	'car',
	'motorbike',
	'other'
];

export const sustainableCategories = ['on_foot', 'bicycle', 'e_bike', 'public_transport'];
export const motorizedCategories = ['motorbike', 'car_driver', 'car_passenger', 'car', 'other'];

/** Get category metadata with translated labels */
export function getCategoryMeta(
	translations: Translations
): Record<string, { label: string; shortLabel: string; sustainable: boolean }> {
	return {
		on_foot: {
			label: t(translations, 'domain.transport.onFoot'),
			shortLabel: t(translations, 'domain.transport.onFootShort'),
			sustainable: true
		},
		bicycle: {
			label: t(translations, 'domain.transport.bicycle'),
			shortLabel: t(translations, 'domain.transport.bicycleShort'),
			sustainable: true
		},
		e_bike: {
			label: t(translations, 'domain.transport.eBike'),
			shortLabel: t(translations, 'domain.transport.eBike'),
			sustainable: true
		},
		public_transport: {
			label: t(translations, 'domain.transport.publicTransport'),
			shortLabel: t(translations, 'domain.transport.publicTransportShort'),
			sustainable: true
		},
		motorbike: {
			label: t(translations, 'domain.transport.motorbike'),
			shortLabel: t(translations, 'domain.transport.motorbikeShort'),
			sustainable: false
		},
		car_driver: {
			label: t(translations, 'domain.transport.carDriver'),
			shortLabel: t(translations, 'domain.transport.carDriverShort'),
			sustainable: false
		},
		car_passenger: {
			label: t(translations, 'domain.transport.carPassenger'),
			shortLabel: t(translations, 'domain.transport.carPassengerShort'),
			sustainable: false
		},
		car: {
			label: t(translations, 'domain.transport.car'),
			shortLabel: t(translations, 'domain.transport.carShort'),
			sustainable: false
		},
		other: {
			label: t(translations, 'domain.transport.other'),
			shortLabel: t(translations, 'domain.transport.otherShort'),
			sustainable: false
		}
	};
}

// Segment colours. Labels on a segment use black or white, whichever reads better (textOnFill).
// Colors chosen for maximum distinguishability - spread across color wheel
// Sustainable modes: blue-cyan-teal-yellow spectrum
// Motorized: orange, rose/pink, violet - distinctly different hues
export const categoryColors: Record<string, { main: string; light: string; dark: string }> = {
	on_foot: { main: '#0369a1', light: '#e0f2fe', dark: '#075985' }, // Sky-700 - contrast 5.14:1
	bicycle: { main: '#0e7490', light: '#cffafe', dark: '#155e75' }, // Cyan-700 - contrast 5.36:1
	e_bike: { main: '#0e7490', light: '#cffafe', dark: '#155e75' }, // Cyan-700 - same as bicycle
	public_transport: { main: '#EBAA00', light: '#fef3c7', dark: '#854d0e' }, // golden yellow (editorial exception, ~2:1 on white): labels on it are dark
	motorbike: { main: '#92400e', light: '#fef3c7', dark: '#78350f' }, // Amber-800 - contrast 7.8:1
	car_driver: { main: '#be185d', light: '#fce7f3', dark: '#9d174d' }, // Pink-700 - contrast 5.64:1
	car_passenger: { main: '#7c3aed', light: '#f3e8ff', dark: '#6d28d9' }, // Violet-600 - contrast 5.70:1
	car: { main: '#be185d', light: '#fce7f3', dark: '#9d174d' }, // Pink-700 - same as car_driver
	other: { main: '#6b7280', light: '#f3f4f6', dark: '#4b5563' } // Gray-500 - contrast 4.83:1
};

// ============================================================================
// GOAL TYPES
// ============================================================================

export type GoalType = 'sustainable_total' | 'category_specific' | 'multi_year_path';

export interface GoalPathPoint {
	year: number;
	sustainable: number;
}

export interface ModalSplitGoal {
	id: string;
	region: string;
	target_year: number;
	goal_type: GoalType;
	sustainable_target: number | null;
	category_targets: Record<string, number> | null;
	goal_path: GoalPathPoint[] | null;
	source: string | null;
}

/** Resolved goal config for use in calculations (derived from ModalSplitGoal + data) */
export interface ResolvedGoalConfig {
	startYear: number; // Derived from latest year in data
	endYear: number;
	targetSustainablePercent: number;
	goalPath: GoalPathPoint[] | null;
	categoryTargets: Record<string, number> | null;
	source: string | null;
}

/** Get historic years only (for optional display) */
export function getHistoricYears(data: ModalSplitRawData[]): number[] {
	return Array.from(new Set(data.map((d) => d.year))).sort((a, b) => a - b);
}

/** Get the latest year with actual data */
export function getLatestDataYear(data: ModalSplitRawData[]): number {
	const years = getHistoricYears(data);
	return years[years.length - 1] || new Date().getFullYear();
}

/** Fetch modal split goal from Directus */
export async function fetchGoal(region: Region | null): Promise<ModalSplitGoal | null> {
	if (!region?.id) return null;

	const directus = getDirectusInstance(fetch);

	try {
		const goals = await directus.request(
			readItems('mobility_modal_split_goals', {
				filter: { region: { _eq: region.id } },
				limit: 1
			})
		);

		if (!goals || goals.length === 0) return null;

		const goal = goals[0] as any;

		// Parse goal_path if present
		let goalPath: GoalPathPoint[] | null = null;
		if (goal.goal_path) {
			try {
				const parsed = typeof goal.goal_path === 'string' ? JSON.parse(goal.goal_path) : goal.goal_path;
				if (Array.isArray(parsed)) {
					goalPath = parsed
						.map((p: any) => ({
							year: Number(p.year),
							sustainable: Number(p.sustainable)
						}))
						.filter((p: GoalPathPoint) => !isNaN(p.year) && !isNaN(p.sustainable))
						.sort((a: GoalPathPoint, b: GoalPathPoint) => a.year - b.year);
				}
			} catch (e) {
				console.warn('[modalSplit] Failed to parse goal_path:', e);
			}
		}

		// Parse category_targets if present
		let categoryTargets: Record<string, number> | null = null;
		if (goal.category_targets) {
			try {
				categoryTargets =
					typeof goal.category_targets === 'string'
						? JSON.parse(goal.category_targets)
						: goal.category_targets;
			} catch (e) {
				console.warn('[modalSplit] Failed to parse category_targets:', e);
			}
		}

		return {
			id: goal.id,
			region: goal.region,
			target_year: goal.target_year,
			goal_type: goal.goal_type,
			sustainable_target: goal.sustainable_target,
			category_targets: categoryTargets,
			goal_path: goalPath,
			source: goal.source
		};
	} catch (e) {
		console.warn('[modalSplit] Failed to fetch goal:', e);
		return null;
	}
}

/** Resolve goal to a config usable for calculations */
export function resolveGoalConfig(
	goal: ModalSplitGoal | null,
	data: ModalSplitRawData[]
): ResolvedGoalConfig | null {
	if (!goal) return null;

	// Start year is derived from the latest year in the historic data
	const startYear = getLatestDataYear(data);

	return {
		startYear,
		endYear: goal.target_year,
		targetSustainablePercent: goal.sustainable_target ?? 0,
		goalPath: goal.goal_path,
		categoryTargets: goal.category_targets,
		source: goal.source
	};
}

/** Layer hierarchy for determining which region data to prefer (smallest/most local first) */
const layerHierarchy = [
	'municipality',
	'gemeinde',
	'district',
	'bezirk',
	'kreis',
	'landkreis',
	'city',
	'stadt',
	'region',
	'regierungsbezirk',
	'bundesland',
	'state',
	'gruppe',
	'country',
	'land'
];

/** Get priority for a layer (lower = more local = preferred) */
function getLayerPriority(layer: string): number {
	const lowerLayer = layer.toLowerCase();
	const index = layerHierarchy.findIndex((l) => lowerLayer.includes(l));
	return index === -1 ? 999 : index;
}

export interface ModalSplitFetchResult {
	/** Rows of the selected type only */
	data: ModalSplitRawData[];
	/** The type `data` is filtered to */
	type: string;
	updateDate: string;
	source: string;
	/** The region ID that had data (may differ from requested region if fallback was used) */
	matchedRegionId: string | null;
	/** The name of the matched region */
	matchedRegionName: string | null;
	/** The layer of the matched region */
	matchedRegionLayer: string | null;
	/** The human-readable layer label (e.g., "Bundesland", "Gemeinde") */
	matchedRegionLayerLabel: string | null;
	/** Whether a fallback to parent region was used */
	usedFallback: boolean;
}

/** Fetch modal split data from Directus with parent fallback */
export async function fetchData(
	region: Region | null,
	params: ModalSplitParams
): Promise<ModalSplitFetchResult> {
	const directus = getDirectusInstance(fetch);

	// Build region candidates: current region + parents (if available)
	const regionCandidates: string[] = params.regionCandidates || [];
	if (regionCandidates.length === 0 && region?.id) {
		regionCandidates.push(region.id);
	}
	if (regionCandidates.length === 0 && params.regionId) {
		regionCandidates.push(params.regionId);
	}

	// If no candidates, return empty
	if (regionCandidates.length === 0) {
		return {
			data: [],
			type: DEFAULT_TYPE,
			updateDate: '',
			source: '',
			matchedRegionId: null,
			matchedRegionName: null,
			matchedRegionLayer: null,
			matchedRegionLayerLabel: null,
			usedFallback: false
		};
	}

	// Fetch data for all region candidates at once
	const rawData = await directus.request(
		readItems('mobility_modal_split', {
			filter: { region: { _in: regionCandidates } },
			sort: ['year', 'category'],
			fields: ['year', 'category', 'type', 'region', 'value', 'update', 'source'],
			limit: -1
		})
	);

	// Group data by region
	const dataByRegion = new Map<string, any[]>();
	for (const record of rawData as any[]) {
		const regionId = record.region;
		if (!dataByRegion.has(regionId)) {
			dataByRegion.set(regionId, []);
		}
		dataByRegion.get(regionId)!.push(record);
	}

	// Aggregate regions (Metropolregion): own rows where published, else the population-weighted
	// mean of the member districts' shares — decided per basis (e.g. own trips, km from the Kreise)
	const members = await getAggregateMembers(region);
	if (region && members) {
		const own = [...(dataByRegion.get(region.id) ?? [])];
		const ownTypes = new Set(own.map((r) => r.type || DEFAULT_TYPE));
		const population = new Map(members.map((m) => [m.id, m.population]));
		const memberRecords = (await directus.request(
			readItems('mobility_modal_split', {
				filter: { region: { _in: [...population.keys()] } },
				fields: ['year', 'category', 'type', 'region', 'value', 'update', 'source'],
				limit: -1
			})
		)) as any[];
		if (memberRecords.length > 0) {
			// Only average shares of the same basis (trips with trips, km with km)
			const records = weightedMeanRows(
				memberRecords.map((r) => ({ ...r, type: r.type || DEFAULT_TYPE })),
				['year', 'category', 'type'],
				['value'],
				(r) => population.get(r.region),
				{ region: region.id }
			).filter((r) => r.value !== null && !ownTypes.has(r.type));
			own.push(...records);
		}
		if (own.length > 0) {
			return buildFetchResult(own, region.id, region.name, region.layer, region.layer_label || null, false, params.type);
		}
	}

	// If we have data for the primary region (first candidate), use it
	const primaryRegionId = regionCandidates[0];
	if (dataByRegion.has(primaryRegionId) && dataByRegion.get(primaryRegionId)!.length > 0) {
		const regionRecords = dataByRegion.get(primaryRegionId)!;
		return buildFetchResult(regionRecords, primaryRegionId, region?.name || null, region?.layer || null, (region as any)?.layer_label || null, false, params.type);
	}

	// Otherwise, need to find the best fallback from parents
	// Fetch region metadata for candidates that have data to determine layer priority
	const candidatesWithData = regionCandidates.filter(
		(id) => dataByRegion.has(id) && dataByRegion.get(id)!.length > 0
	);

	if (candidatesWithData.length === 0) {
		return {
			data: [],
			type: DEFAULT_TYPE,
			updateDate: '',
			source: '',
			matchedRegionId: null,
			matchedRegionName: null,
			matchedRegionLayer: null,
			matchedRegionLayerLabel: null,
			usedFallback: false
		};
	}

	// Fetch region metadata to determine which parent is closest
	const regionsMetadata = await directus.request(
		readItems('regions', {
			filter: { id: { _in: candidatesWithData } },
			fields: ['id', 'name', 'layer', 'layer_label'],
			limit: -1
		})
	) as Array<{ id: string; name: string; layer: string; layer_label?: string }>;

	// Sort by layer priority (most local first) and by order in regionCandidates (closer parent first)
	const sortedCandidates = candidatesWithData
		.map((id) => {
			const meta = regionsMetadata.find((r) => r.id === id);
			return {
				id,
				name: meta?.name || null,
				layer: meta?.layer || null,
				layer_label: meta?.layer_label || null,
				layerPriority: meta?.layer ? getLayerPriority(meta.layer) : 999,
				candidateIndex: regionCandidates.indexOf(id)
			};
		})
		.sort((a, b) => {
			// First sort by candidate index (preserves parent order - closer parent first)
			if (a.candidateIndex !== b.candidateIndex) {
				return a.candidateIndex - b.candidateIndex;
			}
			// Then by layer priority
			return a.layerPriority - b.layerPriority;
		});

	// Use the best candidate (first after sorting)
	const bestCandidate = sortedCandidates[0];
	const bestRegionRecords = dataByRegion.get(bestCandidate.id)!;

	return buildFetchResult(
		bestRegionRecords,
		bestCandidate.id,
		bestCandidate.name,
		bestCandidate.layer,
		bestCandidate.layer_label,
		true, // Used fallback since primary region had no data
		params.type
	);
}

/** Helper to build fetch result from raw records */
function buildFetchResult(
	rawRecords: any[],
	regionId: string,
	regionName: string | null,
	regionLayer: string | null,
	regionLayerLabel: string | null,
	usedFallback: boolean,
	requestedType?: string
): ModalSplitFetchResult {
	const allData = rawRecords
		.map((r) => ({
			year: typeof r.year === 'string' ? Number(r.year) : r.year,
			category: r.category,
			value: typeof r.value === 'string' ? Number(r.value) : r.value,
			region: r.region,
			type: r.type || DEFAULT_TYPE,
			source: r.source || undefined,
			update: r.update || undefined
		}))
		.filter((r) => !isNaN(r.year) && !isNaN(r.value));
	const type = resolveType(allData, requestedType);
	// Only one basis is offered (no switch, no extra table rows)
	const data = filterByType(allData, type);

	// Get the most recent update date from the data
	const { source, updateDate } = getSourceInfo(data);

	return {
		data,
		type,
		updateDate,
		source,
		matchedRegionId: regionId,
		matchedRegionName: regionName,
		matchedRegionLayer: regionLayer,
		matchedRegionLayerLabel: regionLayerLabel,
		usedFallback
	};
}

/** Process data into ordered segments for each year */
export function processYearData(
	data: ModalSplitRawData[],
	year: number
): Array<{ category: string; value: number; x0: number; x1: number }> {
	const yearData = data.filter((d) => d.year === year);
	const result: Array<{ category: string; value: number; x0: number; x1: number }> = [];
	let acc = 0;

	for (const cat of categoryOrder) {
		const entry = yearData.find((d) => d.category === cat);
		const value = entry?.value || 0;
		if (value > 0) {
			result.push({
				category: cat,
				value,
				x0: acc,
				x1: acc + value
			});
			acc += value;
		}
	}

	return result;
}

/** Calculate projection data for future years */
export function calculateProjection(
	data: ModalSplitRawData[],
	targetYear: number,
	goalConfig: ResolvedGoalConfig | null
): ModalSplitRawData[] {
	if (!goalConfig) return [];

	const years = Array.from(new Set(data.map((d) => d.year))).sort((a, b) => a - b);
	const { startYear, endYear, targetSustainablePercent, goalPath, categoryTargets } = goalConfig;

	const baselineYear =
		years.filter((y) => y <= startYear).sort((a, b) => b - a)[0] || years[years.length - 1];
	if (!baselineYear) return [];

	const baseRows = data.filter((d) => d.year === baselineYear);
	const total = baseRows.reduce((sum, d) => sum + d.value, 0);

	// Calculate current split per category
	const baseSustainable = baseRows
		.filter((d) => sustainableCategories.includes(d.category))
		.reduce((sum, d) => sum + d.value, 0);
	const baseMotorized = total - baseSustainable;

	const baseSustainablePercent = total ? (baseSustainable / total) * 100 : 0;

	// If we have category-specific targets, use those directly
	if (categoryTargets && Object.keys(categoryTargets).length > 0) {
		const result: ModalSplitRawData[] = [];
		for (const cat of categoryOrder) {
			const targetValue = categoryTargets[cat];
			if (targetValue !== undefined) {
				result.push({ year: targetYear, category: cat, value: targetValue });
			}
		}
		return result;
	}

	// If we have a goal path, interpolate from it
	let effectiveTargetPercent = targetSustainablePercent;
	if (goalPath && goalPath.length > 0) {
		// Find the appropriate target from the path
		const pathPoint = goalPath.find((p) => p.year === targetYear);
		if (pathPoint) {
			effectiveTargetPercent = pathPoint.sustainable;
		} else {
			// Interpolate between path points
			const before = goalPath.filter((p) => p.year <= targetYear).pop();
			const after = goalPath.find((p) => p.year > targetYear);
			if (before && after) {
				const t = (targetYear - before.year) / (after.year - before.year);
				effectiveTargetPercent = before.sustainable + t * (after.sustainable - before.sustainable);
			} else if (before) {
				effectiveTargetPercent = before.sustainable;
			} else if (after) {
				effectiveTargetPercent = after.sustainable;
			}
		}
	}

	// For the target year, redistribute proportionally
	const t = Math.min(1, (targetYear - startYear) / (endYear - startYear));
	const targetSustainable =
		baseSustainablePercent + t * (effectiveTargetPercent - baseSustainablePercent);
	const targetMotorized = 100 - targetSustainable;

	// Scale each category proportionally within its group
	const result: ModalSplitRawData[] = [];

	for (const cat of categoryOrder) {
		const baseEntry = baseRows.find((d) => d.category === cat);
		const baseValue = baseEntry?.value || 0;

		if (sustainableCategories.includes(cat)) {
			const proportion = baseSustainable > 0 ? baseValue / baseSustainable : 0;
			result.push({ year: targetYear, category: cat, value: proportion * targetSustainable });
		} else {
			const proportion = baseMotorized > 0 ? baseValue / baseMotorized : 0;
			result.push({ year: targetYear, category: cat, value: proportion * targetMotorized });
		}
	}

	return result;
}

/** Get table columns - wide format with categories as columns, one row per year and basis */
export function getTableColumns(
	data: ModalSplitRawData[],
	translations: Translations
): TableColumn[] {
	const categories = Array.from(new Set(data.map((d) => d.category))).sort(
		(a, b) => categoryOrder.indexOf(a) - categoryOrder.indexOf(b)
	);
	const categoryMeta = getCategoryMeta(translations);

	return [
		{ key: 'year', label: t(translations, 'table.year'), align: 'left' },
		{
			key: 'type',
			label: t(translations, 'domain.transport.modalSplitBasis'),
			align: 'left',
			format: (v: string) => getTypeLabel(v, translations)
		},
		...categories.map((cat) => ({
			key: cat,
			label: categoryMeta[cat]?.label || cat,
			align: 'right' as const,
			format: (v: number) => `${v.toFixed(1)}%`
		}))
	];
}

/** Transform data to wide format for table: one row per year and basis */
export function getTableRows(data: ModalSplitRawData[]): any[] {
	return getAvailableTypes(data).flatMap((type) => {
		const typeData = filterByType(data, type);
		const years = Array.from(new Set(typeData.map((d) => d.year))).sort((a, b) => a - b);

		return years.map((year) => {
			const yearData = typeData.filter((d) => d.year === year);
			const row: any = { year, type };

			for (const cat of categoryOrder) {
				const entry = yearData.find((d) => d.category === cat);
				row[cat] = entry?.value || 0;
			}

			return row;
		});
	});
}

/** Format a share for the texts: whole percent (survey data, decimals suggest false precision) */
function formatPercent(value: number): string {
	return String(Math.round(value));
}

/** Generate placeholders */
export function getPlaceholders(
	data: ModalSplitRawData[],
	region: Region | null,
	goalConfig: ResolvedGoalConfig | null,
	matchedRegionName?: string | null,
	matchedRegionLayerLabel?: string | null,
	updateDate?: string,
	type: string = DEFAULT_TYPE,
	translations: Translations = {}
): Record<string, string | number | boolean> {
	const years = Array.from(new Set(data.map((d) => d.year))).sort((a, b) => a - b);
	const firstYear = years[0];
	const lastYear = years[years.length - 1];

	// Calculate sustainable share for first year
	const firstYearData = data.filter((d) => d.year === firstYear);
	const firstYearTotal = firstYearData.reduce((sum, d) => sum + d.value, 0);
	const firstYearSustainable = firstYearData
		.filter((d) => sustainableCategories.includes(d.category))
		.reduce((sum, d) => sum + d.value, 0);
	const firstYearEcoShareRaw = firstYearTotal ? (firstYearSustainable / firstYearTotal) * 100 : 0;

	// Calculate sustainable share for last year
	const lastYearData = data.filter((d) => d.year === lastYear);
	const lastYearTotal = lastYearData.reduce((sum, d) => sum + d.value, 0);
	const lastYearSustainable = lastYearData
		.filter((d) => sustainableCategories.includes(d.category))
		.reduce((sum, d) => sum + d.value, 0);
	const lastYearEcoShareRaw = lastYearTotal ? (lastYearSustainable / lastYearTotal) * 100 : 0;

	// Change in eco share between the whole-percent values the texts show, so the numbers add up
	const ecoShareChangeRaw = Math.round(lastYearEcoShareRaw) - Math.round(firstYearEcoShareRaw);
	const ecoShareChangeDirection = ecoShareChangeRaw >= 0 ? 'Zuwachs' : 'Rückgang';
	const ecoShareChangeAbs = Math.abs(ecoShareChangeRaw);
	const yearSpan = lastYear - firstYear;

	// Goal-related placeholders
	const hasGoal = !!goalConfig;
	const goalYear = goalConfig?.endYear || 0;
	const goalEcoShareRaw = goalConfig?.targetSustainablePercent || 0;
	const goalChangeAbs = hasGoal ? Math.abs(Math.round(goalEcoShareRaw) - Math.round(lastYearEcoShareRaw)) : 0;
	const goalYearSpan = hasGoal ? goalYear - lastYear : 0;

	// Check if we have historical data (more than one year)
	const hasHistoricalData = years.length > 1;

	// Use matched region name if fallback was used, otherwise use the region prop
	const baseName = matchedRegionName || region?.name || 'Region';
	const layerLabel = matchedRegionLayerLabel || (region as any)?.layer_label || '';
	// Build regionName with layer_label suffix for disambiguation (e.g., "Salzburg (Bundesland)")
	const displayRegionName = layerLabel && region?.layer !== 'country'
		? withLayerLabel(baseName, layerLabel)
		: baseName;

	return {
		regionName: displayRegionName,
		layerLabel,
		latestYear: lastYear,
		sustainablePercent: formatPercent(lastYearEcoShareRaw),
		motorizedPercent: formatPercent(100 - Math.round(lastYearEcoShareRaw)),
		targetYear: goalConfig?.endYear || '',
		targetPercent: goalConfig?.targetSustainablePercent ? formatPercent(goalConfig.targetSustainablePercent) : '',
		dataYearStart: firstYear || '',
		dataYearEnd: lastYear || '',

		// New placeholders for info text
		firstYear,
		lastYear,
		firstYearEcoShare: formatPercent(firstYearEcoShareRaw),
		lastYearEcoShare: formatPercent(lastYearEcoShareRaw),
		ecoShareChangeDirection,
		ecoShareChangeAbs: formatPercent(ecoShareChangeAbs),
		yearSpan,
		hasHistoricalData,
		hasGoal,
		goalYear,
		goalEcoShare: formatPercent(goalEcoShareRaw),
		goalChangeAbs: formatPercent(goalChangeAbs),
		goalYearSpan,
		lastUpdateDate: updateDate ? formatPeriodDate(updateDate) : '',
		type,
		shareBasis: getTypeLabel(type, translations),
		// for chart texts: {{#if isPassengerKm}}Personenkilometer{{/if}}{{#if not isPassengerKm}}Wege{{/if}}
		isPassengerKm: type === 'passenger_km'
	};
}

/** Build ChartData object */
export function buildChartData(
	data: ModalSplitRawData[],
	updateDate: string,
	source: string,
	region: Region | null,
	showHistoric: boolean = false,
	translations: Translations,
	goalConfig: ResolvedGoalConfig | null = null,
	matchedRegionName?: string | null,
	matchedRegionLayerLabel?: string | null
): ChartData {
	const type = resolveType(data);
	return {
		raw: data,
		table: {
			columns: getTableColumns(data, translations),
			rows: getTableRows(data),
			filename: 'modal_split'
		},
		placeholders: {
			...getPlaceholders(data, region, goalConfig, matchedRegionName, matchedRegionLayerLabel, updateDate, type, translations),
			source
		},
		meta: {
			updateDate,
			source,
			region
		},
		embedOptions: [
			{
				key: 'historic',
				label: t(translations, 'ui.embedOption.historicDevelopment'),
				choices: [
					{ value: 'false', label: t(translations, 'ui.embedOption.no') },
					{ value: 'true', label: t(translations, 'ui.embedOption.yes') }
				],
				currentValue: showHistoric ? 'true' : 'false'
			}
		]
	};
}

/** Embed parameter `historic` — show the historical development */
export const embedOptions: EmbedOptionDeclaration[] = [
	{
		key: 'historic',
		label: { de: 'Historische Entwicklung anzeigen', en: 'Show historical development' },
		choices: [
			{ value: 'false', label: { de: 'Nein', en: 'No' } },
			{ value: 'true', label: { de: 'Ja', en: 'Yes' } }
		],
		default: 'false'
	}
];


export async function fetchChartData({
	regionId,
	parentIds,
	translations,
	fetch: fetchFn
}: ChartFetchParams): Promise<ChartData | null> {
	if (!regionId) return null;

	// Fetch region metadata including layer_label for disambiguation
	const directus = getDirectusInstance(fetchFn);
	const regionsData = await directus.request(
		readItems('regions', {
			filter: { id: { _eq: regionId } },
			fields: ['id', 'name', 'layer', 'layer_label'],
			limit: 1
		})
	) as Array<{ id: string; name: string; layer: string; layer_label?: string }>;

	const regionMeta = regionsData[0];
	const region = {
		id: regionId,
		name: regionMeta?.name || '',
		layer: regionMeta?.layer || 'municipality',
		layer_label: regionMeta?.layer_label || '',
		code: '',
		center: ['0', '0']
	} as Region & { layer_label: string };

	const regionCandidates = [regionId, ...parentIds];

	const fetchResult = await fetchData(region, { regionId, regionCandidates });
	if (!fetchResult.data || fetchResult.data.length === 0) return null;

	// Goals are set as shares of trips; don't compare them with other bases
	const goal = fetchResult.type === DEFAULT_TYPE ? await fetchGoal(region) : null;
	const goalConfig = resolveGoalConfig(goal, fetchResult.data);

	return buildChartData(
		fetchResult.data,
		fetchResult.updateDate,
		fetchResult.source,
		region,
		false, // showHistoric
		translations,
		goalConfig,
		fetchResult.matchedRegionName,
		fetchResult.matchedRegionLayerLabel
	);
}

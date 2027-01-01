// $lib/components/charts/custom/renewableShareRegions/config.ts
//
// Renewable share of electricity consumption (bilanziell) per region, from
// `energy_renewable_share_regions`. Shows the page region's member regions ranked,
// plus reference rows for the region itself and its parents. Regions without a
// row of their own (states, aggregates) are computed from the rows of their
// members, weighted with the consumption. Countries are never computed: the
// table may only cover part of them.
//
// Regions without members (districts, municipalities) get peers instead: all districts of
// their state, with the district itself (or the municipality's district) flagged as `focus`,
// so the distribution view can show where it stands.

import { readItem, readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import {
	getAggregateMembers,
	getFallbackParentIds,
	memberLabel
} from '$lib/utils/regionAggregation';
import { formatNumber, formatPercent } from '$lib/utils/formatters';
import { t } from '$lib/utils/t';
import type { ChartData, ChartFetchParams, TableColumn } from '$lib/components/charts/types';
import { getLatestPopulation } from '$lib/utils/population';
import { withLayerLabel } from '$lib/utils/getRegion';

const COLLECTION = 'energy_renewable_share_regions';
interface RegionRef {
	id: string;
	name: string;
	code: string | null;
	center: [string, string] | null;
	layer: string;
	layer_label: string | null;
	parents: Array<{ id: string; layer: string }> | null;
}

interface DbRow {
	year: number;
	share: number;
	consumption_mwh: number | null;
	source: string | null;
	update: string | null;
	region: RegionRef;
}

export interface ShareRow {
	id: string;
	name: string;
	/**
	 * 'self' = the page region, 'parent' = a region it belongs to, 'member' = one of its members,
	 * 'peer' = a district of the same state (only for regions without members),
	 * 'missing' = a member the source has no row for (share NaN; only hatched on the map),
	 * 'context' = a district of the region's state(s) outside an aggregate region (map surroundings only)
	 */
	kind: 'self' | 'parent' | 'member' | 'peer' | 'missing' | 'context';
	/** the peer that stands for the page region: the district itself or a municipality's district */
	focus?: boolean;
	/** % of consumption, can be above 100 */
	share: number;
	consumption: number | null;
	/** inhabitants, sizes the dots in the distribution view */
	population: number | null;
	/** true when computed from the members (consumption-weighted) */
	computed: boolean;
	/** region code (AGS for German districts), matches the vector tiles of the map view */
	code?: string | null;
	/** [lon, lat] as strings, frames the map view */
	center?: [string, string] | null;
	/** e.g. "Landkreis", "Kreisfreie Stadt" (for the map annotation) */
	layerLabel?: string | null;
}

const REGION_FIELDS = ['id', 'name', 'code', 'center', 'layer', 'layer_label', 'parents'];

/** Σ share·consumption / Σ consumption over rows with a consumption */
function weighted(rows: DbRow[]): { share: number; consumption: number } | null {
	const parts = rows.filter((r) => r.consumption_mwh && Number.isFinite(r.share));
	const consumption = parts.reduce((s, r) => s + r.consumption_mwh!, 0);
	if (!consumption) return null;
	const renewable = parts.reduce((s, r) => s + (r.share / 100) * r.consumption_mwh!, 0);
	return { share: (renewable / consumption) * 100, consumption };
}

export async function fetchChartData({
	fetch,
	regionId,
	translations
}: ChartFetchParams): Promise<ChartData | null> {
	if (!regionId) return null;
	const directus = getDirectusInstance(fetch);

	const [region, all] = await Promise.all([
		directus.request(
			readItem('regions', regionId, { fields: [...REGION_FIELDS, 'country'] })
		) as Promise<RegionRef & { country: string | null }>,
		directus.request(
			readItems(COLLECTION, {
				fields: [
					'year',
					'share',
					'consumption_mwh',
					'source',
					'update',
					...REGION_FIELDS.map((f) => `region.${f}`)
				],
				sort: ['-year'],
				limit: -1
			})
		) as Promise<DbRow[]>
	]);
	if (!all.length) return null;

	const year = all[0].year;
	const rows = all.filter((r) => r.year === year && r.region);
	const membersOf = (id: string) => rows.filter((r) => r.region.parents?.some((p) => p.id === id));

	// Parents: the region's own (without countries), or for aggregates the states of their members
	const ownParentIds = (region.parents ?? []).filter((p) => p.layer !== 'country').map((p) => p.id);
	const parentIds = await getFallbackParentIds(region.id, ownParentIds, fetch);

	// Latest population of every region that can show up (population table)
	const latestPopulation = await getLatestPopulation(
		[region.id, ...parentIds, ...rows.map((r) => r.region.id)],
		fetch
	);
	const popOf = (id: string) => latestPopulation.get(id)?.value ?? null;

	// Districts are labelled "(LK)" / "(Stadt)"; other duplicate names get their layer label
	const nameCount = new Map<string, number>();
	for (const r of rows) nameCount.set(r.region.name, (nameCount.get(r.region.name) ?? 0) + 1);
	const label = (r: RegionRef) =>
		memberLabel(r.name, r.layer_label, (nameCount.get(r.name) ?? 0) > 1);

	function reference(r: RegionRef, kind: 'self' | 'parent'): ShareRow | null {
		const own = rows.find((row) => row.region.id === r.id);
		if (own)
			return {
				id: r.id,
				name: r.name,
				kind,
				share: own.share,
				consumption: own.consumption_mwh,
				population: popOf(r.id),
				computed: false
			};
		if (r.layer === 'country') return null;
		const agg = weighted(membersOf(r.id));
		return agg
			? { id: r.id, name: r.name, kind, ...agg, population: popOf(r.id), computed: true }
			: null;
	}

	const parents = parentIds.length
		? ((await directus.request(
				readItems('regions', {
					filter: { id: { _in: parentIds } },
					fields: REGION_FIELDS,
					limit: -1
				})
			)) as RegionRef[])
		: [];

	const references = [
		reference(region, 'self'),
		...parentIds
			.map((id) => parents.find((p) => p.id === id))
			.flatMap((p) => (p ? [reference(p, 'parent')] : []))
	].filter((r): r is ShareRow => !!r);

	const members: ShareRow[] = membersOf(region.id)
		.map((r) => ({
			id: r.region.id,
			name: label(r.region),
			kind: 'member' as const,
			share: r.share,
			consumption: r.consumption_mwh,
			population: popOf(r.region.id),
			computed: false,
			code: r.region.code,
			center: r.region.center,
			layerLabel: r.region.layer_label
		}))
		.sort((a, b) => b.share - a.share);

	// No members: compare the district (the page region or a municipality's district) with
	// the other districts of its state
	let peers: ShareRow[] = [];
	let peerGroup: string | null = null;
	if (!members.length) {
		const districtId = rows.some((r) => r.region.id === region.id)
			? region.id
			: region.parents?.find((p) => p.layer === 'district')?.id;
		const district = rows.find((r) => r.region.id === districtId);
		const stateId = district?.region.parents?.find((p) => p.layer === 'state')?.id;
		const group = stateId ? membersOf(stateId) : [];
		if (district && group.length > 1) {
			peerGroup = parents.find((p) => p.id === stateId)?.name ?? null;
			peers = group
				.map((r) => ({
					id: r.region.id,
					name: label(r.region),
					kind: 'peer' as const,
					focus: r.region.id === district.region.id,
					share: r.share,
					consumption: r.consumption_mwh,
					population: popOf(r.region.id),
					computed: false,
					code: r.region.code,
					center: r.region.center,
					layerLabel: r.region.layer_label
				}))
				.sort((a, b) => b.share - a.share);
		}
	}

	const result = [...references, ...members, ...peers];
	if (!result.length) return null;
	// The table lists every region once (the focus district is also a reference row)
	const tableRows = result.filter((r, i) => result.findIndex((o) => o.id === r.id) === i);

	// Members of an aggregate region that the source doesn't cover
	const expected = await getAggregateMembers(region, fetch);
	const covered = new Set(members.map((m) => m.id));
	const missingMembers = expected?.filter((m) => !covered.has(m.id)) ?? [];
	const missing = missingMembers.map((m) => m.name);
	// Kept out of ranking and table; the map hatches them as part of the region
	const missingRows: ShareRow[] = missingMembers.map((m) => ({
		id: m.id,
		name: m.name,
		kind: 'missing',
		share: NaN,
		consumption: null,
		population: m.population ?? null,
		computed: false,
		code: m.code ?? null,
		center: m.center ?? null
	}));

	// Surroundings for the map: the other districts of the states an aggregate region lies in
	const contextRows: ShareRow[] = members.length
		? parents
				.filter((p) => p.layer === 'state')
				.flatMap((s) => membersOf(s.id))
				.filter((r) => !covered.has(r.region.id) && r.region.layer === 'district')
				.map((r) => ({
					id: r.region.id,
					name: label(r.region),
					kind: 'context' as const,
					share: r.share,
					consumption: r.consumption_mwh,
					population: popOf(r.region.id),
					computed: false,
					code: r.region.code,
					center: r.region.center,
					layerLabel: r.region.layer_label
				}))
		: [];

	const sources = [...new Set(rows.map((r) => r.source).filter(Boolean))].join(', ');
	const self = references.find((r) => r.kind === 'self');
	// A municipality has no row of its own: like the chart, the heading speaks of its district
	const ownDistrict = self
		? undefined
		: parents.find((p) => p.layer === 'district' && references.some((r) => r.id === p.id));
	const headed = self ?? references.find((r) => r.id === ownDistrict?.id);
	const headedRegion = ownDistrict ?? region;
	// The region's federal state for the heading ("Bayern: 52,3 %"), none for states themselves.
	// parentIds lists an aggregate's states by member count, so the EMN gets Bayern, not Thüringen.
	const state = headed
		? parentIds
				.map((id) => parents.find((p) => p.id === id))
				.filter((p) => p?.layer === 'state' && p.id !== region.id)
				.map((p) => references.find((r) => r.kind === 'parent' && r.id === p!.id))
				.find(Boolean)
		: undefined;

	// Key figures of the compared districts for the info text
	const pool = members.length ? members : peers;
	const ranked = pool.filter((r) => Number.isFinite(r.share));
	const first = ranked[0];
	const last = ranked.at(-1);
	const surplus = ranked.filter((r) => r.share >= 100).length;

	const columns: TableColumn[] = [
		{ key: 'name', label: t(translations, 'table.region'), align: 'left' },
		{
			key: 'share',
			label: t(translations, 'domain.energy.renewableShareOfConsumption'),
			align: 'right',
			format: (v) => formatPercent(v, 1)
		},
		{
			key: 'consumption',
			label: t(translations, 'domain.energy.electricityConsumptionGwh'),
			align: 'right',
			format: (v) => (v == null ? '–' : formatNumber(v / 1000, 0))
		},
		{
			key: 'population',
			label: translations?.['table.population'] ?? 'Einwohner',
			align: 'right',
			format: (v) => (v == null ? '–' : formatNumber(v, 0))
		},
		{
			key: 'computed',
			label: t(translations, 'domain.energy.computed'),
			align: 'left',
			format: (v) => (v ? t(translations, 'domain.energy.computedFromMembers') : '')
		}
	];

	const notes = [
		t(translations, 'domain.energy.renewableShareBalanceNote'),
		missing.length
			? t(translations, 'status.noDataFor').replace('{regions}', missing.join(', '))
			: ''
	].filter(Boolean);

	return {
		raw: [...result, ...missingRows, ...contextRows],
		table: { columns, rows: tableRows, filename: 'renewable-share-regions' },
		placeholders: {
			year,
			share: headed ? formatPercent(headed.share, 1) : null,
			stateName: state?.name ?? '',
			stateShare: state ? formatPercent(state.share, 1) : '',
			regionName: withLayerLabel(headedRegion.name, headedRegion.layer_label),
			peerGroup,
			districtCount: ranked.length > 1 ? ranked.length : '',
			surplusCount: ranked.length > 1 ? String(surplus) : '',
			topName: ranked.length > 1 ? first.name : '',
			topShare: ranked.length > 1 ? formatPercent(first.share, 0) : '',
			bottomName: ranked.length > 1 ? last!.name : '',
			bottomShare: ranked.length > 1 ? formatPercent(last!.share, 0) : '',
			source: sources,
			missingRegions: missing.join(', ')
		},
		meta: {
			source: sources || undefined,
			updateDate: String(year),
			note: notes.join(' ')
		}
	};
}

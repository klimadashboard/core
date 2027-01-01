// $lib/components/charts/custom/greenJobAds/config.ts
// Share of job ads with a green economy reference per Kreis (`economy_green_job_ads`, IW Jobmonitor).
// Data exist for districts only; every other region is shown through its districts:
// - country, state, aggregate (Metropolregion, …): ranking of its districts (districts whose
//   `parents` contain the region; country: all of them)
// - district: ranking of the districts of its state, the district highlighted
// - municipality: as its district
// The source has no numbers of job ads, so all averages are unweighted means of the districts.
import type { ChartData, ChartFetchParams, TableColumn } from '$lib/components/charts/types';
import { readItem, readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { districtComparison } from '$lib/utils/regionAggregation';
import { formatNumber } from '$lib/utils/formatters';

type Parent = { id: string; layer: string };

export interface District {
	id: string;
	code: string;
	name: string;
	layerLabel: string | null;
	share: number;
	parents: Parent[];
	/** rank among all districts of the country (1 = highest share) */
	rank: number;
}

export interface Reference {
	id: string;
	name: string;
	layer: string;
	/** unweighted mean of its districts */
	share: number;
	count: number;
}

export interface GreenJobAdsData {
	year: number;
	source: string;
	/** the page region (municipalities: their district) */
	regionId: string;
	regionName: string;
	/** districts of the ranking, highest share first */
	members: District[];
	/** states of the country, only for the country page */
	states: Reference[];
	/** the region itself (unless a district), its parents with data and the country, largest last */
	references: Reference[];
	/** the page region itself if it is a district */
	district: District | null;
	/** all districts with data in the country */
	total: number;
	/** set when the page region has no data of its own and is shown through its district */
	shownAs: string | null;
}

const mean = (xs: District[]) => xs.reduce((s, d) => s + d.share, 0) / (xs.length || 1);

export async function loadGreenJobAds(
	fetch: typeof globalThis.fetch,
	regionId: string | null
): Promise<GreenJobAdsData | null> {
	if (!regionId) return null;
	const directus = getDirectusInstance(fetch);

	const [rows, page] = await Promise.all([
		directus.request(
			readItems('economy_green_job_ads', {
				filter: { category: { _eq: 'total' } },
				fields: ['year', 'share', 'source', { region: ['id', 'code', 'name', 'layer_label', 'parents'] }],
				limit: -1
			})
		) as Promise<any[]>,
		directus.request(
			readItem('regions', regionId, { fields: ['id', 'name', 'layer', 'country', 'parents', 'visible'] })
		) as Promise<any>
	]);
	if (!rows.length || !page) return null;

	const year = Math.max(...rows.map((r) => r.year));
	const latest = rows.filter((r) => r.year === year && r.region);
	const all: District[] = latest
		.map((r) => ({
			id: r.region.id,
			code: r.region.code,
			name: r.region.name,
			layerLabel: r.region.layer_label,
			share: r.share,
			parents: r.region.parents ?? [],
			rank: 0
		}))
		.sort((a, b) => b.share - a.share);
	all.forEach((d, i) => (d.rank = i + 1));

	const scope = await districtComparison(fetch, page, all, (ds) => ({ share: mean(ds) }));
	if (!scope) return null;
	const { region, members, references, district, shownAs } = scope;
	const states = scope.states.sort((a, b) => b.share - a.share);

	return {
		year,
		source: latest[0].source,
		regionId: region.id,
		regionName: region.name,
		members,
		states,
		references,
		district,
		total: all.length,
		shownAs
	};
}

export function buildChartData(data: GreenJobAdsData): ChartData {
	const columns: TableColumn[] = [
		{ key: 'name', label: 'Region', align: 'left' },
		{ key: 'type', label: 'Art', align: 'left' },
		{ key: 'share', label: 'Anteil Stellenanzeigen Green Economy (%)', align: 'right', format: (v: number) => formatNumber(v, 1) },
		{ key: 'rank', label: `Rang in Deutschland (von ${data.total})`, align: 'right', format: (v: number | null) => (v == null ? '' : String(v)) }
	];
	const rows = [
		...data.references.map((r) => ({
			name: r.name,
			type: `Durchschnitt von ${r.count} Kreisen (ungewichtet)`,
			share: r.share,
			rank: null
		})),
		...data.members.map((d) => ({ name: d.name, type: d.layerLabel ?? 'Kreis', share: d.share, rank: d.rank }))
	];
	const own = data.district ?? data.references[0];
	const country = data.references.at(-1)!;
	const top = data.members[0];
	const bottom = data.members.at(-1)!;
	return {
		raw: rows,
		table: { columns, rows, filename: `green-economy-stellenanzeigen-${data.year}` },
		placeholders: {
			year: data.year,
			source: data.source,
			regionName: data.regionName,
			share: formatNumber(own.share, 1),
			rank: data.district?.rank ?? '',
			total: data.total,
			countryShare: formatNumber(country.share, 1),
			count: data.members.length,
			topRegion: top.name,
			topShare: formatNumber(top.share, 1),
			bottomRegion: bottom.name,
			bottomShare: formatNumber(bottom.share, 1),
			aboveCountry: data.members.filter((d) => d.share > country.share).length,
			// one flag per text variant (the CMS templates only know {{#if key}})
			isDistrict: !!data.district,
			isCountry: !data.district && data.references.length === 1,
			isRegion: !data.district && data.references.length > 1
		},
		meta: { source: data.source, updateDate: String(data.year) }
	};
}

export async function fetchChartData({ fetch, regionId }: ChartFetchParams): Promise<ChartData | null> {
	const data = await loadGreenJobAds(fetch, regionId);
	return data ? buildChartData(data) : null;
}

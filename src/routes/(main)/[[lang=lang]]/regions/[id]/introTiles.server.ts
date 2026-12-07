/**
 * Data for the intro tiles (key figures at the top of a region page), rendered by IntroTiles.svelte.
 *
 * Which tiles a page shows, and the charts they read and link to, come from the region config
 * (column `page_layout.intro_tiles` of regions_config). The numbers come from the same sources
 * as those charts: the charts' own config.ts fetchers (emissions, solar, cars, modal split), and
 * for the weather tiles the station the region summary uses (DWD in Germany, GeoSphere Austria).
 * Every tile is optional: one whose data is missing is left out. Texts: Directus translations
 * (keys ui.region.tile.*).
 */
import getDirectusInstance from '$lib/utils/directus';
import { readItems } from '@directus/sdk';
import { formatNumber } from '$lib/utils/formatters';
import { tf } from '$lib/utils/t';
import type { ResolvedIntroTile } from '$lib/utils/getRegionConfig';
import { createCachedFetch } from '$lib/utils/chartDataService';
import {
	isNetZeroTarget,
	type EmissionsRawData
} from '$lib/components/charts/custom/emissionsRegion/config';
import {
	getTargetLabels,
	hasReduction
} from '$lib/components/charts/custom/emissionsRegion/targetLabels';
import type { ChartData, ChartFetchParams } from '$lib/components/charts/types';

type Fetch = typeof globalThis.fetch;
type ConfigModule = { fetchChartData?: (p: ChartFetchParams) => Promise<ChartData | null> };
// Chart rows and placeholders differ per chart; each tile reads the fields it knows
type Row = Record<string, any>;

type Translations = Record<string, string>;

const modules = import.meta.glob<ConfigModule>('/src/lib/components/charts/custom/*/config.ts');

const BASE = 'https://base.klimadashboard.org';
const REFERENCE = '1961–1990';

async function chartData(chart: Row, params: Omit<ChartFetchParams, 'chartConfig'>) {
	const type = chart.custom_sveltestring || chart.type;
	const loader = modules[`/src/lib/components/charts/custom/${type}/config.ts`];
	if (!loader) return null;
	try {
		const mod = await loader();
		return (await mod.fetchChartData?.({ ...params, chartConfig: chart.config ?? null })) ?? null;
	} catch (e) {
		console.warn('[introTiles]', type, (e as Error)?.message || e);
		return null;
	}
}

/** Data of the given charts by id (null where a chart has none) */
async function loadChartData(
	ids: string[],
	params: Omit<ChartFetchParams, 'chartConfig'>
): Promise<Record<string, ChartData | null>> {
	if (!ids.length) return {};
	const directus = getDirectusInstance(params.fetch);
	const charts = (await directus.request(
		readItems('charts', {
			filter: { id: { _in: ids } },
			fields: ['id', 'type', 'custom_sveltestring', 'config'],
			limit: -1
		})
	)) as Row[];
	return Object.fromEntries(
		await Promise.all(charts.map(async (c) => [c.id, await chartData(c, params)] as const))
	);
}

/** Source line of a chart: its source and the date of its data (unless the source names it) */
function sourceOf(d: ChartData, date: unknown) {
	const source = d.meta?.source || '';
	const day = date ? stand(date) : '';
	return day && !source.includes(day) ? [source, day].filter(Boolean).join(' · ') : source;
}

/** "2026-01-01T00:00:00" → "01.01.2026"; "03.12.2026, 01:00" → "03.12.2026" */
function stand(value: unknown) {
	if (!value) return '';
	const s = String(value);
	if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
		const [y, m, d] = s.slice(0, 10).split('-');
		return `${d}.${m}.${y}`;
	}
	return s.split(',')[0];
}

const pct = (v: number, decimals = 1) => `${formatNumber(v, decimals)} %`;

// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------

/** Emissions of one year: the sum of its sectors (without targets and given totals) */
const yearTotal = (raw: EmissionsRawData[], year: number) =>
	raw
		.filter((r) => r.year === year && r.source !== 'climate-target' && r.category !== 'total')
		.reduce((sum, r) => sum + r.value, 0);

/**
 * Last climate target of the emissions chart, as share of the first data year (bar height)
 * and as text: "−65 % ggü. 1990" when the target names its reference year, else
 * "klimaneutral" or the reduction vs. the first data year.
 */
function emissionsTarget(raw: EmissionsRawData[], firstYear: number, tr: Translations) {
	const targets = raw.filter((r) => r.source === 'climate-target').sort((a, b) => a.year - b.year);
	const goal = targets[targets.length - 1];
	if (!goal) return null;
	const firstTotal = yearTotal(raw, firstYear);
	const netZero = isNetZeroTarget(goal);
	const label = getTargetLabels(raw).find((l) => l.year === goal.year);
	// Residual share as the chart labels it (e.g. climate-neutral = −95 % ggü. 1990 → 5 %)
	const share =
		label && hasReduction(label) && label.baseYear === firstYear
			? 100 - label.reductionPercent
			: netZero || !firstTotal
				? 0
				: Math.max(0, Math.min(100, (goal.value / firstTotal) * 100));
	const vs = (year: number) => tf(tr, 'ui.region.tile.vsYear', { year }, 'ggü. {year}');
	const reductionText =
		label && hasReduction(label)
			? `−${label.reductionPercent} % ${vs(label.baseYear)}`
			: firstTotal && !netZero
				? `−${formatNumber(100 - share, 0)} % ${vs(firstYear)}`
				: '';
	const neutral = tf(tr, 'ui.region.tile.climateNeutral', {}, 'klimaneutral');
	const text = netZero
		? reductionText && label?.reductionPercent !== 100
			? `${neutral} (${reductionText})`
			: neutral
		: reductionText;
	return { year: goal.year, share: Math.round(share), netZero, text };
}

function emissionsTile(
	d: ChartData | null | undefined,
	chart: string,
	regionName: string,
	tr: Translations
) {
	const p = d?.placeholders as Row | undefined;
	if (!d || !p) return null;
	// From the raw values: the placeholders are formatted for text ("1.250,0")
	const raw = (d.raw || []) as EmissionsRawData[];
	const first = yearTotal(raw, +p.firstYear);
	const last = yearTotal(raw, +p.lastYear);
	if (!first || !last) return null;
	const share = (last / first) * 100;
	const reduction = 100 - share;
	const target = emissionsTarget(raw, +p.firstYear, tr);
	return {
		kind: 'emissions',
		chart,
		title: tf(tr, 'ui.region.tile.emissions.title', {}, 'Emissionsreduktion'),
		place: regionName,
		// Rising emissions get a plus
		number: `${reduction >= 0 ? '−' : '+'}${formatNumber(Math.abs(reduction), 0)} %`,
		unit: `${p.firstYear}–${p.lastYear}`,
		caption: target
			? `${tf(tr, 'ui.region.tile.target', { year: target.year }, 'Ziel {year}')}: ${target.text}`
			: '',
		bars: {
			firstYear: p.firstYear,
			lastYear: p.lastYear,
			target,
			// Bar heights: rising emissions fill the bar, without a reduction part
			share: Math.round(Math.min(share, 100)),
			reduction: Math.round(Math.max(reduction, 0))
		},
		source: `${p.source || d.meta?.source || ''} · ${p.lastUpdateDate || stand(d.meta?.updateDate)}`
	};
}

function solarTile(
	d: ChartData | null | undefined,
	chart: string,
	regionName: string,
	tr: Translations
) {
	const p = d?.placeholders as Row | undefined;
	const rows = ((d?.raw || []) as Row[]).filter((r) => r.year >= 2000);
	// Bars show what the number counts: new systems per year (no tile when there are none)
	const max = Math.max(0, ...rows.map((r) => r.added_units || 0));
	if (!p?.currentYearUnits || !max) return null;
	const at = (fraction: number) => rows[Math.round((rows.length - 1) * fraction)].year;
	return {
		kind: 'solar',
		chart,
		title: tf(tr, 'ui.region.tile.solar.title', {}, 'Solar-Ausbau'),
		place: regionName,
		number: p.currentYearUnits,
		unit: tf(tr, 'ui.region.tile.solar.unit', { year: p.currentYear }, 'neue Anlagen {year}'),
		caption: tf(tr, 'ui.region.tile.solar.caption', {}, 'Neue Anlagen pro Jahr'),
		bars: rows.map((r) => ({ year: r.year, height: max ? (r.added_units || 0) / max : 0 })),
		axis: [at(0), at(1 / 3), at(2 / 3), at(1)],
		source: sourceOf(d!, p.updateDate)
	};
}

const CAR_SERIES = [
	{ key: 'Benzin', label: 'petrol', color: '#cc7d00', strong: false },
	{ key: 'Diesel', label: 'diesel', color: '#d4549a', strong: false },
	{ key: 'Elektro', label: 'electric', color: '#12a174', strong: true }
];

function carsTile(
	types: ChartData | null | undefined,
	history: ChartData | null | undefined,
	chart: string,
	regionName: string,
	tr: Translations
) {
	const latest = types?.raw?.[0] as Row | undefined;
	const rows = (history?.raw || []) as Row[];
	if (!types || !latest || rows.length < 2) return null;
	const counts = latest.categories || {};
	const first = rows[0];
	const last = rows[rows.length - 1];
	const yearOf = (r: Row) => new Date(r.date).getFullYear();
	return {
		kind: 'cars',
		chart,
		title: tf(tr, 'ui.region.tile.cars.title', {}, 'Pkw-Entwicklung'),
		place: regionName,
		number: pct((latest.shares?.Elektro ?? 0) * 100),
		unit: tf(tr, 'ui.region.tile.cars.unit', {}, 'E-Autos'),
		caption: tf(tr, 'ui.region.tile.cars.caption', {}, 'Anteil am Pkw-Bestand'),
		lines: {
			firstYear: yearOf(first),
			lastYear: yearOf(last),
			series: CAR_SERIES.map((s) => ({
				...s,
				label: tf(tr, `ui.region.tile.cars.${s.label}`, {}, s.key),
				start: first[s.key] ?? 0,
				end: last[s.key] ?? 0,
				endLabel: pct((last[s.key] ?? 0) * 100)
			})),
			startLabel: pct((first.Elektro ?? 0) * 100)
		},
		source: sourceOf(types, types.placeholders?.lastUpdateDate || types.meta?.updateDate)
	};
}

const MODES = [
	{ key: 'on_foot', label: 'onFoot', fallback: 'Zu Fuß', color: '#046a9e', group: 'eco' },
	{ key: 'bicycle', label: 'bicycle', fallback: 'Fahrrad', color: '#0e90b5', group: 'eco' },
	{
		key: 'public_transport',
		label: 'publicTransport',
		fallback: 'ÖPNV',
		color: '#c88700',
		group: 'eco'
	},
	{
		key: 'car_passenger',
		label: 'carPassenger',
		fallback: 'Mitfahrer:in',
		color: '#7c3aed',
		group: 'car'
	},
	{ key: 'car_driver', label: 'carDriver', fallback: 'Fahrer:in', color: '#bd1757', group: 'car' }
];

function modalTile(
	d: ChartData | null | undefined,
	chart: string,
	regionName: string,
	tr: Translations
) {
	const p = d?.placeholders as Row | undefined;
	const year = p?.latestYear;
	const rows = ((d?.raw || []) as Row[]).filter((r) => r.year === year);
	if (!p || !rows.length) return null;
	const segments = MODES.map(({ fallback, ...m }) => ({
		...m,
		label: tf(tr, `ui.region.tile.modal.${m.label}`, {}, fallback),
		value: rows.find((r) => r.category === m.key)?.value ?? 0
	})).filter((m) => m.value > 0);
	const total = segments.reduce((s, m) => s + m.value, 0);
	const eco = segments.filter((m) => m.group === 'eco').reduce((s, m) => s + m.value, 0);
	const ecoShare = total ? (eco / total) * 100 : 0;
	return {
		kind: 'modal',
		chart,
		title: tf(tr, 'ui.region.tile.modal.title', {}, 'Modal Split'),
		place: regionName,
		number: pct(ecoShare),
		unit: tf(tr, 'ui.region.tile.modal.unit', {}, 'ohne Auto'),
		caption: p.isPassengerKm
			? tf(tr, 'ui.region.tile.modal.captionKm', { year }, 'Verkehrsmittel nach Kilometern, {year}')
			: tf(tr, 'ui.region.tile.modal.captionTrips', { year }, 'Verkehrsmittel nach Wegen, {year}'),
		segments: segments.map((m) => ({ ...m, share: total ? m.value / total : 0 })),
		ecoShare,
		source: [d!.meta?.source, year].filter(Boolean).join(' · ')
	};
}

/**
 * "Hitzetage" panel of the region summary: heat-day counts and the station they come from.
 * The summary is always requested in German, as its texts are parsed here.
 */
const heatPanel = (summary: Row | null): Row | undefined =>
	summary?.panels?.find((p: Row) => p.title === 'Hitzetage');

/** Heat days (≥ 30 °C) so far this year vs. the 1961–1990 average, from the region summary */
function heatTile(summary: Row | null, chart: string, source: string, tr: Translations) {
	const list: Row[] = heatPanel(summary)?.list || [];
	const avg = parseInt(list.find((i) => /Durchschnitt/.test(i.text))?.text);
	const now = list
		.find((i) => /bisher in \d{4}/.test(i.text))
		?.text.match(/(-?\d+)\s+bisher in (\d{4})/);
	if (!now || Number.isNaN(avg)) return null;
	const count = parseInt(now[1]);
	const year = now[2];
	const extra = Math.max(0, count - avg);
	return {
		kind: 'heat',
		// from a weather station: links to the start of its section, with a note on the station
		station: true,
		chart,
		title: tf(tr, 'ui.region.tile.heat.title', {}, 'Hitzetage'),
		place: stationOf(summary),
		number: String(count),
		unit: tf(tr, 'ui.region.tile.heat.unit', { year }, 'Tage ≥ 30 °C in {year}'),
		caption: tf(tr, 'ui.region.tile.heat.caption', {}, 'Ein Punkt je Hitzetag'),
		dots: { base: Math.min(avg, count), extra, avg, year, reference: REFERENCE },
		source
	};
}

/** Name of the station the region summary uses ("Möhrendorf-Kleinseebach | 20km entfernt") */
function stationOf(summary: Row | null): string {
	return (heatPanel(summary)?.source || '').split('|')[0].trim();
}

/**
 * Station networks with daily mean temperatures (tl_mittel), each as a stations and a data
 * collection with the same fields. The summary names a station of one of them.
 */
const NETWORKS = [
	{ stations: 'de_dwd_stations', data: 'de_dwd_data', source: 'DWD' },
	{ stations: 'at_geosphere_stations', data: 'at_geosphere_data', source: 'GeoSphere Austria' }
];

/** Summer (June–August) mean temperature of the last complete summer vs. 1961–1990 */
async function summerTile(station: string, chart: string, fetch: Fetch, tr: Translations) {
	if (!station) return null;
	const get = async (url: string): Promise<Row[] | null> => {
		const res = await fetch(url);
		return res.ok ? (await res.json()).data : null;
	};
	const name = encodeURIComponent(station);
	const found = await Promise.all(
		NETWORKS.map((n) =>
			get(`${BASE}/items/${n.stations}?filter[name][_eq]=${name}&fields=id&limit=1`)
		)
	);
	const index = found.findIndex((rows) => rows?.[0]?.id);
	if (index < 0) return null;
	const network = NETWORKS[index];
	const id = found[index]![0].id;
	const [years, latest] = await Promise.all([
		get(
			`${BASE}/items/${network.data}?filter[station][_eq]=${id}&filter[month(date)][_in]=6,7,8&aggregate[avg]=tl_mittel&aggregate[count]=tl_mittel&groupBy[]=year(date)&limit=-1`
		),
		get(`${BASE}/items/${network.data}?filter[station][_eq]=${id}&sort=-date&limit=1&fields=date`)
	]);
	// Complete summers only (92 days; a few missing days are fine)
	const rows = (years || [])
		.map((r) => ({
			year: +r.date_year,
			avg: r.avg?.tl_mittel == null ? null : +r.avg.tl_mittel,
			count: +r.count?.tl_mittel
		}))
		.filter((r) => r.avg != null && r.count >= 85);
	const ref = rows.filter((r) => r.year >= 1961 && r.year <= 1990);
	const last = rows[rows.length - 1];
	if (ref.length < 25 || !last) return null;
	const refAvg = ref.reduce((s, r) => s + r.avg!, 0) / ref.length;
	const anomaly = last.avg! - refAvg;
	const label = `${anomaly >= 0 ? '+' : '−'}${formatNumber(Math.abs(anomaly), 1)} °C`;
	return {
		kind: 'summer',
		// from a weather station: links to the start of its section, with a note on the station
		station: true,
		chart,
		title: tf(tr, 'ui.region.tile.summer.title', {}, 'Sommerhitze'),
		place: station,
		number: label,
		unit: tf(tr, 'ui.region.tile.summer.unit', { year: last.year }, 'Sommer {year}'),
		caption: tf(
			tr,
			'ui.region.tile.summer.caption',
			{ reference: REFERENCE },
			'Juni–August ggü. {reference}'
		),
		scale: { anomaly, max: 6, reference: REFERENCE },
		// One stripe per summer (warming stripes), coloured by its anomaly
		stripes: rows.map((r) => ({ year: r.year, anomaly: r.avg! - refAvg })),
		source: `${network.source} · ${stand(latest?.[0]?.date)}`,
		network: network.source
	};
}

export async function loadIntroTiles({
	tiles,
	regionId,
	parentIds,
	regionName,
	lang,
	translations,
	fetch
}: {
	/** Tiles to show, in this order (from the region config) */
	tiles: ResolvedIntroTile[];
	regionId: string;
	parentIds: string[];
	regionName: string;
	lang: string;
	translations: Translations;
	fetch: Fetch;
}) {
	if (!tiles.length) return [];
	// Same 4 h response cache as the charts' server-side data
	fetch = createCachedFetch(fetch);
	const tr = translations;
	const weatherKinds = ['heat', 'summer'];
	const dataCharts = tiles
		.filter((t) => !weatherKinds.includes(t.kind))
		.flatMap((t) => [t.chart, t.types_chart])
		.filter((id): id is string => !!id);
	const params = { regionId, parentIds, lang, fetch, translations: tr };
	const weather = tiles.some((t) => weatherKinds.includes(t.kind));
	const [charts, summary] = await Promise.all([
		loadChartData([...new Set(dataCharts)], params).catch(
			() => ({}) as Record<string, ChartData | null>
		),
		weather
			? fetch(`${BASE}/get-region-summary?region=${regionId}&lang=de`)
					.then((r) => (r.ok ? r.json() : null))
					.catch(() => null)
			: Promise.resolve(null)
	]);
	const summerConfig = tiles.find((t) => t.kind === 'summer');
	// The summer tile also names the station network for the heat tile's source
	const summer = weather
		? await summerTile(stationOf(summary), summerConfig?.chart || '', fetch, tr).catch(() => null)
		: null;

	return tiles
		.map((tile) => {
			switch (tile.kind) {
				case 'emissions':
					return emissionsTile(charts[tile.chart], tile.chart, regionName, tr);
				case 'solar':
					return solarTile(charts[tile.chart], tile.chart, regionName, tr);
				case 'cars':
					return carsTile(
						charts[tile.types_chart || ''],
						charts[tile.chart],
						tile.chart,
						regionName,
						tr
					);
				case 'heat':
					return heatTile(summary, tile.chart, summer?.network || 'DWD', tr);
				case 'summer':
					return summer;
				case 'modal':
					return modalTile(charts[tile.chart], tile.chart, regionName, tr);
				default:
					return null;
			}
		})
		.filter(Boolean);
}

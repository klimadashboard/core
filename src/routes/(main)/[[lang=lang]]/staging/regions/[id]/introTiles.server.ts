/**
 * Staging: data for the six intro tiles (design "Intro: 6 Kacheln"), rendered by IntroTiles.svelte.
 *
 * The numbers come from the same sources as the charts further down the page:
 * the charts' own config.ts fetchers (emissions, solar, cars, modal split), and for the
 * weather tiles the DWD station that the region summary uses.
 * Every tile is optional: one whose data is missing is left out. Each names the chart it links to.
 */
import getDirectusInstance from '$lib/utils/directus';
import { readItems } from '@directus/sdk';
import { formatNumber } from '$lib/utils/formatters';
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

const modules = import.meta.glob<ConfigModule>('/src/lib/components/charts/custom/*/config.ts');

/** Charts on the region page whose data feeds the tiles */
const TILE_CHARTS = {
	emissions: '9a9153ea-7f9a-4109-afda-4c71b6b06664',
	solar: '4c15342e-c329-4ab2-9748-205f35613a7e',
	carsTypes: '1b519edc-a120-4519-a008-0e0cec99fe91',
	carsHistory: 'e8c13d08-089f-4782-844a-06b8f19e4d54',
	modalSplit: '4895ac82-30f2-4afa-9fc5-76ef2c6eec55'
} as const;
type ChartKey = keyof typeof TILE_CHARTS;
/** Chart the weather tiles link to (it has no server-side data) */
const TEMPERATURE_CHART = '8378b7bc-10db-4373-9941-1ca014e70353';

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

async function loadChartData(
	params: Omit<ChartFetchParams, 'chartConfig'>
): Promise<Partial<Record<ChartKey, ChartData | null>>> {
	const directus = getDirectusInstance(params.fetch);
	const charts = (await directus.request(
		readItems('charts', {
			filter: { id: { _in: Object.values(TILE_CHARTS) } },
			fields: ['id', 'type', 'custom_sveltestring', 'config'],
			limit: -1
		})
	)) as Row[];
	const byId = Object.fromEntries(
		await Promise.all(charts.map(async (c) => [c.id, await chartData(c, params)] as const))
	);
	return Object.fromEntries(
		Object.entries(TILE_CHARTS).map(([key, id]) => [key, byId[id] ?? null])
	);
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
const num = (v: unknown) => parseFloat(String(v).replace(',', '.'));

// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------

/**
 * Last climate target of the emissions chart, as share of the first data year (bar height)
 * and as text: "−65 % ggü. 1990" when the target names its reference year, else
 * "klimaneutral" or the reduction vs. the first data year.
 */
function emissionsTarget(raw: EmissionsRawData[], firstYear: number) {
	const targets = raw.filter((r) => r.source === 'climate-target').sort((a, b) => a.year - b.year);
	const goal = targets[targets.length - 1];
	if (!goal) return null;
	const firstTotal = raw
		.filter((r) => r.year === firstYear && r.source !== 'climate-target' && r.category !== 'total')
		.reduce((sum, r) => sum + r.value, 0);
	const netZero = isNetZeroTarget(goal);
	const label = getTargetLabels(raw).find((l) => l.year === goal.year);
	// Residual share as the chart labels it (e.g. climate-neutral = −95 % ggü. 1990 → 5 %)
	const share =
		label && hasReduction(label) && label.baseYear === firstYear
			? 100 - label.reductionPercent
			: netZero || !firstTotal
				? 0
				: Math.max(0, Math.min(100, (goal.value / firstTotal) * 100));
	const reductionText =
		label && hasReduction(label)
			? `−${label.reductionPercent} % ggü. ${label.baseYear}`
			: firstTotal && !netZero
				? `−${formatNumber(100 - share, 0)} % ggü. ${firstYear}`
				: '';
	const text = netZero
		? reductionText && label?.reductionPercent !== 100
			? `klimaneutral (${reductionText})`
			: 'klimaneutral'
		: reductionText;
	return { year: goal.year, share: Math.round(share), netZero, text };
}

function emissionsTile(d: ChartData | null | undefined, regionName: string) {
	const p = d?.placeholders as Row | undefined;
	if (!d || !p) return null;
	const first = num(p.firstYearTotal);
	const last = num(p.lastYearTotal);
	if (!first || !last) return null;
	const share = (last / first) * 100;
	const reduction = 100 - share;
	const target = emissionsTarget((d.raw || []) as EmissionsRawData[], +p.firstYear);
	return {
		kind: 'emissions',
		chart: TILE_CHARTS.emissions,
		title: 'Emissionsreduktion',
		place: regionName,
		number: `−${formatNumber(reduction, 0)} %`,
		unit: `${p.firstYear}–${p.lastYear}`,
		caption: target ? `Ziel ${target.year}: ${target.text}` : '',
		bars: {
			firstYear: p.firstYear,
			lastYear: p.lastYear,
			target,
			share: Math.round(share),
			reduction: Math.round(reduction)
		},
		source: `${p.source || d.meta?.source || ''} · ${p.lastUpdateDate || stand(d.meta?.updateDate)}`
	};
}

function solarTile(d: ChartData | null | undefined, regionName: string) {
	const p = d?.placeholders as Row | undefined;
	const rows = ((d?.raw || []) as Row[]).filter((r) => r.year >= 2000);
	if (!p?.currentYearUnits || !rows.length) return null;
	// Bars show what the number counts: new systems per year
	const max = Math.max(...rows.map((r) => r.added_units || 0));
	const at = (fraction: number) => rows[Math.round((rows.length - 1) * fraction)].year;
	return {
		kind: 'solar',
		chart: TILE_CHARTS.solar,
		title: 'Solar-Ausbau',
		place: regionName,
		number: p.currentYearUnits,
		unit: `neue Anlagen ${p.currentYear}`,
		caption: 'Neue Anlagen pro Jahr',
		bars: rows.map((r) => ({ year: r.year, height: max ? (r.added_units || 0) / max : 0 })),
		axis: [at(0), at(1 / 3), at(2 / 3), at(1)],
		source: `Marktstammdatenregister · ${stand(p.updateDate)}`
	};
}

const CAR_SERIES = [
	{ key: 'Benzin', label: 'Benzin', color: '#cc7d00', strong: false },
	{ key: 'Diesel', label: 'Diesel', color: '#d4549a', strong: false },
	{ key: 'Elektro', label: 'Elektro', color: '#12a174', strong: true }
];

function carsTile(
	types: ChartData | null | undefined,
	history: ChartData | null | undefined,
	regionName: string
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
		chart: TILE_CHARTS.carsHistory,
		title: 'Pkw-Entwicklung',
		place: regionName,
		number: pct((latest.shares?.Elektro ?? 0) * 100),
		unit: 'E-Autos',
		caption: 'Anteil am Pkw-Bestand',
		lines: {
			firstYear: yearOf(first),
			lastYear: yearOf(last),
			series: CAR_SERIES.map((s) => ({
				...s,
				start: first[s.key] ?? 0,
				end: last[s.key] ?? 0,
				endLabel: pct((last[s.key] ?? 0) * 100)
			})),
			startLabel: pct((first.Elektro ?? 0) * 100)
		},
		source: `KBA · ${types.placeholders?.lastUpdateDate || stand(types.meta?.updateDate)}`
	};
}

const MODES = [
	{ key: 'on_foot', label: 'Zu Fuß', color: '#046a9e', group: 'eco' },
	{ key: 'bicycle', label: 'Fahrrad', color: '#0e90b5', group: 'eco' },
	{ key: 'public_transport', label: 'ÖPNV', color: '#c88700', group: 'eco' },
	{ key: 'car_passenger', label: 'Mitfahrer:in', color: '#7c3aed', group: 'car' },
	{ key: 'car_driver', label: 'Fahrer:in', color: '#bd1757', group: 'car' }
];

function modalTile(d: ChartData | null | undefined, regionName: string) {
	const p = d?.placeholders as Row | undefined;
	const year = p?.latestYear;
	const rows = ((d?.raw || []) as Row[]).filter((r) => r.year === year);
	if (!p || !rows.length) return null;
	const segments = MODES.map((m) => ({
		...m,
		value: rows.find((r) => r.category === m.key)?.value ?? 0
	})).filter((m) => m.value > 0);
	const total = segments.reduce((s, m) => s + m.value, 0);
	const eco = segments.filter((m) => m.group === 'eco').reduce((s, m) => s + m.value, 0);
	const ecoShare = total ? (eco / total) * 100 : 0;
	return {
		kind: 'modal',
		chart: TILE_CHARTS.modalSplit,
		title: 'Modal Split',
		place: regionName,
		number: pct(ecoShare),
		unit: 'ohne Auto',
		caption: `Verkehrsmittel ${p.isPassengerKm ? 'nach Kilometern' : 'nach Wegen'}, ${year}`,
		segments: segments.map((m) => ({ ...m, share: total ? m.value / total : 0 })),
		ecoShare,
		source: `Mobilität in Deutschland · ${year}`
	};
}

/** "Hitzetage" panel of the region summary: heat-day counts and the DWD station they come from */
const heatPanel = (summary: Row | null): Row | undefined =>
	summary?.panels?.find((p: Row) => p.title === 'Hitzetage');

/** Heat days (≥ 30 °C) so far this year vs. the 1961–1990 average, from the region summary */
function heatTile(summary: Row | null, source: string) {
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
		chart: TEMPERATURE_CHART,
		title: 'Hitzetage',
		place: stationOf(summary),
		number: String(count),
		unit: `Tage ≥ 30 °C in ${year}`,
		caption: 'Ein Punkt je Hitzetag',
		dots: { base: Math.min(avg, count), extra, avg, year, reference: REFERENCE },
		source
	};
}

/** Name of the DWD station the region summary uses ("Möhrendorf-Kleinseebach | 20km entfernt") */
function stationOf(summary: Row | null): string {
	return (heatPanel(summary)?.source || '').split('|')[0].trim();
}

/** Summer (June–August) mean temperature of the last complete summer vs. 1961–1990 */
async function summerTile(station: string, fetch: Fetch) {
	if (!station) return null;
	const get = async (url: string): Promise<Row[] | null> => {
		const res = await fetch(url);
		return res.ok ? (await res.json()).data : null;
	};
	const stations = await get(
		`${BASE}/items/de_dwd_stations?filter[name][_eq]=${encodeURIComponent(station)}&fields=id,name&limit=1`
	);
	const id = stations?.[0]?.id;
	if (!id) return null;
	const [years, latest] = await Promise.all([
		get(
			`${BASE}/items/de_dwd_data?filter[station][_eq]=${id}&filter[month(date)][_in]=6,7,8&aggregate[avg]=tl_mittel&aggregate[count]=tl_mittel&groupBy[]=year(date)&limit=-1`
		),
		get(`${BASE}/items/de_dwd_data?filter[station][_eq]=${id}&sort=-date&limit=1&fields=date`)
	]);
	// Complete summers only (92 days; a few missing days are fine)
	const rows = (years || [])
		.map((r) => ({ year: +r.date_year, avg: r.avg?.tl_mittel, count: +r.count?.tl_mittel }))
		.filter((r) => r.avg != null && r.count >= 85);
	const ref = rows.filter((r) => r.year >= 1961 && r.year <= 1990);
	const last = rows[rows.length - 1];
	if (ref.length < 25 || !last) return null;
	const refAvg = ref.reduce((s, r) => s + r.avg, 0) / ref.length;
	const anomaly = last.avg - refAvg;
	const label = `${anomaly >= 0 ? '+' : '−'}${formatNumber(Math.abs(anomaly), 1)} °C`;
	return {
		kind: 'summer',
		chart: TEMPERATURE_CHART,
		title: 'Sommerhitze',
		place: station,
		number: label,
		unit: `Sommer ${last.year}`,
		caption: `Juni–August ggü. ${REFERENCE}`,
		scale: { anomaly, max: 6, reference: REFERENCE },
		// One stripe per summer (warming stripes), coloured by its anomaly
		stripes: rows.map((r) => ({ year: r.year, anomaly: r.avg - refAvg })),
		source: `DWD · ${stand(latest?.[0]?.date)}`
	};
}

export async function loadIntroTiles({
	regionId,
	parentIds,
	regionName,
	lang,
	fetch
}: {
	regionId: string;
	parentIds: string[];
	regionName: string;
	lang: string;
	fetch: Fetch;
}) {
	const params = { regionId, parentIds, lang, fetch, translations: {} };
	const [charts, summary] = await Promise.all([
		loadChartData(params).catch(() => ({}) as Partial<Record<ChartKey, ChartData | null>>),
		fetch(`${BASE}/get-region-summary?region=${regionId}&lang=${lang}`)
			.then((r) => (r.ok ? r.json() : null))
			.catch(() => null)
	]);
	const summer = await summerTile(stationOf(summary), fetch).catch(() => null);

	return [
		emissionsTile(charts.emissions, regionName),
		solarTile(charts.solar, regionName),
		carsTile(charts.carsTypes, charts.carsHistory, regionName),
		heatTile(summary, summer?.source || 'DWD'),
		summer,
		modalTile(charts.modalSplit, regionName)
	].filter(Boolean);
}

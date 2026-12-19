/**
 * Data for the intro tiles (key figures at the top of a region page), rendered by IntroTiles.svelte.
 *
 * Which tiles a page shows, and the charts they read and link to, come from the region config
 * (column `page_layout.intro_tiles` of regions_config). The numbers come from the same sources
 * as those charts: the charts' own config.ts fetchers (emissions, solar, cars, modal split), and
 * for the weather tiles the daily data of the nearest station of the site's network with records
 * since 1961 (DWD on .de, GeoSphere Austria on .at), with the weather charts' WMO normals.
 * Every tile is optional: one whose data is missing is left out. Texts: Directus translations
 * (keys ui.region.tile.*). Series colours come from the charts' own configs, so a tile's picture
 * is in the colours of the chart it links to.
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
// Colours of the charts a tile links to, so its picture is in the colours of that chart
// Colours of the drive types as in the Pkw-Antriebsarten chart (light and dark mode)
import { categoryConfig as carCategories } from '$lib/components/charts/custom/carsTypes/config';
import { categoryColors as modeColours } from '$lib/components/charts/custom/modalSplit/config';
import { getColor as carrierColour } from '$lib/components/charts/custom/renewablesExplorer/config';
import type { ChartData, ChartFetchParams } from '$lib/components/charts/types';
import { CLIMATE_INDICES, SNOW_COVER_INDEX, type ClimateIndex } from '$lib/weather/analysis';
import {
	countNormal,
	monthlyStats,
	periodAvailable,
	referencePeriods,
	type MonthlyStats,
	type Period
} from '$lib/weather/climateNormals';
import { DATA_SOURCE, SNOW_COVERAGE_MIN } from '$lib/weather/config';
import { decodeSeries, stationsByDistance } from '$lib/weather/data';
import type { DailyRow, Station, StationSeries } from '$lib/weather/types';

type Fetch = typeof globalThis.fetch;
type ConfigModule = { fetchChartData?: (p: ChartFetchParams) => Promise<ChartData | null> };
// Chart rows and placeholders differ per chart; each tile reads the fields it knows
type Row = Record<string, any>;

type Translations = Record<string, string>;

const modules = import.meta.glob<ConfigModule>('/src/lib/components/charts/custom/*/config.ts');

const REFERENCE = '1961–1990';
/** How many tiles the intro grid is built for (two full rows beside the illustration) */
const TARGET_TILES = 6;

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
	return day && !source.includes(day) ? [source, day].filter(Boolean).join(' | ') : source;
}

/** Sources whose full name is longer than a tile line; the chart card gives it in full */
const SHORT_NAMES: Record<string, string> = {
	'Marktstammdatenregister der Bundesnetzagentur': 'Marktstammdatenregister'
};

/** Parts of a source the tile leaves out: the edition of a study (MiD "Kreisdaten") */
const OMIT = /^kreisdaten$/i;

/** A date on its own, or a month name left over from one */
const DATE_ONLY = /^[\d.\s/-]*$|^(jan|feb|mär|mar|apr|mai|jun|jul|aug|sep|okt|nov|dez)[a-zä]*\.?$/i;

/**
 * The source as short as the tile can show it: the names behind the figure, without the table
 * references and notes in brackets, without the date and without a name twice. The chart the
 * tile links to carries all of it in full.
 */
function shortSource(text: unknown) {
	const names = String(text || '')
		.replace(/\([^)]*\)/g, ' ')
		.split(/[|·;,]/)
		.map((part) =>
			part
				.replace(/\d{1,2}\.\d{1,2}\.\d{2,4}|\b\d{4}\b/g, '')
				.replace(/\s+/g, ' ')
				.trim()
		)
		.filter((part) => part && !DATE_ONLY.test(part) && !OMIT.test(part))
		.map((part) => SHORT_NAMES[part] || part);
	return [...new Set(names)].join(', ');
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
 * Last climate target of the emissions chart, as share of the first data year: the height of
 * the third bar, which the picture labels with that share and the year of the target.
 */
function emissionsTarget(raw: EmissionsRawData[], firstYear: number) {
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
	return { year: goal.year, share: Math.round(share), netZero };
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
	// A change needs two years ("−0 % 2019–2019" says nothing)
	if (!(+p.lastYear > +p.firstYear)) return null;
	const first = yearTotal(raw, +p.firstYear);
	const last = yearTotal(raw, +p.lastYear);
	if (!first || !last) return null;
	const share = (last / first) * 100;
	const reduction = 100 - share;
	const target = emissionsTarget(raw, +p.firstYear);
	return {
		kind: 'emissions',
		chart,
		title: tf(tr, 'ui.region.tile.emissions.title', {}, 'Emissionsreduktion'),
		// The region the figure is about: not every region has its own emissions data, and the
		// chart falls back to the next one up. Shown only where it is not the region of the page.
		place: (p.regionName as string) || regionName,
		// Rising emissions get a plus
		number: `${reduction >= 0 ? '−' : '+'}${formatNumber(Math.abs(reduction), 0)} %`,
		unit: `${p.firstYear}–${p.lastYear}`,
		bars: {
			firstYear: p.firstYear,
			lastYear: p.lastYear,
			target,
			// Bar heights: rising emissions fill the bar, without a reduction part
			share: Math.round(Math.min(share, 100)),
			reduction: Math.round(Math.max(reduction, 0))
		},
		source: `${p.source || d.meta?.source || ''} | ${p.lastUpdateDate || stand(d.meta?.updateDate)}`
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
		color: carrierColour('solar'),
		bars: rows.map((r) => ({ year: r.year, height: max ? (r.added_units || 0) / max : 0 })),
		axis: [at(0), at(1)],
		source: sourceOf(d!, p.updateDate)
	};
}

const CAR_SERIES = [
	{ key: 'Benzin', label: 'petrol', strong: false },
	{ key: 'Diesel', label: 'diesel', strong: false },
	{ key: 'Elektro', label: 'electric', strong: true }
].map((s) => ({
	...s,
	color: carCategories[s.key].color,
	colorDark: carCategories[s.key].colorDark ?? carCategories[s.key].color
}));

function carsTile(
	types: ChartData | null | undefined,
	history: ChartData | null | undefined,
	chart: string,
	regionName: string,
	tr: Translations
) {
	// Number and lines both from the stock (history chart): the types chart prefers new
	// registrations where a region has them, and its share would not match the line below
	const rows = (history?.raw || []) as Row[];
	if (!history || rows.length < 2) return null;
	const first = rows[0];
	const last = rows[rows.length - 1];
	const yearOf = (r: Row) => new Date(r.date).getFullYear();
	return {
		kind: 'cars',
		chart,
		title: tf(tr, 'ui.region.tile.cars.title', {}, 'Pkw-Entwicklung'),
		// As with the emissions: the registrations may be those of a larger region
		place:
			(history.placeholders?.regionName as string) ||
			(types?.placeholders?.regionName as string) ||
			regionName,
		number: pct((last.Elektro ?? 0) * 100),
		unit: tf(tr, 'ui.region.tile.cars.unit', {}, 'E-Autos'),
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
		source: carsSource(history)
	};
}

/**
 * Who registered the cars: the register named in the chart's source (KBA in Germany, Statistik
 * Austria in Austria). DESTATIS in the German source is not behind the shares. Where a city's
 * own statistics office is part of the source (Stuttgart), it is named: the latest values are its.
 */
function carsSource(d: ChartData): string {
	// The part before " | ": after it comes the note on data of a larger region
	const source = String(d.meta?.source || '').replace(/<[^>]+>/g, '').split(' | ')[0];
	if (/statistik austria/i.test(source)) return 'Statistik Austria';
	// Parts of a stitched series: "A, DESTATIS (GENESIS, Tabelle …), Kraftfahrt-Bundesamt (…)"
	const parts = source
		.split(/,\s*(?![^()]*\))/)
		.map((p) => p.trim())
		.filter(Boolean);
	const local = parts.find((p) => !/kraftfahrt|kba|destatis|genesis/i.test(p));
	if (local) return local.replace(/\s*\([^)]*\)\s*$/, '');
	return 'Kraftfahrt-Bundesamt';
}

const MODES = [
	{ key: 'on_foot', label: 'onFoot', fallback: 'Zu Fuß', group: 'eco' },
	{ key: 'bicycle', label: 'bicycle', fallback: 'Fahrrad', group: 'eco' },
	{
		key: 'public_transport',
		label: 'publicTransport',
		fallback: 'ÖPNV',
		group: 'eco'
	},
	{
		key: 'car_passenger',
		label: 'carPassenger',
		fallback: 'Mitfahrer:in',
		group: 'car'
	},
	{
		key: 'car_driver',
		label: 'carDriver',
		fallback: 'Fahrer:in',
		group: 'car'
	}
].map((m) => ({ ...m, color: modeColours[m.key].main }));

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
		ecoLabel: tf(tr, 'ui.region.tile.modal.ecoLabel', {}, 'ohne Auto'),
		source: [d!.meta?.source, year].filter(Boolean).join(' | ')
	};
}

/**
 * The climate indices of the tiles, in the order they are used. 'heat' is the
 * one a region config asks for by name; the others stand ready as backups (BACKUP_KINDS below).
 * Title and unit are the fallbacks of the keys ui.region.tile.<kind>.title / .unit, in German
 * and (panelEn / unitEn) for every other language, as not every key is translated in Directus.
 */
/** The singular of the first word of a day tile's unit ("1 Nacht", not "1 Nächte") */
const SINGULAR: Record<string, string> = { Tage: 'Tag', Nächte: 'Nacht', days: 'day', nights: 'night' };

function dayUnit(unit: string, count: number): string {
	if (count !== 1) return unit;
	return unit.replace(/^\S+/, (word) => SINGULAR[word] ?? word);
}

const DAY_TILES = [
	{ kind: 'heat', index: 'heatDay', panel: 'Hitzetage', unit: 'Tage ≥ 30 °C in {year}',
		panelEn: 'Heat days', unitEn: 'days ≥ 30 °C in {year}' },
	{ kind: 'tropicalNights', index: 'tropicalNight', panel: 'Tropennächte', unit: 'Nächte ≥ 20 °C in {year}',
		panelEn: 'Tropical nights', unitEn: 'nights ≥ 20 °C in {year}' },
	{ kind: 'summerDays', index: 'summerDay', panel: 'Sommertage', unit: 'Tage ≥ 25 °C in {year}',
		panelEn: 'Summer days', unitEn: 'days ≥ 25 °C in {year}' },
	{ kind: 'frostDays', index: 'frostDay', panel: 'Frosttage', unit: 'Tage unter 0 °C in {year}',
		panelEn: 'Frost days', unitEn: 'days below 0 °C in {year}' },
	{ kind: 'snowDays', index: 'snowCoverDay', panel: 'Schneetage', unit: 'Tage mit Schnee in {year}',
		panelEn: 'Snow days', unitEn: 'days with snow in {year}' },
	{ kind: 'iceDays', index: 'iceDay', panel: 'Eistage', unit: 'Tage durchgehend unter 0 °C in {year}',
		panelEn: 'Ice days', unitEn: 'days below 0 °C all day in {year}' }
];

/** Every climate index by key (snow cover days are an index of their own on .at) */
const INDICES = new Map<string, ClimateIndex>(
	[...CLIMATE_INDICES, SNOW_COVER_INDEX].map((i) => [i.key, i])
);

/** The weather station of the tiles: its daily data and the WMO statistics of its months */
interface Weather {
	station: Station;
	rows: DailyRow[];
	stats: MonthlyStats;
}

/** Region centers come as [lng, lat] strings (as in $lib/weather/station) */
function parseCenter(center: unknown): { lat: number; lng: number } | null {
	if (!Array.isArray(center) || center.length !== 2) return null;
	const [lng, lat] = center.map(Number);
	return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/**
 * The nearest station of the site's network (the network the weather charts use) that has
 * measured since 1961, so the tiles can compare with the 1961–1990 normal; else the nearest one.
 * Only stations still reporting: a tile about "this year" needs this year's data.
 */
async function loadWeather(center: unknown, fetch: Fetch): Promise<Weather | null> {
	const point = parseCenter(center);
	if (!point) return null;
	const res = await fetch('/api/weather/stations');
	if (!res.ok) return null;
	const stations = (await res.json()) as Station[];
	const nearby = stationsByDistance(stations, point.lat, point.lng).slice(0, 8);
	const since1961 = nearby.filter(({ station }) => station.start && station.start <= '1961-01-01');
	const tried = new Set<string>();
	for (const { station } of [...since1961, ...nearby]) {
		if (tried.has(station.id)) continue;
		tried.add(station.id);
		const series = await fetch(`/api/weather/stations/${encodeURIComponent(station.id)}`);
		if (!series.ok) continue;
		const rows = decodeSeries((await series.json()) as StationSeries);
		const last = rows[rows.length - 1];
		if (!last || last.year < new Date().getFullYear() - 1) continue;
		return { station, rows, stats: monthlyStats(rows) };
	}
	return null;
}

/** 1961–1990 where the station meets the WMO criteria for it, else its oldest valid period */
function referencePeriod(weather: Weather, field: ClimateIndex['field']): Period | null {
	if (periodAvailable(weather.stats, field, [1961, 1990])) return [1961, 1990];
	return referencePeriods(weather.stats, [field])[0] ?? null;
}

/**
 * One climate index of the station: how often it has been met this year so far, against the
 * normal of the reference period up to the same day (WMO, as in the weather charts). The dots
 * show both: what the two have in common, then what sets them apart.
 */
function daysTile(
	weather: Weather | null,
	spec: (typeof DAY_TILES)[number],
	chart: string,
	tr: Translations,
	lang: string
) {
	const index = INDICES.get(spec.index);
	if (!weather || !index) return null;
	// Snow only where the station measures it on most days
	if (index.field === 'snow' && weather.station.snowCoverage < SNOW_COVERAGE_MIN) return null;
	const last = weather.rows[weather.rows.length - 1];
	const thisYear = weather.rows.filter((r) => r.year === last.year && r[index.field] != null);
	if (!thisYear.length) return null;
	const period = referencePeriod(weather, index.field);
	if (!period) return null;
	// Up to the last day measured, so a year still running is compared with the same months
	const normal = countNormal(weather.stats, index, period, last.md === '12-31' ? null : last.md);
	if (normal == null) return null;
	const count = thisYear.filter((r) => index.test(r)).length;
	const avg = Math.round(normal);
	const year = String(last.year);
	const total = Math.max(count, avg);
	// Nothing to tell where the index is never met, this year or back then
	if (!total) return null;
	return {
		kind: spec.kind,
		// from a weather station: links to the start of its section, with a note on the station
		station: true,
		chart,
		title: tf(tr, `ui.region.tile.${spec.kind}.title`, {}, lang === 'de' ? spec.panel : spec.panelEn),
		place: weather.station.name,
		number: String(count),
		unit: dayUnit(tf(tr, `ui.region.tile.${spec.kind}.unit`, { year }, lang === 'de' ? spec.unit : spec.unitEn), count),
		dots: {
			common: Math.min(count, avg),
			change: Math.abs(count - avg),
			// Fewer days than back then: the common dots are this year's, the rest have gone
			fewer: count < avg,
			avg,
			year,
			reference: `${period[0]}–${period[1]}`,
			// At most five rows, so a high count does not make the tile taller
			cols: Math.max(11, Math.ceil(total / 5))
		},
		source: `${DATA_SOURCE.name} | ${stand(last.date)}`
	};
}

/** Summer (June–August) mean temperature of the last complete summer vs. 1961–1990 */
function summerTile(weather: Weather | null, chart: string, tr: Translations) {
	if (!weather) return null;
	const byYear = new Map<number, { sum: number; count: number }>();
	for (const r of weather.rows) {
		if (r.month < 6 || r.month > 8 || r.tmean == null) continue;
		const y = byYear.get(r.year) ?? { sum: 0, count: 0 };
		y.sum += r.tmean;
		y.count++;
		byYear.set(r.year, y);
	}
	// Complete summers only (92 days; a few missing days are fine)
	const rows = [...byYear]
		.filter(([, y]) => y.count >= 85)
		.map(([year, y]) => ({ year, avg: y.sum / y.count }))
		.sort((a, b) => a.year - b.year);
	const ref = rows.filter((r) => r.year >= 1961 && r.year <= 1990);
	const last = rows[rows.length - 1];
	if (ref.length < 25 || !last) return null;
	const refAvg = ref.reduce((s, r) => s + r.avg, 0) / ref.length;
	const anomaly = last.avg - refAvg;
	const label = `${anomaly >= 0 ? '+' : '−'}${formatNumber(Math.abs(anomaly), 1)} °C`;
	return {
		kind: 'summer',
		// from a weather station: links to the start of its section, with a note on the station
		station: true,
		chart,
		title: tf(tr, 'ui.region.tile.summer.title', {}, 'Sommerhitze'),
		place: weather.station.name,
		number: label,
		unit: tf(tr, 'ui.region.tile.summer.unit', { year: last.year }, 'Sommer {year}'),
		caption: tf(
			tr,
			'ui.region.tile.summer.caption',
			{ reference: REFERENCE },
			'Juni–August ggü. {reference}'
		),
		scale: { anomaly, max: 3, reference: REFERENCE },
		// One stripe per summer (warming stripes), coloured by its anomaly
		stripes: rows.map((r) => ({ year: r.year, anomaly: r.avg - refAvg })),
		source: `${DATA_SOURCE.name} | ${stand(weather.rows[weather.rows.length - 1].date)}`
	};
}

// ---------------------------------------------------------------------------
// Result cache: the tiles of a region only change with new data, so the chart fetches and the
// weather statistics behind them run once per region and language and hour, not per request.
// Stale results are served while they are rebuilt in the background (as the chart snapshots).
// ---------------------------------------------------------------------------
type IntroTileParams = Parameters<typeof buildIntroTiles>[0];
type TileList = Awaited<ReturnType<typeof buildIntroTiles>>;
const TILE_TTL = 60 * 60 * 1000;
const TILE_STALE = 24 * 60 * 60 * 1000;
const TILE_CACHE_MAX = 3000;
const tileCache = new Map<string, { tiles: TileList; expires: number; staleUntil: number }>();
const tileInflight = new Map<string, Promise<TileList>>();

function rebuild(key: string, params: IntroTileParams): Promise<TileList> {
	let pending = tileInflight.get(key);
	if (!pending) {
		pending = buildIntroTiles(params)
			.then((tiles) => {
				tileCache.delete(key);
				tileCache.set(key, {
					tiles,
					expires: Date.now() + TILE_TTL,
					staleUntil: Date.now() + TILE_STALE
				});
				if (tileCache.size > TILE_CACHE_MAX) tileCache.delete(tileCache.keys().next().value!);
				return tiles;
			})
			.finally(() => tileInflight.delete(key));
		tileInflight.set(key, pending);
	}
	return pending;
}

export async function loadIntroTiles(params: IntroTileParams): Promise<TileList> {
	if (!params.tiles.length) return [];
	// The tile config is part of the key, so a changed region config shows at once
	const key = `${params.regionId}-${params.lang}-${JSON.stringify(params.tiles)}`;
	const cached = tileCache.get(key);
	const now = Date.now();
	if (cached && now < cached.expires) return cached.tiles;
	if (cached && now < cached.staleUntil) {
		rebuild(key, params).catch((e) => console.warn('[introTiles]', (e as Error)?.message || e));
		return cached.tiles;
	}
	return rebuild(key, params);
}

async function buildIntroTiles({
	tiles,
	regionId,
	parentIds,
	regionName,
	center,
	lang,
	translations,
	fetch
}: {
	/** Tiles to show, in this order (from the region config) */
	tiles: ResolvedIntroTile[];
	regionId: string;
	parentIds: string[];
	regionName: string;
	/** Region center ([lng, lat]): the weather tiles use the station nearest to it */
	center?: unknown;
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
	// The station is loaded even where no weather tile is configured: its climate indices are
	// the backups below when a configured tile has no data
	const [charts, weather] = await Promise.all([
		loadChartData([...new Set(dataCharts)], params).catch(
			() => ({}) as Record<string, ChartData | null>
		),
		loadWeather(center, fetch).catch((e) => {
			console.warn('[introTiles] weather', (e as Error)?.message || e);
			return null;
		})
	]);
	const summerConfig = tiles.find((t) => t.kind === 'summer');
	const summer = summerConfig ? summerTile(weather, summerConfig.chart || '', tr) : null;

	const list = tiles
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
					return daysTile(weather, DAY_TILES[0], tile.chart, tr, lang);
				case 'summer':
					return summer;
				case 'modal':
					return modalTile(charts[tile.chart], tile.chart, regionName, tr);
				default:
					return null;
			}
		})
		.filter(Boolean) as Row[];

	// Backups: the grid wants TARGET_TILES tiles. Where a configured one has no data for this
	// region, more climate indices of the same station fill in — in the order of DAY_TILES, and
	// only ones the config does not already show.
	const shown = new Set(list.map((t) => t.kind));
	const weatherChart = tiles.find((t) => weatherKinds.includes(t.kind))?.chart || '';
	for (const spec of DAY_TILES) {
		if (list.length >= TARGET_TILES) break;
		if (shown.has(spec.kind)) continue;
		const tile = daysTile(weather, spec, weatherChart, tr, lang);
		if (tile) list.push(tile as Row);
	}

	// Modal split last, behind the backups too: where the last row is not full, its last tile
	// spans the rest of the row, and the bar of the modal split is the one that gains from that
	const modal = list.findIndex((t) => t.kind === 'modal');
	if (modal >= 0) list.push(...list.splice(modal, 1));

	return list.map((tile) => ({ ...tile, source: shortSource(tile.source) }));
}

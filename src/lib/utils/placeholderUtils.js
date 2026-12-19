// Placeholder utilities
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import getDirectusInstance from './directus';
import { readItems } from '@directus/sdk';
import { PUBLIC_VERSION } from '$env/static/public';
import formatNumber from '$lib/stores/formatNumber';

dayjs.extend(relativeTime);

// ---------------------------------------------------------------------------
// TTL cache — each data source is fetched at most once per TTL period.
// Concurrent calls share one in-flight promise (deduplication).
// ---------------------------------------------------------------------------
const dataCache = new Map();
const DATA_TTL = 5 * 60 * 1000; // 5 minutes — default, for sources that can change intraday
const HOUR_TTL = 60 * 60 * 1000; // 1 hour — for sources that only update once a day upstream

function cachedFetch(key, fetcher, ttl = DATA_TTL) {
	const entry = dataCache.get(key);
	if (entry && Date.now() < entry.expires) return entry.promise;
	const promise = fetcher().catch((err) => {
		dataCache.delete(key); // Don't cache errors
		throw err;
	});
	dataCache.set(key, { promise, expires: Date.now() + ttl });
	return promise;
}

// ---------------------------------------------------------------------------
// Raw data fetchers (called at most once per TTL period)
// ---------------------------------------------------------------------------

const _fetchSiteData = async () => {
	const directus = getDirectusInstance(fetch);

	const data = await directus
		.request(
			readItems('sites', {
				filter: { id: { _eq: PUBLIC_VERSION } },
				fields: ['translations.title', 'translations.region']
			})
		)
		.catch(() => []);

	return {
		title: data[0].translations[0].title,
		region: data[0].translations[0].region
	};
};

const _fetchRenewableData = async function () {
	const directus = getDirectusInstance(fetch);

	try {
		const country = PUBLIC_VERSION.toUpperCase();

		const renewableData = await directus
			.request(
				readItems('energy_renewable_share', {
					filter: { country: { _eq: country } },
					sort: ['-period'],
					limit: 1000
				})
			)
			.catch(() => []);

		const now = dayjs();

		const data15min = renewableData
			.filter((item) => item.category === '15min' && dayjs(item.period).isBefore(now))
			.sort((a, b) => dayjs(b.period).isBefore(dayjs(a.period)))[0] || {
			value: 'N/A',
			period: now
		};

		const dataDaily = renewableData.find((item) => item.category === 'day') || {
			value: 'N/A',
			period: now
		};
		const dataMonthly = renewableData.find((item) => item.category === 'month') || {
			value: 'N/A',
			period: now
		};
		const dataYearly = renewableData.find((item) => item.category === 'year') || {
			value: 'N/A',
			period: now
		};
		const goalData = renewableData.find((item) => item.category === 'goal') || {
			value: 'N/A',
			period: 'N/A'
		};

		return {
			renewablePercentageNow: Math.round(data15min.value),
			renewablePercentageNowDate: dayjs(data15min.period).fromNow(),
			renewableShareLast30Days: Math.round(dataMonthly.value),
			renewableShareLast365Days: Math.round(dataYearly.value),
			renewableShareGoalYear: dayjs(goalData.period).format('YYYY'),
			renewableShareGoalValue: Math.round(goalData.value)
		};
	} catch (error) {
		console.error('Error fetching renewable data:', error);
		return {
			renewablePercentageNow: 'N/A',
			renewablePercentageNowDate: 'N/A',
			renewableShareLast30Days: 'N/A',
			renewableShareLast365Days: 'N/A',
			renewableShareGoalYear: 'N/A',
			renewableShareGoalValue: 'N/A'
		};
	}
};

const _fetchCO2PriceData = async () => {
	const directus = getDirectusInstance(fetch);

	try {
		const data = await directus
			.request(readItems('carbon_prices', { sort: ['-date'], limit: -1 }))
			.catch(() => []);

		const co2PriceNowEUEntry = data.find((d) => d.region === 'EU' && d.type === 'ETS');
		const co2PriceNowNationalEntry = data.find(
			(d) => d.region === PUBLIC_VERSION && d.type === 'CO2-Preis'
		);

		return {
			co2PriceNowEU: co2PriceNowEUEntry?.value || 'N/A',
			co2PriceNowEUDate: co2PriceNowEUEntry
				? dayjs(co2PriceNowEUEntry.date).format('D.M.YYYY')
				: 'N/A',
			co2PriceNowNational: co2PriceNowNationalEntry?.value || 'N/A'
		};
	} catch (error) {
		console.error('Error fetching CO2 price data:', error);
		return {
			co2PriceNowEU: 'N/A',
			co2PriceNowEUDate: 'N/A',
			co2PriceNowNational: 'N/A'
		};
	}
};

const _fetchGasUsageData = async () => {
	const directus = getDirectusInstance(fetch);

	try {
		const data = await directus.request(
			readItems('energy', {
				filter: {
					_and: [{ category: { _eq: 'gas|usage' } }, { region: { _eq: PUBLIC_VERSION } }]
				},
				sort: ['-period'],
				limit: 1000
			})
		);

		const latestEntry = data[0] || { value: 'N/A', period: 'N/A' };
		const lastYearTarget = dayjs(latestEntry.period).subtract(1, 'year');

		// Find the closest entry to the "last year" target date
		const lastYearEntry = data.reduce((closest, item) => {
			const itemDate = dayjs(item.period);
			const diff = Math.abs(itemDate.diff(lastYearTarget, 'day'));

			if (!closest || diff < closest.diff) {
				return { ...item, diff };
			}
			return closest;
		}, null) || {
			value: 'N/A',
			period: lastYearTarget.format('YYYY-MM-DD')
		};

		return {
			gasUsageCurrent: latestEntry.value,
			gasUsageCurrentDate: dayjs(latestEntry.period).format('D.M.YYYY'),
			gasUsageLastYear: formatNumber(lastYearEntry.value),
			gasUsageLastYearDate: dayjs(lastYearEntry.period).format('D.M.YYYY')
		};
	} catch (error) {
		console.error('Error fetching gas usage data:', error);
		return {
			gasUsageCurrent: 'N/A',
			gasUsageCurrentDate: 'N/A',
			gasUsageLastYear: 'N/A',
			gasUsageLastYearDate: 'N/A'
		};
	}
};

const _fetchGasStorageData = async () => {
	const directus = getDirectusInstance(fetch);
	const empty = {
		gasStorageFull: 'N/A',
		gasStorageTWh: 'N/A',
		gasStorageDate: 'N/A',
		gasStorageLastYearFull: 'N/A',
		gasStorageLastYearDate: 'N/A'
	};

	try {
		// AGSI+ country aggregates, synced daily by klimadashboard-flow/automated/gas-storage-agsi.py
		const data = await directus.request(
			readItems('gas_storage', {
				filter: {
					_and: [
						{ country: { _eq: PUBLIC_VERSION.toUpperCase() } },
						{ date: { _gte: dayjs().subtract(400, 'day').format('YYYY-MM-DD') } }
					]
				},
				fields: ['date', 'full', 'gas_in_storage'],
				sort: ['-date'],
				limit: -1
			})
		);
		const latest = data.find((d) => typeof d.full === 'number');
		if (!latest) return empty;

		const target = dayjs(latest.date).subtract(1, 'year');
		const lastYear = data.reduce((closest, d) => {
			const diff = Math.abs(dayjs(d.date).diff(target, 'day'));
			return typeof d.full === 'number' && (!closest || diff < closest.diff)
				? { ...d, diff }
				: closest;
		}, null);

		return {
			gasStorageFull: formatNumber(latest.full, undefined, 1),
			gasStorageTWh: formatNumber(latest.gas_in_storage, undefined, 1),
			gasStorageDate: dayjs(latest.date).format('D.M.YYYY'),
			gasStorageLastYearFull: lastYear ? formatNumber(lastYear.full, undefined, 1) : 'N/A',
			gasStorageLastYearDate: lastYear ? dayjs(lastYear.date).format('D.M.YYYY') : 'N/A'
		};
	} catch (error) {
		console.error('Error fetching gas storage data:', error);
		return empty;
	}
};

const _fetchCO2ConcentrationData = async () => {
	const directus = getDirectusInstance(fetch);

	try {
		const data = await directus
			.request(readItems('global_co2_concentration', { sort: ['-year'], limit: 1 }))
			.catch(() => []);

		return {
			co2ConcentrationCurrent: data[0]?.mean != null ? formatNumber(Math.round(data[0].mean)) : 'N/A'
		};
	} catch (error) {
		console.error('Error fetching CO2 concentration data:', error);
		return { co2ConcentrationCurrent: 'N/A' };
	}
};

const _fetchBalkonStats = async () => {
	try {
		const res = await fetch('https://base.klimadashboard.org/get-balkonkraftwerke');
		const json = await res.json();

		const data = json.result;
		const cacheCreated = json.cache_created;

		if (!Array.isArray(data)) throw new Error('Invalid response format');

		const currentYear = dayjs().year();
		const lastYear = currentYear - 1;

		const thisYearStats = data.find((d) => Number(d.year) === currentYear);
		const lastYearStats = data.find((d) => Number(d.year) === lastYear);
		const totalStats = data[data.length - 1];

		const addedThisYear = thisYearStats?.added_units || 0;
		const daysPassedThisYear = dayjs().diff(dayjs(`${currentYear}-01-01`), 'day');
		const unitsPerDay = addedThisYear > 0 ? addedThisYear / daysPassedThisYear : 0;

		return {
			balkonkraftUnitsThisYear: formatNumber(thisYearStats?.added_units || 0),
			balkonkraftUnitsLastYear: formatNumber(lastYearStats?.added_units || 0),
			balkonkraftUnitsTotal: formatNumber(totalStats?.cumulative_units || 0),
			balkonkraftPowerTotal: formatNumber(Math.round((totalStats?.cumulative_kw || 0) * 10) / 10),
			balkonkraftUnitsPerDayThisYear: Math.round(unitsPerDay),
			balkonkraftDate: cacheCreated
				? dayjs(cacheCreated).format('D.M.YYYY')
				: dayjs().format('D.M.YYYY')
		};
	} catch (error) {
		console.error('Error fetching Balkonkraftwerke stats:', error);
		return {
			balkonkraftUnitsThisYear: 'N/A',
			balkonkraftUnitsLastYear: 'N/A',
			balkonkraftUnitsTotal: 'N/A',
			balkonkraftPowerTotal: 'N/A',
			balkonkraftDate: 'N/A',
			balkonkraftUnitsPerDayThisYear: 'N/A'
		};
	}
};

const _fetchSolarUnitsStats = async () => {
	try {
		const res = await fetch(
			'https://base.klimadashboard.org/get-renewables-growth?group=year&table=energy_solar_units'
		);
		const json = await res.json();

		const byYear = json.by_year;
		if (!Array.isArray(byYear) || !byYear.length) throw new Error('Invalid response format');

		const currentYear = dayjs().year();
		const lastYear = currentYear - 1;

		const thisYearStats = byYear.find((d) => Number(d.year) === currentYear);
		const lastYearStats = byYear.find((d) => Number(d.year) === lastYear);
		const latestStats = byYear[byYear.length - 1];

		const addedThisYear = thisYearStats?.added_units || 0;
		const hoursPassedThisYear = dayjs().diff(dayjs(`${currentYear}-01-01`), 'hour') || 1;
		const unitsPerHourThisYear = addedThisYear / hoursPassedThisYear;

		const netLastYear = lastYearStats?.net_units || 0;
		const hoursInLastYear = dayjs(`${currentYear}-01-01`).diff(dayjs(`${lastYear}-01-01`), 'hour');
		const unitsPerHourLastYear = hoursInLastYear ? netLastYear / hoursInLastYear : 0;

		const toMillions = (value) =>
			(value / 1_000_000).toLocaleString('de-AT', {
				minimumFractionDigits: 2,
				maximumFractionDigits: 2
			});

		return {
			solarUnitsThisYear: formatNumber(addedThisYear, undefined, 0),
			solarUnitsPerHourThisYear: formatNumber(Math.round(unitsPerHourThisYear), undefined, 0),
			solarUnitsInOperationMillions: toMillions(latestStats?.cumulative_units || 0),
			solarLastYear: String(lastYear),
			solarUnitsLastYearMillions: toMillions(netLastYear),
			solarUnitsPerHourLastYear: formatNumber(Math.round(unitsPerHourLastYear), undefined, 0),
			solarUnitsDate: dayjs(json.update_date).format('D.M.YYYY')
		};
	} catch (error) {
		console.error('Error fetching solar units stats:', error);
		return {
			solarUnitsThisYear: 'N/A',
			solarUnitsPerHourThisYear: 'N/A',
			solarUnitsInOperationMillions: 'N/A',
			solarLastYear: 'N/A',
			solarUnitsLastYearMillions: 'N/A',
			solarUnitsPerHourLastYear: 'N/A',
			solarUnitsDate: 'N/A'
		};
	}
};

// ---------------------------------------------------------------------------
// Cached accessors — deduplicates calls and caches for 5 minutes
// ---------------------------------------------------------------------------
const getSiteData = () => cachedFetch('site', _fetchSiteData);
const getRenewableData = () => cachedFetch('renewable', _fetchRenewableData);
const getCO2PriceData = () => cachedFetch('co2price', _fetchCO2PriceData, HOUR_TTL);
const getGasUsageData = () => cachedFetch('gasusage', _fetchGasUsageData, HOUR_TTL);
const getGasStorageData = () => cachedFetch('gasstorage', _fetchGasStorageData, HOUR_TTL);
const getCO2ConcentrationData = () => cachedFetch('co2concentration', _fetchCO2ConcentrationData);
const getBalkonStats = () => cachedFetch('balkon', _fetchBalkonStats, HOUR_TTL);
const getSolarUnitsStats = () => cachedFetch('solarUnits', _fetchSolarUnitsStats, HOUR_TTL);

const placeholderHandlers = {
	renewablePercentageNow: async () => (await getRenewableData()).renewablePercentageNow,
	renewablePercentageNowDate: async () => (await getRenewableData()).renewablePercentageNowDate,
	renewablePercentage30days: async () => (await getRenewableData()).renewableShareLast30Days,
	renewablePercentageLastYear: async () => (await getRenewableData()).renewableShareLast365Days,
	renewablePercentageGoalValue: async () => (await getRenewableData()).renewableShareGoalValue,
	renewablePercentageGoalYear: async () => (await getRenewableData()).renewableShareGoalYear,
	co2PriceNowEU: async () => (await getCO2PriceData()).co2PriceNowEU,
	co2PriceNowEUDate: async () => (await getCO2PriceData()).co2PriceNowEUDate,
	co2PriceNowNational: async () => (await getCO2PriceData()).co2PriceNowNational,
	gasUsageCurrent: async () => (await getGasUsageData()).gasUsageCurrent,
	gasUsageCurrentDate: async () => (await getGasUsageData()).gasUsageCurrentDate,
	gasUsageLastYear: async () => (await getGasUsageData()).gasUsageLastYear,
	gasUsageLastYearDate: async () => (await getGasUsageData()).gasUsageLastYearDate,
	gasStorageFull: async () => (await getGasStorageData()).gasStorageFull,
	gasStorageTWh: async () => (await getGasStorageData()).gasStorageTWh,
	gasStorageDate: async () => (await getGasStorageData()).gasStorageDate,
	gasStorageLastYearFull: async () => (await getGasStorageData()).gasStorageLastYearFull,
	gasStorageLastYearDate: async () => (await getGasStorageData()).gasStorageLastYearDate,
	co2ConcentrationCurrent: async () => (await getCO2ConcentrationData()).co2ConcentrationCurrent,
	currentCountry: async () => (await getSiteData()).region,
	balkonkraftUnitsThisYear: async () => (await getBalkonStats()).balkonkraftUnitsThisYear,
	balkonkraftUnitsLastYear: async () => (await getBalkonStats()).balkonkraftUnitsLastYear,
	balkonkraftUnitsTotal: async () => (await getBalkonStats()).balkonkraftUnitsTotal,
	balkonkraftPowerTotal: async () => (await getBalkonStats()).balkonkraftPowerTotal,
	balkonkraftDate: async () => (await getBalkonStats()).balkonkraftDate,
	balkonkraftUnitsPerDayThisYear: async () =>
		(await getBalkonStats()).balkonkraftUnitsPerDayThisYear,
	solarUnitsThisYear: async () => (await getSolarUnitsStats()).solarUnitsThisYear,
	solarUnitsPerHourThisYear: async () => (await getSolarUnitsStats()).solarUnitsPerHourThisYear,
	solarUnitsInOperationMillions: async () =>
		(await getSolarUnitsStats()).solarUnitsInOperationMillions,
	solarLastYear: async () => (await getSolarUnitsStats()).solarLastYear,
	solarUnitsLastYearMillions: async () => (await getSolarUnitsStats()).solarUnitsLastYearMillions,
	solarUnitsPerHourLastYear: async () => (await getSolarUnitsStats()).solarUnitsPerHourLastYear,
	solarUnitsDate: async () => (await getSolarUnitsStats()).solarUnitsDate
};

const parseTemplate = async (template) => {
	if (!template || typeof template !== 'string') return template;

	const placeholders = Array.from(template.matchAll(/{{(.*?)}}/g), ([, key]) => key.trim());
	const resolvedValues = await Promise.all(
		placeholders.map(async (key) => {
			if (key.startsWith('glossary:')) {
				const term = key.split(':')[1];
				return '<button data-key="' + term + '" aria-label="Info" class="glossary-label"></button>';
			}
			const handler = placeholderHandlers[key];
			return handler ? await handler() : `{{${key}}}`;
		})
	);

	return template.replace(/{{(.*?)}}/g, () => resolvedValues.shift());
};

const resolvePlaceholders = async (data) => {
	if (typeof data === 'string') {
		return await parseTemplate(data);
	}

	if (Array.isArray(data)) {
		return await Promise.all(data.map(resolvePlaceholders));
	}

	if (typeof data === 'object' && data !== null) {
		const entries = await Promise.all(
			Object.entries(data).map(async ([key, value]) => [key, await resolvePlaceholders(value)])
		);
		return Object.fromEntries(entries);
	}

	return data;
};

export { parseTemplate, resolvePlaceholders, placeholderHandlers };

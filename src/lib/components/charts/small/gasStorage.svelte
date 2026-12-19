<script>
	// Mini chart for the gas storage home page tile: fill level (%) over the year,
	// latest year (solid) vs. previous year (faded), from AGSI+ via Directus `gas_storage`.
	import getDirectusInstance from '$lib/utils/directus';
	import { readItems } from '@directus/sdk';
	import { PUBLIC_VERSION } from '$env/static/public';
	import dayjs from 'dayjs';
	import dayOfYear from 'dayjs/plugin/dayOfYear';
	import { line } from 'd3-shape';
	import { scaleLinear } from 'd3-scale';

	dayjs.extend(dayOfYear);

	const getGasStorageData = async () => {
		const directus = getDirectusInstance(fetch);
		const rawData = await directus.request(
			readItems('gas_storage', {
				filter: {
					_and: [
						{ country: { _eq: PUBLIC_VERSION.toUpperCase() } },
						{ date: { _gte: `${dayjs().year() - 1}-01-01` } }
					]
				},
				fields: ['date', 'full'],
				limit: -1,
				sort: ['date']
			})
		);

		const points = rawData
			.filter((d) => typeof d.full === 'number')
			.map((d) => ({ period: dayjs(d.date), x: dayjs(d.date).dayOfYear(), y: d.full }));

		// Latest year with data, so the chart stays right in early January
		const latestYear = points.length ? points[points.length - 1].period.year() : dayjs().year();
		return {
			data: points.filter((d) => d.period.year() == latestYear),
			dataComparison: points.filter((d) => d.period.year() == latestYear - 1),
			labels: [String(latestYear), String(latestYear - 1)]
		};
	};

	const promise = getGasStorageData();

	let chartWidth;
	let chartHeight;
	const margin = { top: 0, right: 0, bottom: 10, left: 28 };

	$: innerWidth = (chartWidth || 0) - margin.left - margin.right;
	$: innerHeight = (chartHeight || 0) - margin.top - margin.bottom;
	$: xScale = scaleLinear().domain([1, 366]).range([0, innerWidth]);
	$: yScale = scaleLinear().domain([0, 100]).range([innerHeight, 0]);
	$: generateLine = (data) =>
		line()
			.x((d) => xScale(d.x))
			.y((d) => yScale(d.y))(data);
</script>

{#await promise then d}
	{#if d.data.length}
		{@const last = d.data[d.data.length - 1]}
		{@const lastComparison = d.dataComparison.find((p) => p.x >= last.x) ?? d.dataComparison.at(-1)}
		<div
			class="h-14 mt-2 -mb-1 w-full relative"
			bind:clientWidth={chartWidth}
			bind:clientHeight={chartHeight}
			role="img"
			aria-label="Füllstand der Gasspeicher {d.labels[0]}: zuletzt {last.y.toLocaleString(
				'de-AT'
			)} %"
		>
			{#if chartWidth && chartHeight}
				<svg width="100%" height="100%" class="overflow-visible" aria-hidden="true">
					<g transform={`translate(${margin.left},${margin.top})`}>
						{#each [0, 50, 100] as tick}
							<text
								x={-margin.left}
								y={yScale(tick)}
								class="fill-current t-meta"
								dominant-baseline="middle">{tick} %</text
							>
						{/each}

						{#if d.dataComparison.length}
							<path
								d={generateLine(d.dataComparison)}
								class="fill-none stroke-current stroke-2 opacity-50"
								stroke-dasharray="3 3"
							/>
						{/if}
						<path d={generateLine(d.data)} class="fill-none stroke-current stroke-2" />

						<g transform="translate(0,{innerHeight + margin.bottom})" class="t-meta">
							<text x={0} y={-5} class="fill-current">Januar</text>
							<text x={innerWidth} y={-5} text-anchor="end" class="fill-current">Dezember</text>
						</g>

						<circle cx={xScale(last.x)} cy={yScale(last.y)} r="4" class="fill-current animate-pulse" />

						<g class="t-meta font-semibold text-current">
							<text
								class="fill-current"
								text-anchor={last.x > 300 ? 'end' : 'start'}
								dominant-baseline="middle"
								x={xScale(last.x) + (last.x > 300 ? -10 : 10)}
								y={yScale(last.y) + (last.x > 300 ? -12 : 0)}>{d.labels[0]}</text
							>
							{#if lastComparison}
								<text
									class="fill-current opacity-50"
									text-anchor={last.x > 300 ? 'end' : 'start'}
									dominant-baseline="middle"
									x={xScale(lastComparison.x) + (last.x > 300 ? -10 : 10)}
									y={yScale(lastComparison.y) + (lastComparison.y > last.y ? -12 : 12)}
									>{d.labels[1]}</text
								>
							{/if}
						</g>
					</g>
				</svg>
			{/if}
		</div>
	{/if}
{/await}

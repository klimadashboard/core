<script>
	export let chart;
	// Pass through props from Card slot
	export let region = null;
	export let regionLoading = false;
	/** @type {((data: import('../types').ChartData | null) => void) | undefined} */
	export let onChartData = undefined;

	const chartComponents = import.meta.glob('./*/index.svelte', {
		import: 'default',
		eager: true
	});

	let ChartComponent;

	$: getChart = async function () {
		ChartComponent = await chartComponents['./' + chart.custom_sveltestring + '/index.svelte'];
	};

	// A chart whose component this build does not have (yet) has no data to show: report that
	// once, so its card is left out instead of waiting for data that never comes
	let reportedMissing = '';
	$: if (
		!chartComponents['./' + chart.custom_sveltestring + '/index.svelte'] &&
		reportedMissing !== chart.custom_sveltestring
	) {
		reportedMissing = chart.custom_sveltestring;
		console.warn(`[charts] no component "${chart.custom_sveltestring}" for chart ${chart.id}`);
		onChartData?.(null);
	}

	$: promise = getChart();

	const createVariables = function (input) {
		if (input) {
			const variable = {};
			for (var i = 0; i < input.length; i++) {
				variable[input[i].key] = input[i].text;
			}
			return variable;
		} else {
			return '';
		}
	};
</script>

{#await promise then}
	<svelte:component
		this={ChartComponent}
		{chart}
		{region}
		{regionLoading}
		{onChartData}
		v={createVariables(chart.content.variables)}
	/>
{:catch error}
	{error}
{/await}

<script>
	export let chart;
	// Pass through props from Card slot
	export let region = null;
	export let regionLoading = false;
	export let onChartData = undefined;

	// Load only the chart this card shows (not all charts at once): less code per page,
	// far fewer files for Vite to resolve. Rendering is unchanged – it already waited for this promise.
	const chartComponents = import.meta.glob('./*/index.svelte', {
		import: 'default'
	});

	let ChartComponent;

	$: getChart = async function () {
		const load = chartComponents['./' + chart.custom_sveltestring + '/index.svelte'];
		ChartComponent = load ? await load() : undefined;
	};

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

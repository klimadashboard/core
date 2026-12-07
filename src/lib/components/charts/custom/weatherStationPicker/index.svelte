<!-- Weather station picker without a chart card; see $lib/components/weather/StationPicker.svelte -->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import StationPicker from '$lib/components/weather/StationPicker.svelte';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	// Keeps the region dashboard from hiding a "chart" without data
	$: onChartData?.({ raw: [], hasData: true, table: { columns: [], rows: [], filename: '' }, placeholders: {}, meta: {}, allowDataDownload: false });
</script>

<div class="container my-6">
	<StationPicker center={region?.center ?? null} />
</div>

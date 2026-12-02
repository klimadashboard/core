<script lang="ts">
	import {
		processChartData,
		getCategoryConfig,
		formatNumber,
		type HeatingDataPoint
	} from './config';

	export let data: HeatingDataPoint[];

	$: other = processChartData(data).other;

	/** "Label (count; share%)" summed over the given entries */
	function countAndShare(label: string, entries: HeatingDataPoint[]): string {
		const count = entries.reduce((s, d) => s + d.value, 0);
		const share = entries.reduce((s, d) => s + (d.percentage ?? 0), 0);
		return `${label} (${formatNumber(count)}; ${formatNumber(share)}%)`;
	}
</script>

{#if other.length > 0}
	<p class="text-xs text-gray-500 dark:text-gray-400">
		<span class="text-gray-900 dark:text-white">{countAndShare('Sonstige', other)}:</span>
		{other
			.map((d) => countAndShare(getCategoryConfig(d.category)?.label || d.category, [d]))
			.join(', ')}
	</p>
{/if}

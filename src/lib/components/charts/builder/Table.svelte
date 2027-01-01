<script>
	import { formatLabel } from '$lib/utils/format';
	export let data;
</script>

<div class="overflow-scroll mt-4 w-full h-full">
	<table class="min-w-full">
		<thead class="font-semibold border-b">
			<tr>
				<td>{data[0].x_axis_name}</td>
				{#each data[0].layers as l}
					<td>{l.label}</td>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each data as d}
				<tr class="odd:bg-gray-100 dark:odd:bg-gray-800">
					<td class="tabular-nums">
						{formatLabel(d.x)}
					</td>
					{#each d.layers as l}
						<td>{formatLabel(l.y)}{l.unit}</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	@reference "tailwindcss/theme";
	td {
		@apply px-2 border-l border-gray-100;
	}

	td:first-of-type {
		@apply border-none;
	}
</style>

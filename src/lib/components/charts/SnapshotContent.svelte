<script>
	import { Table } from '$lib/components/charts/primitives';
	export let snapshot;
</script>

<h2 class="kd-card-title t-eyebrow text-balance mb-3">
	{snapshot.title}
</h2>
{#if snapshot.heading}
	<p class="kd-card-heading t-headline mb-3">{@html snapshot.heading}</p>
{/if}
{#if snapshot.table?.rows?.length}
	<div class="mt-3">
		<Table
			columns={snapshot.table.columns}
			rows={snapshot.table.rows}
			maxHeight="300px"
			caption={snapshot.title}
		/>
	</div>
{/if}
{#if snapshot.text}
	<div class="t-small mt-3 max-w-xl">{@html snapshot.text}</div>
{/if}
{#if snapshot.source}
	<p class="t-meta mt-4">{@html snapshot.source}</p>
{/if}

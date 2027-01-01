<script lang="ts">
	import ExchangeCard from './ExchangeCard.svelte';
	import { getExchangeCards, getTargetYear, type HeatingDataPoint } from './config';

	export let data: HeatingDataPoint[];
	export let country: string | undefined = undefined;

	$: targetYear = getTargetYear(country);
</script>

<!-- Stacked; both cards share the column height -->
<div class="grid grid-rows-[1fr_1fr] gap-3 h-full">
	{#each getExchangeCards(data, country) as card}
		<ExchangeCard {...card} {targetYear} />
	{/each}
</div>

<!-- Partner and funding logos of a design skin, each on a white plate (also in dark mode) -->
<script lang="ts">
	import type { SkinLogo } from '$lib/skins';

	export let logos: SkinLogo[] = [];
</script>

<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
	{#each logos as logo}
		<figure class="flex flex-col gap-1">
			{#if logo.caption}<figcaption>{logo.caption}</figcaption>{/if}
			<div class="bg-white rounded px-2 py-1">
				{#if logo.href}
					<!-- stopPropagation: inside a Card a click would open the chart -->
					<a href={logo.href} target="_blank" rel="noopener" on:click={(e) => e.stopPropagation()}>
						<img src={logo.src} alt={logo.alt} style="height: {logo.height ?? 64}px" class="w-auto" />
					</a>
				{:else}
					<img src={logo.src} alt={logo.alt} style="height: {logo.height ?? 64}px" class="w-auto" />
				{/if}
			</div>
		</figure>
	{/each}
</div>

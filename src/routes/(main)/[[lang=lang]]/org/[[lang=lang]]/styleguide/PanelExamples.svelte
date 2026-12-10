<!--
	Zwei echte Kennzahl-Kacheln der Startseite klimadashboard.de, live aus Directus (block_panel)
	und mit derselben Komponente gerendert (blocks/Panel.svelte). Platzhalter wie
	{{renewablePercentageNow}} werden wie auf der Seite aufgelöst, die Zahlen sind also aktuell.
-->
<script lang="ts">
	import Panel from '$lib/components/blocks/Panel.svelte';
	import getDirectusInstance from '$lib/utils/directus';
	import { readItems } from '@directus/sdk';
	import { resolvePlaceholders } from '$lib/utils/placeholderUtils.js';
	import { page } from '$app/state';

	/** block_panel-IDs, Standard: Startseite .de (Erneuerbare, Hitzetote) */
	let { ids = [1, 32] }: { ids?: number[] } = $props();
	const IDS = $derived(ids);

	async function load(locale: string) {
		const rows: any[] = await getDirectusInstance().request(
			readItems('block_panel', {
				filter: { id: { _in: IDS } },
				fields: ['*', 'translations.*']
			})
		);
		const flat = IDS.map((id) => rows.find((r) => r.id === id))
			.filter(Boolean)
			.map(({ translations, ...rest }) => ({
				...rest,
				...((translations ?? []).find((t: any) => t.languages_code === locale) ??
					(translations ?? []).find((t: any) => t.languages_code === 'de') ??
					{}),
				id: rest.id
			}));
		return resolvePlaceholders(flat);
	}

	const promise = $derived(load(page.data.language?.code ?? 'de'));
</script>

<div class="grid grid-cols-1 sm:grid-cols-2 gap-1 mt-4 max-w-3xl">
	{#await promise}
		{#each IDS as _}
			<div class="h-56 rounded-2xl bg-gray-100 dark:bg-gray-800 animate-pulse"></div>
		{/each}
	{:then blocks}
		{#each blocks as block (block.id)}
			<div class="rounded-2xl overflow-hidden min-h-56">
				<Panel {block} />
			</div>
		{/each}
	{:catch}
		<div class="sm:col-span-2 h-56 flex items-center justify-center text-red-700 dark:text-red-400 border border-gray-200 dark:border-gray-800 rounded-2xl">
			Kacheln konnten nicht geladen werden
		</div>
	{/await}
</div>

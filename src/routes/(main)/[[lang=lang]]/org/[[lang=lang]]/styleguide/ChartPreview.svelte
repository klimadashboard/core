<!--
	Live-Vorschau einer Grafik im Grafik-Audit: die echte Grafikkarte (Card) mit Daten aus Directus.
	Lädt den Grafik-Eintrag wie charts/index.svelte, gibt der Karte aber eine Region mit.
	So zeigen auch regionale Grafiken etwas. Hat ein Ordner mehrere Directus-Grafiken, lässt sich
	die Variante wählen. Legacy-Syntax, weil Card seine Werte über let:-Slots weitergibt.
-->
<script lang="ts">
	import Card from '$lib/components/charts/Card.svelte';
	import Custom from '$lib/components/charts/custom/index.svelte';
	import { Select } from '$lib/components/ui';
	import { page } from '$app/stores';
	import getDirectusInstance from '$lib/utils/directus';
	import { readItem } from '@directus/sdk';
	import { resolvePlaceholders } from '$lib/utils/placeholderUtils.js';

	export let variants: Array<{ id: string; title: string; used?: boolean }> = [];

	// Beispielregion für regionale Grafiken
	const REGIONS = [
		{ value: '', label: 'Ohne Region' },
		{ value: '28a44176-b4e4-441e-9566-335366666fb9', label: 'Metropolregion Nürnberg' }
	];

	let selected = variants[0]?.id ?? '';
	let regionId: string | null = null;
	let regionTouched = false;

	async function load(id: string, locale: string) {
		const res: any = await getDirectusInstance().request(
			readItem('charts', id, {
				fields: ['*', 'translations.*', 'translations.variables.*'],
				deep: { translations: { _filter: { languages_code: { _eq: locale } } } }
			})
		);
		const chart = await resolvePlaceholders({ ...res, content: res.translations[0] });
		// Grafiken mit Regions-Platzhaltern brauchen eine Region, sonst bleiben sie im Ladezustand
		if (!regionTouched) {
			regionId = /\{\{\s*region/i.test(JSON.stringify(res.translations ?? [])) ? REGIONS[1].value : null;
		}
		return chart;
	}

	$: promise = load(selected, $page.data.language?.code ?? 'de');
</script>

<div class="flex flex-wrap gap-4 mb-3">
	{#if variants.length > 1}
		<div class="min-w-0 max-w-md flex-1">
			<Select
				label="{variants.length} Varianten in Directus"
				small
				bind:value={selected}
				options={variants.map((v) => ({ value: v.id, label: v.used ? v.title : `${v.title} (nicht eingebunden)` }))}
				on:change={() => (regionTouched = false)}
			/>
		</div>
	{/if}
	<div class="w-56">
		<Select
			label="Region"
			small
			value={regionId ?? ''}
			options={REGIONS}
			on:change={(e) => {
				regionTouched = true;
				regionId = e.detail || null;
			}}
		/>
	</div>
</div>

{#await promise}
	<div class="h-[280px] bg-gray-100 dark:bg-gray-800 rounded-xl animate-pulse"></div>
{:then chart}
	{#key `${selected}|${regionId}`}
		<div class="grid grid-cols-1">
			<Card {chart} {regionId} let:region let:regionLoading let:onChartData let:snapshotData>
				<Custom {chart} {region} {regionLoading} {onChartData} {snapshotData} />
			</Card>
		</div>
	{/key}
{:catch}
	<p class="text-sm text-red-700 dark:text-red-400">Grafik konnte nicht geladen werden.</p>
{/await}

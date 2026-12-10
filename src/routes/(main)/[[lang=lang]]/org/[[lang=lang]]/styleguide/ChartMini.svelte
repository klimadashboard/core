<!--
	Kleine Live-Vorschau einer echten Grafik ohne Grafikkarte.
	- Die Bedienelemente der Grafik (ChartSettings) landen in einem eigenen, nie gezeigten Kontext.
	- Gerendert wird in doppelter Breite und auf die Hälfte verkleinert. Die Grafik sieht so aus wie
	  auf der Website, nur kleiner. Die Vorschau ist nicht bedienbar (inert).
	- Geladen wird erst, wenn die Vorschau in den sichtbaren Bereich kommt. Weit außerhalb wird die Grafik
	  wieder ausgehängt (die Daten bleiben geladen), damit die Seite nicht Tausende Elemente mitschleppt.
	- hideControls blendet Auswahlfelder und Umschalter der Grafik aus (z. B. die Stationsauswahl).
	Legacy-Syntax, weil RegionProvider seine Werte über let:-Slots weitergibt.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Custom from '$lib/components/charts/custom/index.svelte';
	import RegionProvider from '$lib/components/charts/context/RegionProvider.svelte';
	import { provideChartSettings } from '$lib/components/charts/context/chartSettings';
	import { page } from '$app/stores';
	import getDirectusInstance from '$lib/utils/directus';
	import { readItem } from '@directus/sdk';
	import { resolvePlaceholders } from '$lib/utils/placeholderUtils.js';

	export let id: string;
	export let regionId: string | null = null;
	export let height = 200;
	export let scale = 0.5;
	export let hideControls = false;

	provideChartSettings();

	let el: HTMLDivElement;
	let visible = false;
	let promise: Promise<any> | null = null;

	onMount(() => {
		const io = new IntersectionObserver(
			(entries) => {
				visible = entries.some((e) => e.isIntersecting);
			},
			{ rootMargin: '600px' }
		);
		io.observe(el);
		return () => io.disconnect();
	});

	async function load(locale: string) {
		const res: any = await getDirectusInstance().request(
			readItem('charts', id, {
				fields: ['*', 'translations.*', 'translations.variables.*'],
				deep: { translations: { _filter: { languages_code: { _eq: locale } } } }
			})
		);
		return resolvePlaceholders({ ...res, content: res.translations[0] });
	}

	$: if (visible && !promise) promise = load($page.data.language?.code ?? 'de');
</script>

<div bind:this={el} class="relative w-full min-w-0 overflow-hidden" style="height: {height}px">
	{#if promise && visible}
		{#await promise}
			<div class="absolute inset-0 rounded-lg bg-gray-100 dark:bg-gray-800 animate-pulse"></div>
		{:then chart}
			<div
				inert
				class="origin-top-left pointer-events-none select-none {hideControls ? '[&_select]:hidden [&_label]:hidden [&_.switch]:hidden [&_[role=combobox]]:hidden' : ''}"
				style="width: {100 / scale}%; transform: scale({scale});"
			>
				<RegionProvider {regionId} let:region let:loading>
					<Custom {chart} {region} regionLoading={loading} />
				</RegionProvider>
			</div>
		{:catch}
			<p class="text-sm text-red-700 dark:text-red-400">Vorschau konnte nicht geladen werden.</p>
		{/await}
	{:else}
		<div class="absolute inset-0 rounded-lg bg-gray-100 dark:bg-gray-800"></div>
	{/if}
	<!-- weicher Ausblender unten, falls die Grafik höher ist als die Vorschau -->
	<div class="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white dark:from-gray-950 pointer-events-none"></div>
</div>

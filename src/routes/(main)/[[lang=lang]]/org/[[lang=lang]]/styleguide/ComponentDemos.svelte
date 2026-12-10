<!--
	Live-Demos der Grafik-Bausteine, die sonst nur in Grafiken vorkommen:
	Tabs der Grafikkarte, Tooltip mit Legende, Tabelle.
-->
<script lang="ts">
	import CardTabs from '$lib/components/charts/CardTabs.svelte';
	import Table from '$lib/components/charts/primitives/Table.svelte';
	import DemoChart from './DemoChart.svelte';
	import { formatNumber, formatPercent } from '$lib/utils/formatters';

	const tabs = [
		{ id: 'chart', label: 'Grafik' },
		{ id: 'map', label: 'Karte' },
		{ id: 'table', label: 'Tabelle' },
		{ id: 'info', label: 'Info' }
	];
	let active = $state('chart');

	const columns = [
		{ key: 'sector', label: 'Sektor' },
		{ key: 'value', label: 'Emissionen (Mt)', align: 'right' as const, format: (v: number) => formatNumber(v, 1) },
		{ key: 'share', label: 'Anteil', align: 'right' as const, format: (v: number) => formatPercent(v) }
	];
	const rows = [
		{ sector: 'Energie', value: 189.1, share: 29.1 },
		{ sector: 'Verkehr', value: 146.3, share: 22.5 },
		{ sector: 'Industrie', value: 144.2, share: 22.2 },
		{ sector: 'Gebäude', value: 103.4, share: 15.9 },
		{ sector: 'Landwirtschaft', value: 60.9, share: 9.4 }
	];
</script>

<h3 class="text-xl font-semibold mt-10">Tabs</h3>
<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
	<code class="font-mono">charts/CardTabs.svelte</code>: unterstrichene Reiter der Grafikkarte, mit
	<code class="font-mono">role="tablist"</code>, Pfeiltasten, Pos1 und Ende. Auf schmalen Bildschirmen zeigen inaktive
	Reiter nur ihr Icon.
</p>
<div class="mt-4 max-w-xl">
	<CardTabs {tabs} {active} label="Ansicht der Grafik" panelPrefix="sg" onSelect={(id) => (active = id)} />
	{#each tabs as t}
		<div
			id="tabpanel-sg-{t.id}"
			role="tabpanel"
			aria-labelledby="tab-sg-{t.id}"
			hidden={active !== t.id}
			class="mt-3 text-sm text-gray-600 dark:text-gray-400"
		>
			Inhalt des Reiters „{t.label}“.
		</div>
	{/each}
</div>

<h3 class="text-xl font-semibold mt-10">Tooltip und Legende</h3>
<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
	<code class="font-mono">Legend</code> über der Grafik, Reihen nach Farbe und Strichart unterschieden.
	<code class="font-mono">Tooltip</code> folgt dem Zeiger und nennt jeden Wert mit Einheit. Mit der Maus über die
	Grafik fahren. Beispieldaten.
</p>
<div class="mt-4 max-w-3xl">
	<DemoChart />
</div>

<h3 class="text-xl font-semibold mt-10">Tabelle</h3>
<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
	<code class="font-mono">charts/primitives/Table.svelte</code>: Tabellenansicht jeder Grafik und ihre Textalternative.
	Spalten sortierbar per Klick oder Tastatur, Zahlen rechtsbündig über <code class="font-mono">format</code>. Beispielwerte.
</p>
<div class="mt-4 max-w-xl">
	<Table {columns} {rows} caption="Emissionen nach Sektor (Beispielwerte)" maxHeight="320px" />
</div>

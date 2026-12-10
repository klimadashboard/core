<!--
	Diagrammtypen im Klimadashboard, ohne Grafikkarte: je eine echte, verkleinerte Grafik von der Website
	(veröffentlicht und auf einer Seite eingebunden), dazu Einsatzzweck, Bausteine und alle Grafiken,
	die den Typ nutzen (aus dem Code unter charts/custom erhoben).
-->
<script lang="ts">
	import ChartMini from './ChartMini.svelte';

	const NUERNBERG = '28a44176-b4e4-441e-9566-335366666fb9';

	type Type = {
		name: string;
		use: string;
		blocks: string;
		charts: string[];
		preview: { id: string; title: string; folder: string; regionId?: string; hideControls?: boolean };
	};

	const TYPES: Type[] = [
		{
			name: 'Linie',
			use: 'Entwicklung einer oder weniger Größen über die Zeit.',
			blocks: 'Chart, Line, AxisX/Y, Tooltip',
			charts: ['co2PriceHistory', 'temperatureAnnual', 'gasImportsDE', 'oilImportsDE', 'carsDensity', 'companiesEmissions'],
			preview: { id: '1e9502a2-8f32-4020-a03f-0b43483ab331', title: 'Entwicklung des ETS-Preises', folder: 'co2PriceHistory' }
		},
		{
			name: 'Linie mit Zielpfad',
			use: 'Ist-Werte gegen ein Ziel oder einen Reduktionspfad. Ziel gestrichelt, nie nur über die Farbe unterschieden.',
			blocks: 'Line (dashed), RuleY, Legend',
			charts: ['co2budgetPaths', 'renewableGoalGaps'],
			preview: { id: '6769568b-55e5-4e2d-afaa-910cbe84eef5', title: 'THG-Budget: Explorer', folder: 'co2budgetPaths' }
		},
		{
			name: 'Gestapelte Fläche',
			use: 'Zusammensetzung einer Summe über die Zeit, z. B. Emissionen nach Sektor.',
			blocks: 'Area (gestapelt), Legend mit Sektor-Icons',
			charts: ['historicalEmissions', 'renewableProductionAndGoals', 'lngImportsDE', 'mobilityRenewableShare'],
			preview: { id: '0cf0b4a0-f8c7-4f1b-adb4-cd6e701fa9ec', title: 'Historische Emissionen', folder: 'historicalEmissions' }
		},
		{
			name: 'Säulen',
			use: 'Werte je Jahr oder Kategorie, z. B. jährlicher Zubau. Die y-Achse beginnt bei null.',
			blocks: 'Chart xType="band", BarY, AxisY',
			charts: ['renewablesExplorer', 'productionBasedEmissions', 'consumptionBasedEmissions', 'snow', 'deathsHeat', 'renewableShare'],
			preview: { id: '486ac7e9-6e23-46e7-9e8d-7895759f328c', title: 'Produktionsbasierte Emissionen', folder: 'productionBasedEmissions' }
		},
		{
			name: 'Abweichung',
			use: 'Abweichung von einem Mittelwert, z. B. Temperaturanomalie. Warm rot, kalt blau, Nulllinie betont.',
			blocks: 'Chart, eigene Balken um die Nulllinie',
			charts: ['temperatureAnomaly'],
			preview: { id: '529c1e56-a74e-4dc9-937d-d15a7b0fdb74', title: 'Abweichung vom langjährigen Mittel', folder: 'temperatureAnomaly', hideControls: true }
		},
		{
			name: 'Gestapelte Säulen',
			use: 'Zusammensetzung je Jahr oder Region, wenn auch die Summe zählt.',
			blocks: 'BarStack, Legend',
			charts: ['heatingFederalStates', 'urbanSprawl', 'finalEnergyConsumption', 'chargingInfrastructure'],
			preview: { id: 'a0f64381-0907-44a8-ae7f-8f2072a76fa8', title: 'Regionale Heizungswende in Haushalten', folder: 'heatingFederalStates' }
		},
		{
			name: 'Rangliste',
			use: 'Vergleich vieler Regionen oder Kategorien, sortiert. Beschriftung links, Wert am Balkenende.',
			blocks: 'HTML-Balken (div mit Breite in %), Formatter',
			charts: ['renewablesCapacityRanking', 'emissionsReductionBySector', 'windPipeline', 'renewablesValueAdded', 'modalSplit'],
			preview: { id: '007484c8-ab14-4f6e-966d-8ec5d0e91e43', title: 'Erzeugungsleistung im Vergleich · Metropolregion Nürnberg', folder: 'renewablesCapacityRanking', regionId: NUERNBERG }
		},
		{
			name: 'Karte',
			use: 'Räumliche Verteilung: Flächenfärbung nach Wert oder Standorte als Punkte. Immer mit Farbskala oder Legende.',
			blocks: 'MapLibre bzw. ChartMap, Legende mit Skala',
			charts: ['coalMap', 'lngMap', 'renewableMaps', 'heatingRegions', 'mobilityMap', 'ariadneTinyMaps'],
			preview: { id: '469f1560-eb7f-4c38-97cb-3e74dd38b34c', title: 'Kohle-Karte', folder: 'coalMap' }
		},
		{
			name: 'Mengenraster',
			use: 'Anteile greifbar machen: ein Kästchen steht für eine feste Menge (Waffel oder Mosaik).',
			blocks: 'SVG- oder CSS-Raster, Legende mit Menge je Kästchen',
			charts: ['carsTypes', 'landUseMosaic'],
			preview: { id: '1b519edc-a120-4519-a008-0e0cec99fe91', title: 'PKW-Antriebsarten · Metropolregion Nürnberg', folder: 'carsTypes', regionId: NUERNBERG }
		},
		{
			name: 'Kennzahlen',
			use: 'Wenige Werte, die für sich stehen. Große Zahl, Einheit, eine Zeile Kontext. Keine Achsen.',
			blocks: 'Raster aus Kacheln, Formatter, Sektor-Icon',
			charts: ['renewablesTypes', 'storageTypes', 'renewableCounter'],
			preview: { id: '5987865b-488b-44ed-87fe-b9fe54d965b8', title: 'PV-Arten · Metropolregion Nürnberg', folder: 'renewablesTypes', regionId: NUERNBERG }
		},
		{
			name: 'Hierarchie',
			use: 'Aufschlüsseln einer Summe in Ebenen, z. B. Sektor → Untersektor. Aufklappbar statt alles auf einmal.',
			blocks: 'Eigene SVG-Komponente, Auswahl per Klick',
			charts: ['emissionsDetailedSectors'],
			preview: { id: '84795dff-815c-454c-aeab-0adbf275f8bc', title: 'Emissionen im Detail', folder: 'emissionsDetailedSectors' }
		},
		{
			name: 'Piktogramm',
			use: 'Größen anschaulich machen, z. B. Fahrzeuge, Bäume oder Flächen als Bild. Wert steht immer als Zahl dabei.',
			blocks: 'Eigene SVG-Zeichnungen, wiederholt',
			charts: ['carsArea', 'whiteChristmas', 'ptSupply'],
			preview: { id: 'b2b7fffc-48ed-4d5a-8d62-1e52114ea8b3', title: 'PKW-Flächenverbrauch', folder: 'carsArea', regionId: NUERNBERG }
		}
	];
</script>

<div id="diagrammtypen" class="mt-12 scroll-mt-20">
	<h3 class="text-xl font-semibold">Diagrammtypen</h3>
	<p class="mt-1 max-w-2xl text-sm text-gray-700 dark:text-gray-300">
		Die Formen, die das Klimadashboard nutzt, jeweils an einer echten Grafik von der Website: live geladen, ohne
		Grafikkarte und ohne Bedienelemente, auf die Hälfte verkleinert. Darunter steht, wofür sich der Typ eignet, aus
		welchen Bausteinen er gebaut wird und welche Grafiken ihn heute verwenden. Erhoben aus dem Code unter
		<code class="font-mono text-sm">charts/custom</code>; manche Grafiken kombinieren mehrere Typen. Quiz und Rechner
		fehlen, weil keine davon derzeit eingebunden ist.
	</p>

	<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-12 mt-8">
		{#each TYPES as t}
			<figure class="min-w-0">
				<svelte:boundary>
					<ChartMini id={t.preview.id} regionId={t.preview.regionId ?? null} height={220} hideControls={!!t.preview.hideControls} />
					{#snippet failed()}
						<div class="h-[220px] flex items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-800 text-sm text-gray-600 dark:text-gray-400">
							Vorschau abgestürzt
						</div>
					{/snippet}
				</svelte:boundary>
				<figcaption class="mt-3">
					<p class="font-semibold">{t.name}</p>
					<p class="text-xs text-gray-500 dark:text-gray-400">
						Beispiel: {t.preview.title} (<span class="font-mono">{t.preview.folder}</span>)
					</p>
					<p class="text-sm text-gray-700 dark:text-gray-300 mt-1">{t.use}</p>
					<p class="text-xs text-gray-500 dark:text-gray-400 mt-2"><span class="font-semibold">Bausteine:</span> {t.blocks}</p>
					<p class="text-xs text-gray-500 dark:text-gray-400 mt-1 font-mono break-words">{t.charts.join(', ')}</p>
				</figcaption>
			</figure>
		{/each}
	</div>
</div>

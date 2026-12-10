<!--
	Legenden mit Icons, wie sie die Grafiken auf den Regionsseiten (Metropolregion Nürnberg) zeigen.
	Farben aus Directus (emissions_category, energy_final_consumption_category), Icons aus
	emissionsRegion/sectorIcons.ts und finalEnergyConsumption/index.svelte (carrierIcons).
-->
<script lang="ts">
	import { Legend } from '$lib/components/charts/primitives';
	import {
		IconBolt,
		IconBuildingFactory2,
		IconHome2,
		IconCar,
		IconTractor,
		IconRecycle,
		IconWind,
		IconBuildingStore,
		IconBuildingCommunity,
		IconBriefcase,
		IconFlame,
		IconTemperature,
		IconBarrel,
		IconPick,
		IconTemperatureSun,
		IconLeaf,
		IconGasStation,
		IconPlant
	} from '@tabler/icons-svelte-runes';

	const groups = [
		{
			title: 'Sektoren (Klimaschutzgesetz)',
			source: 'emissionsRegion, productionBasedEmissions · ksg_*',
			items: [
				{ key: 'energy', label: 'Energie', color: '#BD3737', iconComponent: IconBolt },
				{ key: 'buildings', label: 'Gebäude', color: '#4880A8', iconComponent: IconHome2 },
				{ key: 'industry', label: 'Industrie', color: '#373949', iconComponent: IconBuildingFactory2 },
				{ key: 'transport', label: 'Verkehr', color: '#F5AF4A', iconComponent: IconCar },
				{ key: 'agriculture', label: 'Landwirtschaft', color: '#65987D', iconComponent: IconTractor },
				{ key: 'waste', label: 'Abfall', color: '#B7693D', iconComponent: IconRecycle },
				{ key: 'fgases', label: 'F-Gase', color: '#7CAFBA', iconComponent: IconWind }
			]
		},
		{
			title: 'Kommunale Bilanz (BISKO)',
			source: 'emissionsRegion für Städte und Landkreise · bisko_*',
			items: [
				{ key: 'wohnen', label: 'Wohnen', color: '#4880A8', iconComponent: IconHome2 },
				{ key: 'verkehr', label: 'Verkehr', color: '#F5AF4A', iconComponent: IconCar },
				{ key: 'industrie', label: 'Industrie', color: '#8E2953', iconComponent: IconBuildingFactory2 },
				{ key: 'ghd', label: 'Gewerbe, Handel, Dienstleistungen', color: '#21AB82', iconComponent: IconBuildingStore },
				{ key: 'ghdi', label: 'GHD und Industrie', color: '#373949', iconComponent: IconBuildingFactory2 },
				{ key: 'liegenschaften', label: 'Städtische Liegenschaften', color: '#675BB6', iconComponent: IconBuildingCommunity },
				{ key: 'unternehmen', label: 'Unternehmen', color: '#B92D5D', iconComponent: IconBriefcase }
			]
		},
		{
			title: 'Energieträger (Endenergie)',
			source: 'finalEnergyConsumption · energy_final_consumption_category',
			items: [
				{ key: 'strom', label: 'Strom', color: '#F5C33B', iconComponent: IconBolt },
				{ key: 'erdgas', label: 'Erdgas', color: '#4880A8', iconComponent: IconFlame },
				{ key: 'fernwaerme', label: 'Fernwärme', color: '#B7693D', iconComponent: IconTemperature },
				{ key: 'heizoel', label: 'Heizöl', color: '#373949', iconComponent: IconBarrel },
				{ key: 'kohle', label: 'Kohle', color: '#8C8C8C', iconComponent: IconPick },
				{ key: 'umweltwaerme', label: 'Wärmepumpen', color: '#7CAFBA', iconComponent: IconTemperatureSun },
				{ key: 'ee_waerme', label: 'Erneuerbare Wärme', color: '#65987D', iconComponent: IconLeaf },
				{ key: 'treibstoff_fossil', label: 'Kraftstoffe (fossil)', color: '#A63D40', iconComponent: IconGasStation },
				{ key: 'treibstoff_biogen', label: 'Kraftstoffe (biogen)', color: '#D9A5A0', iconComponent: IconPlant }
			]
		},
		{
			title: 'Verbrauchssektoren (Endenergie)',
			source: 'finalEnergyConsumption, Ansicht „Sektoren“',
			items: [
				{ key: 'haushalte', label: 'Haushalte', color: '#4880A8', iconComponent: IconHome2 },
				{ key: 'ghdi', label: 'Gewerbe, Handel, Dienstleistungen, Industrie', color: '#20AA82', iconComponent: IconBuildingFactory2 },
				{ key: 'verkehr', label: 'Verkehr', color: '#F5AF4A', iconComponent: IconCar }
			]
		}
	];
</script>

<div class="rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-5">
	{#each groups as g}
		<div>
			<p class="text-sm font-semibold">{g.title}</p>
			<p class="text-xs text-gray-500 dark:text-gray-400 mb-2 font-mono">{g.source}</p>
			<Legend items={g.items} />
		</div>
	{/each}
	<p class="text-xs text-gray-500 dark:text-gray-400">
		Icon in der Farbe der Reihe statt Farbfeld, Text immer daneben. Gleiche Bedeutung, gleiches Icon: Verkehr ist
		überall das Auto, Gebäude und Haushalte das Haus. Ohne passendes Icon fällt die Legende auf einen Farbpunkt zurück.
	</p>
</div>

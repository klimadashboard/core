<script>
	import { onMount } from 'svelte';
	import * as maplibregl from '$lib/utils/maplibre';
	import { browser } from '$app/environment';
	import formatNumber from '$lib/stores/formatNumber';
	import { basemapMapOptions } from '$lib/utils/basemap';

	export let data;

	let selectedElement = null;
	let coalMapElement;
	let coalMap;
	let mapLoaded = false;

	onMount(() => {
		createMap();
		return () => {
			if (coalMap) coalMap.remove();
		};
	});

	// Update map highlight when selection changes
	$: if (selectedElement && browser && mapLoaded) {
		coalMap.flyTo({
			center:
				selectedElement.geometry.type == 'Point'
					? selectedElement.geometry.coordinates
					: selectedElement.geometry.coordinates[0][0],
			zoom: 10
		});
		document
			.getElementById('coal-item-' + selectedElement.properties.id)
			?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
		updateMapHighlight();
	}

	$: if (!selectedElement && mapLoaded) {
		updateMapHighlight();
	}

	function updateMapHighlight() {
		if (!coalMap || !mapLoaded) return;

		const selectedId = selectedElement?.properties?.id ?? null;

		// Update circle styling for points (coal plants)
		coalMap.setPaintProperty('coal-plants', 'circle-radius', [
			'case',
			['==', ['get', 'id'], selectedId],
			10,
			5
		]);
		coalMap.setPaintProperty('coal-plants', 'circle-stroke-width', [
			'case',
			['==', ['get', 'id'], selectedId],
			4,
			2
		]);

		// Update polygon styling for mines
		coalMap.setPaintProperty('coal-mines', 'fill-opacity', [
			'case',
			['==', ['get', 'id'], selectedId],
			0.8,
			0.5
		]);
		coalMap.setPaintProperty('coal-mines-b', 'line-width', [
			'case',
			['==', ['get', 'id'], selectedId],
			4,
			2
		]);
	}

	const createMap = function () {
		coalMap = new maplibregl.Map({
			container: coalMapElement,
			// Keep the WebGL drawing buffer readable so the PNG/JPEG card export
			// (snapdom -> canvas.toDataURL in Card.svelte) captures the map, not a blank image.
			canvasContextAttributes: { preserveDrawingBuffer: true },
			interactive: true,
			...basemapMapOptions('colorful'),
			center: [10.454, 51.368],
			zoom: 5
		});

		coalMap.on('load', () => {
			const nav = new maplibregl.NavigationControl({
				visualizePitch: true
			});
			coalMap.addControl(nav, 'top-left');

			coalMap.addSource('coal', {
				type: 'geojson',
				data: data
			});

			coalMap.addLayer({
				id: 'coal-plants',
				filter: ['==', ['geometry-type'], 'Point'],
				type: 'circle',
				source: 'coal',
				paint: {
					'circle-radius': 5,
					'circle-stroke-width': 2,
					'circle-color': '#B7722E',
					'circle-stroke-color': 'white'
				}
			});

			coalMap.addLayer({
				id: 'coal-mines',
				source: 'coal',
				filter: ['==', ['geometry-type'], 'Polygon'],
				type: 'fill',
				layout: {},
				paint: {
					'fill-color': '#71665B',
					'fill-opacity': 0.5
				}
			});

			coalMap.addLayer({
				id: 'coal-mines-b',
				source: 'coal',
				filter: ['==', ['geometry-type'], 'Polygon'],
				type: 'line',
				layout: {},
				paint: {
					'line-color': '#71665B',
					'line-width': 2
				}
			});

			coalMap.on('click', ['coal-plants', 'coal-mines'], (e) => {
				selectedElement = data?.features.find(
					(d) => d.properties.id == e.features[0].properties.id
				);
			});

			coalMap.on('drag', () => {
				selectedElement = null;
			});

			mapLoaded = true;
		});
	};

	function selectItem(item) {
		selectedElement = selectedElement === item ? null : item;
	}
</script>

<div class="grid md:grid-cols-3 md:h-[70vh] mb-16 rounded-lg overflow-hidden">
	<div id="map-coal" bind:this={coalMapElement} class="md:col-span-2 h-[50vh] md:h-full"></div>

	<div class="overflow-y-auto max-h-96 md:max-h-none md:h-full bg-gray-50 dark:bg-gray-900">
		{#each [{ title: 'Kraftwerke', mine: false }, { title: 'Tagebaue', mine: true }] as group (group.title)}
			{@const items = data.features.filter((f) => (f.geometry.type === 'Polygon') === group.mine)}
			<h3
				class="sticky top-0 z-10 px-4 py-2 t-meta font-semibold uppercase tracking-wide bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
			>
				{group.title} ({items.length})
			</h3>
			<ul class="divide-y divide-gray-200 dark:divide-gray-700">
				{#each items as item (item.properties.id)}
					{@const isSelected = selectedElement === item}
					{@const p = item.properties}
					<li id="coal-item-{p.id}">
						<button
							class="w-full text-left px-4 py-3 flex items-start gap-3 transition-colors {isSelected
								? 'bg-white dark:bg-gray-800 shadow-[inset_3px_0_0_#B7722E]'
								: 'hover:bg-gray-100 dark:hover:bg-gray-800'}"
							aria-pressed={isSelected}
							on:click={() => selectItem(item)}
						>
							<span
								class="mt-1 flex-shrink-0 w-3 h-3 {group.mine ? 'rounded-sm bg-[#71665B]' : 'rounded-full bg-[#B7722E]'}"
							></span>
							<span class="flex-1 min-w-0">
								<span class="flex items-baseline justify-between gap-3">
									<span class="t-label">{group.mine ? p.label : p.Blockname}</span>
									<span class="t-small tabular-nums whitespace-nowrap">
										{#if group.mine}{p.size}{:else if p['Nettonennleistung [MWel]']}{p['Nettonennleistung [MWel]']} MW{/if}
									</span>
								</span>
								<span class="block t-meta text-gray-600 dark:text-gray-400">
									{#if group.mine}
										{[p.region, p.output?.trim() ? `${p.output} Fördermenge` : ''].filter(Boolean).join(' · ')}
									{:else}
										{[p.Brennstoff, p.Betreiber].filter(Boolean).join(' · ')}
									{/if}
								</span>
								{#if group.mine ? p.plannedClosing : p.Stilllegung}
									<span class="block t-meta text-gray-600 dark:text-gray-400">
										Stilllegung: {group.mine ? p.plannedClosing : p.Stilllegung}
									</span>
								{/if}
								{#if isSelected}
									{#if !group.mine && p['CO2 [t] im Jahr 2016']}
										<span class="block mt-1 t-meta text-gray-600 dark:text-gray-400">
											{formatNumber(p['CO2 [t] im Jahr 2016'])} t CO<sub>2</sub> (2016)
										</span>
									{/if}
									{#if group.mine && (p.villagesAffected || p.peopleAffected)}
										<span class="block mt-1 t-meta text-gray-600 dark:text-gray-400">
											{[
												p.villagesAffected ? `${p.villagesAffected} Ortschaften abgebaggert` : '',
												p.peopleAffected ? `${formatNumber(p.peopleAffected)} Menschen umgesiedelt` : ''
											]
												.filter(Boolean)
												.join(' · ')}
										</span>
									{/if}
								{/if}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/each}
	</div>
</div>

<style>
	@reference "tailwindcss/theme";

	:global(.maplibregl-ctrl-attrib) {
		@apply text-sm text-gray-700;
	}
</style>

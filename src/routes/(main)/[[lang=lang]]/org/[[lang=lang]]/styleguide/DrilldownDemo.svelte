<!--
	Live-Demo des Regionsdrilldowns (charts/RegionDrilldown.svelte) mit der Metropolregion Nürnberg:
	Auswahl einer Unterregion und „＋ Vergleich“ je Zeile, wie in renewablesExplorer.
-->
<script lang="ts">
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import { fetchRegion, type Region } from '$lib/utils/getRegion';
	import type { ContextRegion } from '$lib/utils/regionContext';

	const NUERNBERG = '28a44176-b4e4-441e-9566-335366666fb9';

	let region = $state<Region | null>(null);
	let failed = $state(false);
	let active = $state<ContextRegion | null>(null);
	let compare = $state<ContextRegion[]>([]);

	$effect(() => {
		fetchRegion(NUERNBERG)
			.then((r) => (r ? (region = r) : (failed = true)))
			.catch(() => (failed = true));
	});

	function toggle(r: ContextRegion) {
		compare = compare.some((c) => c.id === r.id) ? compare.filter((c) => c.id !== r.id) : [...compare, r].slice(-3);
	}
</script>

<div>
	<p class="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Regionsdrilldown</p>
	{#if region}
		<RegionDrilldown
			{region}
			activeId={active?.id ?? region.id}
			onSelect={(r) => (active = r.id === region?.id ? null : r)}
			compareIds={compare.map((c) => c.id)}
			onToggleCompare={toggle}
			compareMax={3}
		/>
		<p class="text-xs text-gray-500 mt-2">
			Zustand: Region={active?.name ?? region.name}, Vergleich={compare.map((c) => c.name).join(', ') || '–'}
		</p>
	{:else if failed}
		<p class="text-sm text-red-700 dark:text-red-400">Region konnte nicht geladen werden</p>
	{:else}
		<div class="h-10 w-64 rounded-full bg-gray-100 dark:bg-gray-800 animate-pulse"></div>
	{/if}
	<p class="text-xs text-gray-500 mt-2 max-w-md">
		<code class="font-mono">charts/RegionDrilldown.svelte</code>: wechselt eine Grafik auf eine Region innerhalb der
		Kartenregion (Metropolregion → Kreise → Gemeinden). Optional <code class="font-mono">＋ Vergleich</code> je
		Zeile, <code class="font-mono">depth="districts"</code> nur Kreise, <code class="font-mono">levelsAbove</code>
		auch Bundesland und Deutschland. Erscheint nur, wenn es etwas zum Aufklappen gibt.
	</p>
</div>

<script lang="ts">
	// University-specific text (`universities.description`) for the selected university.
	// Meant for a page block with "hidewrapper": then it looks like a richtext block, but the
	// text follows the university selection of the other university charts on the page.
	import { onDestroy } from 'svelte';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import {
		fetchUniversityData,
		buildChartData,
		fillUniversityPlaceholders,
		type University
	} from '../universityEmissions/config';
	import { selection, selectedSlugNow } from '../universityEmissions/selection';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	// Without a Card (page block with "hidewrapper") onChartData is not passed
	const bare = onChartData === undefined;

	let universities: University[] = [];
	let emissions: Awaited<ReturnType<typeof fetchUniversityData>>['emissions'] = [];
	let selectedSlug = '';

	// Follow the page-wide selection (only universities with emission data, like the other charts)
	onDestroy(
		selection.subscribe((s) => {
			if (s.slug && universities.some((u) => u.slug === s.slug)) selectedSlug = s.slug;
		})
	);

	$: university = universities.find((u) => u.slug === selectedSlug) ?? null;
	// Paragraphs: separated by blank lines in the Directus text field
	$: paragraphs = fillUniversityPlaceholders(
		university?.description ?? '',
		university ? emissions.filter((r) => r.university === university.id) : []
	)
		.split(/\n\s*\n/)
		.map((p) => p.trim())
		.filter(Boolean);
	$: if (university) onChartData?.(buildChartData(university, emissions, 'market_based'));

	async function load() {
		try {
			const data = await fetchUniversityData(fetch);
			universities = data.universities;
			emissions = data.emissions;
			selectedSlug =
				universities.find((u) => u.slug === selectedSlugNow())?.slug ?? universities[0]?.slug ?? '';
		} catch (e) {
			console.error('[UniversityText] Error:', e);
			onChartData?.(null);
		}
	}
	load();
</script>

{#if paragraphs.length}
	<div class={bare ? 'container my-8 text-lg' : 'text-base'}>
		<div class={bare ? 'max-w-2xl mx-auto' : ''}>
			{#each paragraphs as p}
				<p class="my-2 whitespace-pre-line">{p}</p>
			{/each}
		</div>
	</div>
{/if}

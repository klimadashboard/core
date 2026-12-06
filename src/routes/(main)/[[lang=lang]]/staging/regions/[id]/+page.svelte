<!--
	Staging: new layout for the regional dashboards.
	Starts as a copy of /regions/[id]/+page.svelte and uses the same data load,
	so the live page and its Directus config stay untouched. Change freely.
-->
<script>
	import Scroller from '@sveltejs/svelte-scroller';
	import { tick } from 'svelte';
	import { browser } from '$app/environment';
	import { page } from '$app/stores';
	import Intro from './StagingIntro.svelte';
	import Policies from '$lib/components/blocks/Policies.svelte';
	import { PUBLIC_VERSION } from '$env/static/public';
	import Navigation from './StagingNavigation.svelte';
	import SectionQuestions from './SectionQuestions.svelte';
	import IntroTiles from './IntroTiles.svelte';
	import RelatedRegions from '../../../regions/[id]/RelatedRegions.svelte';
	import Credits from '../../../regions/[id]/Credits.svelte';
	import Chart from '$lib/components/charts/index.svelte';
	import ChartSwitch from './ChartSwitch.svelte';
	import { SECTION_ICONS } from './sectionIcons.js';
	import { serializeJsonLd } from '$lib/utils/jsonld';

	export let data;

	/** @typedef {{ id: string }} SectionChart */
	/** @typedef {{ key: string, charts: SectionChart[], collapsed?: boolean }} ChartRow */
	/** @typedef {{ id: string, title: string, description?: string, icon?: string | null, block?: string | null, charts?: SectionChart[] }} SectionConfig */

	let stagingBannerDismissed = false;

	// Map block names to components
	/** @type {Record<string, any>} */
	const blockComponents = {
		policies: Policies
	};

	// Track which charts have data available
	// undefined = not yet loaded, true = has data, false = no data
	/** @type {Record<string, boolean | undefined>} */
	let chartVisibility = {};

	/** @param {string} chartId @param {CustomEvent<{ hasData: boolean }>} event */
	function handleDataAvailable(chartId, event) {
		chartVisibility[chartId] = event.detail.hasData;
	}

	// Staging: charts shown as one card with a switch (only one visible at a time).
	// Ids from the charts collection; the first chart of a group is shown first.
	const CHART_GROUPS = [
		['9a9153ea-7f9a-4109-afda-4c71b6b06664', '19ad92e0-430d-4ba9-8009-f7add39c85bb'], // Emissionen · Emissionsreduktionen nach Sektor
		['4c15342e-c329-4ab2-9748-205f35613a7e', '5987865b-488b-44ed-87fe-b9fe54d965b8'], // PV-Ausbau · PV-Arten
		['8ae5880b-3fc0-49cb-9ab1-8575a205a9cc', '55b3b57d-16e8-4873-9ef7-f9931c56136b'], // Batteriespeicher-Ausbau · Batteriespeichersysteme
		['ecb058fc-06c6-4092-b1a7-dccdf6736d46', '85bc4bc6-f8a7-4ee0-981e-2ed411097f19'], // Wind-Ausbau · Windkraft-Pipeline
		['1b519edc-a120-4519-a008-0e0cec99fe91', 'e8c13d08-089f-4782-844a-06b8f19e4d54'], // PKW-Antriebsarten · PKW-Entwicklung
		['68b0f853-b1b1-4120-aedd-87de58ea3209', 'b2b7fffc-48ed-4d5a-8d62-1e52114ea8b3'] // PKW-Dichte · PKW-Flächenverbrauch
	];

	// Staging: shorter chart names for the navigation only (left menu, switch); the chart cards keep their titles
	/** @type {Record<string, string>} */
	const NAV_TITLES = {
		'4c15342e-c329-4ab2-9748-205f35613a7e': 'Solar-Ausbau', // was PV-Ausbau
		'5987865b-488b-44ed-87fe-b9fe54d965b8': 'Solar-Anlagearten' // was PV-Arten
	};
	const chartTitle = (/** @type {string} */ id) =>
		NAV_TITLES[id] || data.chartSnapshots?.[id]?.title || id;

	// Staging: charts hidden behind "Mehr einblenden" at the end of their section
	const COLLAPSED_CHARTS = [
		'04ea455d-da02-4b74-9f8b-c0910e1d6843', // Endenergieverbrauch
		'f314e58a-8191-4162-a0d6-ba180b71899e', // Biomasse-Ausbau
		'83da4187-5bc5-4a5d-8624-559364db7a32', // Anteil erneuerbarer Strom am Stromverbrauch
		'007484c8-ab14-4f6e-966d-8ec5d0e91e43', // Erzeugungsleistung im Vergleich
		'bab99342-d1be-41ce-a1f9-93554e7f1f24', // ÖPNV-Angebot: Platzkilometer
		'd88601f8-40de-4753-beb1-a0e824aa048c' // Schnee: Historischer Verlauf
	];

	// Staging: order of charts (or groups, by any member id) within a section. Listed rows are
	// sorted among the places they already take; unlisted rows keep their place.
	const CHART_ORDER = [
		'4c15342e-c329-4ab2-9748-205f35613a7e', // PV
		'ecb058fc-06c6-4092-b1a7-dccdf6736d46', // Wind
		'8ae5880b-3fc0-49cb-9ab1-8575a205a9cc', // Batteriespeicher
		'1b519edc-a120-4519-a008-0e0cec99fe91', // PKW-Antriebsarten · PKW-Entwicklung
		'68b0f853-b1b1-4120-aedd-87de58ea3209' // PKW-Dichte · PKW-Flächenverbrauch
	];

	// Staging: charts moved to the end of their section (before the collapsed ones), in this order
	const CHARTS_LAST = [
		'bab99342-d1be-41ce-a1f9-93554e7f1f24', // ÖPNV-Angebot: Platzkilometer
		'd9f6b8a7-36b0-4be2-95b1-d5d3cfedf7ae' // Regionale Wertschöpfung (moved to Energie)
	];

	/** @param {ChartRow[]} rows */
	function orderRows(rows) {
		const rank = (/** @type {ChartRow} */ row) =>
			Math.min(...row.charts.map((c) => CHART_ORDER.indexOf(c.id)).filter((i) => i >= 0));
		const slots = rows.map((r, i) => (isFinite(rank(r)) ? i : -1)).filter((i) => i >= 0);
		const sorted = slots.map((i) => rows[i]).sort((a, b) => rank(a) - rank(b));
		const result = [...rows];
		slots.forEach((slot, k) => (result[slot] = sorted[k]));
		const lastRank = (/** @type {ChartRow} */ row) =>
			Math.min(...row.charts.map((c) => CHARTS_LAST.indexOf(c.id)).filter((i) => i >= 0));
		const last = result
			.filter((r) => isFinite(lastRank(r)))
			.sort((a, b) => lastRank(a) - lastRank(b));
		return [...result.filter((r) => !last.includes(r)), ...last];
	}

	// Sections whose collapsed charts are shown (section id → true)
	/** @type {Record<string, boolean>} */
	let expanded = {};

	/**
	 * Turn a section's charts into rows: a single chart, or a group at the place of its first member.
	 * Rows made only of collapsed charts go to the end and get `collapsed: true`.
	 */
	/** @param {SectionChart[]} charts */
	function chartRows(charts) {
		const ids = new Set(charts.map((c) => c.id));
		/** @type {ChartRow[]} */
		const rows = [];
		const done = new Set();
		for (const chart of charts) {
			if (done.has(chart.id)) continue;
			const group = CHART_GROUPS.find((g) => g.includes(chart.id));
			const members = group ? group.filter((id) => ids.has(id)) : [];
			if (members.length > 1) {
				members.forEach((id) => done.add(id));
				rows.push({
					key: members.join('|'),
					charts: members.map((id) => /** @type {SectionChart} */ (charts.find((c) => c.id === id)))
				});
			} else {
				rows.push({ key: chart.id, charts: [chart] });
			}
		}
		for (const row of rows)
			row.collapsed = row.charts.every((c) => COLLAPSED_CHARTS.includes(c.id));
		const ordered = orderRows(rows);
		return [...ordered.filter((r) => !r.collapsed), ...ordered.filter((r) => r.collapsed)];
	}

	// Selected chart per group (key → chart id)
	/** @type {Record<string, string>} */
	let activeChart = {};

	/** Id of a row: its first chart */
	const rowId = (/** @type {ChartRow} */ row) => row.key.split('|')[0];
	const rowAnchor = (/** @type {ChartRow} */ row) => `row-${rowId(row)}`;

	// Staging: chart titles per section for the left menu, including the ones behind
	// "Mehr einblenden" (picking one expands the section). Charts without data are left out.
	$: navSections = sections.map((section) => ({
		...section,
		items: chartRows(section.charts || []).flatMap((row) => {
			const shown = row.charts.filter((c) => chartVisibility[c.id] !== false);
			const activeId = (shown.find((c) => c.id === activeChart[row.key]) || shown[0])?.id;
			return shown.map((c) => ({
				id: c.id,
				rowKey: row.key,
				sectionId: section.id,
				collapsed: row.collapsed,
				closed: row.collapsed && !expanded[section.id],
				anchor: rowAnchor(row),
				title: chartTitle(c.id),
				shown: c.id === activeId
			}));
		})
	}));

	/** From the menu: select the chart in its group and scroll to its row */
	/** @param {{ id: string, rowKey: string, sectionId: string, collapsed?: boolean, anchor: string }} item */
	async function goToChart(item) {
		if (item.rowKey.includes('|')) activeChart[item.rowKey] = item.id;
		if (item.collapsed) expanded[item.sectionId] = true;
		await tick();
		const el = document.getElementById(item.anchor);
		if (!el) return;
		const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
		// Charts above the target load while the page scrolls and push it down: once the page
		// has settled, jump to the row's final position (a few times, as more charts load)
		const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
		for (const wait of [900, 600, 600, 600, 600, 600]) {
			await new Promise((resolve) => setTimeout(resolve, wait));
			if (Math.abs(el.getBoundingClientRect().top - margin) < 8) break;
			el.scrollIntoView({ behavior: 'auto', block: 'start' });
		}
	}

	/** Menu item of a chart, for links from elsewhere on the page (intro tiles) */
	$: chartItem = (/** @type {string} */ id) =>
		navSections.flatMap((s) => s.items).find((item) => item.id === id);

	/** Index of the section in view (from the Scroller) */
	/** @type {number} */
	let index;

	$: lang = $page.data.language?.code || 'de';
	$: regionDisplayName = data.page.layer_label
		? `${data.page.name} (${data.page.layer_label})`
		: data.page.name;
	// Staging: merge topics into one section here, without touching the Directus config.
	// The merged section takes the place, icon and block of its first member.
	/** @type {Array<{ id: string, members: string[], title: Record<string, string> }>} */
	const MERGED_SECTIONS = [
		{
			id: 'climate',
			members: ['temperature', 'snow'],
			title: { de: 'Klimatische Veränderungen', en: 'Changes in climate' }
		}
	];

	/** @param {SectionConfig[]} list @param {string} lang @returns {SectionConfig[]} */
	function mergeSections(list, lang) {
		let result = [...list];
		for (const merge of MERGED_SECTIONS) {
			const members = result.filter((s) => merge.members.includes(s.id));
			if (members.length < 2) continue;
			const merged = {
				...members[0],
				id: merge.id,
				title: merge.title[lang] || merge.title.de,
				description: members
					.map((s) => s.description)
					.filter(Boolean)
					.join(' '),
				charts: members.flatMap((s) => s.charts || [])
			};
			const at = result.indexOf(members[0]);
			result = result.filter((s) => !merge.members.includes(s.id));
			result.splice(at, 0, merged);
		}
		return result;
	}

	// Staging: new sections made of charts taken out of another section; placed right after it.
	/**
	 * @type {Array<{ id: string, from: string, charts: string[], title: Record<string, string>,
	 *   description: Record<string, string>, icon: string }>}
	 */
	const SPLIT_SECTIONS = [
		{
			id: 'land',
			from: 'mobility',
			charts: ['e256a6e2-e2d7-480a-984e-54fd3711650b'], // Neue Siedlungs- und Verkehrsfläche
			title: { de: 'Flächenverbrauch', en: 'Land use' },
			description: {
				de: 'Für neue Siedlungen und Straßen wird Jahr für Jahr Fläche bebaut und versiegelt. Wie viel ist es in {regionName}?',
				en: 'Every year, land is built over and sealed for new settlements and roads. How much is it in {regionName}?'
			},
			icon: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18"/><path d="M5 20v-6l4-3 4 3v6"/><path d="M9 20v-3"/><path d="M15 20v-9h4v9"/><path d="M3 8c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/></svg>'
		}
	];

	/** @param {SectionConfig[]} list @param {string} lang @returns {SectionConfig[]} */
	function splitSections(list, lang) {
		let result = [...list];
		for (const split of SPLIT_SECTIONS) {
			const source = result.find((s) => s.id === split.from);
			const charts = (source?.charts || []).filter((c) => split.charts.includes(c.id));
			if (!source || !charts.length) continue;
			const rest = {
				...source,
				charts: (source.charts || []).filter((c) => !split.charts.includes(c.id))
			};
			const created = {
				id: split.id,
				title: split.title[lang] || split.title.de,
				description: split.description[lang] || split.description.de,
				icon: split.icon,
				block: null,
				charts
			};
			const at = result.indexOf(source);
			result.splice(at, 1, rest, created);
		}
		return result;
	}

	// Staging: charts moved into another section, appended there in this order. A section left
	// without charts (and without a block) by a move is dropped.
	const MOVED_CHARTS = [
		{ chart: 'd9f6b8a7-36b0-4be2-95b1-d5d3cfedf7ae', to: 'energy' } // Regionale Wertschöpfung → Energie
	];

	/** @param {SectionConfig[]} list @returns {SectionConfig[]} */
	function moveCharts(list) {
		const result = list.map((s) => ({ ...s, charts: [...(s.charts || [])] }));
		const emptied = new Set();
		for (const move of MOVED_CHARTS) {
			const target = result.find((s) => s.id === move.to);
			const source = result.find((s) => s !== target && s.charts.some((c) => c.id === move.chart));
			const chart = source?.charts.find((c) => c.id === move.chart);
			if (!target || !source || !chart) continue;
			source.charts = source.charts.filter((c) => c !== chart);
			target.charts.push(chart);
			if (!source.charts.length && !source.block) emptied.add(source.id);
		}
		return result.filter((s) => !emptied.has(s.id));
	}

	// Sections from regionConfig, rearranged as above, with the {regionName} placeholder filled in
	$: sections = splitSections(
		moveCharts(mergeSections(data.regionConfig?.sections || [], lang)),
		lang
	).map((section) => ({
		...section,
		icon: SECTION_ICONS[section.id] || section.icon || null,
		description: section.description?.replace('{regionName}', regionDisplayName) || ''
	}));

	$: currentSection = sections[index];

	$: {
		if (currentSection && browser) {
			// Update the URL hash without scrolling
			const url = new URL(window.location.href);
			url.hash = currentSection.id;
			history.replaceState(null, '', url.toString());
		}
	}

	// JSON-LD: Place schema for the region
	$: langPrefix = lang === 'de' ? '' : `/${lang}`;
	$: placeLD = {
		'@context': 'https://schema.org',
		'@type': 'Place',
		name: data.page.name,
		description: data.content?.description || data.page.description || '',
		url: $page.url.href,
		...(data.page.center?.length === 2
			? {
					geo: {
						'@type': 'GeoCoordinates',
						latitude: parseFloat(data.page.center[1]),
						longitude: parseFloat(data.page.center[0])
					}
				}
			: {}),
		...(data.page.parents?.length
			? {
					containedInPlace: {
						'@type': 'Place',
						name: data.page.parents[0].name
					}
				}
			: {})
	};

	// JSON-LD: BreadcrumbList
	$: breadcrumbLD = {
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: [
			{
				'@type': 'ListItem',
				position: 1,
				name: 'Home',
				item: $page.url.origin + (langPrefix || '/')
			},
			{
				'@type': 'ListItem',
				position: 2,
				name: data.page.name
			}
		]
	};

	// JSON-LD: Dataset for each chart
	$: allCharts = (data.regionConfig?.sections || []).flatMap((s) => s.charts || []);
	$: datasetsLD =
		allCharts.length > 0
			? {
					'@context': 'https://schema.org',
					'@type': 'ItemList',
					name: `Klimadaten ${data.page.name}`,
					itemListElement: allCharts
						.map((c, i) => {
							const meta = data.chartSnapshots?.[c.id];
							if (!meta?.title) return null;
							return {
								'@type': 'ListItem',
								position: i + 1,
								item: {
									'@type': 'Dataset',
									name: meta.title,
									description: meta.heading ? meta.heading.replace(/<[^>]*>/g, '') : meta.title,
									url: `${$page.url.origin}${langPrefix}/charts/${c.id}?region=${data.page.id}`,
									spatialCoverage: data.page.name,
									isAccessibleForFree: true,
									inLanguage: lang,
									creator: {
										'@type': 'Organization',
										name: 'Klimadashboard'
									},
									license: 'https://creativecommons.org/licenses/by/4.0/'
								}
							};
						})
						.filter(Boolean)
				}
			: null;
</script>

<svelte:head>
	<meta name="robots" content="noindex, nofollow" />
	<title
		>{data.content?.metaTitle || `Klimadashboard ${data.page.name}`} | Klimadashboard.{PUBLIC_VERSION}</title
	>
	<meta name="description" content={data.content?.description || data.page.description} />
	<meta
		property="og:title"
		content={data.content?.metaTitle || `Klimadashboard ${data.page.name}`}
	/>
	<meta property="og:description" content={data.content?.description || data.page.description} />
	{@html serializeJsonLd(placeLD)}
	{@html serializeJsonLd(breadcrumbLD)}
	{#if datasetsLD}
		{@html serializeJsonLd(datasetsLD)}
	{/if}
</svelte:head>

<main>
	{#if !stagingBannerDismissed}
		<div
			class="sticky top-0 z-50 bg-yellow-400 dark:bg-yellow-500 text-black text-sm font-medium text-center py-2 px-4 flex items-center justify-center gap-3"
		>
			<span
				>Staging: neues Layout – <a
					href="{langPrefix}/regions/{data.page.slug?.split(',')[0].trim() || data.page.id}"
					class="underline">zur aktuellen Seite</a
				></span
			>
			<button
				onclick={() => (stagingBannerDismissed = true)}
				class="leading-none opacity-60 hover:opacity-100"
				aria-label="Banner schließen">✕</button
			>
		</div>
	{/if}
	<Scroller bind:index>
		<div slot="background"></div>
		<div slot="foreground">
			<Intro {data} />

			<IntroTiles
				tiles={data.introTiles}
				chartHref={(id) => {
					const item = chartItem(id);
					return item ? `#${item.anchor}` : null;
				}}
				onChart={(id) => {
					const item = chartItem(id);
					if (item) goToChart(item);
				}}
			/>

			<SectionQuestions {sections} {lang} />

			<Navigation sections={navSections} onChart={goToChart} />

			{#each sections as section, sectionIndex}
				<!-- Between sections: much more space than between charts, with a centred rule 60% as wide as the charts (charts are 7/12 on md+, so 35%) -->
				{#if sectionIndex > 0}
					<hr
						class="mx-auto mt-14 md:mt-16 w-[60%] md:w-[35%] border-t border-gray-300 dark:border-gray-700"
						aria-hidden="true"
					/>
				{/if}
				<section
					id={section.id}
					class="{sectionIndex > 0
						? 'mt-8 md:mt-10'
						: 'mt-10'} relative overflow-hidden scroll-mt-24"
				>
					<div>
						<div class="p-4">
							<!-- Section head: the topic icon sits in the title line, in the text colour (as in the menu) -->
							<h2 class="text-3xl text-center flex items-center justify-center gap-2.5">
								{#if section.icon}
									<span
										class="shrink-0 w-7 h-7 [&>svg]:w-full [&>svg]:h-full [&>svg]:stroke-[1.5]"
										aria-hidden="true">{@html section.icon}</span
									>
								{/if}
								<span>{section.title}</span>
							</h2>
							{#if section.description}
								<p class="text-lg text-center max-w-2xl mx-auto mt-2 leading-snug text-balance">
									{section.description}
								</p>
							{/if}
						</div>

						{#if section.charts && section.charts.length > 0}
							{@const visibleCharts = section.charts.filter((c) => chartVisibility[c.id] !== false)}
							{@const allChartsLoaded = section.charts.every(
								(c) => chartVisibility[c.id] !== undefined
							)}
							{@const allChartsHidden = allChartsLoaded && visibleCharts.length === 0}
							{#if allChartsHidden}
								<p class="text-sm text-gray-500 text-center py-8">
									{data.translations?.['status.noDataAvailable'] || 'Keine Daten verfügbar.'}
								</p>
							{:else}
								{@const rows = chartRows(section.charts)}
								{@const hiddenCount = rows
									.filter((r) => r.collapsed)
									.flatMap((r) => r.charts)
									.filter((c) => chartVisibility[c.id] !== false).length}
								{@const hasMore = hiddenCount > 0}
								<!-- One visualisation per row, centred, 7/12 of the page width on desktop (wider, so charts are less tall); span from the config is ignored -->
								{#snippet chartRow(/** @type {ChartRow} */ row)}
									{@const shown = row.charts.filter((c) => chartVisibility[c.id] !== false)}
									{@const active = shown.find((c) => c.id === activeChart[row.key]) || shown[0]}
									<!-- Rows with a switch get extra room above it, so it reads as the head of its chart, not the foot of the one above -->
									<div
										id={rowAnchor(row)}
										class="scroll-mt-24 flex flex-col {shown.length > 1 ? 'pt-6 gap-3' : 'gap-2'}"
									>
										{#if shown.length > 1}
											<div class="flex justify-center">
												<ChartSwitch
													label={shown.map((c) => chartTitle(c.id)).join(' / ')}
													items={shown.map((c) => ({ key: c.id, label: chartTitle(c.id) }))}
													active={active.id}
													idPrefix="switch-{rowId(row)}"
													onSelect={(key) => (activeChart[row.key] = key)}
												/>
											</div>
										{/if}
										{#each row.charts as chart (chart.id)}
											{#if chartVisibility[chart.id] !== false}
												<!-- Inactive charts of a group stay mounted (hidden), so they can report whether they have data -->
												{@const inGroup = shown.length > 1}
												<div
													class={chart.id === active?.id ? 'block' : 'hidden'}
													id={inGroup ? `switch-${rowId(row)}-panel-${chart.id}` : undefined}
													role={inGroup ? 'tabpanel' : undefined}
													aria-labelledby={inGroup
														? `switch-${rowId(row)}-tab-${chart.id}`
														: undefined}
												>
													<Chart
														id={chart.id}
														span={12}
														type="card"
														snapshot={data.chartSnapshots?.[chart.id]}
														on:dataAvailable={(e) => handleDataAvailable(chart.id, e)}
													/>
												</div>
											{/if}
										{/each}
									</div>
								{/snippet}
								<div class="m-1">
									<div class="md:w-7/12 md:mx-auto">
										<div class="grid grid-cols-1 gap-6">
											{#each rows.filter((r) => !r.collapsed) as row (row.key)}
												{@render chartRow(row)}
											{/each}
										</div>
										<!--
										Rows behind "Weitere Grafiken": always mounted (so the button only shows when they
										have data), their height animates 0fr → 1fr with a fade; the 24 px gap above them
										(pt-6) is inside the animated part. Closed content is inert (not focusable, hidden
										from screen readers). With reduced motion only the fade remains.
									-->
										{#if rows.some((r) => r.collapsed)}
											<div
												class="grid transition-[grid-template-rows,opacity] duration-500 ease-in-out motion-reduce:transition-opacity motion-reduce:duration-200 {expanded[
													section.id
												]
													? 'grid-rows-[1fr] opacity-100'
													: 'grid-rows-[0fr] opacity-0'}"
												inert={!expanded[section.id]}
											>
												<div class="min-h-0 overflow-hidden">
													<div class="pt-6 grid grid-cols-1 gap-6">
														{#each rows.filter((r) => r.collapsed) as row (row.key)}
															{@render chartRow(row)}
														{/each}
													</div>
												</div>
											</div>
										{/if}
										{#if hasMore}
											<div class="mt-6 flex justify-center">
												<!--
												Same shape language as the chart switch (40 px, 10 px radius); white with a hairline
												border and soft shadow so it reads as a button, the count as a small green badge.
											-->
												<button
													type="button"
													class="group h-10 pl-4 pr-3 flex items-center gap-2 rounded-[10px] border border-gray-200 bg-white text-[15px] font-medium text-gray-800 shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:bg-gray-50 hover:border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#28a889] transition-colors motion-reduce:transition-none dark:bg-gray-900! dark:border-gray-700! dark:text-gray-100! dark:hover:bg-gray-800!"
													aria-expanded={!!expanded[section.id]}
													aria-label={expanded[section.id]
														? 'Weniger anzeigen'
														: hiddenCount === 1
															? '1 weitere Grafik einblenden'
															: `${hiddenCount} weitere Grafiken einblenden`}
													onclick={() => (expanded[section.id] = !expanded[section.id])}
												>
													{#if expanded[section.id]}
														<span>Weniger anzeigen</span>
													{:else}
														<span>{hiddenCount === 1 ? 'Weitere Grafik' : 'Weitere Grafiken'}</span>
														<span
															class="min-w-5 h-5 px-1.5 rounded-full bg-[#dbf0e0] text-[#1d7a64] text-xs font-bold leading-5 text-center dark:bg-[#28a889]/20! dark:text-[#a3d58a]!"
															>{hiddenCount}</span
														>
													{/if}
													<svg
														viewBox="0 0 24 24"
														class="w-4 h-4 text-gray-500 group-hover:text-gray-800 dark:group-hover:text-white transition-transform motion-reduce:transition-none {expanded[
															section.id
														]
															? 'rotate-180'
															: ''}"
														fill="none"
														stroke="currentColor"
														stroke-width="2"
														stroke-linecap="round"
														stroke-linejoin="round"
														aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg
													>
												</button>
											</div>
										{/if}
									</div>
								</div>
							{/if}
						{/if}

						{#if section.block && blockComponents[section.block]}
							<div class="container space-y-4">
								<svelte:component this={blockComponents[section.block]} />
							</div>
						{/if}
					</div>
				</section>
			{/each}
		</div>
	</Scroller>

	<!--
		Staging: credits and related regions as wide as the charts (7/12 on md+). Their inner
		.container padding is dropped so they align with the chart cards; the region grid gets
		3 columns and smaller names, as 4 columns are too narrow at this width.
	-->
	<div
		class="m-1 md:w-7/12 md:mx-auto [&_.container]:px-0 [&_.container]:max-w-none md:[&_.grid]:grid-cols-3 md:[&_.grid_h3]:text-2xl"
	>
		<div id="credits"><Credits /></div>
		<div id="regions"><RelatedRegions {data} /></div>
	</div>
</main>

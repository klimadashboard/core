<!--
	Region page: intro (welcome, key figures, illustration), topic overview, then one section per
	topic. Sections, rows of charts and folded charts come from regions_config.page_layout
	(see getRegionConfig.ts); configs without it fall back to the sections relation.
-->
<script>
	import { withLayerLabel } from '$lib/utils/getRegion';
	import { fillRegionName } from '$lib/utils/regionPhrase';
	import { tick } from 'svelte';
	import { page } from '$app/stores';
	import Intro from './Intro.svelte';
	import Policies from '$lib/components/blocks/Policies.svelte';
	import StationPicker from '$lib/components/weather/StationPicker.svelte';
	import { PUBLIC_VERSION } from '$env/static/public';
	import Navigation from './Navigation.svelte';
	import SectionQuestions from './SectionQuestions.svelte';
	import RelatedRegions from './RelatedRegions.svelte';
	import Credits from './Credits.svelte';
	import SkinLogos from '$lib/components/SkinLogos.svelte';
	import Chart from '$lib/components/charts/index.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import { t } from '$lib/utils/t';
	import { serializeJsonLd } from '$lib/utils/jsonld';
	import { scrollToSettled } from '$lib/utils/scrollToSettled';

	export let data;

	/** @typedef {{ id: string }} SectionChart */
	/** @typedef {{ key: string, charts: SectionChart[], collapsed?: boolean }} ChartRow */
	/** @typedef {{ id: string, title: string, description?: string, question?: string, icon: string | null, block?: string | null, charts?: SectionChart[], rows: ChartRow[] }} SectionConfig */

	// Map block names to components
	/** @type {Record<string, any>} */
	const blockComponents = {
		policies: Policies
	};
	// Blocks rendered above the section's charts, because they control them
	/** @type {Record<string, any>} */
	const leadingBlockComponents = {
		weatherStation: StationPicker
	};

	// Track which charts have data available
	// undefined = not yet loaded, true = has data, false = no data
	/** @type {Record<string, boolean | undefined>} */
	let chartVisibility = {};

	/** @param {string} chartId @param {CustomEvent<{ hasData: boolean }>} event */
	function handleDataAvailable(chartId, event) {
		chartVisibility[chartId] = event.detail.hasData;
	}

	// Shorter chart names for the menu and switches (page_layout.chart_labels); the cards keep their titles
	const chartTitle = (/** @type {string} */ id) =>
		data.regionConfig?.chart_labels?.[id] || data.chartSnapshots?.[id]?.title || id;

	/**
	 * Column of the charts (and of credits and related regions): max-w-4xl (896 px), centred.
	 * From 1280 px the menu sits on the left (16 px + 240 px); below 1440 px a centred column
	 * would run under it, so there the column starts to the right of the menu instead.
	 */
	const COLUMN = 'max-w-4xl mx-auto xl:max-[1440px]:ml-[17rem] xl:max-[1440px]:mr-4';

	// Folded rows that were opened (row key → true)
	/** @type {Record<string, boolean>} */
	let open = {};

	// Selected chart per row with several charts (row key → chart id)
	/** @type {Record<string, string>} */
	let activeChart = {};

	/** Id of a row: its first chart */
	const rowId = (/** @type {ChartRow} */ row) => row.key.split('|')[0];
	const rowAnchor = (/** @type {ChartRow} */ row) => `row-${rowId(row)}`;

	// Chart titles per section for the menu, including folded ones (picking one opens it).
	// Charts without data are left out.
	$: navSections = sections.map((section) => ({
		...section,
		items: section.rows.flatMap((row) => {
			const shown = row.charts.filter((c) => chartVisibility[c.id] !== false);
			const activeId = (shown.find((c) => c.id === activeChart[row.key]) || shown[0])?.id;
			return shown.map((c) => ({
				id: c.id,
				rowKey: row.key,
				collapsed: row.collapsed,
				closed: row.collapsed && !open[row.key],
				anchor: rowAnchor(row),
				title: chartTitle(c.id),
				shown: c.id === activeId
			}));
		})
	}));

	/** From the menu or a tile: select the chart in its row, open the row if folded, scroll to it */
	/** @param {{ id: string, rowKey: string, collapsed?: boolean, anchor: string }} item */
	async function goToChart(item) {
		if (item.rowKey.includes('|')) activeChart[item.rowKey] = item.id;
		if (item.collapsed) open[item.rowKey] = true;
		await tick();
		const el = document.getElementById(item.anchor);
		if (el) scrollToSettled(el);
	}

	/** Open a folded row and move the focus into it (the card that opened it disappears) */
	/** @param {ChartRow} row */
	async function unfold(row) {
		open[row.key] = true;
		await tick();
		document.getElementById(rowAnchor(row))?.focus({ preventScroll: true });
	}

	/** Fold a row again; the focus goes back to its card */
	/** @param {ChartRow} row */
	async function fold(row) {
		open[row.key] = false;
		await tick();
		document.getElementById(`fold-${rowId(row)}`)?.focus();
	}

	/** Menu item of a chart, for links from elsewhere on the page (intro tiles) */
	$: chartItem = (/** @type {string} */ id) =>
		navSections.flatMap((s) => s.items).find((item) => item.id === id);

	$: lang = $page.data.language?.code || 'de';
	$: regionDisplayName = withLayerLabel(data.page.name, data.page.layer_label);
	$: regionPhraseInput = {
		name: regionDisplayName,
		layer: data.page.layer,
		layer_label: data.page.layer_label
	};

	// Sections from the region config (page_layout), with the {regionName} placeholder filled in.
	// Folded rows always come after the visible ones of their section (each group keeps its order).
	/** @type {SectionConfig[]} */
	$: sections = (data.regionConfig?.sections || []).map((/** @type {SectionConfig} */ section) => ({
		...section,
		description: fillRegionName(section.description, regionPhraseInput, lang),
		rows: section.rows && [
			...section.rows.filter((row) => !row.collapsed),
			...section.rows.filter((row) => row.collapsed)
		]
	}));

	/**
	 * Keep the URL hash on the entry in view (reported by the navigation), without scrolling.
	 * Only once a section has reached the 40 % line: a hash written during load made the router
	 * jump to it when hydration finished.
	 */
	function updateHash(/** @type {string} */ id) {
		const hash = document.getElementById(id) ? `#${id}` : '';
		if (window.location.hash === hash) return;
		const url = new URL(window.location.href);
		url.hash = hash;
		history.replaceState(history.state, '', url.toString());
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
	{#if !data.page.visible}
		<meta name="robots" content="noindex, nofollow" />
	{/if}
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
	<Intro
		{data}
		tiles={data.introTiles}
		chartHref={(id) => {
			const item = chartItem(id);
			return item ? `#${item.anchor}` : null;
		}}
		onChart={(id) => {
			const item = chartItem(id);
			if (item) goToChart(item);
		}}
		sectionOf={(id) =>
			navSections.find((s) => s.items.some((item) => item.id === id))?.id ??
			// weather-station tiles: the section with the station picker
			sections.find((s) => s.block === 'weatherStation')?.id ??
			null}
		onSection={(id) => {
			const el = document.getElementById(id);
			if (!el) return;
			updateHash(id);
			scrollToSettled(el);
		}}
	/>

	<SectionQuestions
		{sections}
		regionName={data.page.name}
		regionLayer={data.page.layer}
		regionLayerLabel={data.page.layer_label}
	/>

	<Navigation sections={navSections} onChart={goToChart} onSection={updateHash} />

	{#each sections as section, sectionIndex}
		<section
			id={section.id}
			class="{sectionIndex > 0 ? 'mt-16 md:mt-24' : 'mt-10'} relative overflow-hidden scroll-mt-24"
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

				{#if section.block && leadingBlockComponents[section.block]}
					<!-- Controls for the section's charts (e.g. the weather station) sit above them -->
					<div class="{COLUMN} px-4 mb-6">
						<svelte:component this={leadingBlockComponents[section.block]} />
					</div>
				{/if}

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
						<!-- One visualisation per row in the chart column (COLUMN); span from the config is ignored -->
						{#snippet chartRow(/** @type {ChartRow} */ row, /** @type {boolean} */ anchored)}
							{@const shown = row.charts.filter((c) => chartVisibility[c.id] !== false)}
							{@const active = shown.find((c) => c.id === activeChart[row.key]) || shown[0]}
							<!-- Rows with a switch get extra room above it, so it reads as the head of its chart, not the foot of the one above -->
							<div
								id={anchored ? rowAnchor(row) : undefined}
								class="scroll-mt-24 flex flex-col {shown.length > 1 ? 'pt-6 gap-3' : 'gap-2'}"
							>
								{#if shown.length > 1}
									<div class="flex justify-center">
										<!-- Same switch as elsewhere on the dashboard -->
										<Switch
											accent="#1d7a64"
											label={shown.map((c) => chartTitle(c.id)).join(' / ')}
											views={shown.map((c) => ({ key: c.id, label: chartTitle(c.id) }))}
											activeView={active.id}
											panelPrefix="switch-{rowId(row)}"
											on:itemClick={(e) => (activeChart[row.key] = e.detail)}
										/>
									</div>
								{/if}
								{#each row.charts as chart (chart.id)}
									{#if chartVisibility[chart.id] !== false}
										<!-- Inactive charts of a row stay mounted (hidden), so they can report whether they have data -->
										{@const inGroup = shown.length > 1}
										<div
											class={chart.id === active?.id ? 'block' : 'hidden'}
											id={inGroup ? `tabpanel-switch-${rowId(row)}-${chart.id}` : undefined}
											role={inGroup ? 'tabpanel' : undefined}
											aria-labelledby={inGroup ? `tab-switch-${rowId(row)}-${chart.id}` : undefined}
										>
											<Chart
												id={chart.id}
												span={12}
												type="card"
												headingLevel={3}
												snapshot={data.chartSnapshots?.[chart.id]}
												on:dataAvailable={(e) => handleDataAvailable(chart.id, e)}
											/>
										</div>
									{/if}
								{/each}
							</div>
						{/snippet}
						<div class="m-1">
							<div class="{COLUMN} grid grid-cols-1 gap-6">
								{#each section.rows as row (row.key)}
									{#if !row.collapsed}
										{@render chartRow(row, true)}
									{:else if row.charts.some((c) => chartVisibility[c.id] !== false)}
										{@const isOpen = !!open[row.key]}
										{@const titles = row.charts
											.filter((c) => chartVisibility[c.id] !== false)
											.map((c) => data.chartSnapshots?.[c.id]?.title || chartTitle(c.id))}
										<!--
													Folded chart: a card like the chart cards with only the eyebrow (chart
													title) and an arrow; it opens the chart in its place. The chart is
													mounted while folded (so a chart without data never offers itself),
													its height animates 0fr → 1fr; closed content is inert.
												-->
										<div id={rowAnchor(row)} tabindex="-1" class="scroll-mt-24 focus:outline-none">
											{#if !isOpen}
												<button
													type="button"
													id="fold-{rowId(row)}"
													class="group w-full flex items-center justify-between gap-4 text-left rounded-xl border border-gray-200 bg-white px-4 py-4 sm:px-5 hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors motion-reduce:transition-none dark:bg-gray-900! dark:border-gray-800! dark:hover:border-gray-600!"
													aria-expanded="false"
													aria-controls="folded-{rowId(row)}"
													onclick={() => unfold(row)}
												>
													<span class="flex items-center gap-2.5">
														<span
															class="kd-card-title md:text-lg font-bold text-gray-900 dark:text-white leading-tight text-balance"
															>{titles.join(' / ')}</span
														>
													</span>
													<span
														class="shrink-0 w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 text-gray-700 group-hover:bg-gray-200 group-hover:text-gray-900 transition-colors motion-reduce:transition-none dark:bg-gray-800 dark:text-gray-300 dark:group-hover:bg-gray-700 dark:group-hover:text-white"
														aria-hidden="true"
													>
														<svg
															viewBox="0 0 24 24"
															class="w-4 h-4 transition-transform group-hover:translate-y-0.5 motion-reduce:transition-none"
															fill="none"
															stroke="currentColor"
															stroke-width="2"
															stroke-linecap="round"
															stroke-linejoin="round"><path d="m6 9 6 6 6-6" /></svg
														>
													</span>
													<span class="sr-only">{t(data.translations, 'ui.region.showChart')}</span>
												</button>
											{/if}
											<div
												id="folded-{rowId(row)}"
												class="grid transition-[grid-template-rows,opacity] duration-500 ease-in-out motion-reduce:transition-opacity motion-reduce:duration-200 {isOpen
													? 'grid-rows-[1fr] opacity-100'
													: 'grid-rows-[0fr] opacity-0'}"
												inert={!isOpen}
											>
												<div class="min-h-0 overflow-hidden">
													{@render chartRow(row, false)}
													<div class="mt-3 flex justify-center">
														<button
															type="button"
															class="group pl-3.5 pr-2.5 py-1.5 flex items-center gap-2 rounded-full border border-gray-200 bg-gray-100 text-sm font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-200/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors motion-reduce:transition-none dark:bg-gray-800! dark:border-gray-700! dark:text-gray-300! dark:hover:text-white! dark:hover:bg-gray-700!"
															aria-expanded="true"
															aria-controls="folded-{rowId(row)}"
															onclick={() => fold(row)}
														>
															<span>{t(data.translations, 'ui.region.hideChart')}</span>
															<svg
																viewBox="0 0 24 24"
																class="w-4 h-4 rotate-180 text-gray-500 group-hover:text-gray-800 dark:group-hover:text-white"
																fill="none"
																stroke="currentColor"
																stroke-width="2"
																stroke-linecap="round"
																stroke-linejoin="round"
																aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg
															>
														</button>
													</div>
												</div>
											</div>
										</div>
									{/if}
								{/each}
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

	<!--
		Credits and related regions as wide as the charts (COLUMN). Their inner
		.container padding is dropped so they align with the chart cards; the region grid gets
		3 columns and smaller names, as 4 columns are too narrow at this width.
	-->
	<div
		class="m-1 {COLUMN} [&_.container]:px-0 [&_.container]:max-w-none md:[&_.grid]:grid-cols-3 md:[&_.grid_h3]:text-2xl"
	>
		<!-- Partner and funding logos of a design skin, set in regions_config.page_layout.skin_logos -->
		{#if data.regionConfig?.footer_logos?.length}
			<section id="partners" class="text-sm container my-4" aria-labelledby="partners-heading">
				<h3 id="partners-heading" class="border-b border-b-current/20 pb-1 mb-3">Partner und Förderung</h3>
				<SkinLogos logos={data.regionConfig.footer_logos} />
			</section>
		{/if}
		<div id="credits"><Credits /></div>
		<div id="regions"><RelatedRegions {data} /></div>
	</div>
</main>

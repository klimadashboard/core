<!-- $lib/components/charts/Card.svelte -->
<script lang="ts">
	import { onMount, createEventDispatcher } from 'svelte';
	import SkinLogos from '$lib/components/SkinLogos.svelte';
	import { fade } from 'svelte/transition';
	import { page } from '$app/state';
	import { PUBLIC_VERSION } from '$env/static/public';

	import { snapdom, preCache } from '@zumer/snapdom';
	import { Table } from '$lib/components/charts/primitives';
	import SnapshotContent from './SnapshotContent.svelte';
	import { exportCSV, exportJSON, exportXLSX } from '$lib/components/charts/utils/export';
	import RegionProvider from '$lib/components/charts/context/RegionProvider.svelte';
	import EmbedModal from '$lib/components/charts/EmbedModal.svelte';
	import RegionMapView from '$lib/components/charts/regionMap/RegionMapView.svelte';
	import ChargingMap from '$lib/components/charts/custom/chargingInfrastructure/ChargingMap.svelte';
	import CardTabs from '$lib/components/charts/CardTabs.svelte';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import ChartMap from '$lib/components/charts/ChartMap.svelte';
	import { provideChartSettings } from '$lib/components/charts/context/chartSettings';
	import { provideChartMap } from '$lib/components/charts/context/chartMap';
	import type { ChartData } from '$lib/components/charts/types';
	import { t } from '$lib/utils/t';
	import { chartSvgAlt } from '$lib/utils/chartSvgAlt';
	import { getSkin } from '$lib/skins';
	import {
		resolveRegionPrepositions,
		withRegionPhrases,
		lookupPlaceholder
	} from '$lib/utils/regionPhrase';

	export let chart: any;
	export let span = 12;
	export let mapLayerId: string | null = null;
	export let regionId: string | null = null;
	export let expandContent: boolean = false;
	export let snapshot: any = null;
	/** Level of the card title (2 = h2); under a section h2 (region page) pass 3 (WCAG 1.3.1) */
	export let headingLevel = 2;

	const dispatch = createEventDispatcher();

	let cardEl: HTMLElement;
	let contentEl: HTMLElement;
	let panelsEl: HTMLElement;
	let isVisible = false;
	let isLoading = true;
	let activeTab: 'chart' | 'map' | 'table' | 'text' = 'chart';
	let chartData: ChartData | null = null;
	// The chart could not load its data (onChartData(null, true)): not the same as having none
	let chartFailed = false;
	let showDownloadMenu = false;
	let showEmbedModal = false;
	// Fixed height for the info text, same as the table: deriving it from the card's current
	// height made it tiny when coming from a low chart (and larger when coming from the table)
	const textPanelMaxHeight = 400;

	// Controls a chart wraps in <ChartSettings> show up in the settings area
	const chartSettings = provideChartSettings();
	// A map a chart wraps in <ChartMap> shows up in the "Karte" tab
	const chartMap = provideChartMap();

	// Charts that are only a map: their first tab reads »Karte« (with the map icon) instead of »Grafik«
	const mapOnlyCharts = ['lngMap', 'coalMap', 'mobilityMap', 'renewablesWindMap'];
	$: isMapOnlyChart = mapOnlyCharts.includes(chart.custom_sveltestring);

	// Charts that support the 'view' option (simple view)
	const chartsWithViewOption = ['heatingRegions'];
	$: hasViewOption =
		chart.custom_sveltestring && chartsWithViewOption.includes(chart.custom_sveltestring);

	$: currentRegionId = page.data.page?.id || chartData?.meta?.region?.id || null;
	$: isEmbedRoute = page.url.pathname.startsWith('/embed/');
	$: urlRegionId = page.url.searchParams.get('region');
	$: embedHideTitle = isEmbedRoute && page.url.searchParams.get('notitle') === 'true';
	$: skin = isEmbedRoute ? getSkin(page.url.searchParams.get('skin')) : null;
	$: compactAttribution = !!skin?.logos?.length && skin.attribution !== 'full';
	$: regionSlug = isEmbedRoute ? (page.data.regionSlug ?? null) : null;
	// Skins can credit a fixed Klimadashboard site (e.g. .de for a German partner on any server)
	$: siteVersion = skin?.site ?? PUBLIC_VERSION;

	$: logoHref =
		isEmbedRoute && urlRegionId
			? `https://klimadashboard.${siteVersion}/regions/${regionSlug || urlRegionId}`
			: `https://klimadashboard.${siteVersion}`;

	function handleClickOutside(e: MouseEvent) {
		if (showDownloadMenu && !(e.target as HTMLElement).closest('.download-menu')) {
			showDownloadMenu = false;
		}
	}

	// Replace {{#if key}}, {{#if not key}}, {{#if key == "value"}}, and {{placeholder}} in text
	function resolveText(
		raw: string | undefined,
		placeholders: Record<string, any> | undefined
	): string {
		if (!raw || !placeholders) return raw || '';
		// "in {{regionName}}" → "in der Metropolregion Nürnberg" / "im Landkreis Fürth"
		// (see $lib/utils/regionPhrase.ts)
		raw = resolveRegionPrepositions(raw);
		// Match both straight quotes and HTML-encoded &quot; (rich text editors encode quotes)
		let result = raw.replace(
			/\{\{#if\s+(?:(not\s+)?(\w+)|(\w+)\s*==\s*(?:"|&quot;)(.*?)(?:"|&quot;))\}\}([\s\S]*?)\{\{\/if\}\}/g,
			(
				_: string,
				negation: string | undefined,
				key: string | undefined,
				eqKey: string | undefined,
				eqVal: string | undefined,
				content: string
			) => {
				if (eqKey !== undefined) {
					return String(placeholders[eqKey] ?? '') === eqVal ? content : '';
				}
				const value = placeholders[key!];
				const show = negation ? !value : !!value;
				return show ? content : '';
			}
		);
		result = result.replace(/\{\{([\w-]+)\}\}/g, (_: string, k: string) => {
			const v = lookupPlaceholder(placeholders, k);
			return v !== undefined ? String(v) : `{{${k}}}`;
		});
		return result;
	}

	$: resolvedPlaceholders = withRegionPhrases(
		{
			...chartData?.placeholders,
			regionId: currentRegionId ?? regionId ?? ''
		},
		page.data.language?.code
	);
	// Set once the chart has reported its data (or that it has none). Its placeholders that are
	// still open then stay open: a headline about data that is not there is left out, rather than
	// shown with {{gaps}} or hidden behind a skeleton that never ends.
	let chartReported = false;
	const UNRESOLVED = /\{\{[\w-]+\}\}/g;

	$: rawHeading = chartData?.heading ?? resolveText(chart.content?.heading, resolvedPlaceholders);
	$: heading = chartReported && hasUnresolvedPlaceholders(rawHeading) ? '' : rawHeading;
	$: text = chartData?.text ?? settle(resolveText(chart.content?.text, resolvedPlaceholders), chartReported);
	$: methods = settle(resolveText(chart.content?.methods, resolvedPlaceholders), chartReported);
	$: title = settle(resolveText(chart.content?.title, resolvedPlaceholders), chartReported);

	// Check if text still contains unresolved placeholders like {{key}}
	function hasUnresolvedPlaceholders(text: string | undefined): boolean {
		if (!text) return false;
		return /\{\{[\w-]+\}\}/.test(text);
	}

	/** Once the chart has reported, open placeholders are dropped from the text */
	function settle(text: string, reported: boolean): string {
		if (!reported || !hasUnresolvedPlaceholders(text)) return text;
		return text.replace(UNRESOLVED, '').replace(/ +([.,;:])/g, '$1');
	}

	// Show skeleton until timer elapsed AND no unresolved placeholders remain
	$: showSkeleton =
		isLoading ||
		(!chartReported && (hasUnresolvedPlaceholders(heading) || hasUnresolvedPlaceholders(title)));

	$: showTable = chartData?.table && chartData.table.rows.length > 0;
	$: showText = !!text || !!methods;
	$: allowDataDownload = chartData?.allowDataDownload !== false;
	$: hasData = chartData?.hasData ?? (chartData?.raw && chartData.raw.length > 0);

	// A chart that reported no data at all (null) has none for this region either: the region
	// page leaves its card out instead of showing an empty shell
	// A load error keeps the card: the reader sees the chart's error message instead of a gap.
	$: if (chartData !== null) {
		dispatch('dataAvailable', { hasData });
	} else if (chartFailed) {
		dispatch('dataAvailable', { hasData: true });
	} else if (chartReported) {
		dispatch('dataAvailable', { hasData: false });
	}
	// without data its placeholders stay empty ("Quelle: ,"): no source line for a failed load
	$: source = chartFailed
		? undefined
		: settle(
				resolveText(
					(chart.content?.source || chartData?.meta?.source || '').replace(
						/^<p>([\s\S]*?)<\/p>\s*$/m,
						'$1'
					),
					resolvedPlaceholders
				),
				chartReported
			) || undefined;

	$: note = chartData?.meta?.note;

	// "Karte" tab: charts opt in via chartData.map. Remember it, so the tab doesn't vanish
	// while a chart-internal view (e.g. the wind turbine map) reports data without it.
	let mapConfig: { energy: string } | null = null;
	$: if (chartData?.map) mapConfig = chartData.map;
	$: hasMap = !!mapConfig || !!$chartMap;
	// <ChartMap default>: open the map tab first, unless the reader already picked a tab
	let tabPicked = false;
	let mapDefaultApplied = false;
	$: if ($chartMap?.isDefault && !tabPicked && !mapDefaultApplied) {
		mapDefaultApplied = true;
		activeTab = 'map';
	}
	// The chart's map can go away (e.g. while it reloads for another region)
	$: if (activeTab === 'map' && !hasMap) activeTab = 'chart';
	// Mount the map on first open only, then keep it (and its state) around
	let mapOpened = false;
	$: if (activeTab === 'map') mapOpened = true;

	// Download menu sections (data-driven)
	$: downloadSections = [
		...(allowDataDownload
			? [
					{
						heading: t(page.data.translations, 'ui.card.data') || 'Data',
						items: [
							{
								format: 'CSV',
								label: t(page.data.translations, 'ui.card.tabTable'),
								handler: handleExportCSV
							},
							...(showTable
								? [
										{
											format: 'XLSX',
											label: t(page.data.translations, 'ui.card.tabTable'),
											handler: handleExportXLSX
										}
									]
								: []),
							{
								format: 'JSON',
								label: t(page.data.translations, 'ui.card.rawData'),
								handler: handleExportJSON
							}
						]
					}
				]
			: []),
		{
			heading: t(page.data.translations, 'ui.card.image') || 'Image',
			items: [
				{
					format: 'PNG',
					label: t(page.data.translations, 'ui.card.imageRaster') || 'Raster',
					handler: (e: MouseEvent) => handleImage(e, 'png')
				},
				{
					format: 'JPEG',
					label: `${t(page.data.translations, 'ui.card.imageRaster') || 'Raster'}`,
					handler: (e: MouseEvent) => handleImage(e, 'jpeg')
				},
				{
					format: 'SVG',
					label: t(page.data.translations, 'ui.card.imageVector') || 'Vector',
					handler: (e: MouseEvent) => handleImage(e, 'svg')
				}
			]
		}
	];

	// Tab configuration
	type TabId = 'chart' | 'map' | 'table' | 'text';
	const svgIcon = (d: string) =>
		`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${d}</svg>`;
	const tabIcons: Record<TabId, string> = {
		chart: svgIcon(
			'<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>'
		),
		map: svgIcon(
			'<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>'
		),
		table: svgIcon(
			'<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/>'
		),
		text: svgIcon(
			'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>'
		)
	};
	// Name for chart SVGs without one of their own (see chartSvgAlt): title, headline, where the values are
	$: svgAltLabel = [
		title || chart.content?.title,
		String(heading || '')
			.replace(/<[^>]*>/g, '')
			.replace(/\s+/g, ' ')
			.trim(),
		showTable && !expandContent
			? (page.data.translations?.['ui.card.valuesInTable'] ??
				(String(page.data.language?.code ?? 'de').startsWith('de')
					? 'Alle Werte im Tab „Tabelle“'
					: 'All values in the “Table” tab'))
			: ''
	]
		.filter(Boolean)
		.join('. ')
		.replace(/\.\./g, '.')
		.replace(/\{\{[^}]*\}\}/g, '');

	$: mapTabLabel =
		page.data.translations?.['ui.card.tabMap'] ?? page.data.translations?.['ui.card.map'] ?? 'Karte';
	$: tabs = [
		{
			id: 'chart' as TabId,
			label: isMapOnlyChart ? mapTabLabel : t(page.data.translations, 'ui.card.tabChart'),
			show: true
		},
		{
			id: 'map' as TabId,
			label: mapTabLabel,
			show: hasMap
		},
		{
			id: 'table' as TabId,
			label: t(page.data.translations, 'ui.card.tabTable'),
			show: showTable && !expandContent
		},
		{
			id: 'text' as TabId,
			label: t(page.data.translations, 'ui.card.tabInfo'),
			show: showText && !expandContent
		}
	]
		.filter((tab) => tab.show)
		.map((tab) => ({
			...tab,
			key: tab.id,
			icon: tabIcons[tab.id === 'chart' && isMapOnlyChart ? 'map' : tab.id]
		}));

	// Chart settings apply to the chart and its table, not to the map or the info text
	$: showChartSettings =
		$chartSettings.some((s) => activeTab === 'chart' || (activeTab === 'table' && !s.chartOnly));

	let liveTabLabel = '';
	$: settingsLabel = page.data.translations?.['ui.card.settings'] ?? 'Einstellungen';

	onMount(() => {
		const obs = new IntersectionObserver(
			(entries) => {
				if (entries[0].isIntersecting && !isVisible) {
					isVisible = true;
					obs.unobserve(cardEl);
					setTimeout(() => (isLoading = false), 100);
				}
			},
			{ rootMargin: '100px', threshold: 0.01 }
		);
		if (cardEl) obs.observe(cardEl);

		document.addEventListener('click', handleClickOutside);

		return () => {
			obs.disconnect();
			document.removeEventListener('click', handleClickOutside);
		};
	});

	function handleClick(e: MouseEvent) {
		if ((e.target as HTMLElement).closest('.no-card-click')) return;
		dispatch('click');
	}

	function setTab(tab: TabId) {
		tabPicked = true;
		activeTab = tab;
		liveTabLabel = tabs.find((t) => t.id === tab)?.label || '';
		if (tab !== 'chart') window.rybbit?.event('Chart Tab', { tab, chart: chart.id });
	}

	function handleExportCSV(e: MouseEvent) {
		e.stopPropagation();
		if (chartData?.table) exportCSV(chartData.table, chartData.meta?.region?.codeShort);
		window.rybbit?.event('Chart Download', { format: 'csv', chart: chart.id });
		showDownloadMenu = false;
	}

	async function handleExportXLSX(e: MouseEvent) {
		e.stopPropagation();
		showDownloadMenu = false;
		if (!chartData?.table) return;
		const dataRegionId = chartData.meta?.region?.id;
		const permalink = `${window.location.origin}/charts/${chart.id}${dataRegionId ? `?region=${dataRegionId}` : ''}`;
		try {
			await exportXLSX(
				chartData.table,
				{
					title: title || heading,
					source,
					updateDate: chartData.meta?.updateDate,
					region: chartData.meta?.region?.name,
					methods,
					url: permalink,
					lang: page.data.language?.code
				},
				chartData.meta?.region?.codeShort
			);
			window.rybbit?.event('Chart Download', { format: 'xlsx', chart: chart.id });
		} catch (err) {
			console.error('XLSX export failed:', err);
		}
	}

	function handleExportJSON(e: MouseEvent) {
		e.stopPropagation();
		if (chartData?.raw)
			exportJSON(
				chartData.raw,
				chartData.table?.filename || 'data',
				chartData.meta?.region?.codeShort
			);
		window.rybbit?.event('Chart Download', { format: 'json', chart: chart.id });
		showDownloadMenu = false;
	}

	function toggleDownloadMenu(e: MouseEvent) {
		e.stopPropagation();
		showDownloadMenu = !showDownloadMenu;
	}

	function openEmbedModal(e: MouseEvent) {
		e.stopPropagation();
		window.rybbit?.event('Chart Embed', { action: 'opened', chart: chart.id });
		showEmbedModal = true;
	}

	// Sanitize a resolved title for use as a downloaded filename: strip characters
	// that are invalid (or awkward) in filenames on common filesystems.
	function sanitizeFilename(name: string): string {
		return name
			.replace(/[/\\:*?"<>|]/g, '')
			.replace(/\s+/g, ' ')
			.trim();
	}

	function buildVectorSvg(): Blob | null {
		// Find the D3 chart SVG (inside .chart-container, not the logo or other SVGs)
		const chartContainer = contentEl.querySelector('.chart-container');
		const chartSvg = chartContainer?.querySelector('svg') as SVGElement | null;
		if (!chartSvg) return null;

		// Walk original + clone in parallel, inlining computed presentation styles
		function walkStyles(src: Element, dst: Element) {
			if (src instanceof SVGElement) {
				const cs = window.getComputedStyle(src);
				const color = cs.getPropertyValue('color');
				const props = [
					'fill',
					'fill-opacity',
					'fill-rule',
					'stroke',
					'stroke-width',
					'stroke-dasharray',
					'stroke-dashoffset',
					'stroke-opacity',
					'stroke-linecap',
					'stroke-linejoin',
					'opacity',
					'font-family',
					'font-size',
					'font-weight',
					'font-style',
					'text-anchor',
					'dominant-baseline',
					'shape-rendering'
				];
				const styles: string[] = [];
				for (const p of props) {
					let v = cs.getPropertyValue(p);
					if (v === 'currentColor') v = color;
					// getComputedStyle resolves a fragment-only reference like
					// fill="url(#gradientId)" to an absolute URL tied to this document
					// (e.g. url("https://.../charts/foo#gradientId")). Once the clone is
					// serialized into a standalone SVG, that absolute reference no longer
					// resolves, so the paint server lookup fails and fill falls back to
					// black. Re-fragment it back down to url(#id) so it keeps resolving
					// against the exported document's own <defs>.
					const urlMatch = v.match(/^url\((['"]?)(.*?)\1\)$/);
					if (urlMatch) {
						const hashIndex = urlMatch[2].indexOf('#');
						if (hashIndex !== -1) v = `url(${urlMatch[2].slice(hashIndex)})`;
					}
					if (v) styles.push(`${p}:${v}`);
				}
				if (styles.length) (dst as SVGElement).setAttribute('style', styles.join(';'));
			}
			const sc = Array.from(src.children);
			const dc = Array.from(dst.children);
			for (let i = 0; i < sc.length; i++) if (dc[i]) walkStyles(sc[i], dc[i]);
		}

		const cloned = chartSvg.cloneNode(true) as SVGElement;
		walkStyles(chartSvg, cloned);
		cloned.querySelectorAll('[data-share-ignore]').forEach((el) => el.remove());

		const escXml = (s: string) =>
			s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
		const stripTags = (s: string) => s.replace(/<[^>]+>/g, '');

		const cw = parseInt(cloned.getAttribute('width') || '0');
		const ch = parseInt(cloned.getAttribute('height') || '0');
		if (!cw || !ch) return null;

		const PADDING = 20;
		const svgWidth = cw + PADDING * 2;
		let yOffset = PADDING;
		const parts: string[] = [];

		const titleText = title || chart.content?.title;
		if (titleText) {
			parts.push(
				`<text x="${PADDING}" y="${yOffset + 16}" font-family="Barlow, sans-serif" font-size="16" font-weight="bold" fill="#111827">${escXml(titleText)}</text>`
			);
			yOffset += 32;
		}

		if (heading) {
			const headingText = stripTags(heading).trim();
			if (headingText) {
				// Word-wrap: SVG <text> has no native wrapping, split into <tspan> lines
				const headingFontSize = 20;
				const maxLineWidth = svgWidth - PADDING * 2;
				const avgCharWidth = headingFontSize * 0.52;
				const words = headingText.split(' ');
				const lines: string[] = [];
				let line = '';
				for (const word of words) {
					const candidate = line ? `${line} ${word}` : word;
					if (candidate.length * avgCharWidth > maxLineWidth && line) {
						lines.push(line);
						line = word;
					} else {
						line = candidate;
					}
				}
				if (line) lines.push(line);

				const lineHeight = headingFontSize * 1.3;
				const tspans = lines
					.map(
						(l, i) => `<tspan x="${PADDING}" dy="${i === 0 ? 0 : lineHeight}">${escXml(l)}</tspan>`
					)
					.join('');
				parts.push(
					`<text x="${PADDING}" y="${yOffset + headingFontSize}" font-family="Barlow, sans-serif" font-size="${headingFontSize}" fill="#111827">${tspans}</text>`
				);
				yOffset += lines.length * lineHeight + 10;
			}
		}

		// Embed the cloned chart SVG as a nested <svg> element
		cloned.setAttribute('x', String(PADDING));
		cloned.setAttribute('y', String(yOffset));
		parts.push(new XMLSerializer().serializeToString(cloned));
		yOffset += ch + 12;

		if (source) {
			const sourceText = stripTags(source).trim();
			if (sourceText) {
				parts.push(
					`<text x="${PADDING}" y="${yOffset + 12}" font-family="Barlow, sans-serif" font-size="11" fill="#6b7280">${escXml(sourceText)}</text>`
				);
				yOffset += 20;
			}
		}

		const svgHeight = yOffset + PADDING;
		const doc = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}">
  <rect width="${svgWidth}" height="${svgHeight}" fill="white"/>
  ${parts.join('\n  ')}
</svg>`;

		return new Blob([doc], { type: 'image/svg+xml' });
	}

	async function handleImage(e: MouseEvent, type: 'png' | 'jpeg' | 'svg' = 'png') {
		e.stopPropagation();
		if (!contentEl) return;

		try {
			const base = window.location.origin;
			const condensedFont = `${base}/fonts/barlow-condensed-v13-latin-regular.woff2`;
			const condensedFontBold = `${base}/fonts/barlow-condensed-v13-latin-800.woff2`;

			const localFonts = [
				{ family: 'Barlow', src: `${base}/fonts/barlow-v12-latin-regular.woff2`, weight: '400' },
				{ family: 'Barlow', src: `${base}/fonts/barlow-v12-latin-200.woff2`, weight: '200' },
				{ family: 'Barlow', src: `${base}/fonts/barlow-v12-latin-600.woff2`, weight: '600' },
				{ family: 'Barlow Condensed', src: condensedFont, weight: '400' },
				{ family: 'Barlow Condensed', src: condensedFont, weight: '500' },
				{ family: 'Barlow Condensed', src: condensedFontBold, weight: '700' },
				{ family: 'Barlow Condensed', src: condensedFontBold, weight: '800' }
			];

			// Use the already-resolved title (placeholders like {{regionName}} interpolated,
			// same value shown in the card header) instead of the raw CMS string, which
			// would otherwise leak literal "{{placeholder}}" text into the downloaded filename.
			const filename = sanitizeFilename(title || chart.content?.title || 'chart') || 'chart';
			let blob: Blob;

			if (type === 'svg') {
				// Try to build a true vector SVG from the D3 chart elements.
				// Fall back to a canvas-embedded SVG for non-SVG charts (stat cards etc.).
				const vectorBlob = buildVectorSvg();
				if (vectorBlob) {
					blob = vectorBlob;
				} else {
					await preCache(contentEl, { embedFonts: true, localFonts });
					const result = await snapdom(contentEl, {
						scale: 2,
						embedFonts: true,
						cache: 'full',
						localFonts,
						filter: (el) => !(el as HTMLElement).dataset?.shareIgnore
					});
					const canvas = await result.toCanvas();
					const png = canvas.toDataURL('image/png');
					const w = canvas.width,
						h = canvas.height;
					blob = new Blob(
						[
							`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><image href="${png}" width="${w}" height="${h}"/></svg>`
						],
						{ type: 'image/svg+xml' }
					);
				}
			} else {
				await preCache(contentEl, { embedFonts: true, localFonts });
				const result = await snapdom(contentEl, {
					scale: 2,
					embedFonts: true,
					cache: 'full',
					localFonts,
					filter: (el) => !(el as HTMLElement).dataset?.shareIgnore
				});
				// JPEG has no alpha channel, so fall back to the card's own (light/dark)
				// background color instead of snapdom's default white fill.
				blob =
					type === 'jpeg'
						? await result.toBlob({
								type,
								quality: 0.92,
								backgroundColor: window.getComputedStyle(cardEl).backgroundColor
							})
						: await result.toBlob({ type });
			}

			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = `${filename}.${type}`;
			a.click();
			URL.revokeObjectURL(url);
			window.rybbit?.event('Chart Download', { format: type, chart: chart.id });
		} catch (err) {
			console.error('Export failed:', err);
		}

		showDownloadMenu = false;
	}

	function handleMap(e: MouseEvent) {
		e.stopPropagation();
		dispatch('openMap');
	}
</script>

<div
	bind:this={cardEl}
	id="chart-{chart.id}"
	data-chart-id={chart.id}
	class="chart-card @container scroll-mt-24 group relative bg-white h-full dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden transition-all flex flex-col justify-between"
	style="--span: {span};"
>
	{#if isVisible}
		<div
			bind:this={contentEl}
			class="p-4 sm:p-5 min-h-[280px] relative overflow-y-auto"
			in:fade={{ duration: 200 }}
		>
			<!-- Skeleton -->
			{#if showSkeleton}
				<div
					class="absolute inset-0 p-4 sm:p-5 bg-white dark:bg-gray-900 z-10"
					transition:fade={{ duration: 150 }}
				>
					<div class="h-5 w-2/3 bg-gray-200 dark:bg-gray-800 rounded mb-4 animate-pulse"></div>
					<div class="h-48 bg-gray-200 dark:bg-gray-800 rounded animate-pulse"></div>
				</div>
			{/if}

			<!-- 1. Eyebrow (chart title) + logo, then the headline (key statement) -->
			<div
				class="flex mb-3 {skin?.logos?.length
					? 'flex-col-reverse gap-2 sm:flex-row sm:justify-between sm:items-center sm:gap-x-4'
					: 'justify-between items-center gap-x-4'}"
				class:opacity-0={showSkeleton}
			>
				{#if !embedHideTitle}
					<svelte:element
						this={`h${headingLevel}`}
						class="kd-card-title t-eyebrow flex-1 text-balance"
					>
						{title || chart.content?.title}
					</svelte:element>
				{/if}
				<div class="flex-shrink-0 flex flex-wrap items-center justify-end gap-x-3 gap-y-2 self-end sm:self-auto">
				{#if skin?.logos?.length}
					<div class="flex items-center gap-3 bg-white rounded-md px-2 py-1 shadow-sm">
						{#each skin.logos as logo}
							{#if logo.href}
								<a href={logo.href} target="_blank" rel="noopener" on:click={(e) => e.stopPropagation()}>
									<img src={logo.src} alt={logo.alt} class="h-6 sm:h-8 w-auto" />
								</a>
							{:else}
								<img src={logo.src} alt={logo.alt} class="h-6 sm:h-8 w-auto" />
							{/if}
						{/each}
					</div>
				{/if}
				<a
					href={logoHref}
					target="_blank"
					aria-label="Klimadashboard.{siteVersion}"
					title={compactAttribution ? `Klimadashboard.${siteVersion}` : undefined}
					class="group/credit flex-shrink-0 flex items-center gap-2 rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900"
					on:click={(e) => e.stopPropagation()}
				>
					{#if !compactAttribution}
						<!-- Darker / lighter shade of the brand green: ≥ 4.5:1 on white and on gray-900 (1.4.3) -->
						<span class="t-label text-[#1d7a64] dark:text-[#5cc9a7] text-right group-hover/credit:underline underline-offset-2"
							>Klimadashboard.{siteVersion}</span
						>
					{/if}
					<svg
						width="256"
						height="256"
						viewBox="0 0 256 256"
						fill="none"
						xmlns="http://www.w3.org/2000/svg"
						class="rounded-sm {compactAttribution ? 'h-6 w-6' : 'h-7 w-7'}"
					>
						<rect width="256" height="256" fill="url(#kd-gradient-{chart.id})" />
						<path
							d="M119.45 88H53C50.7909 88 49 89.7909 49 92V164C49 166.209 50.7909 168 53 168H119.45C122.998 168 124.79 163.723 122.3 161.194L92.3872 130.806C90.8547 129.249 90.8547 126.751 92.3872 125.194L122.3 94.8061C124.79 92.2773 122.998 88 119.45 88Z"
							fill="#DBF0E0"
						/>
						<path
							opacity="0.6"
							d="M162.95 88H134.808C133.732 88 132.701 88.4337 131.948 89.203L96.7358 125.203C95.2152 126.758 95.2152 129.242 96.7358 130.797L131.948 166.797C132.701 167.566 133.732 168 134.808 168H162.95C166.498 168 168.29 163.723 165.8 161.194L135.887 130.806C134.355 129.249 134.355 126.751 135.887 125.194L165.8 94.8061C168.29 92.2773 166.498 88 162.95 88Z"
							fill="#DBF0E0"
						/>
						<path
							opacity="0.2"
							d="M197.95 88H178.808C177.732 88 176.701 88.4337 175.948 89.203L140.736 125.203C139.215 126.758 139.215 129.242 140.736 130.797L175.948 166.797C176.701 167.566 177.732 168 178.808 168H197.95C201.498 168 203.29 163.723 200.8 161.194L170.887 130.806C169.355 129.249 169.355 126.751 170.887 125.194L200.8 94.8061C203.29 92.2773 201.498 88 197.95 88Z"
							fill="#DBF0E0"
						/>
						<defs>
							<linearGradient
								id="kd-gradient-{chart.id}"
								x1="425"
								y1="8.00003"
								x2="16"
								y2="248"
								gradientUnits="userSpaceOnUse"
							>
								<stop stop-color="#A3D58A" />
								<stop offset="1" stop-color="#28A889" />
							</linearGradient>
						</defs>
					</svg>
				</a>
				</div>
			</div>

			{#if heading && !embedHideTitle}
				<!-- While loading it is invisible but keeps its space; hide it from screen readers too,
				     or they read unresolved {{placeholders}} -->
				<svelte:element
					this={`h${headingLevel + 1}`}
					class="kd-card-heading t-headline mb-4"
					class:opacity-0={showSkeleton}
					aria-hidden={showSkeleton ? 'true' : undefined}
				>
					{@html heading}
				</svelte:element>
			{/if}

			<!-- 2. Tab bar (views + actions), then the chart's own controls in a tinted strip -->
			<div
				role="group"
				aria-label={settingsLabel}
				class="no-card-click -mx-4 mb-4 sm:-mx-5"
				class:opacity-0={showSkeleton}
			>
				<div
					class="flex min-h-11 items-end gap-2 border-b border-gray-200 px-1 sm:px-2 dark:border-gray-700/70"
				>
					{#if tabs.length > 1}
						<div class="min-w-0 flex-1">
							<CardTabs
								{tabs}
								active={activeTab}
								label={t(page.data.translations, 'ui.card.views') === 'ui.card.views'
									? 'Ansicht'
									: t(page.data.translations, 'ui.card.views')}
								panelPrefix={chart.id}
								onSelect={(id) => setTab(id as TabId)}
							/>
						</div>
					{:else if showChartSettings}
						<!-- Single view: the chart's own controls share the row with the actions -->
						<div class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 self-center px-3 py-2">
							<ChartSettings outlet tab={activeTab} />
						</div>
					{/if}
					<div class="ml-auto flex shrink-0 items-center gap-0.5 self-center py-1.5 pr-1 sm:pr-1.5">
						{#if hasData}
							<div class="relative download-menu">
								<button
									on:click={toggleDownloadMenu}
									class="cursor-pointer p-1.5 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white rounded hover:bg-gray-200 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-0.5"
									aria-label={t(page.data.translations, 'action.downloadData')}
									aria-expanded={showDownloadMenu}
									aria-haspopup="true"
									title={t(page.data.translations, 'action.downloadData')}
								>
									<svg
										xmlns="http://www.w3.org/2000/svg"
										width="16"
										height="16"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
									>
										<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline
											points="7 10 12 15 17 10"
										/><line x1="12" y1="15" x2="12" y2="3" />
									</svg>
									<svg
										xmlns="http://www.w3.org/2000/svg"
										width="10"
										height="10"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										class="transition-transform {showDownloadMenu ? 'rotate-180' : ''}"
									>
										<polyline points="6 9 12 15 18 9" />
									</svg>
								</button>

								{#if showDownloadMenu}
									<div
										class="absolute top-full right-0 mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg overflow-hidden z-20 min-w-[140px]"
										transition:fade={{ duration: 100 }}
									>
										{#each downloadSections as section, i}
											<div
												class:border-b={i < downloadSections.length - 1}
												class="border-gray-200 dark:border-gray-700"
											>
												<span
													class="block px-3 py-1.5 t-label"
													>{section.heading}</span
												>
												{#each section.items as item}
													<button
														on:click={item.handler}
														class="w-full cursor-pointer px-3 py-2 t-small text-left hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
													>
														<span
															class="t-meta text-current font-mono bg-gray-100 dark:bg-gray-600 px-1.5 py-0.5 rounded"
															>{item.format}</span
														>
														<span>{item.label}</span>
													</button>
												{/each}
											</div>
										{/each}
									</div>
								{/if}
							</div>
						{/if}

						<a
							href="/charts/{chart.id}{currentRegionId ? `?region=${currentRegionId}` : ''}"
							class="cursor-pointer p-1.5 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white rounded hover:bg-gray-200 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
							on:click={(e) => e.stopPropagation()}
							aria-label={t(page.data.translations, 'ui.card.permalink')}
							title={t(page.data.translations, 'ui.card.permalink')}
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								width="16"
								height="16"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
							>
								<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path
									d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
								/>
							</svg>
						</a>

						<button
							on:click={openEmbedModal}
							class="cursor-pointer p-1.5 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white rounded hover:bg-gray-200 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
							aria-label={t(page.data.translations, 'ui.embed.code')}
							title={t(page.data.translations, 'action.embed')}
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								width="16"
								height="16"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
							>
								<polyline points="7 8 3 12 7 16" /><polyline points="17 8 21 12 17 16" /><line
									x1="14"
									y1="4"
									x2="10"
									y2="20"
								/>
							</svg>
						</button>
					</div>
				</div>
				{#if showChartSettings && tabs.length > 1}
					<div
						class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-gray-200 bg-gray-50 px-4 py-2.5 sm:px-5 dark:border-gray-700/70 dark:bg-gray-800/40"
					>
						<ChartSettings outlet tab={activeTab} />
					</div>
				{/if}
			</div>

			<!-- 3. Content -->
			<div bind:this={panelsEl} class:opacity-0={showSkeleton} class="transition-opacity">
				<!-- Chart Tab -->
				<div
					id="tabpanel-{chart.id}-chart"
					role="tabpanel"
					tabindex="0"
					aria-labelledby="tab-{chart.id}-chart"
					hidden={activeTab !== 'chart'}
					use:chartSvgAlt={{ label: svgAltLabel }}
					class="rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-4 dark:focus-visible:ring-offset-gray-900"
				>
					<div class="relative">
						<RegionProvider {regionId} let:region let:loading>
							{@const onChartData = (data: ChartData | null, failed = false) => {
								chartData = data;
								chartFailed = !data && failed;
								chartReported = true;
							}}
							<slot {region} regionLoading={loading} {onChartData} snapshotData={snapshot} />
						</RegionProvider>
					</div>

					<!-- 4. Source -->
					<div class="t-meta mt-4 flex">
						{#if source || note}
							<div>
								{#if source}
									<p>
										{page.data.translations?.source}:
										{@html source}
									</p>
								{/if}
								{#if note}
									<p class="mt-1 italic">{note}</p>
								{/if}
							</div>
						{/if}

						<svg
							width="36"
							height="16"
							viewBox="0 0 36 16"
							fill="none"
							class="ml-auto h-4"
							xmlns="http://www.w3.org/2000/svg"
						>
							<path
								class="fill-current"
								d="M13.6588 2.32039C15.2053 3.86648 15.9787 5.76003 15.9787 7.99999C15.9787 10.2405 15.2187 12.1137 13.6988 13.6206C12.0857 15.2068 10.1793 16 7.97955 16C5.80633 16 3.93294 15.2138 2.35986 13.6399C0.786531 12.067 0 10.1869 0 7.99999C0 5.81363 0.786531 3.92009 2.35986 2.32039C3.89298 0.773296 5.76637 0 7.97955 0C10.2195 0 12.1123 0.773296 13.6588 2.32039ZM3.40106 3.36023C2.09353 4.68098 1.44004 6.22807 1.44004 8.00198C1.44004 9.7759 2.08708 11.3096 3.38093 12.6035C4.67505 13.897 6.21561 14.5442 8.00312 14.5442C9.79065 14.5442 11.3444 13.8911 12.665 12.5837C13.9189 11.3696 14.5461 9.84291 14.5461 8.00198C14.5461 6.17495 13.9087 4.62439 12.6347 3.35028C11.361 2.07717 9.81722 1.43988 8.00312 1.43988C6.18906 1.43989 4.65469 2.08016 3.40106 3.36023ZM6.84181 7.22174C6.64201 6.78595 6.34293 6.56855 5.94408 6.56855C5.23896 6.56855 4.88651 7.04306 4.88651 7.99206C4.88651 8.94106 5.23896 9.41556 5.94408 9.41556C6.40969 9.41556 6.74228 9.18427 6.94183 8.72167L7.91923 9.24183C7.45337 10.0692 6.75444 10.4837 5.82247 10.4837C5.10368 10.4837 4.52786 10.2633 4.0955 9.82256C3.6624 9.3818 3.44647 8.77429 3.44647 7.99999C3.44647 7.23911 3.66936 6.63506 4.11537 6.18737C4.56138 5.74016 5.11685 5.51682 5.78275 5.51682C6.76785 5.51682 7.47323 5.90445 7.89963 6.68022L6.84181 7.22174ZM11.4402 7.22174C11.2401 6.78595 10.947 6.56855 10.5606 6.56855C9.84127 6.56855 9.4814 7.04306 9.4814 7.99206C9.4814 8.94106 9.84127 9.41556 10.5606 9.41556C11.0269 9.41556 11.3536 9.18427 11.5399 8.72167L12.5392 9.24183C12.0741 10.0692 11.3761 10.4837 10.4459 10.4837C9.72809 10.4837 9.15351 10.2633 8.72142 9.82256C8.29006 9.3818 8.07386 8.77429 8.07386 7.99999C8.07386 7.23911 8.29328 6.63506 8.73185 6.18737C9.17014 5.74016 9.72809 5.51682 10.4062 5.51682C11.3895 5.51682 12.0939 5.90445 12.5189 6.68022L11.4402 7.22174Z"
							/>
							<path
								class="fill-current"
								d="M30.1184 6.01613C30.1184 5.73065 29.887 5.5 29.6022 5.5H26.3346C26.0497 5.5 25.8184 5.73065 25.8184 6.01613V9.28338H26.7297V13.153H29.2063V9.28338H30.1184L30.1184 6.01613Z"
							/>
							<path
								class="fill-current"
								d="M27.9653 5.06702C28.5825 5.06702 29.0829 4.5667 29.0829 3.94953C29.0829 3.33235 28.5825 2.83203 27.9653 2.83203C27.348 2.83203 26.8477 3.33235 26.8477 3.94953C26.8477 4.5667 27.348 5.06702 27.9653 5.06702Z"
							/>
							<path
								fill-rule="evenodd"
								clip-rule="evenodd"
								class="fill-current"
								d="M27.9577 0C25.7452 0 23.8713 0.771515 22.3381 2.31656C20.7648 3.91375 19.9785 5.8051 19.9785 7.98795C19.9785 10.1708 20.7648 12.0488 22.3381 13.6199C23.9114 15.191 25.7849 15.9766 27.9577 15.9766C30.1575 15.9766 32.0644 15.1843 33.6772 13.5998C35.1977 12.0956 35.9572 10.225 35.9572 7.98795C35.9572 5.75095 35.1843 3.86093 33.6377 2.31656C32.0912 0.771522 30.1976 0 27.9577 0ZM27.9777 1.4374C29.7911 1.4374 31.3309 2.07654 32.5973 3.35483C33.8778 4.61908 34.5177 6.16412 34.5177 7.98795C34.5177 9.82515 33.8911 11.3501 32.6375 12.5616C31.3176 13.8659 29.7643 14.5184 27.9777 14.5184C26.1911 14.5184 24.6513 13.8726 23.3585 12.5816C22.0647 11.29 21.4184 9.75896 21.4184 7.98795C21.4184 6.21694 22.0717 4.67257 23.3782 3.35483C24.6316 2.07654 26.1651 1.4374 27.9777 1.4374Z"
							/>
						</svg>
					</div>
				</div>

				<!-- Map Tab -->
				{#if hasMap}
					<div
						id="tabpanel-{chart.id}-map"
						role="tabpanel"
						tabindex="0"
						class="rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-4 dark:focus-visible:ring-offset-gray-900"
						aria-labelledby="tab-{chart.id}-map"
						hidden={activeTab !== 'map'}
					>
						{#if mapOpened && $chartMap}
							<!-- the chart's own map (<ChartMap>) -->
							<ChartMap outlet />
						{:else if mapOpened && mapConfig}
							<!-- keyed: the maps set outline, centre and zoom once, so a region picked in the chart rebuilds them -->
							{#key chartData?.meta?.region?.id}
								{#if mapConfig.energy === 'charging'}
									<ChargingMap region={chartData?.meta?.region ?? null} />
								{:else}
									<RegionMapView region={chartData?.meta?.region ?? null} energy={mapConfig.energy} />
								{/if}
							{/key}
						{/if}
						{#if source}
							<p class="t-meta mt-4">
								{page.data.translations?.source}:
								{@html source}
							</p>
						{/if}
					</div>
				{/if}

				<!-- Table Tab -->
				<div
					id="tabpanel-{chart.id}-table"
					role="tabpanel"
					tabindex="0"
					aria-labelledby="tab-{chart.id}-table"
					hidden={activeTab !== 'table'}
					class="rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-4 dark:focus-visible:ring-offset-gray-900"
				>
					{#if chartData?.table}
						<Table
							columns={chartData.table.columns}
							rows={chartData.table.rows}
							maxHeight="400px"
							caption={title || chart.content?.title}
						/>
					{/if}
				</div>

				<!-- Text/Info Tab -->
				<div
					id="tabpanel-{chart.id}-text"
					role="tabpanel"
					tabindex="0"
					aria-labelledby="tab-{chart.id}-text"
					hidden={activeTab !== 'text'}
					class="overflow-y-auto rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-4 dark:focus-visible:ring-offset-gray-900"
					style="max-height: {textPanelMaxHeight}px;"
				>
					{#if text}
						<div class="t-body max-w-xl">
							{@html text}
						</div>
					{/if}
					{#if methods}
						<div class="mt-4 t-body max-w-xl">
							<svelte:element this={`h${headingLevel + 1}`} class="t-label"
								>{t(page.data.translations, 'method')}</svelte:element
							>
							{@html methods}
						</div>
					{/if}
				</div>
			</div>

			<!-- Skin footer (embeds only): funding notices -->
			{#if skin?.footer}
				<div
					class="mt-4 pt-3 border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-end justify-between gap-3 t-meta"
					class:opacity-0={showSkeleton}
				>
					{#if skin.footer.logos?.length}
						<SkinLogos logos={skin.footer.logos} />
					{/if}
				</div>
			{/if}

			<!-- Map button -->
			{#if mapLayerId}
				<button
					class="no-card-click absolute top-5 right-14 p-1.5 bg-blue-600 text-white rounded-full opacity-0 group-hover:opacity-100 transition"
					on:click={handleMap}
					title={t(page.data.translations, 'ui.card.map')}
					aria-label={t(page.data.translations, 'ui.card.showOnMap')}
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="14"
						height="14"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" /></svg
					>
				</button>
			{/if}

			<!-- Live region for tab change announcements -->
			<div class="sr-only" aria-live="polite" aria-atomic="true">
				{liveTabLabel}
			</div>
		</div>

		<!-- Expanded content (table + info below card, for chart detail pages) -->
		{#if expandContent}
			{#if chartData?.table && chartData.table.rows.length > 0}
				<div class="px-5 py-4 border-t border-gray-200 dark:border-gray-700">
					<Table
						columns={chartData.table.columns}
						rows={chartData.table.rows}
						maxHeight="600px"
						caption={title || chart.content?.title}
					/>
				</div>
			{/if}
			{#if text || methods}
				<div class="px-5 py-4 border-t border-gray-200 dark:border-gray-700">
					{#if text}
						<div class="t-body max-w-xl">
							{@html text}
						</div>
					{/if}
					{#if methods}
						<div class="mt-4 t-body max-w-xl">
							{@html methods}
						</div>
					{/if}
				</div>
			{/if}
		{/if}
	{:else}
		<!-- SSR snapshot (pre-rendered, before IntersectionObserver fires) -->
		{#if snapshot}
			<div class="p-5 pb-3 min-h-[280px]">
				<SnapshotContent {snapshot} />
			</div>
		{:else}
			<div class="min-h-[280px] bg-gray-50 dark:bg-gray-900"></div>
		{/if}
	{/if}
</div>

{#if showEmbedModal}
	<EmbedModal
		chartId={chart.id}
		chartTitle={title || chart.content?.title || ''}
		{currentRegionId}
		availableOptions={{ view: hasViewOption, region: !!currentRegionId }}
		customEmbedOptions={chartData?.embedOptions || []}
		onClose={() => (showEmbedModal = false)}
	/>
{/if}

<style>
	@reference "tailwindcss/theme";

	/* Responsive grid span: full width on mobile, respect --span on md+ */
	.chart-card {
		grid-column: span 1;
	}

	@media (min-width: 768px) {
		.chart-card {
			grid-column: span var(--span, 12);
		}
	}

	:global([id^='tabpanel-'][id$='-text'] p) {
		@apply my-2;
	}
</style>

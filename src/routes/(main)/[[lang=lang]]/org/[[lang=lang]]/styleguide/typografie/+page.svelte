<!--
	Typografie-Inventar — interner Entwurf.
	Grundlage: Scan aller .svelte-Dateien unter src/ auf feat/regions (322 Dateien, ohne den Styleguide selbst)
	nach Klassen für Größe, Gewicht, Versalien, Laufweite und Textfarbe; Stand 17.12.2026.
	Gerenderte Schnitte im Browser gemessen (Textbreite je Gewichtsklasse).
-->
<script lang="ts">
	import { IconSolarPanel, IconBuildingFactory2, IconArrowLeft } from '@tabler/icons-svelte-runes';

	type Variant = { cls: string; n: number; where: string; sample?: string };

	const stats = [
		{ value: '192', label: 'verschiedene Kombinationen aus Größe, Gewicht, Versalien und Grau' },
		{ value: '7', label: 'Gewichtsklassen im Code, aber nur 3 Schnitte geladen' },
		{ value: '18', label: 'Arten, Text grau zu machen (8 Grautöne, 10 Deckkraftstufen)' },
		{ value: '25', label: 'Varianten von Versal-Rubriken („Eyebrows“) an 53 Stellen' }
	];

	// Gewichte: was im Code steht und was im Browser ankommt (Barlow 200/400/600 geladen)
	const weights = [
		{ cls: 'font-thin', n: 3, renders: '200' },
		{ cls: 'font-extralight', n: 5, renders: '200' },
		{ cls: 'font-light', n: 16, renders: '200' },
		{ cls: 'font-normal', n: 17, renders: '400' },
		{ cls: 'font-medium', n: 79, renders: '400' },
		{ cls: 'font-semibold', n: 161, renders: '600' },
		{ cls: 'font-bold', n: 206, renders: '600' }
	];

	const eyebrows: Variant[] = [
		{ cls: 'text-xs font-semibold uppercase tracking-wide text-gray-600', n: 11, where: 'RegionDrilldown' },
		{ cls: 'text-sm font-semibold uppercase tracking-wide', n: 8, where: 'MultiSelect, renewableGoalGaps' },
		{ cls: 'text-xs font-semibold uppercase tracking-wide', n: 4, where: 'fossilEnergy/UsageChart' },
		{ cls: 'text-sm uppercase', n: 3, where: 'chartDots, renewablePotentials' },
		{ cls: 'font-semibold uppercase tracking-wide', n: 3, where: 'carsArea, co2budgetPaths' },
		{ cls: 'text-xs font-bold uppercase tracking-widest opacity-60', n: 2, where: 'org/+page' },
		{ cls: 'text-xs font-bold uppercase tracking-widest opacity-40', n: 2, where: 'org/+page' },
		{ cls: 'text-[10px] font-bold uppercase tracking-widest opacity-40', n: 1, where: 'org/+page' },
		{ cls: 'font-bold uppercase tracking-wide opacity-80', n: 1, where: 'PageHeader' },
		{ cls: 'text-base font-semibold uppercase tracking-wide', n: 1, where: 'SectionHeader' },
		{ cls: 'text-xs font-bold uppercase tracking-wide text-gray-600', n: 1, where: 'MainNav' },
		{ cls: 'text-xs uppercase tracking-wide text-gray-500', n: 1, where: 'Card (Einbetten-Menü)' },
		{ cls: 'text-xs sm:text-sm uppercase tracking-wide text-gray-400', n: 1, where: 'fossilEnergy' },
		{ cls: 'text-sm font-semibold uppercase tracking-wider text-gray-500', n: 1, where: 'blocks/List' },
		{ cls: 'text-sm font-semibold uppercase text-gray-500', n: 1, where: 'regions/MapOverlay' },
		{ cls: 'text-sm font-bold uppercase tracking-wide opacity-70', n: 1, where: 'donate' },
		{ cls: 'text-xs uppercase tracking-wide opacity-50', n: 1, where: 'donate/Checkout' },
		{ cls: 'text-sm font-bold text-gray-900 leading-tight', n: 2, where: 'Card, SnapshotContent (Kartentitel)' },
		{ cls: 'text-xs font-medium leading-tight text-[#B8860B]', n: 1, where: 'regions/IntroTiles' },
		{ cls: 'text-lg font-semibold', n: 4, where: 'SectionQuestions, renewablesTypes' }
	];

	const headings: Variant[] = [
		{ cls: 'text-3xl md:text-5xl font-bold', n: 1, where: 'PageHeader (H1)', sample: 'Die Daten und Fakten zum Klima' },
		{ cls: 'text-3xl 2xl:text-4xl font-bold leading-none', n: 1, where: 'regions/IntroWelcome', sample: 'Klimadashboard Stuttgart' },
		{ cls: 'text-3xl', n: 6, where: 'regions/+page (Abschnitt)', sample: 'Emissionen' },
		{ cls: 'text-3xl font-semibold', n: 1, where: 'Styleguide (Abschnitt)', sample: 'Typografie' },
		{ cls: 'text-2xl tracking-tight', n: 1, where: 'charts/Wrapper', sample: 'Woher kommen die Emissionen?' },
		{ cls: 'text-xl md:text-2xl', n: 6, where: 'Card, SnapshotContent (Aussage)', sample: '2024 lagen die Emissionen 56 % unter 1990.' },
		{ cls: 'text-2xl font-bold', n: 17, where: 'Inspector-Panels', sample: 'Landkreis Esslingen' },
		{ cls: 'text-2xl font-semibold', n: 3, where: 'renewableGoalGapsShare', sample: 'Ziel 2030' },
		{ cls: 'text-xl font-bold', n: 9, where: 'DonationBanner, climateQuiz', sample: 'Unterstütze das Klimadashboard' },
		{ cls: 'text-xl font-bold', n: 1, where: '.text h2 (CMS, app.css)', sample: 'Methodik' },
		{ cls: 'text-2xl', n: 1, where: '.text-prose h2 (app.css)', sample: 'Methodik' },
		{ cls: 'text-lg font-bold', n: 7, where: 'MainNav, Donation', sample: 'Themen' },
		{ cls: 'text-base font-bold', n: 13, where: 'modalSplit u. a.', sample: 'Fuß · Rad · ÖV · Auto' }
	];

	const numbers: Variant[] = [
		{ cls: 'text-5xl font-light font-condensed', n: 1, where: 'blocks/Panel', sample: '1,6 °C' },
		{ cls: 'text-4xl sm:text-5xl font-light font-condensed leading-[0.9] text-[#B8860B]', n: 1, where: 'regions/IntroTiles', sample: '3.534' },
		{ cls: 'text-3xl font-condensed', n: 2, where: 'renewablesTypes, storageTypes', sample: '105' },
		{ cls: 'text-2xl font-condensed leading-none tabular-nums', n: 1, where: 'finalEnergyConsumption', sample: '42 %' },
		{ cls: 'text-6xl font-light', n: 4, where: 'co2BudgetTimeline (Barlow 200)', sample: '2029' },
		{ cls: 'text-4xl font-light', n: 4, where: 'renewableRegions/Types (Barlow 200)', sample: '312 MW' },
		{ cls: 'text-2xl font-bold', n: 17, where: 'Inspector-Panels (Barlow 600)', sample: '−21 %' }
	];

	const secondary: Variant[] = [
		{ cls: 'text-xs text-gray-500', n: 45, where: 'RangeSlider, SnapshotContent …' },
		{ cls: 'text-sm text-gray-600', n: 39, where: 'MainNav, SnapshotContent …' },
		{ cls: 'text-xs text-gray-600', n: 37, where: 'RegionDrilldown …' },
		{ cls: 'text-sm text-gray-700', n: 28, where: 'Gallery, Toggle …' },
		{ cls: 'text-xs text-gray-700', n: 19, where: 'RegionMapView …' },
		{ cls: 'text-sm opacity-70', n: 15, where: 'DonationBanner, emissionsDetailedSectors …' },
		{ cls: 'text-xs opacity-70', n: 13, where: 'EmbedModal …' },
		{ cls: 'text-sm text-gray-500', n: 12, where: 'co2budgetHistorical, renewablesWindMap …' },
		{ cls: 'text-sm opacity-60', n: 12, where: 'tramParking/Inspector …' },
		{ cls: 'text-sm opacity-80', n: 11, where: 'companiesEmissions …' },
		{ cls: 'text-lg opacity-80', n: 5, where: 'PageHeader (Einleitung)' },
		{ cls: 'text-xs text-gray-400', n: 5, where: 'finalEnergyConsumption, modalSplit' },
		{ cls: 'text-sm text-gray-400', n: 4, where: 'fossilEnergy' }
	];

	// Textgrau auf hellem Grund, Zink-Palette (gray = colors.zinc)
	const greys = [
		{ cls: 'text-gray-900', hex: '#18181b', n: 81, ratio: '17,7' },
		{ cls: 'text-gray-800', hex: '#27272a', n: 29, ratio: '15,1' },
		{ cls: 'text-gray-700', hex: '#3f3f46', n: 140, ratio: '10,4' },
		{ cls: 'text-gray-600', hex: '#52525b', n: 178, ratio: '7,7' },
		{ cls: 'text-gray-500', hex: '#71717a', n: 182, ratio: '4,8' },
		{ cls: 'text-gray-400', hex: '#a1a1aa', n: 25, ratio: '2,6', fail: true },
		{ cls: 'text-gray-300', hex: '#d4d4d8', n: 6, ratio: '1,5', fail: true }
	];
	const opacities = [
		{ cls: 'opacity-80', n: 45 },
		{ cls: 'opacity-70', n: 64 },
		{ cls: 'opacity-60', n: 45 },
		{ cls: 'opacity-50', n: 39 },
		{ cls: 'opacity-40', n: 24 }
	];

	const oddSizes = [
		{ cls: 'text-[9px]', n: 1 },
		{ cls: 'text-[10px]', n: 7 },
		{ cls: 'text-[11px]', n: 9 },
		{ cls: 'text-[13px]', n: 2 },
		{ cls: 'text-[15px]', n: 1 },
		{ cls: 'text-[34px]', n: 1 }
	];

	// Vorschlag: zehn Rollen, zwei Schnitte Barlow + Condensed für Zahlen, zwei Textfarben
	const ink = 'text-gray-900 dark:text-white';
	const muted = 'text-gray-600 dark:text-gray-400';
	const proposal = [
		{
			token: 't-title',
			role: 'Seitentitel (H1)',
			cls: `text-4xl md:text-5xl font-semibold leading-[1.05] tracking-tight text-balance ${ink}`,
			spec: '36 → 48 px · 600 · Zeilenhöhe 1,05',
			use: 'Ein Mal pro Seite. Region, Thema, Organisationsseite.',
			sample: 'Klimadashboard Stuttgart'
		},
		{
			token: 't-section',
			role: 'Abschnitt (H2)',
			cls: `text-2xl md:text-3xl font-semibold leading-tight ${ink}`,
			spec: '24 → 30 px · 600',
			use: 'Abschnitte auf Seiten: Emissionen, Energie, Mobilität. Linksbündig oder zentriert, aber überall gleich.',
			sample: 'Emissionen'
		},
		{
			token: 't-headline',
			role: 'Aussage (H3)',
			cls: `text-xl md:text-2xl font-normal leading-snug text-balance ${ink}`,
			spec: '20 → 24 px · 400',
			use: 'Die Kernaussage über jeder Grafik, als ganzer Satz. Bleibt bewusst Regular: Das ist unser redaktioneller Ton.',
			sample: '2024 lagen die Treibhausgasemissionen in Stuttgart 56,0 % unter dem Wert von 1990.'
		},
		{
			token: 't-eyebrow',
			role: 'Grafiktitel (Eyebrow)',
			cls: `text-base font-semibold leading-tight ${ink}`,
			spec: '16 px · 600 · normale Schreibung',
			use: 'Der Titel über der Kernaussage einer Grafikkarte, auch eingeklappt und im Snapshot. Mindestens so groß wie die Klimadashboard-Attribution daneben (t-label).',
			sample: 'Treibhausgasemissionen'
		},
		{
			token: 't-label',
			role: 'Rubrik / Kartentitel',
			cls: `text-sm font-semibold leading-tight ${ink}`,
			spec: '14 px · 600 · normale Schreibung',
			use: 'Ersetzt alle sonstigen Eyebrows, Kartentitel, Gruppenüberschriften in Menüs und Panels. Darf die Sektorfarbe tragen, plus Icon. Nicht für Labels von Bedienelementen, die sind t-small.',
			sample: 'Emissionen'
		},
		{
			token: 't-display',
			role: 'Kennzahl',
			cls: 'font-condensed text-5xl font-medium leading-[0.9] tabular-nums',
			spec: 'Condensed 48 px · 500 · Farbe aus den Daten',
			use: 'Die eine große Zahl in Kacheln, Panels und Hero-Bereichen.',
			sample: '3.534'
		},
		{
			token: 't-display-sm',
			role: 'Kennzahl klein',
			cls: 'font-condensed text-3xl font-medium leading-none tabular-nums',
			spec: 'Condensed 30 px · 500',
			use: 'Zahlen in Stat-Karten, Inspector-Panels, Ranglisten.',
			sample: '−21 %'
		},
		{
			token: 't-lead',
			role: 'Einleitung',
			cls: `text-lg leading-[1.45] ${ink}`,
			spec: '18 px / 26 px · 400',
			use: 'Intro unter H1 und H2, CMS-Fließtext (.text).',
			sample: 'Das Klimadashboard Stuttgart zeigt die Auswirkungen der Klimakrise in deiner Region und begleitet die Umsetzung der Energie- und Mobilitätswende.'
		},
		{
			token: 't-body',
			role: 'Text',
			cls: `text-base leading-normal ${ink}`,
			spec: '16 px / 24 px · 400',
			use: 'Standardtext in Karten, Info-Tabs, Panels.',
			sample: 'Wähle eine Station aus, um mehr zur Temperaturentwicklung zu erfahren.'
		},
		{
			token: 't-small',
			role: 'Klein',
			cls: `text-sm leading-5 ${ink}`,
			spec: '14 px / 20 px · 400 (600 für Hervorhebung)',
			use: 'Bedienelemente und ihre Labels (Schalter, Slider, Auswahl, „Mehr Einstellungen“), Legenden, Tooltips, Tabellen. Nicht grau, nicht fett.',
			sample: 'Wohnen · Gewerbe, Handel, Dienstleistungen · Industrie · Verkehr'
		},
		{
			token: 't-meta',
			role: 'Quelle / Achse',
			cls: `text-xs leading-4 ${muted}`,
			spec: '12 px / 16 px · 400 · der einzige Grauton',
			use: 'Quelle, Datenstand, Achsenbeschriftung, Fußnoten. Sonst nichts.',
			sample: 'Quelle: Marktstammdatenregister der Bundesnetzagentur · Stand 17.12.2026'
		}
	];

	const mapping = [
		{ from: '25 Versal-Rubriken, Kartentitel, IntroTiles-Label, Menü-Gruppen', to: 't-label', n: '≈ 60' },
		{ from: 'H1 font-bold, IntroWelcome', to: 't-title', n: '≈ 3' },
		{ from: 'Abschnitte text-3xl (400 / 600), SectionHeader, .text-prose h2', to: 't-section', n: '≈ 10' },
		{ from: 'Card-, Snapshot- und Wrapper-Aussagen, .text h2', to: 't-headline', n: '≈ 10' },
		{ from: 'text-2xl/xl/lg/base font-bold in Panels und Grafiken', to: 't-label oder t-section', n: '≈ 50' },
		{ from: 'Condensed light/regular, text-6xl/4xl font-light, Inspector-Zahlen', to: 't-display / t-display-sm', n: '≈ 30' },
		{ from: 'text-lg opacity-80, text-lg leading-6', to: 't-lead', n: '≈ 70' },
		{ from: 'text-sm text-gray-500/600/700, text-sm opacity-60/70/80', to: 't-small (schwarz)', n: '≈ 120' },
		{ from: 'text-xs text-gray-400/500/600/700, text-xs opacity-*, text-[9–11px]', to: 't-meta', n: '≈ 140' }
	];
</script>

<svelte:head>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="container pt-8 pb-28 md:pt-12 max-w-6xl text-gray-900 dark:text-white">
	<a href="/org/styleguide#typografie" class="inline-flex items-center gap-1 text-sm font-semibold hover:underline underline-offset-4">
		<IconArrowLeft size={16} aria-hidden="true" /> Styleguide
	</a>
	<h1 class="text-4xl md:text-5xl font-semibold leading-[1.05] tracking-tight text-balance mt-4 max-w-3xl">
		Typografie: Inventar und Vorschlag
	</h1>
	<p class="text-lg leading-[1.45] mt-4 max-w-2xl">
		Alle Textstile, die im Code auf <code class="font-mono text-base">feat/regions</code> vorkommen, und ein Vorschlag,
		wie wir mit zehn Rollen, zwei Schnitten und einem einzigen Grau auskommen. Alle Beispiele sind live gerendert,
		mit genau den Klassen aus dem Code.
	</p>
	<p class="text-xs leading-4 text-gray-600 dark:text-gray-400 mt-3">
		Scan: 322 .svelte-Dateien unter src/ plus app.css, ohne den Styleguide selbst · Stand 17.12.2026
	</p>

	<div class="grid grid-cols-2 md:grid-cols-4 gap-6 mt-10">
		{#each stats as s}
			<div class="border-t-2 border-gray-900 dark:border-white pt-3">
				<p class="font-condensed text-5xl font-medium leading-[0.9] tabular-nums">{s.value}</p>
				<p class="text-sm leading-5 mt-2">{s.label}</p>
			</div>
		{/each}
	</div>

	<!-- BEFUND -->
	<section class="mt-20">
		<h2 class="text-2xl md:text-3xl font-semibold leading-tight">Befund</h2>
		<div class="grid md:grid-cols-2 gap-x-10 gap-y-4 mt-4 text-base leading-normal max-w-5xl">
			<p>
				<strong class="font-semibold">Hierarchie entsteht über Grau statt über Größe.</strong> Fast jede zweite kleine
				Zeile ist eingefärbt: <code class="font-mono text-sm">text-gray-500</code>, <code class="font-mono text-sm">-600</code>,
				<code class="font-mono text-sm">-700</code>, <code class="font-mono text-sm">opacity-60</code> bis
				<code class="font-mono text-sm">-80</code>, je nach Datei. Das wirkt blass und beliebig.
			</p>
			<p>
				<strong class="font-semibold">Versal-Eyebrows sind das typische Generator-Muster.</strong> Kleine graue Großbuchstaben
				mit Laufweite stehen in 25 Varianten an 53 Stellen, mal 10, mal 16 px, mal grau, mal 40 % deckend. Unser Logo,
				unsere Kartentitel und unsere Navigation sind dagegen alle in normaler Schreibung.
			</p>
			<p>
				<strong class="font-semibold">Gewichte im Code entsprechen nicht dem, was man sieht.</strong> 79 Mal
				<code class="font-mono text-sm">font-medium</code> sieht aus wie Regular, 206 Mal <code class="font-mono text-sm">font-bold</code>
				wie Semibold, und <code class="font-mono text-sm">font-light</code> fällt auf das sehr dünne 200 zurück.
			</p>
			<p>
				<strong class="font-semibold">Gleiche Rollen sehen überall anders aus.</strong> Abschnittsüberschriften sind auf
				Regionsseiten Regular und zentriert, im Styleguide Semibold. Große Zahlen gibt es in Condensed 500, Barlow 200 und
				Barlow 600. Dazu kommen sechs Pixel-Sondergrößen zwischen 9 und 34 px.
			</p>
		</div>
	</section>

	<!-- GEWICHTE -->
	<section class="mt-16">
		<h3 class="text-sm font-semibold leading-tight">Gewichte: was im Code steht, was ankommt</h3>
		<div class="mt-3 divide-y divide-gray-200 dark:divide-gray-800 border-y border-gray-200 dark:border-gray-800">
			{#each weights as w}
				<div class="grid grid-cols-[9rem_4rem_5rem_1fr] items-baseline gap-4 py-2">
					<code class="font-mono text-xs">{w.cls}</code>
					<span class="text-xs tabular-nums">{w.n}×</span>
					<span class="text-xs">rendert {w.renders}</span>
					<span class="text-2xl {w.cls} truncate">Klimaneutralität 2045</span>
				</div>
			{/each}
		</div>
		<p class="text-xs leading-4 text-gray-600 dark:text-gray-400 mt-2">
			Geladen: Barlow 200, 400, 600 · Barlow Condensed 500, 800. Gemessen über die Textbreite im Browser.
		</p>
	</section>

	<!-- INVENTAR -->
	<section class="mt-20">
		<h2 class="text-2xl md:text-3xl font-semibold leading-tight">Inventar</h2>
		<p class="text-base mt-2 max-w-2xl">
			Gruppiert nach der Rolle, die der Text auf der Seite spielt. Zahl rechts: wie oft genau diese Kombination
			vorkommt.
		</p>

		{#snippet table(title: string, note: string, rows: Variant[], fallback: string)}
			<div class="mt-12">
				<h3 class="text-sm font-semibold leading-tight">{title}</h3>
				<p class="text-sm leading-5 mt-1 max-w-2xl">{note}</p>
				<div class="mt-3 divide-y divide-gray-200 dark:divide-gray-800 border-y border-gray-200 dark:border-gray-800">
					{#each rows as r}
						<div class="grid md:grid-cols-[1fr_20rem_3rem] items-baseline gap-x-6 gap-y-1 py-3">
							<p class={r.cls}>{r.sample ?? fallback}</p>
							<div>
								<code class="font-mono text-xs break-words">{r.cls}</code>
								<p class="text-xs text-gray-600 dark:text-gray-400">{r.where}</p>
							</div>
							<span class="text-xs tabular-nums md:text-right">{r.n}×</span>
						</div>
					{/each}
				</div>
			</div>
		{/snippet}

		{@render table(
			'Rubriken und Eyebrows · 20 von 25+ Varianten',
			'Alles, was eine Karte, Gruppe oder Seite benennt, bevor die eigentliche Überschrift kommt.',
			eyebrows,
			'Solar-Ausbau'
		)}
		{@render table(
			'Überschriften · 13 Varianten',
			'H1 bis H3 und überschriftenartige Zeilen in Panels und Grafiken.',
			headings,
			''
		)}
		{@render table(
			'Große Zahlen · 7 Varianten in 3 Schriften',
			'Condensed, Barlow Extralight und Barlow Semibold für dieselbe Aufgabe.',
			numbers,
			''
		)}
		{@render table(
			'Sekundärtext · die 13 häufigsten Graustufen',
			'Hilfstexte, Beschreibungen, Labels, Quellen. Die beiden letzten Zeilen erreichen auf Weiß kein AA.',
			secondary,
			'Wähle eine Region, um die Emissionen zu vergleichen.'
		)}

		<div class="grid md:grid-cols-2 gap-10 mt-12">
			<div>
				<h3 class="text-sm font-semibold leading-tight">Textgrau auf Weiß</h3>
				<div class="mt-3 space-y-1.5">
					{#each greys as g}
						<div class="grid grid-cols-[1.5rem_8rem_3.5rem_1fr] items-center gap-3">
							<span class="h-5 w-5 rounded" style="background:{g.hex}"></span>
							<code class="font-mono text-xs">{g.cls}</code>
							<span class="text-xs tabular-nums">{g.n}×</span>
							<span class="text-sm {g.cls}">
								{g.ratio} : 1 {#if g.fail}<span class="font-semibold text-energy">· unter 4,5</span>{/if}
							</span>
						</div>
					{/each}
				</div>
				<p class="text-xs leading-4 text-gray-600 dark:text-gray-400 mt-2">
					Dazu im Dunkelmodus gray-100, -200, -300, -400 (486×) und text-current/xx.
				</p>
			</div>
			<div>
				<h3 class="text-sm font-semibold leading-tight">Deckkraft auf Text</h3>
				<div class="mt-3 space-y-1.5">
					{#each opacities as o}
						<div class="grid grid-cols-[8rem_3.5rem_1fr] items-center gap-3">
							<code class="font-mono text-xs">{o.cls}</code>
							<span class="text-xs tabular-nums">{o.n}×</span>
							<span class="text-sm {o.cls}">Quelle: Umweltbundesamt</span>
						</div>
					{/each}
				</div>
				<h3 class="text-sm font-semibold leading-tight mt-8">Pixel-Sondergrößen</h3>
				<div class="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-2">
					{#each oddSizes as s}
						<span class={s.cls}>{s.cls.replace('text-[', '').replace(']', '')} <span class="text-xs">({s.n}×)</span></span>
					{/each}
				</div>
			</div>
		</div>
	</section>

	<!-- VORSCHLAG -->
	<section class="mt-24">
		<h2 class="text-2xl md:text-3xl font-semibold leading-tight">Vorschlag: zehn Rollen</h2>
		<div class="grid md:grid-cols-2 gap-x-10 gap-y-3 mt-4 max-w-5xl text-base">
			<p>
				<strong class="font-semibold">Zwei Schnitte Barlow, ein Schnitt Condensed.</strong> Regular 400 und Semibold 600 für
				Text, Condensed 500 nur für Zahlen. <code class="font-mono text-sm">font-medium</code>,
				<code class="font-mono text-sm">-bold</code>, <code class="font-mono text-sm">-light</code> fallen weg.
			</p>
			<p>
				<strong class="font-semibold">Zwei Textfarben.</strong> Tinte (gray-900 / weiß) für alles. Ein Grau
				(gray-600 / gray-400, 7,7 : 1) nur für Quelle, Achsen und Fußnoten. Keine Deckkraft auf Text; auf farbigen
				Karten einzig <code class="font-mono text-sm">text-current/75</code> für Meta.
			</p>
			<p>
				<strong class="font-semibold">Keine Versalien.</strong> Rubriken stehen in normaler Schreibung und Semibold, wie
				schon unsere Kartentitel und das Logo. Das wirkt wie ein Schild: Barlow ist von Straßenschildern abgeleitet, das
				passt zu uns.
			</p>
			<p>
				<strong class="font-semibold">Betonung kommt aus den Daten.</strong> Statt Grau und Großbuchstaben tragen Rubrik,
				Icon und Kennzahl die Farbe des Sektors oder der Datenreihe. Grün bleibt für Links und die Marke.
			</p>
		</div>

		<div class="mt-10 divide-y divide-gray-200 dark:divide-gray-800 border-y border-gray-200 dark:border-gray-800">
			{#each proposal as p}
				<div class="grid md:grid-cols-[15rem_1fr] gap-2 md:gap-8 py-5">
					<div>
						<p class="text-sm font-semibold leading-tight">{p.role}</p>
						<code class="font-mono text-xs">.{p.token}</code>
						<p class="text-xs leading-4 text-gray-600 dark:text-gray-400 mt-1">{p.spec}</p>
					</div>
					<div>
						{#if p.token.startsWith('t-display')}
							<p class="{p.cls} text-[#B8860B] dark:text-[#E0A906]">{p.sample}</p>
						{:else if p.token === 't-label'}
							<p class="{p.cls} flex items-center gap-1.5">
								<IconBuildingFactory2 size={16} class="text-energy" aria-hidden="true" />
								{p.sample}
							</p>
						{:else}
							<p class="{p.cls} max-w-3xl">{p.sample}</p>
						{/if}
						<p class="text-sm leading-5 mt-2 max-w-2xl">{p.use}</p>
					</div>
				</div>
			{/each}
		</div>
	</section>

	<!-- VORHER / NACHHER -->
	<section class="mt-24">
		<h2 class="text-2xl md:text-3xl font-semibold leading-tight">Vorher und nachher</h2>
		<p class="text-base mt-2 max-w-2xl">Drei typische Stellen, links mit den heutigen Klassen, rechts mit den Rollen.</p>

		<!-- Seitenkopf -->
		<h3 class="text-sm font-semibold leading-tight mt-10">Seitenkopf</h3>
		<div class="grid md:grid-cols-2 gap-6 mt-3">
			<div class="rounded-2xl border border-gray-200 dark:border-gray-800 p-6">
				<p class="text-xs leading-4 text-gray-600 dark:text-gray-400 mb-4">Vorher · PageHeader</p>
				<p class="mb-2 font-bold uppercase tracking-wide opacity-80">Emissionen</p>
				<p class="text-3xl md:text-5xl font-bold max-w-2xl text-balance">Woher kommen unsere Emissionen?</p>
				<p class="opacity-80 mt-4 text-lg leading-6 max-w-xl">
					Deutschland will bis 2045 klimaneutral sein. Hier siehst du, wo wir stehen.
				</p>
			</div>
			<div class="rounded-2xl border border-gray-200 dark:border-gray-800 p-6">
				<p class="text-xs leading-4 text-gray-600 dark:text-gray-400 mb-4">Nachher</p>
				<p class="text-sm font-semibold leading-tight flex items-center gap-1.5 mb-3">
					<IconBuildingFactory2 size={16} class="text-energy" aria-hidden="true" /> Emissionen
				</p>
				<p class="text-4xl md:text-5xl font-semibold leading-[1.05] tracking-tight text-balance">
					Woher kommen unsere Emissionen?
				</p>
				<p class="text-lg leading-[1.45] mt-4 max-w-xl">
					Deutschland will bis 2045 klimaneutral sein. Hier siehst du, wo wir stehen.
				</p>
			</div>
		</div>

		<!-- Grafikkarte -->
		<h3 class="text-sm font-semibold leading-tight mt-10">Grafikkarte</h3>
		<div class="grid md:grid-cols-2 gap-6 mt-3">
			<div class="rounded-2xl border border-gray-200 dark:border-gray-800 p-6">
				<p class="text-xs leading-4 text-gray-600 dark:text-gray-400 mb-4">Vorher · Card, RegionDrilldown, Legende</p>
				<p class="text-sm font-bold text-gray-900 dark:text-white leading-tight">Solar-Ausbau</p>
				<p class="text-xl md:text-2xl mt-3 text-balance">
					In Stuttgart sind 3.534 Solaranlagen in Betrieb, seit Jahresbeginn kamen 312 hinzu.
				</p>
				<p class="mt-4 text-xs font-semibold uppercase tracking-wide text-gray-600">Vergleichen mit</p>
				<p class="text-sm text-gray-700 mt-1">Baden-Württemberg · Deutschland</p>
				<div class="h-28 mt-3 rounded bg-gray-100 dark:bg-gray-800 flex items-end gap-1 p-2">
					{#each [8, 10, 14, 20, 28, 40, 55, 70, 90] as h}<span class="flex-1 bg-[#E0A906]" style="height:{h}%"></span>{/each}
				</div>
				<p class="text-sm text-gray-600 mt-2">Tatsächlicher Zubau · Zielpfad bis 2035</p>
				<p class="text-xs text-gray-500 mt-3">Quelle: Marktstammdatenregister (Stand: 17.12.2026)</p>
			</div>
			<div class="rounded-2xl border border-gray-200 dark:border-gray-800 p-6">
				<p class="text-xs leading-4 text-gray-600 dark:text-gray-400 mb-4">Nachher</p>
				<p class="text-sm font-semibold leading-tight flex items-center gap-1.5">
					<IconSolarPanel size={16} class="text-[#B8860B]" aria-hidden="true" /> Solar-Ausbau
				</p>
				<p class="text-xl md:text-2xl font-normal leading-snug text-balance mt-3">
					In Stuttgart sind 3.534 Solaranlagen in Betrieb, seit Jahresbeginn kamen 312 hinzu.
				</p>
				<p class="mt-4 text-sm font-semibold leading-tight">Vergleichen mit</p>
				<p class="text-sm leading-5 mt-1">Baden-Württemberg · Deutschland</p>
				<div class="h-28 mt-3 rounded bg-gray-100 dark:bg-gray-800 flex items-end gap-1 p-2">
					{#each [8, 10, 14, 20, 28, 40, 55, 70, 90] as h}<span class="flex-1 bg-[#E0A906]" style="height:{h}%"></span>{/each}
				</div>
				<p class="text-sm leading-5 mt-2">Tatsächlicher Zubau · Zielpfad bis 2035</p>
				<p class="text-xs leading-4 text-gray-600 dark:text-gray-400 mt-3">
					Quelle: Marktstammdatenregister · Stand 17.12.2026
				</p>
			</div>
		</div>

		<!-- Kennzahl-Kachel -->
		<h3 class="text-sm font-semibold leading-tight mt-10">Kennzahl-Kachel und Inspector</h3>
		<div class="grid md:grid-cols-2 gap-6 mt-3">
			<div class="rounded-2xl border border-gray-200 dark:border-gray-800 p-6 grid grid-cols-2 gap-6">
				<p class="col-span-2 text-xs leading-4 text-gray-600 dark:text-gray-400">Vorher · IntroTiles, Inspector</p>
				<div>
					<p class="text-xs leading-tight font-medium text-[#B8860B]">Solar-Ausbau</p>
					<p class="text-4xl sm:text-5xl font-light font-condensed leading-[0.9] text-[#B8860B] mt-2">3.534</p>
					<p class="text-base leading-tight text-[#B8860B]">neue Anlagen 2026</p>
					<p class="mt-0.5 text-xs leading-tight text-gray-500">Quelle: MaStR</p>
				</div>
				<div>
					<p class="text-sm font-semibold uppercase tracking-wide text-gray-500">Landkreis</p>
					<p class="text-2xl font-bold">Esslingen</p>
					<p class="text-2xl font-bold mt-2">−21 %</p>
					<p class="text-sm opacity-70">seit 1990</p>
				</div>
			</div>
			<div class="rounded-2xl border border-gray-200 dark:border-gray-800 p-6 grid grid-cols-2 gap-6">
				<p class="col-span-2 text-xs leading-4 text-gray-600 dark:text-gray-400">Nachher</p>
				<div>
					<p class="text-sm font-semibold leading-tight flex items-center gap-1.5">
						<IconSolarPanel size={16} class="text-[#B8860B]" aria-hidden="true" /> Solar-Ausbau
					</p>
					<p class="font-condensed text-5xl font-medium leading-[0.9] tabular-nums text-[#B8860B] mt-2">3.534</p>
					<p class="text-base leading-normal">neue Anlagen 2026</p>
					<p class="text-xs leading-4 text-gray-600 dark:text-gray-400 mt-1">Quelle: MaStR</p>
				</div>
				<div>
					<p class="text-sm font-semibold leading-tight">Landkreis</p>
					<p class="text-2xl md:text-3xl font-semibold leading-tight">Esslingen</p>
					<p class="font-condensed text-3xl font-medium leading-none tabular-nums mt-2">−21 %</p>
					<p class="text-sm leading-5">seit 1990</p>
				</div>
			</div>
		</div>
	</section>

	<!-- ZUORDNUNG -->
	<section class="mt-24">
		<h2 class="text-2xl md:text-3xl font-semibold leading-tight">Zuordnung alt → neu</h2>
		<div class="mt-4 divide-y divide-gray-200 dark:divide-gray-800 border-y border-gray-200 dark:border-gray-800">
			{#each mapping as m}
				<div class="grid md:grid-cols-[1fr_14rem_4rem] gap-x-6 gap-y-1 py-3 items-baseline">
					<p class="text-sm leading-5">{m.from}</p>
					<code class="font-mono text-sm font-semibold">{m.to}</code>
					<span class="text-xs tabular-nums md:text-right">{m.n}</span>
				</div>
			{/each}
		</div>
	</section>

	<!-- UMSETZUNG -->
	<section class="mt-20 max-w-3xl">
		<h2 class="text-2xl md:text-3xl font-semibold leading-tight">Umsetzung</h2>
		<ol class="mt-4 space-y-3 text-base leading-normal list-decimal pl-5">
			<li>
				Die zehn Rollen als Klassen in <code class="font-mono text-sm">app.css</code> anlegen
				(<code class="font-mono text-sm">@layer components</code>, wie schon <code class="font-mono text-sm">.input</code>),
				damit Abstände und Farben per Utility überschreibbar bleiben. Die Skin-Klassen
				<code class="font-mono text-sm">kd-card-title</code> / <code class="font-mono text-sm">kd-card-heading</code> bleiben als
				Haken für Einbettungen erhalten.
			</li>
			<li>
				Gemeinsame Bausteine zuerst: PageHeader, SectionHeader, Card, SnapshotContent, Wrapper, RegionDrilldown,
				MainNav, IntroTiles und die Achsen-Primitives. Das deckt den Großteil der sichtbaren Fläche ab.
			</li>
			<li>
				Danach die Grafiken einzeln beim nächsten Anfassen. In CLAUDE.md eine Regel ergänzen: nur Rollen-Klassen,
				kein <code class="font-mono text-sm">uppercase</code>, kein <code class="font-mono text-sm">text-gray-*</code> außer
				über <code class="font-mono text-sm">.t-meta</code>.
			</li>
			<li>
				Den Abschnitt „Schriftgrößen“ im Styleguide durch diese Rollen ersetzen und die Eyebrow-Zeile streichen.
			</li>
		</ol>
	</section>
</div>

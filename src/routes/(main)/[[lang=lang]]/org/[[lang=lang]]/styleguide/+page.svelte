<!--
	Klimadashboard Styleguide — interner Entwurf.
	Grundlage: Scan von klimadashboard.de (Startseite, Emissionen, CO₂-Budget, Gesellschaft,
	Erneuerbare und Fossile Energien, Temperatur, Schnee, Gesundheit) am 9.12.2026,
	abgeglichen mit tailwind.config.cjs, src/lib/app.css und den Komponenten.
-->
<script lang="ts">
	import Swatch from './Swatch.svelte';
	import RegionalSection from './RegionalSection.svelte';
	import ChartAnatomy from './ChartAnatomy.svelte';
	import ChartTypes from './ChartTypes.svelte';
	import IconInventory from './IconInventory.svelte';
	import { Button, Toggle, Select, RangeSlider, Checkbox } from '$lib/components/ui';
	import Switch from '$lib/components/Switch.svelte';
	import { formatNumber, formatPercent, formatCO2, formatPower, formatPopulation, formatDate } from '$lib/utils/formatters';
	import {
		IconBolt,
		IconBuildingFactory2,
		IconHome,
		IconCar,
		IconPlant2,
		IconRecycle,
		IconHeart,
		IconAlertTriangle,
		IconBulb,
		IconPalette,
		IconChartBar,
		IconTypography,
		IconLayout,
		IconComponents,
		IconMapPin,
		IconNumbers,
		IconAccessible
	} from '@tabler/icons-svelte-runes';
	import StyleguideNav from './StyleguideNav.svelte';
	import PanelExamples from './PanelExamples.svelte';
	import DrilldownDemo from './DrilldownDemo.svelte';
	import ComponentDemos from './ComponentDemos.svelte';
	import PolicyMonitor from './PolicyMonitor.svelte';
	import Foldout from './Foldout.svelte';
	import SectorLegends from './SectorLegends.svelte';

	// Inhaltsverzeichnis im Look der Regionsnavigation (StyleguideNav)
	const nav = [
		{ id: 'grundlagen', title: 'Grundlagen', icon: IconBulb },
		{ id: 'farben', title: 'Farben', icon: IconPalette },
		{ id: 'typografie', title: 'Typografie', icon: IconTypography },
		{ id: 'visualisierungen', title: 'Visualisierungen', icon: IconChartBar },
		{ id: 'layout', title: 'Layout & Formen', icon: IconLayout },
		{ id: 'komponenten', title: 'Komponenten', icon: IconComponents },
		{ id: 'regionen', title: 'Regionale Dashboards', icon: IconMapPin },
		{ id: 'zahlen', title: 'Zahlen & Sprache', icon: IconNumbers },
		{ id: 'barrierefreiheit', title: 'Barrierefreiheit', icon: IconAccessible }
	];

	// Datenfarben nach Themen, jeder Wert einmal pro Gruppe. `uses`: wo er vorkommt.
	// Quelle: Directus (emissions_category, energy_final_consumption_category, transport_modes),
	// tailwind.config.cjs und Konstanten der Grafiken. Stand 17.12.2026.
	type DataColor = { name: string; hex: string; uses?: string };
	const dataColors: { title: string; note?: string; colors: DataColor[] }[] = [
		{
			title: 'Sektoren',
			note: 'Feste Bedeutung: ein Sektor hat auf jeder Seite dieselbe Farbe und dasselbe Icon. Nicht für andere Zwecke verwenden.',
			colors: [
				{ name: 'Energie', hex: '#BD3737', uses: 'energy' },
				{ name: 'Gebäude', hex: '#4880A8', uses: 'buildings' },
				{ name: 'Industrie', hex: '#616480', uses: 'industry' },
				{ name: 'Landwirtschaft', hex: '#65987D', uses: 'agriculture' },
				{ name: 'Verkehr', hex: '#D47D00', uses: 'mobility, transport' },
				{ name: 'Abfall', hex: '#B7693D', uses: 'waste' },
				{ name: 'F-Gase', hex: '#4D9DAE', uses: 'fgases' },
				{ name: 'Wirtschaft', hex: '#47A28C', uses: 'economy' },
				{ name: 'Dienstleistungen', hex: '#E35169' },
				{ name: 'Gesamt', hex: '#49688F' }
			]
		},
		{
			title: 'Kommunale Bilanz (BISKO)',
			colors: [
				{ name: 'Wohnen', hex: '#4880A8' },
				{ name: 'Gewerbe, Handel, Dienstleistungen', hex: '#0DA67A' },
				{ name: 'GHD und Industrie', hex: '#616480' },
				{ name: 'Industrie', hex: '#B43469' },
				{ name: 'Verkehr', hex: '#D47D00' },
				{ name: 'Städtische Liegenschaften', hex: '#675BB6' },
				{ name: 'Unternehmen', hex: '#BB2D5E' }
			]
		},
		{
			title: 'Energieformen',
			note: 'Strom und erneuerbare Quellen, Wärme und Kraftstoffe.',
			colors: [
				{ name: 'Strom', hex: '#BD8A00', uses: 'Endenergie' },
				{ name: 'Photovoltaik', hex: '#E0A906', uses: 'Ausnahme, etwa 2:1 auf Weiß' },
				{ name: 'Wind', hex: '#003B80' },
				{ name: 'Wasserkraft', hex: '#11707F' },
				{ name: 'Biomasse', hex: '#4A7A22' },
				{ name: 'Erdgas', hex: '#4880A8', uses: 'Endenergie' },
				{ name: 'Heizöl', hex: '#616480', uses: 'Endenergie' },
				{ name: 'Kohle', hex: '#8C8C8C', uses: 'Endenergie' },
				{ name: 'Fernwärme', hex: '#B7693D', uses: 'Endenergie' },
				{ name: 'Wärmepumpen', hex: '#4D9DAE', uses: 'Endenergie' },
				{ name: 'Erneuerbare Wärme', hex: '#65987D', uses: 'Endenergie' },
				{ name: 'Kraftstoffe (fossil)', hex: '#AF4044' },
				{ name: 'Kraftstoffe (biogen)', hex: '#D47A72' }
			]
		},
		{
			title: 'Verbrauchergruppen (Endenergie)',
			colors: [
				{ name: 'Haushalte', hex: '#4880A8' },
				{ name: 'Gewerbe, Handel, Dienstleistungen, Industrie', hex: '#0DA67A' },
				{ name: 'Verkehr', hex: '#D47D00' }
			]
		},
		{
			title: 'Heizungsarten',
			colors: [
				{ name: 'Gas', hex: '#118BD2' },
				{ name: 'Heizöl', hex: '#9C3A03' },
				{ name: 'Fernwärme', hex: '#BF1A5C' },
				{ name: 'Strom', hex: '#EA2643' },
				{ name: 'Holz', hex: '#9F987A' },
				{ name: 'Wärmepumpen, Solar-/Geothermie', hex: '#047857' },
				{ name: 'Biomasse & Biogas', hex: '#3F6212' },
				{ name: 'Kohle', hex: '#374151' },
				{ name: 'Keine Heizung', hex: '#6B7280' }
			]
		},
		{
			title: 'Öffentlicher Verkehr',
			colors: [
				{ name: 'Regionalbahn', hex: '#BD3737' },
				{ name: 'S-Bahn', hex: '#0DA67A' },
				{ name: 'U-Bahn', hex: '#4880A8' },
				{ name: 'Straßenbahn', hex: '#D47D00' },
				{ name: 'Bus', hex: '#8E5BB5' }
			]
		},
		{
			title: 'Wege (Modal Split)',
			colors: [
				{ name: 'Zu Fuß', hex: '#0369A1' },
				{ name: 'Fahrrad, E-Bike', hex: '#0E7490' },
				{ name: 'Öffentlicher Verkehr', hex: '#A16207' },
				{ name: 'Motorrad', hex: '#92400E' },
				{ name: 'Auto (selbst gefahren)', hex: '#BE185D' },
				{ name: 'Auto (mitgefahren)', hex: '#7C3AED' },
				{ name: 'Umweltverbund', hex: '#047857' },
				{ name: 'Motorisierter Individualverkehr', hex: '#475569' },
				{ name: 'Sonstige', hex: '#6B7280' }
			]
		},
		{
			title: 'Pkw-Antriebe',
			note: 'Hellmodus-Werte; einige haben eine eigene Dunkelmodus-Variante.',
			colors: [
				{ name: 'Elektro', hex: '#059669' },
				{ name: 'Plug-in-Hybrid', hex: '#0284C7' },
				{ name: 'Hybrid', hex: '#02515F' },
				{ name: 'Gas', hex: '#EF4444' },
				{ name: 'Benzin', hex: '#68625E' },
				{ name: 'Diesel', hex: '#A54A28' },
				{ name: 'Sonstige', hex: '#6B81A5' }
			]
		},
		{
			title: 'Ladeinfrastruktur',
			colors: [
				{ name: 'Normalladepunkte', hex: '#31AAA9' },
				{ name: 'Schnellladepunkte', hex: '#F5B700' },
				{ name: 'HPC-Ladepunkte', hex: '#A82020' }
			]
		},
		{
			title: 'Fläche und Klima',
			colors: [
				{ name: 'Industrie und Gewerbe', hex: '#E0832F', uses: 'Flächenverbrauch' },
				{ name: 'Wohnen', hex: '#DD5878', uses: 'Flächenverbrauch' },
				{ name: 'Übrige Nutzungen', hex: '#1FA9BB', uses: 'Flächenverbrauch' },
				{ name: 'Ziel', hex: '#5C9A6C', uses: 'Flächenverbrauch' },
				{ name: 'Schnee', hex: '#11998E' },
				{ name: 'Referenz', hex: '#6B7280', uses: 'Vergleichslinien' }
			]
		}
	];
	// ColorBrewer-Stufen, die auf beiden Karten ≥ 3:1 erreichen
	const scaleMarkSteps: Record<string, number[]> = { green: [700], blue: [600, 700], red: [600, 700] };

	const steps = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
	const palettes = {
		green: ['#F7FCF5', '#E5F5E0', '#C7E9C0', '#A1D99B', '#74C476', '#41AB5D', '#238B45', '#006D2C', '#00441B', '#000A04'],
		blue: ['#F7FBFF', '#DEEBF7', '#C6DBEF', '#9ECAE1', '#6BAED6', '#4292C6', '#2171B5', '#08519C', '#08306B', '#020B18'],
		red: ['#FFF5F0', '#FEE0D2', '#FCBBA1', '#FC9272', '#FB6A4A', '#EF3B2C', '#CB181D', '#A50F15', '#67000D', '#1A0003']
	};

	// Tailwind zinc (als `gray` gemappt). Klassen ausgeschrieben, damit Tailwind sie findet.
	const grays = [
		['50', 'bg-gray-50', '#FAFAFA'],
		['100', 'bg-gray-100', '#F4F4F5'],
		['200', 'bg-gray-200', '#E4E4E7'],
		['300', 'bg-gray-300', '#D4D4D8'],
		['400', 'bg-gray-400', '#9F9FA9'],
		['500', 'bg-gray-500', '#71717B'],
		['600', 'bg-gray-600', '#52525C'],
		['700', 'bg-gray-700', '#3F3F46'],
		['800', 'bg-gray-800', '#27272A'],
		['900', 'bg-gray-900', '#18181B'],
		['950', 'bg-gray-950', '#09090B']
	];

	const brandGreens = [
		{ name: 'Marken-Grün', hex: '#28A889', token: 'heute hartkodiert', note: 'Attribution in Grafikkarten' },
		{ name: 'Aktiver Tab', hex: '#1F8A70', token: 'heute hartkodiert', note: 'Icon des aktiven Tabs (dunkel: #5CC9A7)' },
		{ name: 'Fortschritt', hex: '#40B189', token: 'heute hartkodiert', note: 'Lesefortschritt im Header' },
		{ name: 'Spenden-Button', hex: '#A1D99B', token: 'green-400', note: 'Spenden im Header (dunkel: green-600)' },
		{ name: 'Glossar Start', hex: '#79CA94', token: '.glossary-label', note: 'Verlauf bis #2E9C5C' }
	];

	const budget = [
		{ name: 'Budget hell', hex: '#FADEA5', token: 'budgetLight' },
		{ name: 'Budget Standard', hex: '#F56860', token: 'budgetDefault' },
		{ name: 'Budget dunkel', hex: '#9E0669', token: 'budgetDark' },
		{ name: 'Historisch', hex: '#268EA5', token: 'budgetHistoric' }
	];

	const gradients = [
		['bg-gradient-green', 'Grün', 'bg-gradient-green'],
		['bg-gradient-blue', 'Blau', 'bg-gradient-blue'],
		['bg-gradient-red', 'Rot', 'bg-gradient-red'],
		['bg-gradient-yellow', 'Gelb', 'bg-gradient-yellow'],
		['bg-de', 'Klimadashboard.de', 'bg-de'],
		['bg-at', 'Klimadashboard.at', 'bg-at']
	];

	const typeScale = [
		{ role: 'Seitentitel (H1)', cls: 'text-3xl md:text-5xl font-semibold text-balance', size: '30 → 48 px · 600', sample: 'Die Daten und Fakten zum Klima' },
		{ role: 'Kennzahl', cls: 'text-5xl font-medium font-condensed', size: '48 px · Condensed 500', sample: '1,6 °C' },
		{ role: 'Abschnitt (H2)', cls: 'text-3xl font-semibold', size: '30 px · 600', sample: 'Ängste und Sorgen in der Klimakrise' },
		{ role: 'Grafik-Überschrift', cls: 'text-xl md:text-2xl text-balance', size: '20 → 24 px · 400', sample: 'Woher genau kommen Deutschlands Emissionen?' },
		{ role: 'Kartentitel', cls: 'md:text-lg font-semibold leading-tight', size: '16 → 18 px · 600', sample: 'DE: Emissionen im Detail' },
		{ role: 'Einleitung / Fließtext', cls: 'text-lg leading-6', size: '18 px / 24 px', sample: 'Bis 2030 sollen mindestens 80 % des Stromverbrauchs in Deutschland aus erneuerbaren Energien stammen.' },
		{ role: 'Standard', cls: 'text-base', size: '16 px / 24 px', sample: 'Wähle eine Station aus, um mehr zur Temperaturentwicklung zu erfahren.' },
		{ role: 'Klein / Bedienelemente', cls: 'text-sm', size: '14 px / 20 px', sample: 'Gesamt · Sektoren · Energie · Industrie' },
		{ role: 'Quelle / Fußnote', cls: 'text-xs text-gray-500 dark:text-gray-400', size: '12 px / 16 px', sample: 'Quelle: Umweltbundesamt (2026) · Datenstand 09.12.2026' },
		{ role: 'Eyebrow / Rubrik', cls: 'text-base font-semibold uppercase tracking-wide', size: '16 px · 600 · versal', sample: 'Emissionen' }
	];

	// Bedienelemente (Live-Demo)
	let year = $state('2025');
	let view = $state('sectors');
	let perCapita = $state(false);
	let range = $state(2030);
	let showTarget = $state(true);

	const sample = 1234567.891;
</script>

<svelte:head>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<!-- Rechts neben der festen Navigation (xl), unten Platz für die Leiste (mobil) -->
<div class="container pt-8 pb-28 md:pt-12 xl:pb-12 xl:max-[1800px]:pl-[17rem]">
	<!-- Kopf -->
	<div
		class="flex items-center gap-2 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 px-3 py-1.5 text-sm font-semibold w-fit"
		role="note"
	>
		<IconAlertTriangle size={16} aria-hidden="true" />
		Interner Entwurf, nicht veröffentlicht
	</div>
	<h1 class="text-3xl md:text-5xl font-semibold max-w-2xl text-balance mt-4">Styleguide</h1>
	<p id="sg-intro" class="opacity-80 mt-4 text-lg leading-6 max-w-2xl">
		Wie das Klimadashboard aussieht, klingt und rechnet: Farben, Schrift, Formen, Komponenten und
		Grafiken. Grundlage ist ein Scan von je neun Seiten auf klimadashboard.de und klimadashboard.at,
		dazu das regionale Dashboard der Metropolregion Nürnberg, abgeglichen mit dem Code. Alle Komponenten unten sind live, keine Bilder.
	</p>

	<StyleguideNav sections={nav} />

	<!-- GRUNDLAGEN -->
	<section id="grundlagen" class="mt-16 scroll-mt-20">
		<h2 class="text-3xl font-semibold">Grundlagen</h2>
		<div class="grid md:grid-cols-3 gap-6 mt-6">
			<div>
				<h3 class="font-semibold mb-1">Wissenschaftsbasiert</h3>
				<p class="text-gray-700 dark:text-gray-300">
					Jede Zahl hat eine Quelle und einen Datenstand. Die Gestaltung ordnet ein, sie
					dramatisiert nicht.
				</p>
			</div>
			<div>
				<h3 class="font-semibold mb-1">Transparent</h3>
				<p class="text-gray-700 dark:text-gray-300">
					Grafiken lassen sich als Tabelle lesen, herunterladen und einbetten. Methoden stehen im
					Info-Tab.
				</p>
			</div>
			<div>
				<h3 class="font-semibold mb-1">Zugänglich</h3>
				<p class="text-gray-700 dark:text-gray-300">
					WCAG 2.1 AA, heller und dunkler Modus, Bedienung per Tastatur. Bedeutung nie nur über
					Farbe.
				</p>
			</div>
		</div>

		<div class="mt-10 grid sm:grid-cols-2 gap-6 items-start">
			<div class="rounded-xl border border-gray-200 dark:border-gray-800 p-5">
				<h3 class="font-semibold mb-3">Logo &amp; Wortmarke</h3>
				<div class="flex items-center gap-2">
					<img src="/logo.svg" alt="" class="h-13 w-13" />
					<span class="font-semibold">Klimadashboard.de</span>
				</div>
				<div class="flex items-center gap-2 mt-3">
					<img src="/logo.svg" alt="" class="h-13 w-13" />
					<span class="font-semibold">Klimadashboard.at</span>
				</div>
				<p class="text-sm text-gray-600 dark:text-gray-400 mt-3">
					Logo links, Wortmarke in Barlow fett mit Länderendung (.de, .at, .org). Das Logo nie
					verzerren, einfärben oder ohne Schutzraum auf Fotos setzen. Der Seitentitel endet mit der Ausgabe:
					„… | Klimadashboard Österreich“.
				</p>
			</div>
			<div class="rounded-xl border border-gray-200 dark:border-gray-800 p-5">
				<h3 class="font-semibold mb-3">Tonalität</h3>
				<ul class="text-sm space-y-1.5 text-gray-700 dark:text-gray-300">
					<li><strong>Du-Form</strong>: „Finde deine Region“, „Wähle eine Wetterstation“.</li>
					<li><strong>Sachlich, kurz, konkret</strong>: Zahl zuerst, dann Einordnung.</li>
					<li><strong>Überschriften als Frage oder Aussage</strong>: „Woher genau kommen Deutschlands Emissionen?“</li>
					<li><strong>Gendern mit Doppelpunkt</strong>: Einwohner:innen, Bürger:innen.</li>
					<li><strong>Auf .at österreichisch</strong>, wo es üblich ist: Öffis, Bim, Bundesländer.</li>
				</ul>
			</div>
			<div class="rounded-xl border border-gray-200 dark:border-gray-800 p-5 sm:col-span-2">
				<h3 class="font-semibold mb-3">Zwei Ausgaben</h3>
				<p class="text-sm text-gray-700 dark:text-gray-300">
					klimadashboard.de und klimadashboard.at laufen aus demselben Code (<code class="font-mono">PUBLIC_VERSION=de|at</code>)
					mit denselben Bausteinen. Alles in diesem Styleguide gilt für beide. Nur auf .at gibt es den Maßnahmenmonitor
					(<code class="font-mono">/policies</code>), eine eigene Seite zum CO₂-Preis (<code class="font-mono">/co2-preis</code>)
					und längere Analysen wie <code class="font-mono">/mobilitaet/falschparker-bims-in-wien</code>; sie stehen unten bei
					Komponenten, Farben und Layout.
				</p>
			</div>
		</div>
	</section>

	<!-- FARBEN -->
	<section id="farben" class="mt-20 scroll-mt-20">
		<h2 class="text-3xl font-semibold">Farben</h2>
		<p class="mt-2 max-w-2xl text-gray-700 dark:text-gray-300">
			Die Farbpalette in <code class="font-mono text-sm">tailwind.config.cjs</code> ersetzt die
			Tailwind-Standardfarben. Es gibt nur die Tokens unten. <code class="font-mono text-sm">slate</code>,
			<code class="font-mono text-sm">teal</code> oder <code class="font-mono text-sm">emerald</code> erzeugen keine
			Klasse. Unter jedem Farbfeld steht, wofür die Farbe auf hellem und auf dunklem Grund taugt: <strong>Text</strong> ab 4,5:1, <strong>Grafik</strong> (Linien, Flächen, große Schrift) ab 3:1, darunter <strong>nur Fläche</strong> mit Text in einer anderen Farbe darauf.
		</p>

		<h3 class="text-xl font-semibold mt-10">Datenfarben</h3>
		<div class="mt-2 max-w-2xl space-y-2 text-gray-700 dark:text-gray-300">
			<p>
				Jede Farbe, die in einer Grafik Daten trägt (Balken, Linie, Fläche, Legendenfeld), erreicht
				<strong>mit einem einzigen Wert</strong> mindestens 3:1 auf der hellen Karte (Weiß) und auf der
				dunklen Karte (gray-900). Unter jedem Feld muss deshalb hell und dunkel mindestens <em>Grafik</em> stehen.
				Neue Farben vor dem Eintragen in Directus oder im Code hier prüfen.
			</p>
			<p class="text-sm text-gray-600 dark:text-gray-400">
				Einzige Ausnahme ist Photovoltaik (#E0A906): abgedunkelt wirkt das Gelb senfig. Farben, die trotzdem
				unter 3:1 liegen, dunkeln oder hellen <code class="font-mono">graphicFillVars</code> und
				<code class="font-mono">graphicLineVars</code> ($lib/utils/themedColor) zur Laufzeit im selben Farbton ab.
				Das ist nur ein Auffangnetz.
			</p>
		</div>

		{#each dataColors as group}
			<h4 class="font-semibold mt-8">{group.title}</h4>
			{#if group.note}
				<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">{group.note}</p>
			{/if}
			<div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 mt-3">
				{#each group.colors as c}
					<Swatch hex={c.hex} name={c.name} token={c.uses ?? ''} />
				{/each}
			</div>
		{/each}

		<h3 class="text-xl font-semibold mt-10">Farbskalen green, blue, red</h3>
		<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
			Tailwind-Tokens aus <code class="font-mono">tailwind.config.cjs</code>, die Tailwinds eigene Grün-,
			Blau- und Rottöne ersetzen; die Werte stammen aus ColorBrewer (Greens, Blues, Reds). Für Karten und
			Reihen ohne Themenbezug. Sequenziell: eine Skala von hell nach dunkel.
			Divergierend: Blau gegen Rot, nie Rot gegen Grün.
		</p>
		<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
			Skalen bleiben unverändert, denn ihre hellen und dunklen Enden gehören zur Aussage. Als einzelne
			Datenfarbe (Balken, Linie) eignen sich nur Stufen, die auf beiden Karten 3:1 erreichen:
			{#each Object.entries(scaleMarkSteps) as [key, list], i}{i ? ', ' : ''}<code class="font-mono">{key}-{list.join('/')}</code>{/each}.
			Hellere oder dunklere Stufen nur in Karten und Heatmaps mit Legende oder als Fläche, deren Grenze
			eine kontrastreiche Linie zeigt.
		</p>
		{#each Object.entries(palettes) as [key, hexes]}
			<div class="mt-4">
				<p class="font-mono text-sm mb-1.5">{key}</p>
				<div class="grid grid-cols-5 sm:grid-cols-10 gap-2">
					{#each hexes as hex, i}
						<Swatch {hex} token="{key}-{steps[i]}" compact />
					{/each}
				</div>
			</div>
		{/each}

		<h3 class="text-xl font-semibold mt-10">Grau (Interface)</h3>
		<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
			<code class="font-mono">gray</code> ist Tailwinds <code class="font-mono">zinc</code>. Hell: Weiß, Flächen
			gray-50/100, Linien gray-200. Dunkel: Hintergrund gray-950, Karten gray-900, Flächen gray-800,
			Linien gray-700/800.
		</p>
		<div class="grid grid-cols-6 sm:grid-cols-11 gap-2 mt-4">
			{#each grays as [step, cls, hex]}
				<div>
					<div class="h-14 rounded-lg border border-black/10 dark:border-white/10 {cls}"></div>
					<p class="font-mono text-xs mt-1">gray-{step}</p>
					<p class="font-mono text-xs text-gray-500 uppercase">{hex}</p>
				</div>
			{/each}
		</div>

		<h3 class="text-xl font-semibold mt-10">Marken- und Akzentfarben</h3>
		<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
			Gefunden im Scan, aber ohne gemeinsamen Token. Vorschlag: ein Token <code class="font-mono">brand</code>
			(#28A889) mit hell/dunkel-Stufe, die übrigen Grüntöne darauf zurückführen.
		</p>
		<div class="grid grid-cols-2 sm:grid-cols-5 gap-4 mt-4">
			{#each brandGreens as c}
				<div>
					<Swatch hex={c.hex} name={c.name} token={c.token} />
					<p class="text-xs text-gray-500 mt-0.5">{c.note}</p>
				</div>
			{/each}
		</div>

		<h3 class="text-xl font-semibold mt-10">CO₂-Budget</h3>
		<div class="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4">
			{#each budget as c}
				<Swatch hex={c.hex} name={c.name} token={c.token} />
			{/each}
		</div>

		<h3 class="text-xl font-semibold mt-10">Status-Farben (Maßnahmenmonitor)</h3>
		<PolicyMonitor mode="colors" />

		<h3 class="text-xl font-semibold mt-10">Verläufe</h3>
		<p class="text-sm text-gray-600 dark:text-gray-400 mt-1">Klassen aus <code class="font-mono">app.css</code>.</p>
		<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mt-4">
			{#each gradients as [cls, label, token]}
				<div>
					<div class="h-20 rounded-xl {cls}"></div>
					<p class="text-sm font-semibold mt-1.5">{label}</p>
					<p class="font-mono text-xs text-gray-500">.{token}</p>
				</div>
			{/each}
		</div>
	</section>

	<!-- TYPOGRAFIE -->
	<section id="typografie" class="mt-20 scroll-mt-20">
		<h2 class="text-3xl font-semibold">Typografie</h2>
		<div class="grid sm:grid-cols-2 gap-6 mt-6">
			<div class="rounded-xl border border-gray-200 dark:border-gray-800 p-5">
				<p class="text-5xl">Aa</p>
				<p class="font-semibold mt-2">Barlow</p>
				<p class="text-sm text-gray-600 dark:text-gray-400">
					Für alle Texte. Geladene Schnitte: 200, 400, 600. Für Fettes immer
					<code class="font-mono">font-semibold</code> (600): <code class="font-mono">font-bold</code> (700) ist nicht
					geladen und erscheint ohnehin als 600.
				</p>
				<div class="flex gap-4 mt-3 text-2xl">
					<span class="font-extralight">Klima 200</span>
					<span class="font-normal">Klima 400</span>
					<span class="font-semibold">Klima 600</span>
				</div>
			</div>
			<div class="rounded-xl border border-gray-200 dark:border-gray-800 p-5">
				<p class="text-5xl font-condensed">Aa 123</p>
				<p class="font-semibold mt-2">Barlow Condensed</p>
				<p class="text-sm text-gray-600 dark:text-gray-400">
					Nur für große Kennzahlen (<code class="font-mono">.font-condensed</code>). Geladene Schnitte: 500, 800.
					Standard ist <code class="font-mono">font-medium</code> (500), nicht <code class="font-mono">font-light</code>.
				</p>
				<div class="flex gap-4 mt-3 text-2xl font-condensed">
					<span style="font-weight: 500">105 Anlagen</span>
					<span style="font-weight: 800">−48 %</span>
				</div>
			</div>
		</div>

		<h3 class="text-xl font-semibold mt-10">Schriftgrößen</h3>
		<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
			Soll-Werte für neuen Code. Im Bestand stehen oft noch <code class="font-mono">font-bold</code> und
			<code class="font-mono">font-light</code>, die beim nächsten Anfassen umgestellt werden.
		</p>
		<div class="mt-4 divide-y divide-gray-200 dark:divide-gray-800 border-y border-gray-200 dark:border-gray-800">
			{#each typeScale as t}
				<div class="grid md:grid-cols-[14rem_1fr] gap-2 md:gap-6 py-4">
					<div>
						<p class="font-semibold text-sm">{t.role}</p>
						<p class="font-mono text-xs text-gray-500 mt-0.5">{t.cls}</p>
						<p class="text-xs text-gray-500">{t.size}</p>
					</div>
					<p class={t.cls}>{t.sample}</p>
				</div>
			{/each}
		</div>

		<h3 class="text-xl font-semibold mt-10">Fließtext und Links</h3>
		<div class="text max-w-2xl text-lg mt-2">
			<p>
				Texte aus dem CMS stehen in einem Container mit der Klasse <code class="font-mono text-base">.text</code>.
				Links sind unterstrichen, die Linie ist zu 20 % deckend und wird beim Hover voll:
				<a href="#typografie">ein Beispiel-Link</a>. Hochgestellte Fragezeichen öffnen das Glossar
				<span class="glossary-label inline-flex items-center justify-center" aria-hidden="true"></span>.
			</p>
			<ul>
				<li>Listen bekommen einen Strich als Aufzählungszeichen.</li>
				<li>Abstand zwischen Absätzen: 0,75 rem.</li>
			</ul>
		</div>
	</section>

	<!-- VISUALISIERUNGEN -->
	<section id="visualisierungen" class="mt-20 scroll-mt-20">
		<h2 class="text-3xl font-semibold">Visualisierungen</h2>
		<p class="mt-2 max-w-2xl text-gray-700 dark:text-gray-300">
			Alles, was Daten zeigt: die Grafikkarte als Rahmen, die Regeln für Diagramme, die Diagrammtypen, Kennzahl-Kacheln,
			Zustände und Icons.
		</p>

		<ChartAnatomy />

		<h3 class="text-xl font-semibold mt-12">Regeln für Diagramme</h3>
		<div class="grid md:grid-cols-2 gap-8 mt-4">
			<ul class="text-sm space-y-2 text-gray-700 dark:text-gray-300">
				<li><strong>Primitives</strong> aus <code class="font-mono">$lib/components/charts/primitives</code>: Chart, AxisX/Y, Line, Area, BarY, BarStack, Tooltip, Legend, RuleX/Y.</li>
				<li><strong>Achsen</strong>: Gitterlinien hinter den Marken, Beschriftung davor (AxisY zweimal: <code class="font-mono">grid</code>, dann <code class="font-mono">labels</code>). Ticks <code class="font-mono">text-xs fill-gray-500</code>.</li>
				<li><strong>Mehrere Reihen</strong>: immer Legende. Farbe plus Strichart, Beschriftung oder Markerform.</li>
				<li><strong>Tooltip</strong> nennt den Wert mit Einheit, nicht nur ein Farbfeld.</li>
				<li><strong>Sektoren</strong> immer in ihrer Sektorfarbe, mit Icon in der Legende.</li>
			</ul>
			<SectorLegends />
		</div>


		<ChartTypes />

		<h3 class="text-xl font-semibold mt-10">Kennzahl-Kacheln</h3>
		<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
			Startseite und Themenseiten (<code class="font-mono">blocks/Panel.svelte</code>). Hintergrund- und
			Textfarbe kommen aus dem CMS, deshalb den Kontrast beim Anlegen prüfen. Die Beispiele sind echte Kacheln der Startseiten von .de und .at, live mit aktuellen Werten.
		</p>
		<PanelExamples />
		<p class="text-sm text-gray-600 dark:text-gray-400 mt-6 max-w-2xl">
			Von der Startseite klimadashboard.at: „Sektoren“ ist die einzige helle Kachel (#FFF2D5 mit #444444) und zeigt, dass die
			Kachelfarben im CMS frei wählbar sind.
		</p>
		<div class="mt-2"><PanelExamples ids={[10, 13]} /></div>

		<h3 class="text-xl font-semibold mt-10">Ladezustand, Fehler, keine Daten</h3>
		<div class="grid sm:grid-cols-3 gap-4 mt-4">
			<div class="h-[140px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse" aria-label="Lädt"></div>
			<div class="h-[140px] flex items-center justify-center text-red-700 dark:text-red-400 border border-gray-200 dark:border-gray-800 rounded">Daten konnten nicht geladen werden</div>
			<div class="h-[140px] flex items-center justify-center text-gray-500 border border-gray-200 dark:border-gray-800 rounded">Keine Daten verfügbar</div>
		</div>

		<IconInventory />
	</section>

	<!-- LAYOUT -->
	<section id="layout" class="mt-20 scroll-mt-20">
		<h2 class="text-3xl font-semibold">Layout &amp; Formen</h2>
		<div class="grid md:grid-cols-2 gap-8 mt-6">
			<div>
				<h3 class="font-semibold">Raster</h3>
				<ul class="text-sm space-y-1.5 mt-2 text-gray-700 dark:text-gray-300">
					<li><code class="font-mono">.container</code>: zentriert, 1 rem Rand, max. 1280 px ab xl.</li>
					<li>Header fest oben, 56 px hoch (<code class="font-mono">h-14</code>-Platzhalter), weiß/90 mit Unschärfe.</li>
					<li>Titel max. <code class="font-mono">max-w-2xl</code> (672 px), Einleitung <code class="font-mono">max-w-xl</code> (576 px).</li>
					<li>Grafikkarten im Raster mit 1–2 Spalten, Abstand 1 rem.</li>
					<li>Startseite: Kachelraster mit 4 px Abstand (<code class="font-mono">gap-1 p-1</code>), Kacheln <code class="font-mono">rounded-2xl</code> (<code class="font-mono">blocks/Grid.svelte</code>).</li>
					<li>Abschnitte: <code class="font-mono">mt-16</code> vor einer H2.</li>
				</ul>
			</div>
			<div>
				<h3 class="font-semibold">Rundungen</h3>
				<div class="grid grid-cols-3 sm:grid-cols-5 gap-3 mt-3">
					{#each [['rounded-sm', 'Checkbox, Logo'], ['rounded-lg', 'Tooltip, Menü'], ['rounded-xl', 'Grafikkarte'], ['rounded-2xl', 'Seitenkopf, Video, Startseiten-Kacheln'], ['rounded-full', 'Buttons, Pills']] as [r, use]}
						<div>
							<div class="h-14 bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 {r}"></div>
							<p class="font-mono text-xs mt-1">{r}</p>
							<p class="text-xs text-gray-500">{use}</p>
						</div>
					{/each}
				</div>
				<h3 class="font-semibold mt-6">Linien &amp; Schatten</h3>
				<p class="text-sm text-gray-700 dark:text-gray-300 mt-2">
					Flächen werden mit 1-px-Linien getrennt (<code class="font-mono">border-gray-200</code> /
					<code class="font-mono">dark:border-gray-800</code> oder <code class="font-mono">border-current/10</code>).
					Schatten nur für schwebende Elemente: Tooltip, Dropdown (<code class="font-mono">shadow-lg</code>).
				</p>
			</div>
		</div>

		<div class="grid md:grid-cols-3 gap-8 mt-10">
			<div>
				<h3 class="text-xl font-semibold">Abstände</h3>
				<p class="text-sm text-gray-600 dark:text-gray-400 mt-1">Tailwind-Skala in 4-px-Schritten. Diese Stufen reichen:</p>
				<ul class="mt-3 space-y-2 text-sm">
					{#each [['1', '4 px', 'Kachelraster, Icon zu Text'], ['2', '8 px', 'innerhalb von Bedienelementen'], ['3', '12 px', 'Umschalter über der Karte'], ['4', '16 px', 'Karteninnenraum, Raster'], ['6', '24 px', 'Grafikzeilen untereinander'], ['10', '40 px', 'vor einer H3'], ['16', '64 px', 'vor einer H2']] as [k, px, use]}
						<li class="grid grid-cols-[4.5rem_1fr] items-center gap-3">
							<span class="h-3 bg-gray-800 dark:bg-gray-200 rounded-sm" style="width: {parseInt(px)}px"></span>
							<span><code class="font-mono">{k}</code> · {px} · <span class="text-gray-500">{use}</span></span>
						</li>
					{/each}
				</ul>
			</div>
			<div>
				<h3 class="text-xl font-semibold">Breakpoints</h3>
				<p class="text-sm text-gray-600 dark:text-gray-400 mt-1">Mobil zuerst, Tailwind-Standard:</p>
				<ul class="mt-3 space-y-1.5 text-sm">
					{#each [['sm', '640 px', 'zwei Spalten für Kacheln'], ['md', '768 px', 'größere Titel, Grafiken zweispaltig'], ['lg', '1024 px', 'Kachelraster vierspaltig'], ['xl', '1280 px', 'Container begrenzt, Seitenleiste statt Leiste unten'], ['2xl', '1536 px', 'Seitenleiste weiter eingerückt']] as [k, px, use]}
						<li class="grid grid-cols-[2.5rem_4.5rem_1fr] gap-2"><code class="font-mono">{k}</code><span class="tabular-nums">{px}</span><span class="text-gray-600 dark:text-gray-400">{use}</span></li>
					{/each}
				</ul>
				<p class="text-sm text-gray-600 dark:text-gray-400 mt-3">Grafiken richten sich nach ihrer eigenen Breite (<code class="font-mono">bind:clientWidth</code>), nicht nach dem Fenster: unter 500 px kleinere Ränder.</p>
			</div>
			<div>
				<h3 class="text-xl font-semibold">Bewegung</h3>
				<ul class="text-sm space-y-1.5 mt-2 text-gray-700 dark:text-gray-300">
					<li>Übergänge 150–350 ms, für Farben <code class="font-mono">transition-colors</code>.</li>
					<li>Aufklappen über <code class="font-mono">grid-template-rows</code> oder <code class="font-mono">slide</code> (200 ms).</li>
					<li>Grafiken bauen sich einmal beim ersten Sichtbarwerden auf, nicht bei jedem Scrollen.</li>
					<li>Bei <code class="font-mono">prefers-reduced-motion</code> nur Deckkraft oder keine Bewegung (<code class="font-mono">motion-reduce:</code>).</li>
					<li>Nichts blinkt oder läuft endlos; die Bildstrecke im Einstiegsraster lässt sich anhalten.</li>
				</ul>
			</div>
		</div>

		<h3 class="text-xl font-semibold mt-12">Analyse als Langform</h3>
		<div class="grid md:grid-cols-2 gap-8 mt-2">
			<p class="text-sm text-gray-700 dark:text-gray-300">
				Beispiel auf .at: „Baum statt Blech: Wie einfach Bims in Wien beschleunigt werden können“. Titel als These über bis
				zu drei Zeilen, Einleitung in <code class="font-mono">text-lg</code>, dann eine Karte über die volle Breite mit
				Filterleiste (Zeitraum, Jahres-Pills, Kategorien, Linie, Bezirk) und Grafiken mit Fragen als Überschrift. Am Ende
				wie jede Themenseite: Fragen und Antworten, Newsletter, Spenden, Feedback.
			</p>
			<p class="text-sm text-gray-700 dark:text-gray-300">
				Abweichung: Die Filterleiste nutzt eigene Pills, Datumsfelder und Checkboxen statt
				<code class="font-mono">Switch</code>, <code class="font-mono">Checkbox</code> und
				<code class="font-mono">Select</code> aus <code class="font-mono">$lib/components</code>. Neue Analysen nutzen
				die gemeinsamen Bedienelemente.
			</p>
		</div>
	</section>

	<!-- KOMPONENTEN -->
	<section id="komponenten" class="mt-20 scroll-mt-20">
		<h2 class="text-3xl font-semibold">Komponenten</h2>
		<p class="mt-2 max-w-2xl text-gray-700 dark:text-gray-300">
			Neue Oberflächen nutzen <code class="font-mono text-sm">$lib/components/ui</code>. Die globalen Klassen
			<code class="font-mono text-sm">.button</code>, <code class="font-mono text-sm">.dropdown</code> und
			<code class="font-mono text-sm">.input</code> stammen aus älteren Teilen und sehen gleich aus.
		</p>

		<h3 class="text-xl font-semibold mt-10">Buttons</h3>
		<div class="flex flex-wrap items-center gap-3 mt-4">
			<Button>Standard</Button>
			<Button variant="primary">Primär</Button>
			<Button variant="secondary">Sekundär</Button>
			<Button variant="accent">Akzent</Button>
			<Button variant="ghost">Ghost</Button>
			<Button disabled>Deaktiviert</Button>
		</div>
		<div class="flex flex-wrap items-center gap-3 mt-3">
			<Button size="sm">sm</Button>
			<Button size="md">md</Button>
			<Button size="lg">lg</Button>
			<Button size="xl">xl</Button>
			<Button class="!bg-green-400 dark:!bg-green-500 dark:!text-gray-950 hover:!bg-green-500 dark:hover:!bg-green-400">
				<IconHeart size={18} aria-hidden="true" /> Spenden
			</Button>
		</div>
		<p class="text-xs text-gray-500 mt-2">
			Pill-Form, fett, Fokus mit sichtbarem Outline. Der grüne Spenden-Button ist heute ein
			überschriebener Standard-Button (<code class="font-mono">!bg-green-400</code>). Im Dunkelmodus dunkle Schrift auf
			green-500 (9,9:1); weiße Schrift auf green-600 erreichte nur 2,9:1.
		</p>

		<h3 class="text-xl font-semibold mt-10">Bedienelemente</h3>
		<div class="grid md:grid-cols-2 gap-8 mt-4">
			<div class="space-y-5">
				<Switch
					label="Ansicht"
					views={[
						{ key: 'total', label: 'Gesamt' },
						{ key: 'sectors', label: 'Sektoren' },
						{ key: 'percapita', label: 'Pro Kopf' }
					]}
					activeView={view}
					on:itemClick={(e) => (view = e.detail)}
				/>
				<Select
					label="Jahr"
					bind:value={year}
					options={['2022', '2023', '2024', '2025'].map((y) => ({ value: y, label: y }))}
				/>
				<RangeSlider label="Zieljahr" bind:value={range} min={2025} max={2045} format={(v) => String(v)} />
				<DrilldownDemo />
				<div>
					<p class="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Ausklappbare Zeile</p>
					<Foldout title="Endenergieverbrauch">
						<div class="h-24 rounded-xl border border-dashed border-gray-300 dark:border-gray-700 flex items-center justify-center text-sm text-gray-500">Hier steht die Grafikkarte.</div>
					</Foldout>
					<p class="text-xs text-gray-500 mt-2 max-w-md">Wie die eingeklappten Grafiken der Regionsseiten: Karte mit Titel und rundem Chevron, offen ein Pill-Button zum Einklappen. Höhe animiert über <code class="font-mono">grid-template-rows</code>, Fokus springt mit. Im Styleguide als <code class="font-mono">Foldout.svelte</code>, auch bei den Icons.</p>
				</div>
			</div>
			<div class="space-y-5">
				<Toggle label="Absolute Werte" bind:checked={perCapita} />
				<Checkbox label="Zielpfad anzeigen" bind:checked={showTarget} />
				<div>
					<p class="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Suchfeld (.input)</p>
					<input class="input w-full" type="text" placeholder="Nach Städten, Gemeinden oder Themen suchen…" aria-label="Suche (Beispiel)" />
				</div>
				<p class="text-xs text-gray-500 tabular-nums">
					Zustand: Ansicht={view}, Jahr={year}, Zieljahr={range}, absolut={perCapita}, Ziel={showTarget}
				</p>
			</div>
		</div>

		<ComponentDemos />

		<h3 class="text-xl font-semibold mt-10">Maßnahmenmonitor</h3>
		<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
			Nur auf .at (<code class="font-mono">routes/policies</code>): Filter als Pills (Thema, Institution, Typ), darunter die
			Zählung je Status und ein Balken über alle Maßnahmen, dann Karten im Raster wie die Startseiten-Kacheln
			(<code class="font-mono">gap-1</code>, <code class="font-mono">rounded-2xl</code>, Fläche <code class="font-mono">bg-current/5</code>).
			Live aus Directus; Farben siehe Farben → Status-Farben.
		</p>
		<PolicyMonitor />
	</section>

	<!-- REGIONEN -->
	<RegionalSection />

	<!-- ZAHLEN -->
	<section id="zahlen" class="mt-20 scroll-mt-20">
		<h2 class="text-3xl font-semibold">Zahlen &amp; Sprache</h2>
		<p class="mt-2 max-w-2xl text-gray-700 dark:text-gray-300">
			Zahlen immer über <code class="font-mono text-sm">$lib/utils/formatters</code>. Zwischen Zahl und
			Einheit steht ein schmales geschütztes Leerzeichen (U+202F), auch vor %.
		</p>
		<div class="mt-4 overflow-auto rounded border border-gray-200 dark:border-gray-700 text-sm max-w-3xl">
			<table class="w-full">
				<thead class="bg-gray-50 dark:bg-gray-800">
					<tr>
						<th class="px-3 py-2 text-left font-semibold border-b border-gray-200 dark:border-gray-700">Funktion</th>
						<th class="px-3 py-2 text-right font-semibold border-b border-gray-200 dark:border-gray-700">Ergebnis</th>
					</tr>
				</thead>
				<tbody class="text-gray-700 dark:text-gray-300">
					{#each [['formatNumber(1234567.891, 1)', formatNumber(sample, 1)], ['formatPercent(29.14)', formatPercent(29.14)], ['formatCO2(648830000)', formatCO2(648_830_000)], ['formatPower(6610000)', formatPower(6_610_000)], ['formatPopulation(83500000)', formatPopulation(83_500_000)], ['formatDate(\'2026-12-09\')', formatDate('2026-12-09')]] as [fn, out]}
						<tr>
							<td class="px-3 py-2 font-mono text-xs border-b border-gray-100 dark:border-gray-800">{fn}</td>
							<td class="px-3 py-2 text-right tabular-nums border-b border-gray-100 dark:border-gray-800">{out}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<ul class="text-sm space-y-1.5 mt-6 text-gray-700 dark:text-gray-300 max-w-2xl">
			<li><strong>CO₂</strong> immer mit tiefgestellter 2 (Unicode ₂), auch in Titeln und Buttons.</li>
			<li><strong>Datum</strong>: zweistellig wie <code class="font-mono">formatDate</code>, „Datenstand: 09.12.2026“ unter Grafiken. Ausgeschrieben („9. Dezember 2026“) mit <code class="font-mono">formatDate(d, 'long')</code>.</li>
			<li><strong>Große Zahlen</strong>: ab einer Million abgekürzt mit zwei Nachkommastellen („83,50 Mio.“, „648,83 Mt CO₂“, „6,61 GW“), so wie die Formatter rechnen. In Fließtext aus dem CMS ausgeschrieben („6,6 Millionen“).</li>
			<li><strong>Prozent</strong>: immer mit schmalem Leerzeichen („29,1 %“). Texte aus dem CMS und ältere Grafiken schreiben teils „48%“; beim Bearbeiten angleichen.</li>
			<li><strong>Tabellen</strong>: Zahlen rechtsbündig mit <code class="font-mono">tabular-nums</code>.</li>
			<li><strong>Bevölkerung</strong>: zählt für das Kalenderjahr ihres Stichtags, in Österreich 1.1., in Deutschland 31.12. (<code class="font-mono">$lib/utils/population</code>).</li>
		</ul>
	</section>

	<!-- A11Y -->
	<section id="barrierefreiheit" class="mt-20 scroll-mt-20">
		<h2 class="text-3xl font-semibold">Barrierefreiheit</h2>
		<p class="mt-2 max-w-2xl text-gray-700 dark:text-gray-300">
			Ziel ist WCAG 2.1 AA: Text 4,5:1, große Schrift und Grafikelemente 3:1, alles per Tastatur bedienbar.
		</p>
		<div class="grid md:grid-cols-2 gap-8 mt-6">
			<div>
				<h3 class="text-xl font-semibold">Fokus</h3>
				<p class="text-sm text-gray-600 dark:text-gray-400 mt-1">
					Ein Stil für alles: <code class="font-mono">focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500</code>,
					auf farbigen Flächen zusätzlich <code class="font-mono">ring-offset-2</code>. Der Ring erscheint nur bei
					Tastaturbedienung. Mit Tab durch die Beispiele gehen:
				</p>
				<div class="flex flex-wrap gap-3 mt-3">
					<button type="button" class="px-4 py-2 rounded-full bg-gray-100 dark:bg-gray-800 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Button</button>
					<button type="button" class="px-4 py-2 rounded-full bg-blue-600 text-white font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950">Auf Farbe</button>
					<a href="#barrierefreiheit" class="px-1 underline underline-offset-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Link</a>
				</div>
				<h3 class="text-xl font-semibold mt-8">Zielgrößen</h3>
				<p class="text-sm text-gray-600 dark:text-gray-400 mt-1">
					Klickflächen mindestens 24 × 24 px, auf Touch-Geräten besser 44 × 44 px. Kleine Icons bekommen Innenabstand
					statt einer kleineren Fläche.
				</p>
				<div class="flex items-end gap-4 mt-3 text-xs text-gray-500">
					<div class="text-center"><span class="block w-6 h-6 rounded-full border-2 border-gray-400 mx-auto"></span>24 px Minimum</div>
					<div class="text-center"><span class="block w-11 h-11 rounded-full border-2 border-gray-800 dark:border-gray-200 mx-auto"></span>44 px Touch</div>
				</div>
			</div>
			<div>
				<h3 class="text-xl font-semibold">Grafiken für Screenreader</h3>
				<ul class="text-sm space-y-1.5 mt-2 text-gray-700 dark:text-gray-300 list-disc pl-5">
					<li>Die Kernaussage über der Grafik ist ein ganzer Satz mit den wichtigsten Zahlen. Sie ist die Kurzbeschreibung.</li>
					<li>Das SVG bekommt <code class="font-mono">role="img"</code> und ein <code class="font-mono">aria-label</code> mit Titel und Zeitraum; Achsen und Marken darin <code class="font-mono">aria-hidden</code>.</li>
					<li>Die Tabellenansicht ist die vollständige Textalternative, mit <code class="font-mono">&lt;caption&gt;</code> und Spaltenköpfen.</li>
					<li>Tooltips sind Zusatz: Jeder Wert ist auch ohne Maus über Tabelle oder Beschriftung erreichbar.</li>
				</ul>
				<h3 class="text-xl font-semibold mt-8">Weitere Regeln</h3>
				<ul class="text-sm space-y-1.5 mt-2 text-gray-700 dark:text-gray-300 list-disc pl-5">
					<li>Jede Farbe braucht eine <code class="font-mono">dark:</code>-Variante für Hintergrund und Text.</li>
					<li>Bedeutung nie nur über Farbe: Strichart, Beschriftung oder Form dazu. Kein Rot-Grün als einziges Paar.</li>
					<li>Tabs mit <code class="font-mono">role="tab"</code> und Pfeiltasten (siehe Komponenten → Tabs).</li>
					<li>Icons neben Text bekommen <code class="font-mono">aria-hidden</code>, Icon-Buttons ein <code class="font-mono">aria-label</code>.</li>
					<li>Bewegung respektiert <code class="font-mono">prefers-reduced-motion</code> (siehe Layout → Bewegung).</li>
					<li>Schrift nie unter 12 px (<code class="font-mono">text-xs</code>).</li>
				</ul>
			</div>
		</div>
	</section>
</div>

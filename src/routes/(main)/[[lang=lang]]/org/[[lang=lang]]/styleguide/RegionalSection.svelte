<!--
	Styleguide-Abschnitt „Regionale Dashboards“.
	Grundlage: Scan von /regions/metropolregion-nuernberg (Dezember 2026) und die Komponenten in
	src/routes/(main)/[[lang=lang]]/regions/[id]/. Werte in den Beispielen sind Beispielwerte.
-->
<script lang="ts">
	import Switch from '$lib/components/Switch.svelte';
	import SectionQuestions from '../../../regions/[id]/SectionQuestions.svelte';

	// Tabler-Icons als SVG-Strings, so wie die Abschnitts-Icons aus dem CMS kommen
	const svg = (d: string) =>
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
	const icons = {
		intro: svg('<path d="M5 12l-2 0l9 -9l9 9l-2 0"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7"/>'),
		emissions: svg('<path d="M3 21h18"/><path d="M5 21v-12l5 4v-4l5 4h4"/><path d="M19 21v-8l-1.436 -9.574a.5 .5 0 0 0 -.495 -.426h-1.145a.5 .5 0 0 0 -.494 .418l-1.43 8.582"/>'),
		energy: svg('<path d="M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11"/>'),
		mobility: svg('<path d="M3 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M17 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M5 17h-2v-6l2 -5h9l4 5h1a2 2 0 0 1 2 2v4h-2m-4 0h-6m-6 -6h15m-6 0v-5"/>'),
		heating: svg('<path d="M12 12c2 -2.96 0 -7 -1 -8c0 3.038 -1.773 4.741 -3 6c-1.226 1.26 -2 3.24 -2 5a6 6 0 1 0 12 0c0 -1.532 -1.056 -3.94 -2 -5c-1.786 3 -2.791 3 -4 2z"/>'),
		climate: svg('<path d="M10 13.5a4 4 0 1 0 4 0v-8.5a2 2 0 0 0 -4 0v8.5"/><path d="M10 9l4 0"/>'),
		map: svg('<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15"/><path d="M15 6v15"/>'),
		chevron: svg('<path d="M6 9l6 6l6 -6"/>')
	};

	const questionSections = [
		{ id: 'emissions', title: 'Treibhausgase', icon: icons.emissions, question: 'Wie viele **Treibhausgase** stoßen wir aus?' },
		{ id: 'energy', title: 'Erneuerbaren', icon: icons.energy, question: 'Wie schnell wachsen die **Erneuerbaren**?' },
		{ id: 'mobility', title: 'Verkehrswende', icon: icons.mobility, question: 'Wie steht’s um die **Verkehrswende**?' },
		{ id: 'heating', title: 'Gebäude', icon: icons.heating, question: 'Wie heizen wir unsere **Gebäude**?' },
		{ id: 'climate', title: 'Klima', icon: icons.climate, question: 'Wie verändert sich unser **Klima**?' }
	];

	const tints = [
		{ name: 'Benzin', hex: '#F6B94D' },
		{ name: 'Diesel', hex: '#F49AC9' },
		{ name: 'Elektro', hex: '#6EE7B7' },
		{ name: 'Zu Fuß', hex: '#7CC4F2' },
		{ name: 'Fahrrad', hex: '#9BE3F0' },
		{ name: 'ÖPNV', hex: '#F5C451' },
		{ name: 'Mitfahrer:in', hex: '#C4B0FA' },
		{ name: 'Fahrer:in', hex: '#F58FB0' }
	];

	let activeView = $state('emissions');
	let open = $state(false);
</script>

<section id="regionen" class="mt-20 scroll-mt-20">
	<h2 class="text-3xl font-semibold">Regionale Dashboards</h2>
	<p class="mt-2 max-w-2xl text-gray-700 dark:text-gray-300">
		Jede Region hat eine eigene Seite unter <code class="font-mono text-sm">/regions/[id]</code>. Vorbild ist
		das Dashboard der Metropolregion Nürnberg. Von oben nach unten: Einstiegsraster, Fragen-Navigation,
		Themenabschnitte mit Grafikzeilen. Am Rand begleitet eine Navigation durch die Seite.
	</p>

	<!-- Einstiegsraster -->
	<h3 class="text-xl font-semibold mt-10">Einstiegsraster</h3>
	<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
		Kacheln ohne Rand, 4 px Abstand (<code class="font-mono">gap-1 p-1</code>), alle
		<code class="font-mono">rounded-xl</code>. Links die Willkommenskachel über zwei Spalten, rechts eine
		Bildstrecke über zwei Zeilen, dazwischen Kennzahl-Kacheln. Je nach Breite 2 bis 4 Kachelspalten
		(<code class="font-mono">Intro.svelte</code>).
	</p>
	<div class="mt-4 grid grid-cols-2 md:grid-cols-[1fr_1fr_40%] gap-1 p-1 bg-white dark:bg-gray-950 rounded-xl border border-gray-200 dark:border-gray-800">
		<!-- Willkommenskachel -->
		<div class="col-span-2 rounded-xl bg-gradient-to-tr from-[#006E54] to-[#004636] text-white p-4 flex flex-col min-h-48">
			<p class="font-semibold leading-none mb-3 text-3xl">Klimadashboard<br />Musterregion</p>
			<p class="leading-snug text-base mb-auto max-w-md">
				Das Klimadashboard zeigt die Auswirkungen der Klimakrise in deiner Region und begleitet die
				Umsetzung der Energie- und Mobilitätswende.
			</p>
			<p class="flex gap-3 mt-4 text-sm leading-none">
				<span>Metropolregion</span><span>3,6 Mio.</span><span>21 808 km²</span>
			</p>
		</div>
		<!-- Bildstrecke -->
		<div class="col-span-2 md:col-span-1 md:row-span-2 rounded-xl bg-gray-100 dark:bg-gray-800 min-h-48 relative overflow-hidden flex items-end p-4">
			<div>
				<p class="text-sm font-semibold">Bildstrecke</p>
				<p class="text-sm text-gray-600 dark:text-gray-400">
					Illustrationen mit Leitfrage („Wie wär’s besser?“), wechseln alle 7,5 s, Seitenpunkte unten rechts.
				</p>
			</div>
			<div class="absolute bottom-4 right-4 flex gap-2" aria-hidden="true">
				<span class="h-2 w-6 rounded bg-gray-900 dark:bg-white"></span>
				<span class="h-2 w-2 rounded-full bg-gray-900/40 dark:bg-white/50"></span>
				<span class="h-2 w-2 rounded-full bg-gray-900/40 dark:bg-white/50"></span>
			</div>
		</div>
		<!-- Kennzahl-Kacheln -->
		{#each [{ bg: '#3F4A8A', title: 'Emissionsreduktion', n: '−33', unit: '% 1990–2022', cap: 'Ziel 2045: klimaneutral' }, { bg: '#865000', title: 'Solar-Ausbau', n: '43.682', unit: 'neue Anlagen 2026', cap: 'Neue Anlagen pro Jahr' }] as k}
			<div class="relative flex flex-col p-4 rounded-xl text-white min-h-44" style="background-color: {k.bg}">
				<h4 class="text-base leading-tight font-semibold">{k.title}</h4>
				<p class="mt-3 flex flex-wrap items-baseline gap-x-1.5 leading-none">
					<span class="text-3xl sm:text-4xl font-light tracking-[-0.01em]">{k.n}</span>
					<span class="text-sm leading-tight text-white/80">{k.unit}</span>
				</p>
				<p class="mt-1.5 text-sm leading-snug text-white/80">{k.cap}</p>
				<p class="mt-auto pt-3 text-xs leading-tight text-white/80">Quelle: Beispielwerte</p>
			</div>
		{/each}
	</div>

	<h4 class="font-semibold mt-8">Reihenfarben auf dunklen Kacheln</h4>
	<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
		Mini-Grafiken in den Kacheln nutzen aufgehellte Töne (<code class="font-mono">TINTS</code>), damit sie auf
		den dunklen Flächen mindestens 4:1 erreichen.
	</p>
	<div class="grid grid-cols-4 sm:grid-cols-8 gap-2 mt-4 p-3 rounded-xl" style="background-color: #2F4560">
		{#each tints as c}
			<div class="text-white">
				<div class="h-10 rounded-lg" style="background-color: {c.hex}"></div>
				<p class="text-xs font-semibold mt-1">{c.name}</p>
				<p class="font-mono text-xs text-white/80 uppercase">{c.hex}</p>
			</div>
		{/each}
	</div>

	<!-- Fragen-Navigation -->
	<h3 class="text-xl font-semibold mt-10">Fragen-Navigation</h3>
	<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
		Unter dem Einstiegsraster: ein Eintrag pro Abschnitt, Strich-Icon, kurze Frage mit fettem Schlüsselwort,
		kleiner Pfeil. Die Frage kommt aus dem CMS, das Schlüsselwort steht dort in <code class="font-mono">**…**</code>
		(<code class="font-mono">SectionQuestions.svelte</code>, live).
	</p>
	<div class="mt-2 rounded-xl border border-gray-200 dark:border-gray-800">
		<SectionQuestions sections={questionSections} regionName="Musterregion" />
	</div>

	<!-- Abschnittskopf + Umschalter -->
	<h3 class="text-xl font-semibold mt-10">Abschnittskopf und Grafik-Umschalter</h3>
	<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
		Jeder Abschnitt beginnt zentriert: Icon in Textfarbe in der Titelzeile (<code class="font-mono">text-3xl</code>,
		normal, nicht fett), darunter die Einleitung in <code class="font-mono">text-lg</code>. Teilen sich mehrere
		Grafiken eine Zeile, wechselt ein grüner Umschalter (<code class="font-mono">Switch</code> mit
		<code class="font-mono">accent="#1d7a64"</code>, live) zwischen ihnen.
	</p>
	<div class="mt-4 rounded-xl border border-gray-200 dark:border-gray-800 py-8 px-4">
		<h4 class="text-3xl text-center flex items-center justify-center gap-2.5">
			<span class="shrink-0 w-7 h-7 [&>svg]:w-full [&>svg]:h-full [&>svg]:stroke-[1.5]" aria-hidden="true">{@html icons.emissions}</span>
			<span>Emissionen</span>
		</h4>
		<p class="text-lg text-center max-w-2xl mx-auto mt-2 leading-snug text-balance">
			Die Reduktion von Treibhausgasemissionen ist von entscheidender Bedeutung. Doch wie sieht es in
			deiner Region aus?
		</p>
		<div class="flex justify-center mt-6">
			<Switch
				accent="#1d7a64"
				label="Emissionen / Emissionsreduktion nach Sektor"
				views={[
					{ key: 'emissions', label: 'Emissionen' },
					{ key: 'sectors', label: 'Emissionsreduktion nach Sektor' }
				]}
				{activeView}
				panelPrefix="styleguide-switch"
				on:itemClick={(e) => (activeView = e.detail)}
			/>
		</div>
	</div>

	<!-- Eingeklappte Grafik -->
	<h3 class="text-xl font-semibold mt-10">Eingeklappte Grafik</h3>
	<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
		Weitere Grafiken eines Abschnitts starten eingeklappt: eine Zeile mit Titel und rundem Chevron. Aufgeklappt
		erscheint die Grafikkarte, darunter ein Pill-Button zum Einklappen. Die Höhe animiert über
		<code class="font-mono">grid-template-rows</code>, bei reduzierter Bewegung nur die Deckkraft.
	</p>
	<div class="mt-4 max-w-4xl">
		<button
			type="button"
			aria-expanded={open}
			onclick={() => (open = !open)}
			class="group w-full flex items-center justify-between gap-4 text-left rounded-xl border border-gray-200 bg-white px-4 py-4 sm:px-5 hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors motion-reduce:transition-none dark:bg-gray-900 dark:border-gray-800 dark:hover:border-gray-600"
		>
			<span class="md:text-lg font-semibold text-gray-900 dark:text-white leading-tight text-balance">Endenergieverbrauch</span>
			<span
				class="shrink-0 w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 text-gray-700 group-hover:bg-gray-200 group-hover:text-gray-900 transition-colors dark:bg-gray-800 dark:text-gray-300 dark:group-hover:bg-gray-700 dark:group-hover:text-white"
				aria-hidden="true"
			>
				<span class="w-4 h-4 [&>svg]:w-full [&>svg]:h-full transition-transform {open ? 'rotate-180' : 'group-hover:translate-y-0.5'}">{@html icons.chevron}</span>
			</span>
		</button>
		<div
			class="grid transition-[grid-template-rows,opacity] duration-500 ease-in-out motion-reduce:transition-opacity motion-reduce:duration-200 {open
				? 'grid-rows-[1fr] opacity-100'
				: 'grid-rows-[0fr] opacity-0'}"
		>
			<div class="min-h-0 overflow-hidden">
				<div class="mt-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 text-sm text-gray-600 dark:text-gray-400">
					Hier steht die Grafikkarte (siehe Visualisierungen → Grafikkarte).
				</div>
			</div>
		</div>
	</div>

	<!-- Navigation -->
	<h3 class="text-xl font-semibold mt-10">Navigation</h3>
	<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
		Ab <code class="font-mono">xl</code> eine feste Seitenleiste links (240 px), darunter eine schwebende Leiste
		unten in der Mitte. Beide halbtransparent mit Unschärfe, der aktive Abschnitt schwarz (dunkel: weiß). In der
		Seitenleiste klappen die Grafiken des aktiven Abschnitts auf. „Karte öffnen“ ist die einzige blaue
		Schaltfläche (<code class="font-mono">bg-blue-600</code>).
	</p>
	<p class="text-sm text-gray-700 dark:text-gray-300 mt-3 max-w-2xl">
		Live zu sehen auf dieser Seite: Der Styleguide nutzt dieselbe Navigation (<code class="font-mono">regions/[id]/Navigation.svelte</code>), links ab <code class="font-mono">xl</code>, sonst unten. Auf Regionsseiten kommt der blaue Kartenknopf dazu.
	</p>

	<!-- Regionsübersicht -->
	<h3 class="text-xl font-semibold mt-10">Regionsübersicht</h3>
	<p class="text-sm text-gray-700 dark:text-gray-300 mt-2 max-w-2xl">
		<code class="font-mono">/regions</code> öffnet mit einer Karte über die volle Breite. Oben links liegt eine dunkle Karte
		mit Titel, Suchfeld (<code class="font-mono">.input</code>) und dem grünen Knopf „Finde deine Region“ (Standort).
		Darunter ein generierter Absatz mit Links zu den größten, kleinsten und kuriosesten Regionen, dann die Liste von A bis Z.
		Generierte Sätze nennen die Zahl zuerst („2 216 Klimadashboards zeigen …“ auf .at) und verlinken jede genannte Region.
	</p>

	<!-- Layout-Regeln -->
	<h3 class="text-xl font-semibold mt-10">Spalte und Abstände</h3>
	<ul class="text-sm space-y-1.5 mt-2 text-gray-700 dark:text-gray-300 max-w-2xl">
		<li>Inhalt in einer Spalte <code class="font-mono">max-w-4xl</code>, mittig. Zwischen xl und 1440 px links 17 rem Platz für die Seitenleiste.</li>
		<li>Abschnitte: <code class="font-mono">mt-16 md:mt-24</code>, der erste <code class="font-mono">mt-10</code>. Anker mit <code class="font-mono">scroll-mt-24</code>.</li>
		<li>Grafikzeilen untereinander mit <code class="font-mono">gap-6</code>, Umschalter 12 px über der Karte.</li>
		<li>Das Einstiegsraster ist randlos (4 px Abstand zum Fenster), alles darunter liegt in der Spalte.</li>
	</ul>
</section>

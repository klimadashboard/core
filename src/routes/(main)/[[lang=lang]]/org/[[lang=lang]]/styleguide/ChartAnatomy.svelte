<!--
	Anatomie einer Grafikkarte: die echte Karte „PV-Ausbau“ (renewablesExplorer, Metropolregion Nürnberg)
	mit nummerierten Markierungen. Die Markierungen werden am gerenderten DOM vermessen und wandern mit,
	wenn sich die Karte ändert. Schriftgröße, -schnitt und Farbe der Textteile werden live ausgelesen.
	Legacy-Syntax, weil Card seine Werte über let:-Slots weitergibt.
-->
<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import Card from '$lib/components/charts/Card.svelte';
	import Custom from '$lib/components/charts/custom/index.svelte';
	import { page } from '$app/stores';
	import getDirectusInstance from '$lib/utils/directus';
	import { readItem } from '@directus/sdk';
	import { resolvePlaceholders } from '$lib/utils/placeholderUtils.js';

	const CHART_ID = '4c15342e-c329-4ab2-9748-205f35613a7e';
	const REGION_ID = '28a44176-b4e4-441e-9566-335366666fb9';

	type Note = {
		label: string;
		text: string;
		find: (card: HTMLElement) => Element | null | undefined;
		measure?: boolean;
	};

	const svgText = (card: HTMLElement, test: (t: string) => boolean) =>
		[...card.querySelectorAll('.chart-container svg text')].find((t) => test(t.textContent?.trim() ?? ''));

	const NOTES: Note[] = [
		{
			label: 'Titel',
			text: 'Kurz, ein Thema, keine Aussage. Steht über jeder Karte gleich und taucht in Navigation und Teilen-Links auf.',
			find: (c) => c.querySelector('.kd-card-title'),
			measure: true
		},
		{
			label: 'Logo & Wortmarke',
			text: 'Absender in Markengrün #28A889 mit Bildmarke. Verlinkt auf klimadashboard.de, auch in eingebetteten Grafiken.',
			find: (c) => c.querySelector('.kd-card-title')?.parentElement?.querySelector('a'),
			measure: true
		},
		{
			label: 'Kernaussage',
			text: 'Ganzer Satz mit den wichtigsten Zahlen, aus Platzhaltern berechnet ({{regionName}}, {{totalUnits}} …). Liest sich auch ohne Grafik.',
			find: (c) => c.querySelector('.kd-card-heading'),
			measure: true
		},
		{
			label: 'Tabs',
			text: 'Grafik, Karte, Tabelle, Info. Aktiver Tab #1F8A70 mit Unterstrich. Auf kleinen Bildschirmen nur Icons.',
			find: (c) => c.querySelector('button[class*="group/tab"]')?.closest('.min-w-0')
		},
		{
			label: 'Aktionen',
			text: 'Herunterladen als Bild (PNG, JPEG, SVG) oder Daten (CSV, XLSX, JSON), Link kopieren, Einbetten. Immer rechts in der Tab-Leiste.',
			find: (c) => c.querySelector('.download-menu')?.parentElement
		},
		{
			label: 'Ansicht',
			text: 'Umschalter (Switch) für Darstellung und Messgröße. Gehört in die graue Einstellungsleiste, nicht in die Grafik.',
			find: (c) => [...c.querySelectorAll('.switch')]
		},
		{
			label: 'Regionsauswahl',
			text: 'Zeigt die gewählte Region mit Ebene und Umfang. Alle Zahlen der Karte beziehen sich darauf.',
			find: (c) => [...c.querySelectorAll('button')].find((b) => b.querySelector('svg') && b.textContent?.includes('Kreise'))
		},
		{
			label: 'Einheit',
			text: 'Steht einmal oben an der y-Achse statt an jedem Wert. Formatierung über $lib/utils/formatters.',
			find: (c) => svgText(c, (t) => /^[A-Za-z%€]+$/.test(t) && t.length <= 6)
		},
		{
			label: 'Diagrammfläche',
			text: 'Gebaut mit den Chart-Primitives. Farbe nach Energieart (hier Solar), Gitterlinien dezent in Grau. Ein Tooltip zeigt beim Überfahren den genauen Wert.',
			find: (c) => c.querySelector('.chart-container svg')
		},
		{
			label: 'Zeitachse',
			text: 'Jahreszahlen ausgedünnt, damit nichts überlappt. Kleiner und grauer als die Kernaussage, wie alle Achsenbeschriftungen.',
			find: (c) => {
				const years = [...c.querySelectorAll('.chart-container svg text')].filter((t) => /^(19|20)\d\d$/.test(t.textContent?.trim() ?? ''));
				return years.length ? years : null;
			}
		},
		{
			label: 'Quelle & Datenstand',
			text: 'Immer unter der Grafik, mit Link und Datum. Gilt auch für Tabelle und Karte.',
			find: (c) => c.querySelector('.kd-card-heading') && [...c.querySelectorAll('p')].find((p) => p.textContent?.startsWith('Quelle')),
			measure: true
		},
		{
			label: 'Lizenz',
			text: 'CC BY: Weiterverwenden mit Nennung erlaubt. Rechts unten, in der Farbe der Quellzeile.',
			find: (c) => [...c.querySelectorAll('p')].find((p) => p.textContent?.startsWith('Quelle'))?.closest('.flex')?.querySelector(':scope > svg')
		}
	];

	type Box = { x: number; y: number; w: number; h: number };
	let wrap: HTMLDivElement;
	let boxes: (Box | null)[] = NOTES.map(() => null);
	let styles: (string | null)[] = NOTES.map(() => null);
	// selected: per Klick geöffnete Erklärung; hover: nur Hervorhebung beim Überfahren
	let selected: number | null = null;
	let hover: number | null = null;
	$: active = hover ?? selected;
	const toggle = (i: number) => (selected = selected === i ? null : i);

	// Tailwind v4 liefert oklch(); über ein Canvas-Pixel in sRGB-Hex umrechnen
	let ctx: CanvasRenderingContext2D | null = null;
	const hex = (color: string) => {
		ctx ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
		if (!ctx) return color;
		ctx.clearRect(0, 0, 1, 1);
		ctx.fillStyle = color;
		ctx.fillRect(0, 0, 1, 1);
		const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
		return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
	};

	function measure() {
		if (!wrap) return;
		const card = wrap.querySelector('.chart-card') as HTMLElement | null;
		if (!card) return;
		const base = wrap.getBoundingClientRect();
		boxes = NOTES.map((n) => {
			let found: any;
			try {
				found = n.find(card);
			} catch {
				found = null;
			}
			const els: Element[] = Array.isArray(found) ? found : found ? [found] : [];
			const rects = els.map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
			if (!rects.length) return null;
			const x1 = Math.min(...rects.map((r) => r.left)), y1 = Math.min(...rects.map((r) => r.top));
			const x2 = Math.max(...rects.map((r) => r.right)), y2 = Math.max(...rects.map((r) => r.bottom));
			return { x: x1 - base.left - 3, y: y1 - base.top - 3, w: x2 - x1 + 6, h: y2 - y1 + 6 };
		});
		styles = NOTES.map((n) => {
			if (!n.measure) return null;
			const el = n.find(card) as Element | null;
			const t = el && (el.matches('a') ? el.querySelector('span') ?? el : el);
			if (!t) return null;
			const cs = getComputedStyle(t);
			return `${parseFloat(cs.fontSize)} px · ${cs.fontWeight} · ${hex(cs.color)}`;
		});
	}

	let ro: ResizeObserver | undefined, mo: MutationObserver | undefined, timer: ReturnType<typeof setTimeout>;
	const schedule = () => {
		clearTimeout(timer);
		timer = setTimeout(measure, 120);
	};

	onMount(() => {
		ro = new ResizeObserver(schedule);
		ro.observe(wrap);
		mo = new MutationObserver(schedule);
		mo.observe(wrap, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
		addEventListener('resize', schedule);
	});
	onDestroy(() => {
		ro?.disconnect();
		mo?.disconnect();
		clearTimeout(timer);
		if (typeof window !== 'undefined') removeEventListener('resize', schedule);
	});

	async function load(locale: string) {
		const res: any = await getDirectusInstance().request(
			readItem('charts', CHART_ID, {
				fields: ['*', 'translations.*', 'translations.variables.*'],
				deep: { translations: { _filter: { languages_code: { _eq: locale } } } }
			})
		);
		return resolvePlaceholders({ ...res, content: res.translations[0] });
	}

	$: promise = load($page.data.language?.code ?? 'de');
</script>

<div id="anatomie" class="mt-10 scroll-mt-20">
	<h3 class="text-xl font-semibold">Aufbau</h3>
	<p class="mt-1 max-w-2xl text-sm text-gray-700 dark:text-gray-300">
		Jede Grafik steckt in derselben Karte (<code class="font-mono">charts/Card.svelte</code>). Das Beispiel ist live: der
		PV-Ausbau in der Metropolregion Nürnberg. Klicke auf eine Nummer, um zu sehen, was der Baustein ist und welche
		Regeln gelten. Schriftwerte werden direkt aus der Karte gemessen.
	</p>

	<div class="mt-6 grid xl:grid-cols-[minmax(0,1fr)_22rem] gap-8 items-start">
		<div class="relative" bind:this={wrap} data-anatomy>
			{#await promise}
				<div class="h-[630px] bg-gray-100 dark:bg-gray-800 rounded-xl animate-pulse"></div>
			{:then chart}
				<div class="grid grid-cols-1">
					<Card {chart} regionId={REGION_ID} let:region let:regionLoading let:onChartData let:snapshotData>
						<Custom {chart} {region} {regionLoading} {onChartData} {snapshotData} />
					</Card>
				</div>
			{:catch}
				<p class="text-sm text-red-700 dark:text-red-400">Beispielgrafik konnte nicht geladen werden.</p>
			{/await}

			<!-- Markierungen: Rahmen sind nur Deko, die Nummern sind anklickbar -->
			<div class="absolute inset-0 pointer-events-none">
				{#each boxes as b, i}
					{#if b}
						<div
							aria-hidden="true"
							class="absolute rounded-md border-2 border-dashed transition-opacity duration-150 {active === i
								? 'border-blue-600 bg-blue-600/10 opacity-100 dark:border-blue-300 dark:bg-blue-300/10'
								: 'border-blue-600/60 dark:border-blue-300/50 ' + (active === null ? 'opacity-100' : 'opacity-20')}"
							style="left:{b.x}px;top:{b.y}px;width:{b.w}px;height:{b.h}px"
						></div>
						<button
							type="button"
							aria-label="{i + 1}: {NOTES[i].label}"
							aria-pressed={selected === i}
							on:click={() => toggle(i)}
							on:mouseenter={() => (hover = i)}
							on:mouseleave={() => (hover = null)}
							class="pointer-events-auto cursor-pointer absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold tabular-nums shadow ring-2 ring-white dark:ring-gray-900 transition-transform focus:outline-none focus-visible:ring-blue-500 {active === i
								? 'bg-blue-600 text-white scale-125 dark:bg-blue-300 dark:text-black'
								: 'bg-blue-700 text-white dark:bg-blue-300 dark:text-black hover:scale-110'}"
							style="left:{Math.max(12, b.x)}px;top:{Math.max(12, b.y)}px"
						>
							{i + 1}
						</button>
					{/if}
				{/each}
			</div>
		</div>

		<!-- Legende: nur Namen, Erklärung erst nach Klick -->
		<ol class="grid sm:grid-cols-2 xl:grid-cols-1 gap-x-6 gap-y-0.5">
			{#each NOTES as n, i}
				<li>
					<button
						type="button"
						aria-expanded={selected === i}
						aria-controls="anatomie-note-{i}"
						class="w-full text-left flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {selected === i ? 'bg-gray-100 dark:bg-gray-800' : ''}"
						on:click={() => toggle(i)}
						on:mouseenter={() => (hover = i)}
						on:mouseleave={() => (hover = null)}
					>
						<span
							class="shrink-0 flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold tabular-nums bg-blue-700 text-white dark:bg-blue-300 dark:text-black {boxes[i] ? '' : 'opacity-40'}"
							>{i + 1}</span
						>
						<span class="font-semibold flex-1">{n.label}</span>
						<svg aria-hidden="true" class="w-4 h-4 shrink-0 text-gray-500 transition-transform {selected === i ? 'rotate-180' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6l6 -6" /></svg>
					</button>
					{#if selected === i}
						<div id="anatomie-note-{i}" class="pl-11 pr-2 pb-2">
							<p class="text-sm text-gray-700 dark:text-gray-300">{n.text}</p>
							{#if styles[i]}
								<p class="mt-0.5 font-mono text-xs text-gray-500 dark:text-gray-400">{styles[i]}</p>
							{/if}
						</div>
					{/if}
				</li>
			{/each}
		</ol>
	</div>
</div>

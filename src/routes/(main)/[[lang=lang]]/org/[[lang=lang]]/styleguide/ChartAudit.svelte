<!--
	Styleguide-Abschnitt „Grafik-Audit“: jede Grafik unter charts/custom einzeln geprüft.
	Daten: chartAudit.json, erzeugt mit `node scripts/audit-charts.mjs` (statische Codeanalyse).
-->
<script lang="ts">
	import audit from './chartAudit.json';
	import ChartPreview from './ChartPreview.svelte';
	import { Select } from '$lib/components/ui';
	import Switch from '$lib/components/Switch.svelte';
	import { onMount } from 'svelte';
	import getDirectusInstance from '$lib/utils/directus';
	import { readItems } from '@directus/sdk';

	type Finding = { sev: 'hoch' | 'mittel' | 'niedrig'; cat: string; text: string };
	type ChartEntry = (typeof audit.charts)[number] & { findings: Finding[] };

	const charts = audit.charts as ChartEntry[];
	const s = audit.summary;

	let grade = $state('all');
	let category = $state('all');
	let sort = $state('score');
	let query = $state('');
	let visibility = $state('all');
	let openAll = $state(false);
	// Offen-Zustand je Eintrag selbst führen: sonst setzt ein Neu-Rendern open={openAll} alle zurück
	let isOpen = $state<Record<string, boolean>>({});
	function toggleAll() {
		openAll = !openAll;
		for (const c of filtered) {
			isOpen[c.name] = openAll;
			if (openAll) opened[c.name] = true;
		}
	}

	const categories = Object.keys(s.findingsByCategory).sort();

	const filtered = $derived(
		charts
			.filter((c) => grade === 'all' || c.grade === grade)
			.filter((c) => category === 'all' || c.findings.some((f) => f.cat === category))
			.filter((c) => !query || c.name.toLowerCase().includes(query.toLowerCase()))
			.filter((c) => visibility === 'all' || (visibility === 'public') === isPublic(c.name))
			.sort((a, b) => (sort === 'score' ? a.score - b.score : a.name.localeCompare(b.name)))
	);

	const sevClass: Record<string, string> = {
		hoch: 'bg-red-200 text-red-900 dark:bg-red-900 dark:text-red-200',
		mittel: 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200',
		niedrig: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
	};
	const gradeClass: Record<string, string> = {
		gut: 'bg-green-300 text-green-900 dark:bg-green-800 dark:text-green-200',
		ok: 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200',
		überarbeiten: 'bg-red-200 text-red-900 dark:bg-red-900 dark:text-red-200'
	};

	// Directus: welche Grafik-Einträge nutzen welchen Ordner (custom_sveltestring)?
	type Variant = { id: string; title: string; used: boolean };
	let variantsByName = $state<Record<string, Variant[]>>({});
	let directusState = $state<'loading' | 'ready' | 'error'>('loading');
	// Grafiken werden erst gerendert, wenn ihr Eintrag aufgeklappt wird
	let opened = $state<Record<string, boolean>>({});

	onMount(async () => {
		try {
			const directus = getDirectusInstance();
			const [rows, blocks, configs] = await Promise.all([
				directus.request(
					readItems('charts', {
						fields: ['id', 'custom_sveltestring', 'translations.title', 'translations.languages_code'],
						filter: { custom_sveltestring: { _nnull: true }, status: { _eq: 'published' } },
						limit: -1
					})
				),
				// Grafik-Blöcke auf Seiten (auch in Rastern verschachtelte)
				directus.request(readItems('block_chart', { fields: ['charts.chart'], limit: -1 })),
				// Regionsseiten: page_layout (JSON) und die ältere sections-Relation
				directus.request(readItems('regions_config', { fields: ['*', 'sections.charts.charts_id'], limit: -1 }))
			]);
			const used = new Set<string>(s.codeIds);
			for (const b of blocks as any[]) for (const c of b.charts ?? []) if (c.chart) used.add(c.chart);
			for (const id of JSON.stringify(configs).match(UUID) ?? []) used.add(id);
			const map: Record<string, Variant[]> = {};
			for (const r of rows as any[]) {
				const tr = r.translations?.find((t: any) => t.languages_code === 'de') ?? r.translations?.[0];
				(map[r.custom_sveltestring] ??= []).push({ id: r.id, title: tr?.title ?? r.id, used: used.has(r.id) });
			}
			for (const list of Object.values(map)) list.sort((a, b) => Number(b.used) - Number(a.used) || a.title.localeCompare(b.title));
			variantsByName = map;
			directusState = 'ready';
		} catch {
			directusState = 'error';
		}
	});

	const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
	// Öffentlich = mindestens eine veröffentlichte Directus-Grafik dieses Ordners ist auf einer Seite eingebunden
	const isPublic = (name: string) => directusState !== 'ready' || !!variantsByName[name]?.some((v) => v.used);
	const hiddenCount = $derived(directusState === 'ready' ? charts.filter((c) => !isPublic(c.name)).length : 0);

	const folderNames = new Set(charts.map((c) => c.name));
	const notInDirectus = $derived(directusState === 'ready' ? charts.filter((c) => !variantsByName[c.name]).map((c) => c.name) : []);
	const missingFolders = $derived(Object.keys(variantsByName).filter((n) => !folderNames.has(n)).sort());

	const pct = (n: number) => `${(n / s.total) * 100}%`;
	const yes = (b: boolean) => (b ? 'ja' : 'nein');
</script>

<section id="audit" class="mt-20 scroll-mt-20">
	<h2 class="text-3xl font-semibold">Grafik-Audit</h2>
	<p class="mt-2 max-w-2xl text-gray-700 dark:text-gray-300">
		Jede der {s.total} Grafiken unter <code class="font-mono text-sm">charts/custom</code> einzeln gegen diesen
		Styleguide geprüft: Farben, Schriftgrößen und -schnitte, Icons, Dunkelmodus, Zahlenformat, Zustände und
		Bausteine. Grundlage ist der Quellcode, nicht der Bildschirm. Stand {s.generated}, neu erzeugen mit
		<code class="font-mono text-sm">node scripts/audit-charts.mjs</code>.
	</p>

	<!-- Überblick -->
	<div class="grid sm:grid-cols-3 gap-4 mt-6">
		{#each [['gut', 'Gut', '85 Punkte und mehr'], ['ok', 'Ok', '65 bis 84 Punkte'], ['überarbeiten', 'Überarbeiten', 'unter 65 Punkte']] as [key, label, hint]}
			<button
				type="button"
				onclick={() => (grade = grade === key ? 'all' : key)}
				aria-pressed={grade === key}
				class="text-left rounded-xl border p-4 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {grade === key
					? 'border-gray-900 dark:border-white'
					: 'border-gray-200 dark:border-gray-800 hover:border-gray-400 dark:hover:border-gray-600'}"
			>
				<span class="inline-block rounded-full px-2 py-0.5 text-xs font-semibold {gradeClass[key]}">{label}</span>
				<p class="text-5xl font-light font-condensed mt-2 tabular-nums">{s.grades[key as keyof typeof s.grades]}</p>
				<p class="text-xs text-gray-500 dark:text-gray-400">{hint}</p>
			</button>
		{/each}
	</div>
	<div class="flex h-2 rounded-full overflow-hidden mt-3" aria-hidden="true">
		<div class="bg-green-500" style="width: {pct(s.grades.gut)}"></div>
		<div class="bg-amber-400" style="width: {pct(s.grades.ok)}"></div>
		<div class="bg-red-600" style="width: {pct(s.grades['überarbeiten'])}"></div>
	</div>

	<!-- Auswertung -->
	<div class="mt-10 grid lg:grid-cols-[1fr_20rem] gap-8">
		<div>
			<h3 class="text-xl font-semibold">Auswertung</h3>
			<div class="text-gray-700 dark:text-gray-300 mt-2 space-y-3 max-w-2xl">
				<p>
					Die meisten Grafiken sind solide gebaut: {s.primitives} nutzen die Chart-Primitives, {s.formatters} die
					Formatter. Die Abweichungen ballen sich in drei Mustern, die sich mit wenigen Regeln beheben lassen.
				</p>
				<p>
					<strong>1. Farben, die es nicht gibt.</strong> {s.missingColorClasses.length} Grafiken nutzen Klassen wie
					<code class="font-mono text-sm">text-emerald-600</code>, <code class="font-mono text-sm">bg-teal-100</code> oder
					<code class="font-mono text-sm">bg-blue-50</code>. Weil <code class="font-mono text-sm">tailwind.config.cjs</code>
					die Farbpalette ersetzt, erzeugen diese Klassen kein CSS. Die Elemente bleiben ungefärbt, ohne dass es
					jemand merkt. Dazu kommen viele hartkodierte Hex-Werte. Am häufigsten sind
					Tailwinds altes Grau (#6B7280, #D1D5DB) und {s.offPaletteTop[0][0]}, das in {s.offPaletteTop[0][1]} Grafiken
					vorkommt, aber kein Token ist.
				</p>
				<p>
					<strong>2. Zu kleine und ungeladene Schrift.</strong> {s.tinyText.length} Grafiken setzen Text unter 12 px,
					meist mit <code class="font-mono text-sm">text-[10px]</code>/<code class="font-mono text-sm">text-[11px]</code> oder
					<code class="font-mono text-sm">font-size</code> im SVG. Mehr als die Hälfte nutzt <code class="font-mono text-sm">font-bold</code>
					oder <code class="font-mono text-sm">font-medium</code>. Diese Schnitte sind nicht geladen.
				</p>
				<p>
					<strong>3. Eigenbau neben den Bausteinen.</strong> {s.styleBlocks.length} Grafiken haben einen
					<code class="font-mono text-sm">&lt;style&gt;</code>-Block, {s.noDark.length} haben gar keine
					<code class="font-mono text-sm">dark:</code>-Varianten. Ältere Grafiken nutzen noch den alten Switch und den Store
					<code class="font-mono text-sm">formatNumber</code>.
				</p>
				<p>
					<strong>Empfohlene Reihenfolge:</strong> zuerst die Grafiken mit nicht existierenden Farbklassen (sichtbare Fehler),
					dann die ohne Dunkelmodus, dann Schrift unter 12 px. Die übrigen Punkte nebenbei, wenn eine Grafik ohnehin
					angefasst wird.
				</p>
			</div>
		</div>
		<div>
			<h3 class="text-xl font-semibold">Befunde nach Art</h3>
			<ul class="mt-3 space-y-1.5 text-sm">
				{#each Object.entries(s.findingsByCategory).sort((a, b) => b[1] - a[1]) as [cat, n]}
					<li>
						<button
							type="button"
							onclick={() => (category = category === cat ? 'all' : cat)}
							class="w-full grid grid-cols-[7.5rem_1fr_2rem] items-center gap-2 rounded px-1 py-0.5 hover:bg-gray-100 dark:hover:bg-gray-800 {category === cat ? 'bg-gray-100 dark:bg-gray-800 font-semibold' : ''}"
						>
							<span class="text-left">{cat}</span>
							<span class="h-2 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
								<span class="block h-full bg-gray-700 dark:bg-gray-300" style="width: {Math.min(100, (n / 110) * 100)}%"></span>
							</span>
							<span class="text-right tabular-nums">{n}</span>
						</button>
					</li>
				{/each}
			</ul>
		</div>
	</div>

	<!-- Häufigste Fremdfarben -->
	<h3 class="text-xl font-semibold mt-10">Häufigste Farben außerhalb der Palette</h3>
	<p class="text-sm text-gray-600 dark:text-gray-400 mt-1">Zahl = in wie vielen Grafiken die Farbe vorkommt.</p>
	<div class="grid grid-cols-4 sm:grid-cols-8 lg:grid-cols-12 gap-2 mt-4">
		{#each s.offPaletteTop as [hex, n, tw]}
			<div title={tw ? `${hex} = ${tw}` : hex}>
				<div class="h-10 rounded-lg border border-black/10 dark:border-white/10" style="background-color: {hex}"></div>
				<p class="font-mono text-[11px] mt-1 uppercase">{hex}</p>
				<p class="text-xs text-gray-500 tabular-nums">{n}× {tw ? '· TW' : ''}</p>
			</div>
		{/each}
	</div>

	<!-- Grafiken einzeln -->
	<h3 class="text-xl font-semibold mt-12">Alle Grafiken einzeln</h3>
	<div class="flex flex-wrap items-end gap-4 mt-4">
		<Switch
			label="Bewertung"
			views={[
				{ key: 'all', label: 'Alle' },
				{ key: 'überarbeiten', label: 'Überarbeiten' },
				{ key: 'ok', label: 'Ok' },
				{ key: 'gut', label: 'Gut' }
			]}
			activeView={grade}
			on:itemClick={(e) => (grade = e.detail)}
		/>
		<Select
			label="Art des Befunds"
			small
			bind:value={category}
			options={[{ value: 'all', label: 'Alle Arten' }, ...categories.map((c) => ({ value: c, label: c }))]}
		/>
		<Select
			label="Sichtbarkeit"
			small
			bind:value={visibility}
			options={[
				{ value: 'all', label: 'Alle' },
				{ value: 'public', label: 'Öffentlich' },
				{ value: 'hidden', label: 'Nicht öffentlich' }
			]}
		/>
		<Select
			label="Sortierung"
			small
			bind:value={sort}
			options={[
				{ value: 'score', label: 'Schlechteste zuerst' },
				{ value: 'name', label: 'Nach Name' }
			]}
		/>
		<label class="flex flex-col gap-1 text-sm font-medium text-gray-700 dark:text-gray-300">
			Suche
			<input class="input !py-1 text-sm font-normal" type="search" placeholder="z. B. temperature" bind:value={query} />
		</label>
		<button type="button" class="button text-sm" onclick={toggleAll}>
			{openAll ? 'Alle zuklappen' : 'Alle aufklappen'}
		</button>
	</div>
	<p class="text-sm text-gray-500 mt-3 tabular-nums" aria-live="polite">
		{filtered.length} von {s.total} Grafiken · Aufklappen zeigt die Grafik live aus Directus{#if hiddenCount}
			· ausgegraut: {hiddenCount} derzeit auf keiner Seite eingebunden{/if}
	</p>
	{#if directusState === 'ready' && (notInDirectus.length || missingFolders.length)}
		<div class="mt-3 grid md:grid-cols-2 gap-4 text-sm">
			{#if notInDirectus.length}
				<div class="rounded-lg bg-gray-50 dark:bg-gray-800/50 p-3">
					<p class="font-semibold">Ordner ohne veröffentlichte Grafik ({notInDirectus.length})</p>
					<p class="text-gray-600 dark:text-gray-400 mt-1 font-mono text-xs break-words">{notInDirectus.join(', ')}</p>
				</div>
			{/if}
			{#if missingFolders.length}
				<div class="rounded-lg bg-gray-50 dark:bg-gray-800/50 p-3">
					<p class="font-semibold">In Directus, aber kein Ordner im Code ({missingFolders.length})</p>
					<p class="text-gray-600 dark:text-gray-400 mt-1 font-mono text-xs break-words">{missingFolders.join(', ')}</p>
				</div>
			{/if}
		</div>
	{/if}

	<div class="mt-3 border-t border-gray-200 dark:border-gray-800">
		{#each filtered as c (c.name)}
			<details
				class="group border-b border-gray-200 dark:border-gray-800"
				open={!!isOpen[c.name]}
				ontoggle={(e) => {
					const open = (e.currentTarget as HTMLDetailsElement).open;
					if (isOpen[c.name] !== open) isOpen[c.name] = open;
					if (open) opened[c.name] = true;
				}}
			>
				<summary
					class="!flex items-center gap-3 py-3 cursor-pointer list-none before:!content-none {isPublic(c.name) ? '' : 'opacity-50 group-open:opacity-100'}"
				>
					<span class="w-12 text-right font-condensed text-2xl tabular-nums">{c.score}</span>
					<span class="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold {gradeClass[c.grade]}">{c.grade}</span>
					<span class="font-mono text-sm font-semibold min-w-0 truncate">{c.name}</span>
						{#if !isPublic(c.name)}
							<span class="shrink-0 rounded-full border border-gray-400 dark:border-gray-600 px-2 py-0.5 text-xs text-gray-600 dark:text-gray-400">nicht öffentlich</span>
						{/if}
					<span class="ml-auto flex gap-1 shrink-0">
						{#each ['hoch', 'mittel', 'niedrig'] as sev}
							{@const n = c.findings.filter((f) => f.sev === sev).length}
							{#if n}
								<span class="rounded px-1.5 py-0.5 text-xs tabular-nums {sevClass[sev]}" title="{n} Befunde ({sev})">{n}</span>
							{/if}
						{/each}
					</span>
				</summary>
				<div class="pb-5 pl-0 sm:pl-[3.75rem] grid lg:grid-cols-[1fr_18rem] gap-6">
					<div>
						{#if c.findings.length}
							<ul class="space-y-1.5">
								{#each c.findings as f}
									<li class="flex gap-2 text-sm">
										<span class="shrink-0 w-14 text-center rounded px-1 py-0.5 text-xs h-fit {sevClass[f.sev]}">{f.sev}</span>
										<span class="shrink-0 w-24 text-gray-500 dark:text-gray-400">{f.cat}</span>
										<span class="min-w-0 break-words">{f.text}</span>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="text-sm text-gray-600 dark:text-gray-400">Keine Abweichungen gefunden.</p>
						{/if}
						<p class="text-xs text-gray-500 mt-3 font-mono break-words">{c.files.join(' · ')} · {c.lines} Zeilen</p>
					</div>
					<dl class="text-xs grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 self-start rounded-lg bg-gray-50 dark:bg-gray-800/50 p-3">
						<dt class="text-gray-500">Farben</dt>
						<dd>
							<span class="flex flex-wrap gap-1">
								{#each c.colors.sector as h}
									<span class="w-3.5 h-3.5 rounded-sm border border-black/10" style="background: {h}" title="Sektor {h}"></span>
								{/each}
								{#each c.colors.offPalette.slice(0, 14) as h}
									<span class="w-3.5 h-3.5 rounded-full border border-black/10" style="background: {h}" title="außerhalb {h}"></span>
								{/each}
							</span>
							<span class="text-gray-500">{c.colors.unique} Hex · {c.colors.sector.length} Sektor · {c.colors.palette} Palette · {c.colors.offPalette.length} fremd</span>
						</dd>
						<dt class="text-gray-500">Größen</dt>
						<dd>{[...c.type.scale, ...c.type.arbitrary].join(', ') || '–'}{c.type.svgSizes.length ? ` · SVG ${c.type.svgSizes.join(', ')}` : ''}</dd>
						<dt class="text-gray-500">Icons</dt>
						<dd>
							{c.icons.tabler.length ? `Tabler: ${c.icons.tabler.join(', ')}` : 'kein Tabler'}{c.icons.inlineSvg ? ` · ${c.icons.inlineSvg} SVG` : ''}{c.icons.emoji.length ? ` · ${c.icons.emoji.join(' ')}` : ''}
						</dd>
						<dt class="text-gray-500">Dunkelmodus</dt>
						<dd class="tabular-nums">{c.dark.darkClasses} dark: auf {c.dark.lightClasses} Farbklassen</dd>
						<dt class="text-gray-500">Bausteine</dt>
						<dd>
							{[c.build.primitives && 'Primitives', c.build.d3 && 'D3', c.build.map && 'Karte', c.build.ui && 'UI', c.build.legend && 'Legend', c.build.tooltip && 'Tooltip'].filter(Boolean).join(', ') || '–'}
						</dd>
						<dt class="text-gray-500">Strichart</dt>
						<dd>{yes(c.build.dashed)}</dd>
						<dt class="text-gray-500">Formatter</dt>
						<dd>{yes(c.build.formatters)}</dd>
					</dl>
				</div>
				<!-- Live-Grafik aus Directus, erst beim Aufklappen geladen -->
				<div class="pb-5 pl-0 sm:pl-[3.75rem] max-w-4xl">
					{#if !opened[c.name]}
						<!-- noch nicht aufgeklappt -->
					{:else if directusState === 'loading'}
						<div class="h-[280px] bg-gray-100 dark:bg-gray-800 rounded-xl animate-pulse"></div>
					{:else if directusState === 'error'}
						<p class="text-sm text-red-700 dark:text-red-400">Directus nicht erreichbar, Grafik kann nicht geladen werden.</p>
					{:else if variantsByName[c.name]}
						<!-- Fehler einer Grafik bleiben hier und reißen nicht die ganze Seite mit -->
						<svelte:boundary>
							<ChartPreview variants={variantsByName[c.name]} />
							{#snippet failed(error, reset)}
								<div class="rounded-lg bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-200 px-3 py-2 text-sm">
									<p class="font-semibold">Die Grafik ist beim Rendern abgestürzt.</p>
									<p class="font-mono text-xs mt-1 break-words">{(error as Error)?.message ?? String(error)}</p>
									<button type="button" class="underline text-xs mt-1" onclick={reset}>Erneut versuchen</button>
								</div>
							{/snippet}
						</svelte:boundary>
					{:else}
						<p class="text-sm rounded-lg bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200 px-3 py-2">
							Keine veröffentlichte Grafik in Directus nutzt diesen Ordner. Vermutlich ist er nicht mehr im Einsatz.
						</p>
					{/if}
				</div>
			</details>
		{/each}
	</div>

	<p class="text-xs text-gray-500 mt-6 max-w-2xl">
		Grenzen der Prüfung: Die Bewertung liest Code, die Vorschau dient nur zum Vergleichen mit dem Auge. Farben aus Directus oder aus Daten,
		Kontraste in der Darstellung und die Lesbarkeit von Beschriftungen prüft sie nicht. Punkte: 100 minus 12 je
		hohem, 5 je mittlerem und 2 je niedrigem Befund.
	</p>
</section>

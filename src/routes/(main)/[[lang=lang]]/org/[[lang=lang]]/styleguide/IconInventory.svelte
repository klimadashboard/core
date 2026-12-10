<!--
	Alle Icons im Klimadashboard-Code: Tabler, Inline-SVGs und SVG-Dateien.
	Daten: iconAudit.json, erzeugt mit `node scripts/audit-icons.mjs`.
-->
<script lang="ts">
	import data from './iconAudit.json';
	import Foldout from './Foldout.svelte';

	const s = data.summary;
	// Gruppen wie eingeklappte Grafiken auf den Regionsseiten; eine Suche klappt alle Treffer auf
	let openTabler = $state(false);
	let openInline = $state(false);
	let openFiles = $state(false);
	let query = $state('');
	let selected = $state<{ title: string; files: string[] } | null>(null);

	const q = $derived(query.trim().toLowerCase());
	const tabler = $derived(data.tabler.filter((t) => !q || t.name.includes(q) || t.files.some((f) => f.toLowerCase().includes(q))));
	const inline = $derived(data.inline.filter((e) => !q || (e.match ?? '').includes(q) || e.files.some((f) => f.toLowerCase().includes(q))));
	$effect(() => {
		if (!q) return;
		if (tabler.length) openTabler = true;
		if (inline.length) openInline = true;
	});

	const GROUPS = [
		{ key: 'tabler-kopie', title: 'Tabler-Icons, als SVG hineinkopiert', hint: 'Pfade identisch mit einem Tabler-Icon. Besser als Komponente importieren.' },
		{ key: 'linie-24', title: 'Linien-Icons 24 px', hint: 'Tabler-/Feather-Stil (viewBox 24, Strich 2), aber von Hand eingefügt, oft ältere Tabler-Fassungen.' },
		{ key: 'eigen', title: 'Eigene Icons', hint: 'Eigene Zeichnungen in Icon-Größe, kein Tabler-Stil.' },
		{ key: 'logo-illustration', title: 'Logos & Illustrationen', hint: 'Bildmarke, Lizenzzeichen und größere Zeichnungen.' }
	];

	const fileLabel = (n: number) => (n === 1 ? '1 Datei' : `${n} Dateien`);
	const short = (f: string) => f.replace(/^src\/lib\/components\//, '').replace(/^src\/routes\/\(main\)\/\[\[lang=lang\]\]\//, 'routes/');
</script>

<div class="mt-12 scroll-mt-20" id="icons">
	<h3 class="text-xl font-semibold">Icons</h3>
	<p class="text-sm text-gray-700 dark:text-gray-300 mt-1 max-w-2xl">
		Alle Icons, die im Code vorkommen: {s.tablerIcons} Tabler-Icons in {s.tablerFiles} Dateien, {s.inlineUnique} verschiedene
		Inline-SVGs an {s.inlineUses} Stellen ({s.inlineTablerCopies} davon kopierte Tabler-Icons) und {s.svgFiles} SVG-Dateien.
		Regel: Neue Icons immer aus <code class="font-mono">@tabler/icons-svelte-runes</code>, Strich 2, Größe 16 bis 24 px, Farbe
		über <code class="font-mono">currentColor</code>, neben Text mit <code class="font-mono">aria-hidden</code>.
		Eigene Zeichnungen nur für Logos und Illustrationen. Die Gruppen unten aufklappen; ein Klick auf ein Icon zeigt, wo
		es steckt.
	</p>
	<label class="mt-4 flex flex-col gap-1 text-sm font-medium text-gray-700 dark:text-gray-300 max-w-xs">
		Icon oder Datei suchen
		<input class="input !py-1 text-sm font-normal" type="search" placeholder="z. B. bolt oder Card" bind:value={query} />
	</label>

	{#snippet tile(svg: string | null, label: string, files: string[], mono = true, wide = false)}
		<button
			type="button"
			class="group flex flex-col items-center gap-1.5 rounded-lg border p-2 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 {selected?.title === label
				? 'border-gray-900 dark:border-white'
				: 'border-gray-200 dark:border-gray-800 hover:border-gray-400 dark:hover:border-gray-600'}"
			title={files.map(short).join('\n')}
			onclick={() => (selected = selected?.title === label ? null : { title: label, files })}
		>
			<span class="flex items-center justify-center h-8 {wide ? 'w-full' : 'w-8'} [&>svg]:h-full [&>svg]:max-w-full [&>svg]:w-auto">
				{#if svg}{@html svg}{:else}<span class="text-xs text-red-700 dark:text-red-400">?</span>{/if}
			</span>
			<span class="text-xs leading-tight break-all {mono ? 'font-mono' : ''}">{label}</span>
			<span class="text-xs text-gray-500 dark:text-gray-400 tabular-nums">{fileLabel(files.length)}</span>
		</button>
	{/snippet}

	{#if selected}
		<div class="mt-4 rounded-lg bg-gray-50 dark:bg-gray-800/50 p-3 text-sm" aria-live="polite">
			<p class="font-semibold font-mono">{selected.title}</p>
			<ul class="mt-1 font-mono text-xs text-gray-600 dark:text-gray-400 space-y-0.5">
				{#each selected.files as f}<li class="break-all">{f}</li>{/each}
			</ul>
		</div>
	{/if}

	<div class="mt-6 space-y-3">
	<!-- 1. Tabler -->
	<Foldout title="Tabler" meta="{tabler.length} Icons" bind:open={openTabler}>
	<p class="text-sm text-gray-600 dark:text-gray-400">Importiert aus <code class="font-mono">@tabler/icons-svelte-runes</code>, alphabetisch.</p>
	<div class="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-2 mt-3">
		{#each tabler as t (t.import)}
			{@render tile(t.svg, t.name, t.files)}
		{/each}
	</div>

	</Foldout>

	<!-- 2. Inline-SVGs -->
	<Foldout title="Inline-SVGs" meta="{inline.length} Zeichnungen" bind:open={openInline}>
	<p class="text-sm text-gray-600 dark:text-gray-400">Direkt im Markup oder als String im Code, gleiche Zeichnungen zusammengefasst, häufigste zuerst.</p>
	{#each GROUPS as g}
		{@const items = inline.filter((e) => e.style === g.key)}
		{#if items.length}
			<p class="mt-4 text-sm"><span class="font-semibold">{g.title}</span> <span class="text-gray-500">({items.length})</span> · <span class="text-gray-600 dark:text-gray-400">{g.hint}</span></p>
			<div class="grid {g.key === 'logo-illustration' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3 sm:grid-cols-6 lg:grid-cols-8'} gap-2 mt-2">
				{#each items as e, i}
					{@render tile(e.svg, e.match ?? `${g.key === 'logo-illustration' ? 'Grafik' : 'SVG'} ${i + 1}`, e.files, true, g.key === 'logo-illustration')}
				{/each}
			</div>
		{/if}
	{/each}

	</Foldout>

	<!-- 3. Dateien -->
	{#if !q}
		<Foldout title="SVG-Dateien" meta="{data.files.length} Dateien" bind:open={openFiles}>
		<p class="text-sm text-gray-600 dark:text-gray-400">Unter <code class="font-mono">static/</code>, als Bild eingebunden.</p>
		<div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 mt-3">
			{#each data.files as f}
				<div class="flex flex-col items-center gap-1.5 rounded-lg border border-gray-200 dark:border-gray-800 p-2 text-center">
					<span class="flex items-center justify-center h-10 w-full rounded bg-white px-2">
						<img src={f.url} alt="" class="max-h-8 max-w-full" loading="lazy" />
					</span>
					<span class="text-xs font-mono leading-tight break-all">{f.url}</span>
					<span class="text-xs {f.referenced ? 'text-gray-500 dark:text-gray-400' : 'text-amber-800 dark:text-amber-300'}">
						{f.referenced ? `${(f.bytes / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} KB` : 'nicht verwendet'}
					</span>
				</div>
			{/each}
		</div>
		</Foldout>
	{/if}
	</div>
	<p class="text-xs text-gray-500 mt-4">Stand {s.generated}, neu erzeugen mit <code class="font-mono">node scripts/audit-icons.mjs</code>.</p>
</div>

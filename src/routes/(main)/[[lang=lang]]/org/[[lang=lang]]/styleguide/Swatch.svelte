<!--
	Farbfeld mit Hex-Wert, Token-Name und Eignung nach WCAG auf hellem (Weiß) und dunklem Grund (gray-900,
	die Kartenfarbe; strenger als der Seitenhintergrund gray-950): Text ab 4,5:1, Grafik und große Schrift
	ab 3:1, sonst nur als Fläche. `before`: früherer Wert, wird durchgestrichen angezeigt.
	`hex` muss ein 6-stelliger Hex-Wert sein (für die Kontrastberechnung).
-->
<script lang="ts">
	let { hex, name = '', token = '', compact = false, before = undefined } = $props<{
		hex: string;
		name?: string;
		token?: string;
		compact?: boolean;
		before?: string;
	}>();

	function luminance(h: string) {
		const v = h.replace('#', '');
		const [r, g, b] = [0, 2, 4].map((i) => {
			const c = parseInt(v.slice(i, i + 2), 16) / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	}
	const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
	// Karte im Dunkelmodus: gray-900 (#18181B). Grafiken stehen auf Karten, Text auch auf gray-950
	const DARK = luminance('#18181B');

	const lum = $derived(luminance(hex));
	const onLight = $derived(ratio(lum, 1));
	const onDark = $derived(ratio(lum, DARK));
	const fmt = (v: number) => v.toFixed(1).replace('.', ',');
	const use = (v: number) => (v >= 4.5 ? 'Text' : v >= 3 ? 'Grafik' : 'nur Fläche');
	const tone = (v: number) =>
		v >= 4.5
			? 'text-gray-900 dark:text-gray-100'
			: v >= 3
				? 'text-gray-700 dark:text-gray-300'
				: 'text-red-800 dark:text-red-300';
</script>

<figure class="flex flex-col">
	<div
		class="rounded-lg border border-black/10 dark:border-white/10 {compact ? 'h-14' : 'h-24'}"
		style="background-color: {hex};"
	></div>
	<figcaption class="mt-1.5 text-sm leading-tight">
		{#if name}<span class="font-semibold block">{name}</span>{/if}
		<span class="font-mono text-xs text-gray-600 dark:text-gray-400 uppercase">{hex}</span>
		{#if before}<s class="font-mono text-xs text-gray-500 uppercase ml-1" title="früherer Wert">{before}</s>{/if}
		{#if token}<span class="font-mono text-xs text-gray-500 block">{token}</span>{/if}
		<span class="text-xs block tabular-nums mt-0.5">
			<span class={tone(onLight)} title="Kontrast auf Weiß {fmt(onLight)}:1">hell: {use(onLight)}{compact ? '' : ` · ${fmt(onLight)}`}</span>
		</span>
		<span class="text-xs block tabular-nums">
			<span class={tone(onDark)} title="Kontrast auf gray-900 {fmt(onDark)}:1">dunkel: {use(onDark)}{compact ? '' : ` · ${fmt(onDark)}`}</span>
		</span>
	</figcaption>
</figure>

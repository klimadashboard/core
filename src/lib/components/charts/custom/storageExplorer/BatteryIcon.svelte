<!--
	Battery outline icon of the storage map view, for the storage chart legend.
	Light mode: the category colour darkened slightly (15 % towards black in Lab), just enough
	for ≥ 3:1 contrast on white – the plain green and orange fall below that.
	Dark mode: the plain category colour, which already has ≥ 4.8:1 on the dark card.
-->
<script lang="ts">
	import { interpolateLab } from 'd3-interpolate';

	export let color: string;
	export let size = 18;
	export let dimmed = false;

	$: light = interpolateLab(color, '#000000')(0.15);
</script>

<svg
	xmlns="http://www.w3.org/2000/svg"
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	style="--c: {light}; --c-dark: {color}"
	class="flex-shrink-0 stroke-[var(--c)] dark:stroke-[var(--c-dark)]"
	opacity={dimmed ? 0.4 : 1}
	aria-hidden="true"
>
	<rect x="2" y="7" width="18" height="10" rx="2" />
	<line x1="22" y1="11" x2="22" y2="13" />
	<line x1="6" y1="10" x2="6" y2="14" />
	<line x1="10" y1="10" x2="10" y2="14" />
</svg>

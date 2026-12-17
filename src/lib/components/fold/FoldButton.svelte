<!--
	Card-like button that folds content in and out: title on the left, round arrow on the right.
	Shared by the folded charts on region pages and the toggle (FAQ) blocks.

	- Closed: arrow points down (nudges down on hover). Open: arrow points up.
	- `inCard`: the button is the header of a card drawn by the parent (no border/background of
	  its own); otherwise the button itself is the card.
	- `label`: extra text for screen readers (e.g. "Diagramm anzeigen") when the title alone
	  does not say what the button does.

	Usage:
		<FoldButton controls="panel-1" expanded={open} onclick={() => (open = !open)}>Title</FoldButton>
		<FoldPanel id="panel-1" {open}>…</FoldPanel>
-->
<script>
	/**
	 * @type {{
	 *   id?: string,
	 *   controls: string,
	 *   expanded?: boolean,
	 *   inCard?: boolean,
	 *   label?: string,
	 *   onclick?: (e: MouseEvent) => void,
	 *   children?: import('svelte').Snippet
	 * }}
	 */
	let { id, controls, expanded = false, inCard = false, label, onclick, children } = $props();
</script>

<button
	type="button"
	{id}
	class="group w-full flex items-center justify-between gap-4 text-left rounded-xl px-4 py-4 sm:px-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors motion-reduce:transition-none {inCard
		? ''
		: 'border border-gray-200 bg-white hover:border-gray-400 dark:bg-gray-900! dark:border-gray-800! dark:hover:border-gray-600!'}"
	aria-expanded={expanded}
	aria-controls={controls}
	{onclick}
>
	<span
		class="kd-card-title md:text-lg font-bold text-gray-900 dark:text-white leading-tight text-balance"
		>{@render children?.()}</span
	>
	<span
		class="shrink-0 w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 text-gray-700 group-hover:bg-gray-200 group-hover:text-gray-900 transition-colors motion-reduce:transition-none dark:bg-gray-800 dark:text-gray-300 dark:group-hover:bg-gray-700 dark:group-hover:text-white"
		aria-hidden="true"
	>
		<svg
			viewBox="0 0 24 24"
			class="w-4 h-4 transition-transform duration-300 motion-reduce:transition-none {expanded
				? 'rotate-180 group-hover:-translate-y-0.5'
				: 'group-hover:translate-y-0.5'}"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"><path d="m6 9 6 6 6-6" /></svg
		>
	</span>
	{#if label}<span class="sr-only">{label}</span>{/if}
</button>

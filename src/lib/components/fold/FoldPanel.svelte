<!--
	Content that folds in and out under a FoldButton: its height animates 0fr → 1fr (opacity
	only with reduced motion). Closed content stays in the DOM (mounted, readable for search
	engines) but is inert, so it cannot be focused or reached by screen readers.
-->
<script>
	/** @type {{ id: string, open?: boolean, children?: import('svelte').Snippet }} */
	let { id, open = false, children } = $props();
</script>

<div
	{id}
	class="grid transition-[grid-template-rows,opacity] duration-500 ease-in-out motion-reduce:transition-opacity motion-reduce:duration-200 {open
		? 'grid-rows-[1fr] opacity-100'
		: 'grid-rows-[0fr] opacity-0'}"
	inert={!open}
>
	<div class="min-h-0 overflow-hidden">
		{@render children?.()}
	</div>
</div>

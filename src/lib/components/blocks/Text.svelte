<script>
	export let block;
</script>

<div class="my-8 t-lead container text" id={block.id}>
	<div class="max-w-2xl mx-auto">
		{@html block.content}
	</div>
</div>

<style>
	@reference "../../app.css";
	:global(.text a) {
		@apply border-b border-b-gray-300;
	}

	:global(.text p) {
		@apply my-2;
	}

	:global(.text ul) {
		@apply list-disc;
	}

	:global(.text h2) {
		@apply t-section mt-12;
	}

	/* chapter headings (ChapterNav): keep some space above when jumping to them */
	:global(.text h2[id]) {
		@apply scroll-mt-8;
	}

	:global(.text h3) {
		@apply t-headline mt-8;
	}

	:global(.text h4) {
		@apply t-label mt-4;
	}
</style>

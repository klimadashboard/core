<script>
	export let block;
</script>

<div class="container">
	<h2 class="t-label mb-2">
		{block.content.label}
	</h2>
	<div class="block-list">
		{@html block.content.text}
	</div>
</div>

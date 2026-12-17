<script>
	export let block;
</script>

<div class="container">
	<div class="my-4 t-lead {block.content.fullwidth == 'true' ? 'w-full' : ''}" id={block.id}>
		{@html block.content.text}
	</div>
</div>

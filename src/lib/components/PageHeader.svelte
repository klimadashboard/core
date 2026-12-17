<script>
	import { page } from '$app/stores';
	import Search from './Search.svelte';
	import PopularPages from './PopularPages.svelte';
	import dayjs from 'dayjs';
	import RelativeTime from 'dayjs/plugin/relativeTime';

	dayjs.extend(RelativeTime);

	$: tags = $page.data.content.tags || [];
</script>

<div class="m-1 py-8 rounded-2xl">
	<div class="container">
		{#if $page.data.content}
			{#if $page.data.content.eyebrow}
				<p class="mb-2 t-label">
					{@html $page.data.content.eyebrow}
				</p>
			{/if}

			<h1 class="t-title max-w-2xl hyphens-auto">
				{$page.data.content.heading ? $page.data.content.heading : $page.data.content.title}
			</h1>
		{/if}

		<div class="mt-4 t-lead max-w-xl text">
			<p>
				{#each tags as tag}
					{tag}
				{/each}
			</p>

			{#if $page.data.content?.description}
				<div class="mb-4 mt-2 saturate-0">
					{@html $page.data.content.description}
				</div>
			{/if}

			{#if $page.data.page?.date_updated && $page.data.page?.showUpdated}
				<p class="t-meta">
					{$page.data.translations.lastUpdated}
					<span class="underline underline-offset-2 decoration-gray-400 group relative">
						<span class="group-hover:hidden">
							{dayjs().to(dayjs($page.data.page.date_updated))}</span
						>
						<span class="hidden group-hover:inline"
							>{dayjs($page.data.page.date_updated).format('DD.MM.YYYY HH:m')}</span
						></span
					>.
				</p>
			{/if}
		</div>

		{#if $page.params.slug == ''}
			<Search showRegions={false} />
			<PopularPages />
		{/if}
	</div>
</div>

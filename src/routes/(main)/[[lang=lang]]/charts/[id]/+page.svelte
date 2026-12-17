<script>
	/** @type {import('./$types').PageData} */
	import { page } from '$app/stores';
	import Chart from '$lib/components/charts/index.svelte';
	import { serializeJsonLd } from '$lib/utils/jsonld';
	export let data;

	$: langPrefix = $page.data.language?.code === 'de' ? '' : `/${$page.data.language?.code}`;

	$: datasetLD = {
		'@context': 'https://schema.org',
		'@type': 'Dataset',
		name: data.content.title,
		description: data.content.description || '',
		url: $page.url.href,
		...(data.date_updated ? { dateModified: data.date_updated } : {}),
		inLanguage: $page.data.language?.code || 'de',
		creator: {
			'@type': 'Organization',
			name: 'Klimadashboard'
		},
		license: 'https://creativecommons.org/licenses/by/4.0/'
	};

	$: breadcrumbLD = {
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: [
			{
				'@type': 'ListItem',
				position: 1,
				name: 'Home',
				item: $page.url.origin + (langPrefix || '/')
			},
			{
				'@type': 'ListItem',
				position: 2,
				name: 'Charts',
				item: `${$page.url.origin}${langPrefix}/charts`
			},
			{
				'@type': 'ListItem',
				position: 3,
				name: data.content.title
			}
		]
	};
</script>

<svelte:head>
	{@html serializeJsonLd(datasetLD)}
	{@html serializeJsonLd(breadcrumbLD)}
</svelte:head>

<div>
	<div class="container my-16">
		<nav aria-label="Breadcrumb" class="t-small mb-6">
			<ol class="flex items-center gap-1.5">
				<li><a href="{langPrefix || '/'}" class="hover:underline">Home</a></li>
				<li aria-hidden="true">/</li>
				<li><a href="{langPrefix}/charts" class="hover:underline">Charts</a></li>
				<li aria-hidden="true">/</li>
				<li aria-current="page" class="font-semibold">{data.content.title}</li>
			</ol>
		</nav>

		<Chart id={data.id} type="card" expandContent={true} snapshot={data.chartSnapshot} />
	</div>
</div>

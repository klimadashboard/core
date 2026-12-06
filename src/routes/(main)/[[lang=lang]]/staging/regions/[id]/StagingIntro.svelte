<!--
	Staging intro, adapted from ../../../regions/[id]/Intro.svelte.
	- Desktop: the welcome tile centred, 70 % wide (a bit wider than the charts at 7/12), at least 320 px high; a
	  region with a matching illustration shows it on the right, a third of that width.
	- Mobile: the welcome tile over the full width; illustrations in a slider below.
	No data map tile and no statistics tiles: the key figures are in IntroTiles below.
-->
<script>
	import { Splide, SplideSlide, SplideTrack } from '@splidejs/svelte-splide';
	import { onMount, tick } from 'svelte';
	import '@splidejs/svelte-splide/css/core';
	import getDirectusInstance from '@/lib/utils/directus';
	import { readItems } from '@directus/sdk';
	import IntroIllustration from '../../../regions/[id]/IntroIllustration.svelte';
	import IntroWelcome from './StagingWelcome.svelte';

	export let data;

	$: regionConfig = data.regionConfig;
	$: displayName = data.page.layer_label
		? `${data.page.name} (${data.page.layer_label})`
		: data.page.name;
	$: introText = regionConfig.intro_text.replace('{regionName}', displayName);

	/** @type {any} */
	let illustrationsSlider;
	/** @type {any} */
	let mobileSlider;
	/** @type {any[]} */
	let illustrations = [];
	let illustrationsLoaded = false;
	// A region without a matching illustration gets no empty column
	$: noIllustration = illustrationsLoaded && illustrations.length === 0;

	onMount(async () => {
		const directus = getDirectusInstance();
		const all = await directus.request(
			readItems('illustrations', { fields: ['files.*', 'translations.*', 'attributes'] })
		);
		illustrations = all.filter((i) =>
			i.attributes?.some((/** @type {string} */ attr) => data.page.attributes?.includes(attr))
		);
		illustrationsLoaded = true;
		await tick();
		illustrationsSlider?.splide?.refresh();
		mobileSlider?.splide?.refresh();
	});

	const desktopSliderOptions = {
		type: 'loop',
		height: '100%',
		autoplay: true,
		pagination: true,
		arrows: false,
		pauseOnHover: true
	};
</script>

<!-- Desktop Layout: 70 % wide and centred, so it frames the narrower chart column below -->
<div class="hidden lg:block m-1">
	<div
		class="grid w-[70%] mx-auto gap-1 [&>*]:min-h-[320px] {noIllustration
			? 'grid-cols-1'
			: 'grid-cols-3 [&>*:first-child]:col-span-2'}"
	>
		<IntroWelcome name={data.page.name} {introText} outline={data.page.outline} isDesktop />

		{#if !noIllustration}
			<div class="rounded-xl overflow-hidden relative">
				{#if illustrations.length > 0}
					<Splide
						bind:this={illustrationsSlider}
						hasTrack={false}
						class="splide--desktop"
						options={{ ...desktopSliderOptions, interval: 7500 }}
					>
						<SplideTrack class="h-full">
							{#each illustrations as illustration}
								<SplideSlide class="h-full">
									<IntroIllustration
										data={illustration}
										howWouldItBeBetterLabel={regionConfig.how_would_it_be_better_label}
									/>
								</SplideSlide>
							{/each}
						</SplideTrack>
						<div class="splide__pagination splide__pagination--custom"></div>
					</Splide>
				{/if}
			</div>
		{/if}
	</div>
</div>

<!-- Mobile Layout: the welcome tile over the full width, illustrations (if any) in a slider below -->
<div class="lg:hidden p-1">
	<IntroWelcome name={data.page.name} {introText} outline={data.page.outline} />
</div>
{#if illustrations.length > 0}
	<div class="lg:hidden">
		<Splide
			bind:this={mobileSlider}
			hasTrack={false}
			options={{ autoWidth: true, pagination: true, arrows: false }}
		>
			<SplideTrack>
				{#each illustrations as illustration}
					<SplideSlide>
						<div class="reg-card rounded-xl overflow-hidden">
							<IntroIllustration
								data={illustration}
								howWouldItBeBetterLabel={regionConfig.how_would_it_be_better_label}
							/>
						</div>
					</SplideSlide>
				{/each}
			</SplideTrack>
			<div class="splide__pagination px-3 pb-3"></div>
		</Splide>
	</div>
{/if}

<style>
	@reference "tailwindcss/theme";

	:global(.reg-card) {
		@apply w-[90vw] max-w-[50vh] h-[70vh] shrink-0;
	}

	@media (min-width: 1024px) {
		:global(.reg-card) {
			@apply w-full max-w-full;
			height: max(60vh, 600px);
		}
	}

	:global(.splide--desktop),
	:global(.splide--desktop .splide__track),
	:global(.splide--desktop .splide__list),
	:global(.splide--desktop .splide__slide) {
		height: 100%;
	}

	:global(.splide__pagination--custom) {
		position: absolute;
		right: 1rem;
		bottom: 0;
		display: flex;
		gap: 0.5rem;
		width: auto;
		padding: 0;
	}

	:global(.splide__pagination--custom .splide__pagination__page) {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.5);
		border: none;
		padding: 0;
		margin: 0;
		transition: all 0.3s;
		cursor: pointer;
	}

	:global(.splide__pagination--custom .splide__pagination__page.is-active) {
		background: rgba(255, 255, 255, 1);
		width: 24px;
		border-radius: 4px;
	}

	:global(.splide__pagination) {
		display: flex;
		justify-content: center;
		gap: 0.5rem;
		padding: 1rem 0;
	}

	:global(.splide__pagination__page) {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: rgba(0, 0, 0, 0.3);
		border: none;
		padding: 0;
		transition: all 0.3s;
		cursor: pointer;
	}

	:global(.dark .splide__pagination__page) {
		background: rgba(255, 255, 255, 0.3);
	}

	:global(.splide__pagination__page.is-active) {
		background: rgba(0, 0, 0, 0.8);
		width: 24px;
		border-radius: 4px;
	}

	:global(.dark .splide__pagination__page.is-active) {
		background: rgba(255, 255, 255, 0.9);
	}
</style>

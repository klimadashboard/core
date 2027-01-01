<script>
	import { PUBLIC_VERSION } from '$env/static/public';
	import LocaleSwitcher from './LocaleSwitcher.svelte';
	import MainNav from './MainNav.svelte';
	import LightSwitch from './LightSwitch.svelte';
	import ProgressIndicator from './ProgressIndicator.svelte';
	import Breadcrumb from './Breadcrumb.svelte';
	import { Button } from '$lib/components/ui';
	import { page } from '$app/state';
	import { openSearch } from '$lib/stores/search';
</script>

<header class="fixed bg-white/90 dark:bg-gray-900/90 w-full backdrop-blur-xs z-50">
	<div class="t-small sm:t-body">
		<div class="flex items-center gap-2 pr-2">
			<a href={page.data.language.code === 'de' ? '/' : `/${page.data.language.code}`} class="flex sm:shrink-0 items-center gap-2">
				<img src="/logo.svg" alt="Klimadashboard" class="h-13 w-13" />
				<div class="font-semibold">Klimadashboard.{PUBLIC_VERSION}</div>
			</a>
			<MainNav />
			<Button aria-label={page.data.translations.search || 'Suche'} on:click={openSearch} class="!px-2.5">
				<svg
					xmlns="http://www.w3.org/2000/svg"
					width="24"
					height="24"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
					><path stroke="none" d="M0 0h24v24H0z" fill="none" /><path
						d="M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0"
					/><path d="M21 21l-6 -6" /></svg
				>
			</Button>

			<Breadcrumb />

			<span class="ml-auto"></span>
			<Button
				href="https://klimadashboard.org/donate"
				target="_blank"
				class="!bg-green-400 dark:!bg-green-500 dark:!text-gray-950 hover:!bg-green-500 dark:hover:!bg-green-400 !px-2.5 sm:!px-4"
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					width="24"
					height="24"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					><path stroke="none" d="M0 0h24v24H0z" fill="none" /><path
						d="M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572"
					/><path
						d="M12 6l-3.293 3.293a1 1 0 0 0 0 1.414l.543 .543c.69 .69 1.81 .69 2.5 0l1 -1a3.182 3.182 0 0 1 4.5 0l2.25 2.25"
					/><path d="M12.5 15.5l2 2" /><path d="M15 13l2 2" /></svg
				>
				<!-- Icon only on phones: the label stays for screen readers (WCAG 4.1.2) -->
				<span class="sr-only sm:not-sr-only">Spenden</span>
			</Button>
			<LocaleSwitcher />

			<LightSwitch />
		</div>
	</div>
	<ProgressIndicator />
</header>

<div class="h-14"></div>

<script>
	import { page } from '$app/stores';

	export let data;
	export let howWouldItBeBetterLabel = "Wie wär's besser?";
	/** Label of the switch while the better picture is shown */
	export let todayLabel = 'Wie es heute ist';

	// Get the translation for current language, fallback to first translation
	$: currentLang = $page.data?.language?.code || 'de';
	$: translation =
		data.translations?.find((tr) => tr.languages_code === currentLang) ||
		data.translations?.find((tr) => tr.languages_code?.startsWith(currentLang)) ||
		data.translations?.[0] ||
		{};

	let currentImage = {};
	function toggleImage(id) {
		currentImage[id] = !currentImage[id];
	}

	let expanded = {};
	function toggleText(id) {
		expanded[id] = !expanded[id];
		currentImage[id] = !currentImage[id];
	}
</script>

<!--
	No role on the card itself: it holds two buttons (picture switch, text), and controls must not
	nest. A click on the picture switches it too, as a mouse shortcut for the switch button.
-->
<div class="reg-card flex flex-col relative bg-black">
	<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
	<div class="relative flex-1 w-full h-full cursor-pointer" on:click={() => toggleImage(data.id)}>
		<img
			src="https://base.klimadashboard.org/assets/{data.files[0].directus_files_id}?key=medium"
			alt=""
			class="absolute object-cover w-full h-full transition-opacity duration-700"
			class:opacity-0={currentImage[data.id]}
		/>
		<img
			src="https://base.klimadashboard.org/assets/{data.files[1].directus_files_id}?key=medium"
			alt=""
			class="absolute object-cover w-full h-full transition-opacity duration-700"
			class:opacity-0={!currentImage[data.id]}
		/>
	</div>

	<!-- Scrim so the white title stays readable on light pictures -->
	<div
		class="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 to-transparent pointer-events-none"
		aria-hidden="true"
	></div>

	<!-- Title, and below it the switch between today and the better picture -->
	<div class="absolute left-4 top-4 right-4 flex flex-col items-start gap-2">
		<!-- h2: the illustrations sit directly under the page's h1 -->
		<h2 class="m-0 text-base leading-tight font-bold text-white text-shadow">
			{translation.title || ''}
		</h2>
		<button
			type="button"
			class="inline-flex items-center gap-1.5 pl-2.5 pr-3 py-1.5 rounded-full bg-white text-gray-900 text-sm font-bold leading-none shadow-sm hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black transition-colors"
			aria-pressed={!!currentImage[data.id]}
			on:click|stopPropagation={() => toggleImage(data.id)}
		>
			<!-- Tabler "arrows-exchange" -->
			<svg
				xmlns="http://www.w3.org/2000/svg"
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
				class="shrink-0"><path d="M7 10h14l-4 -4" /><path d="M17 14h-14l4 4" /></svg
			>
			{currentImage[data.id] ? todayLabel : howWouldItBeBetterLabel || "Wie wär's besser?"}
		</button>
	</div>

	<!-- The text expands (and shows the better picture) on click; a real button for keyboards -->
	<button
		type="button"
		class="absolute bottom-0 left-0 right-0 block w-full text-left text-white cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
		aria-expanded={!!expanded[data.id]}
		on:click={() => toggleText(data.id)}
	>
		<span class="block bg-gradient-to-b from-transparent to-black/70 h-12"></span>
		<!-- pb-10 keeps the text above the page dots of the slider (bottom right) -->
		<span
			class="block bg-black/70 px-4 pt-3 pb-10 transition-all duration-300 max-h-40 overflow-hidden"
			class:max-h-96={expanded[data.id]}
		>
			<!-- span, not p: the text from Directus brings its own <p> elements -->
			<span
				class="m-0 whitespace-pre-line overflow-hidden leading-snug text-ellipsis text-sm [&_p]:m-0"
				class:line-clamp-2={!expanded[data.id]}
				class:block={expanded[data.id]}
			>
				{@html translation.text || ''}
			</span>
		</span>
	</button>
</div>

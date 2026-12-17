<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageData } from './$types';

	export let data: PageData;
	$: status = data.status;
	$: recurring = data.recurring;
	let showConfetti = false;

	const confettiPieces = Array.from({ length: 40 }, (_, i) => ({
		left: Math.random() * 100,
		delay: Math.random() * 0.7,
		duration: 2.4 + Math.random() * 1.6,
		rotate: Math.random() * 360,
		color: ['#41AB5D', '#A1D99B', '#F5AF4A', '#4880A8', '#E5F5E0'][i % 5]
	}));

	onMount(() => {
		// Respect people who asked their OS for less movement.
		showConfetti =
			data.status === 'success' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		window.rybbit?.event(data.status === 'success' ? 'Donation Success' : 'Donation Return', {
			status: data.status,
			frequency: data.recurring ? 'recurring' : 'onetime'
		});
	});
</script>

<svelte:head><title>Danke für deine Spende | Klimadashboard</title></svelte:head>

{#if showConfetti}
	<div class="confetti" aria-hidden="true">
		{#each confettiPieces as p}
			<span
				style="left:{p.left}%; background:{p.color}; animation-delay:{p.delay}s; animation-duration:{p.duration}s; --r:{p.rotate}deg"
			></span>
		{/each}
	</div>
{/if}

<div class="max-w-xl mx-auto p-4 text-center min-h-[60vh] flex flex-col justify-center">
	{#if status === 'success'}
		<p class="text-6xl mb-4">💚</p>
		<h1 class="text-4xl mb-4 text-balance">
			Danke{data.firstName ? `, ${data.firstName}` : ''}!
		</h1>
		<p class="text-lg">
			{#if recurring}
				Deine monatliche Spende ist eingerichtet. Damit sicherst du unsere Arbeit langfristig ab —
				das bedeutet uns sehr viel.
			{:else}
				Deine Spende ist bei uns angekommen. Damit ermöglichst du neue Datenvisualisierungen und
				unabhängige Klimadaten für alle.
			{/if}
		</p>
		<p class="text-base mt-4 opacity-80">
			Bist du in Österreich steuerpflichtig, melden wir deine Spende automatisch ans Finanzamt.
			Spendest du aus Deutschland, schicken wir dir deine Zuwendungsbestätigung per E-Mail.
		</p>

		{#if recurring}
			<p class="mt-6 text-sm">
				Ab nächstem Monat buchen wir deine Spende automatisch ab. Ändern oder beenden kannst du sie
				jederzeit über die
				<a href="/donate/manage" class="underline underline-offset-2 font-medium"
					>Spendenverwaltung</a
				>.
			</p>
		{/if}

		<div class="mt-8 flex flex-wrap gap-3 justify-center">
			<a href="/" class="px-5 py-3 rounded-full bg-green-700 text-white font-bold"
				>Zurück zum Klimadashboard</a
			>
			<a
				href="/finance"
				class="px-5 py-3 rounded-full border border-gray-200 dark:border-gray-700 font-medium"
				>Wohin dein Geld fließt</a
			>
		</div>
	{:else if status === 'processing'}
		<p class="text-6xl mb-4">⏳</p>
		<h1 class="text-3xl mb-3">Deine Zahlung wird noch verarbeitet</h1>
		<p class="text-lg opacity-80">
			Bei manchen Zahlungsarten dauert die Bestätigung einen Moment — du musst nichts weiter tun.
			Danke, dass du das Klimadashboard unterstützt!
		</p>
		<div class="mt-6">
			<button
				type="button"
				on:click={() => location.reload()}
				class="px-5 py-3 rounded-full border border-gray-200 dark:border-gray-700 font-medium"
				>Status aktualisieren</button
			>
		</div>
	{:else if status === 'canceled'}
		<h1 class="text-3xl mb-3">Zahlung nicht abgeschlossen</h1>
		<p class="text-lg opacity-80">
			Kein Problem — es wurde nichts abgebucht. Du kannst es jederzeit noch einmal versuchen oder
			ganz ohne Gebühren per Überweisung spenden.
		</p>
		<div class="mt-6 flex flex-wrap gap-3 justify-center">
			<a
				href={data.resumeUrl ?? '/donate'}
				class="px-5 py-3 rounded-full bg-green-700 text-white font-bold"
				>{data.resumeUrl ? 'Zur Zahlung zurück' : 'Nochmal versuchen'}</a
			>
			<a
				href="/donate#ueberweisung"
				class="px-5 py-3 rounded-full border border-gray-200 dark:border-gray-700 font-medium"
				>Per Überweisung spenden</a
			>
		</div>
	{:else if status === 'unknown'}
		<!-- No cookie: typically a banking app (eps) sent the donor back in another
		     browser. The payment may well have gone through, so don't say it failed. -->
		<h1 class="text-3xl mb-3">Danke, dass du spenden möchtest!</h1>
		<p class="text-lg opacity-80">
			Den Stand deiner Zahlung können wir in diesem Browser leider nicht abrufen. Sobald sie bei
			uns eingegangen ist, bekommst du eine Bestätigung per E-Mail. Kommt innerhalb einer Stunde keine,
			ist die Zahlung nicht durchgegangen — dann versuch es gern noch einmal.
		</p>
		<div class="mt-6 flex flex-wrap gap-3 justify-center">
			<a href="/donate" class="px-5 py-3 rounded-full border border-gray-200 dark:border-gray-700 font-medium"
				>Zurück zur Spendenseite</a
			>
		</div>
	{:else}
		<h1 class="text-3xl mb-3">Zahlung nicht abgeschlossen</h1>
		<p class="text-lg opacity-80">
			Die Zahlung ist leider nicht durchgegangen — es wurde nichts abgebucht.
		</p>
		<div class="mt-6 flex flex-wrap gap-3 justify-center">
			<a href="/donate" class="px-5 py-3 rounded-full bg-green-700 text-white font-bold"
				>Nochmal versuchen</a
			>
			<a
				href="/donate#ueberweisung"
				class="px-5 py-3 rounded-full border border-gray-200 dark:border-gray-700 font-medium"
				>Per Überweisung spenden</a
			>
		</div>
	{/if}
</div>

<style>
	.confetti {
		position: fixed;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
		z-index: 50;
	}
	.confetti span {
		position: absolute;
		top: -12px;
		width: 9px;
		height: 14px;
		border-radius: 2px;
		opacity: 0.9;
		animation-name: fall;
		animation-timing-function: linear;
		animation-fill-mode: forwards;
	}
	@keyframes fall {
		to {
			transform: translateY(105vh) rotate(var(--r));
			opacity: 0;
		}
	}
</style>

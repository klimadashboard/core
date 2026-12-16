<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import type { ActionData, PageData } from './$types';

	export let data: PageData;
	export let form: ActionData;

	let busy = false;
	let confirmCancel: string | null = null;

	const euro = (v: number) =>
		v.toLocaleString('de-AT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 });
	const date = (iso: string | null) =>
		iso ? new Date(iso).toLocaleDateString('de-AT', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';

	const submit = () => {
		busy = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			await invalidateAll();
			busy = false;
			confirmCancel = null;
		};
	};
</script>

<svelte:head><title>Spende verwalten | Klimadashboard</title></svelte:head>

<div class="max-w-xl mx-auto p-4 min-h-[60vh]">
	<h1 class="text-3xl mt-8 mb-4">Deine monatliche Spende</h1>

	{#if !data.valid}
		<p class="text-lg">Dieser Link ist abgelaufen oder ungültig.</p>
		<a href="/donate/manage" class="inline-block mt-4 underline underline-offset-2 font-medium"
			>Neuen Link anfordern</a
		>
	{:else}
		{#if form?.done}
			<div
				role="status"
				class="mb-6 rounded-2xl border border-green-300 dark:border-green-800 bg-green-100 dark:bg-green-900/25 px-4 py-3 text-green-900 dark:text-green-200"
			>
				{form.done}
			</div>
		{/if}
		{#if form?.error}
			<p role="alert" class="mb-6 text-red-600 dark:text-red-400">{form.error}</p>
		{/if}

		{#if data.loadError}
			<p class="text-lg">
				Wir konnten deine Spenden gerade nicht laden. Bitte versuche es gleich noch einmal oder schreib
				uns an <a href="mailto:team@klimadashboard.org" class="underline">team@klimadashboard.org</a>.
			</p>
		{:else if !data.subscriptions.length}
			<p class="text-lg">
				Für <b>{data.email}</b> gibt es keine laufende monatliche Spende.
			</p>
			<a
				href="/donate"
				class="inline-block mt-6 px-5 py-3 rounded-full bg-green-700 text-white font-bold"
				>Monatlich spenden</a
			>
		{:else}
			<p class="opacity-80 mb-6">Angemeldet als <b>{data.email}</b></p>
			<ul class="grid gap-4">
				{#each data.subscriptions as sub (sub.id)}
					<li
						class="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5"
					>
						<p class="text-2xl font-bold">{euro(sub.amount)} <span class="text-base font-normal opacity-70">/ Monat</span></p>
						<p class="text-sm opacity-80 mt-1">
							{[
								new Date(sub.startDate) <= new Date() ? `Seit ${date(sub.startDate)}` : '',
								sub.nextPaymentDate ? `Nächste Abbuchung am ${date(sub.nextPaymentDate)}` : ''
							]
								.filter(Boolean)
								.join(' · ')}
							{#if sub.status === 'suspended'}
								· <span class="text-amber-800 dark:text-amber-300"
									>pausiert — die letzte Abbuchung ist fehlgeschlagen</span
								>
							{/if}
						</p>

						<form method="POST" action="?/amount" use:enhance={submit} class="mt-4 flex flex-wrap items-end gap-2">
							<input type="hidden" name="customerId" value={sub.customerId} />
							<input type="hidden" name="subscriptionId" value={sub.id} />
							<label class="flex flex-col gap-1 text-sm">
								Neuer Betrag (€)
								<input
									name="amount"
									type="number"
									min="10"
									max="1000"
									step="1"
									value={sub.amount}
									class="w-32 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-2"
								/>
							</label>
							<button
								type="submit"
								disabled={busy}
								class="px-4 py-2 rounded-full bg-green-700 text-white font-bold disabled:opacity-50"
								>Betrag ändern</button
							>
						</form>

						<div class="mt-4 border-t border-gray-200 dark:border-gray-700 pt-4">
							{#if confirmCancel === sub.id}
								<form method="POST" action="?/cancel" use:enhance={submit} class="flex flex-wrap items-center gap-3">
									<input type="hidden" name="customerId" value={sub.customerId} />
									<input type="hidden" name="subscriptionId" value={sub.id} />
									<span class="text-sm">Wirklich beenden?</span>
									<button
										type="submit"
										disabled={busy}
										class="px-4 py-2 rounded-full bg-red-700 text-white font-bold disabled:opacity-50"
										>Ja, Spende beenden</button
									>
									<button type="button" class="text-sm underline" on:click={() => (confirmCancel = null)}
										>Abbrechen</button
									>
								</form>
							{:else}
								<button
									type="button"
									class="text-sm underline underline-offset-2 opacity-80 hover:opacity-100"
									on:click={() => (confirmCancel = sub.id)}>Monatliche Spende beenden</button
								>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</div>

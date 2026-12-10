<!--
	Maßnahmenmonitor von klimadashboard.at (routes/policies), live aus Directus (policies, policies_status).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import getDirectusInstance from '$lib/utils/directus';
	import { readItems } from '@directus/sdk';

	type Status = { key: string; color: string; colorText: string; label: string; sort: number };
	type Policy = { id: string; title: string; status: Status | null; topics: string[] };

	/** monitor: Zählung und Beispielkarten · colors: Status-Farben mit Kontrast */
	let { mode = 'monitor' }: { mode?: 'monitor' | 'colors' } = $props();

	let statuses = $state<Status[]>([]);
	let policies = $state<Policy[]>([]);
	let failed = $state(false);

	function luminance(h: string) {
		const v = h.replace('#', '');
		const [r, g, b] = [0, 2, 4].map((i) => {
			const c = parseInt(v.slice(i, i + 2), 16) / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	}
	const contrast = (a: string, b: string) => {
		const [x, y] = [luminance(a), luminance(b)];
		return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
	};
	const fmt = (v: number) => v.toFixed(1).replace('.', ',');

	onMount(async () => {
		try {
			const d = getDirectusInstance();
			const tr = (t: any[] | undefined) => t?.find((x) => x.languages_code === 'de') ?? t?.[0] ?? {};
			const [st, pol] = await Promise.all([
				d.request(readItems('policies_status', { fields: ['key', 'color', 'colorText', 'sort', 'translations.label', 'translations.languages_code'], sort: ['sort'] })),
				d.request(
					readItems('policies', {
						fields: [
							'id',
							'translations.title',
							'translations.languages_code',
							'status.key',
							'attributes.policies_attributes_key.type',
							'attributes.policies_attributes_key.translations.title',
							'attributes.policies_attributes_key.translations.languages_code'
						],
						filter: { status: { _neq: 'hidden' } },
						limit: -1
					})
				)
			]);
			statuses = (st as any[]).filter((s) => s.key !== 'hidden').map((s) => ({ ...s, label: tr(s.translations).label }));
			const byKey = new Map(statuses.map((s) => [s.key, s]));
			policies = (pol as any[]).map((p) => ({
				id: p.id,
				title: tr(p.translations).title,
				status: byKey.get(p.status?.key) ?? null,
				topics: (p.attributes ?? [])
					.map((a: any) => a.policies_attributes_key)
					.filter((a: any) => a?.type === 'topic')
					.map((a: any) => tr(a.translations).title)
			}));
		} catch {
			failed = true;
		}
	});

	const counts = $derived(statuses.map((s) => ({ s, n: policies.filter((p) => p.status?.key === s.key).length })));
	// Je Status die erste Maßnahme als Beispielkarte, höchstens vier
	const examples = $derived(
		statuses
			.map((s) => policies.find((p) => p.status?.key === s.key))
			.filter((p): p is Policy => !!p)
			.slice(0, 4)
	);
</script>

{#if failed}
	<p class="text-sm text-red-700 dark:text-red-400 mt-4">Maßnahmen konnten nicht geladen werden</p>
{:else if !statuses.length}
	<div class="h-40 mt-4 rounded-2xl bg-gray-100 dark:bg-gray-800 animate-pulse"></div>
{:else}
	{#if mode === 'monitor'}<!-- Status-Zählung wie PoliciesStatusSummary -->
	<p class="mt-5 text-base">{policies.length} Maßnahmen gefunden.</p>
	<ul class="flex gap-x-4 gap-y-1 flex-wrap mt-1">
		{#each counts.filter((c) => c.n) as { s, n }}
			<li class="flex items-center gap-1">
				<span class="w-6 h-6 rounded-full font-semibold grid" style="background: {s.color}; color: {s.colorText}"><span class="m-auto text-sm">{n}</span></span>
				{s.label}
			</li>
		{/each}
	</ul>
	<div class="rounded-full h-2 mt-2 w-full flex overflow-hidden" aria-hidden="true">
		{#each counts as { s, n }}
			<div style="background: {s.color}; width: {(n / Math.max(1, policies.length)) * 100}%"></div>
		{/each}
	</div>

	<!-- Beispielkarten wie PoliciesGrid -->
	<div class="grid gap-1 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 mt-6">
		{#each examples as p (p.id)}
			<div class="p-3 bg-current/5 rounded-2xl text-sm">
				<h4 class="font-semibold text-xl leading-tight hyphens-auto">{p.title}</h4>
				<div class="flex gap-1 items-center mt-2 flex-wrap font-semibold">
					{#if p.status}
						<span class="px-3 py-1 rounded-full" style="background-color: {p.status.color}; color: {p.status.colorText}">{p.status.label}</span>
					{/if}
					{#each p.topics.slice(0, 2) as t}
						<span class="rounded-full px-3 py-1 bg-current/10">{t}</span>
					{/each}
				</div>
			</div>
		{/each}
	</div>

	{/if}{#if mode === 'colors'}<!-- Status-Farben mit Kontrast der Schrift -->
			<p class="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
		Kontrast der Schrift auf dem Status-Feld. Die Bedeutung steht immer als Wort im Feld, nie nur als Farbe.
	</p>
	<div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mt-3">
		{#each statuses as s}
			{@const c = contrast(s.color, s.colorText)}
			<div>
				<div class="h-16 rounded-lg border border-black/10 dark:border-white/10 p-2 text-sm font-semibold leading-tight" style="background: {s.color}; color: {s.colorText}">{s.label}</div>
				<p class="font-mono text-xs mt-1 uppercase">{s.color} / {s.colorText}</p>
				<p class="text-xs tabular-nums {c >= 4.5 ? 'text-gray-600 dark:text-gray-400' : 'text-red-800 dark:text-red-300'}">
					{fmt(c)}:1 {c >= 4.5 ? 'AA' : 'unter 4,5'}
				</p>
			</div>
		{/each}
	</div>
	<p class="text-sm text-gray-600 dark:text-gray-400 mt-3 max-w-2xl">
		Hinweis: Rot (noch nicht umgesetzt) und Grün (umgesetzt) sind die Endpunkte der Skala. Das ist nur vertretbar,
		weil jede Karte den Status als Text trägt.
	</p>
	{/if}
{/if}

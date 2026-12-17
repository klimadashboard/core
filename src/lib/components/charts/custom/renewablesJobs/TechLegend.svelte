<!-- Legend with icons whose technologies can be switched off (as in storageExplorer's bar chart):
	all visible + click → only that one; only that one + click → all again; otherwise toggle. -->
<script lang="ts">
	import { IconWindmill, IconSolarPanel, IconDroplet, IconTemperature, IconLeaf } from '@tabler/icons-svelte-runes';
	import { TECH_CONFIG, type Tech } from './config';

	export let hidden: Set<Tech> = new Set();
	export let label = 'Technologien ein- und ausblenden';

	const ICONS: Record<Tech, any> = {
		wind: IconWindmill,
		solar: IconSolarPanel,
		hydro: IconDroplet,
		ambient_heat: IconTemperature,
		biomass: IconLeaf
	};

	function toggle(key: Tech) {
		const all = TECH_CONFIG.map((t) => t.key);
		const visible = all.filter((k) => !hidden.has(k));
		if (visible.length === all.length) hidden = new Set(all.filter((k) => k !== key));
		else if (visible.length === 1 && visible[0] === key) hidden = new Set();
		else {
			const next = new Set(hidden);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			hidden = next.size === all.length ? new Set() : next;
		}
	}
</script>

<div class="flex flex-wrap gap-1 text-sm" role="group" aria-label={label}>
	{#each TECH_CONFIG as t (t.key)}
		{@const off = hidden.has(t.key)}
		<button
			type="button"
			aria-pressed={!off}
			class="flex items-center gap-1.5 px-2 py-1 rounded transition-colors hover:bg-gray-100 dark:hover:bg-gray-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current {off
				? 'text-gray-500 line-through dark:text-gray-400'
				: 'text-gray-900 dark:text-gray-100'}"
			on:click={() => toggle(t.key)}
		>
			<span
				class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white transition-opacity [background:var(--c)] dark:[background:var(--cd)] dark:text-gray-900"
				style="--c: {t.color}; --cd: {t.colorDark}; opacity: {off ? 0.35 : 1};"
				aria-hidden="true"
			>
				<svelte:component this={ICONS[t.key]} size={13} stroke={2} />
			</span>
			{t.label}
		</button>
	{/each}
</div>

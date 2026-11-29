<!-- $lib/components/charts/custom/renewablesValueAdded/index.svelte
	Regional value added by wind and solar power: totals of the region, its parents and the country on top,
	below a ranking of the region's districts (district pages: the districts of their state) as bars stacked
	by technology. Year and scenario (minimum / potential) are switchable. -->
<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import { RadioGroup, Toggle } from '$lib/components/ui';
	import { formatNumber } from '$lib/utils/formatters';
	import {
		loadValueAdded,
		buildChartData,
		key,
		ranks,
		TECHS,
		TECH_LABELS,
		SCENARIO_LABELS,
		type ValueAddedData,
		type Scenario,
		type Tech,
		type Values
	} from './config';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;
	export let chart: { config?: Record<string, any> | null } | null = null;

	let data: ValueAddedData | null = null;
	let loading = true;
	let error: string | null = null;
	let period = 0;
	let scenario: Scenario = 'minimum';
	let level: 'district' | 'state' = 'district';
	let view: 'overview' | 'halves' | 'ranking' = 'halves';
	let expanded = false;
	const TOP_N = 10;

	$: load(region?.id ?? null);
	async function load(id: string | null) {
		loading = true;
		error = null;
		try {
			data = await loadValueAdded(fetch, id, chart?.config?.csv);
			if (data && !data.periods.includes(period)) period = data.periods[0];
			onChartData?.(data ? buildChartData(data) : null);
		} catch (e) {
			console.error('[renewablesValueAdded]', e);
			error = 'Die Daten konnten nicht geladen werden.';
			data = null;
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}

	// wind blue, rooftop PV gold, ground-mounted PV gold stripes: never told apart by colour alone
	const STYLE: Record<Tech, string> = {
		wind: 'background: #003B80;',
		pv_rooftop: 'background: #E0A906;',
		pv_groundmounted: 'background: repeating-linear-gradient(135deg, #E0A906 0 3px, #F0E1C2 3px 6px);'
	};

	const fmt = (v: number) => formatNumber(v, 1);
	const zero: Values = { wind: 0, pv_rooftop: 0, pv_groundmounted: 0, total: 0 };

	$: k = key(period, scenario);
	$: byState = level === 'state' && !!data?.states.length;
	$: rows = data
		? (byState
				? data.states.map((s) => ({ id: s.id, label: s.name, note: undefined, v: s.values[k] ?? zero }))
				: data.members.map((d) => ({
						id: d.id,
						label: d.name,
						note: d.layerLabel ?? undefined,
						v: d.values[k] ?? zero
					}))
			).sort((a, b) => b.v.total - a.v.total)
		: [];
	$: shown = expanded ? rows : rows.filter((r, i) => i < TOP_N || r.id === data?.district?.id);
	$: max = Math.max(1, ...rows.map((r) => r.v.total)) * 1.02;
	$: rankOf = data ? ranks(data.all, period, scenario) : new Map<string, number>();
	$: country = data?.references.at(-1);

	// overview: the page region (or district) per technology, first period pale next to last period strong
	const GROUPS: { key: Tech | 'total'; label: string; text: string; bar: string; barClass?: string }[] = [
		{ key: 'total', label: 'Gesamt', text: 'text-green-800 dark:text-green-400', bar: '', barClass: 'bg-green-700 dark:bg-green-500' },
		{ key: 'wind', label: 'Windkraft', text: 'text-[#003B80] dark:text-blue-300', bar: '', barClass: 'bg-[#003B80] dark:bg-blue-400' },
		{ key: 'pv_rooftop', label: 'PV Dach', text: 'text-[#8A6800] dark:text-yellow-400', bar: STYLE.pv_rooftop },
		{ key: 'pv_groundmounted', label: 'PV Freifläche', text: 'text-[#8A6800] dark:text-yellow-400', bar: STYLE.pv_groundmounted }
	];
	$: first = data?.periods[0] ?? 0;
	$: last = data?.periods.at(-1) ?? 0;
	$: own = data ? (data.district ?? data.references[0]) : null;
	$: ownName = data?.district?.name ?? own?.name ?? '';
	$: before = own?.values[key(first, scenario)] ?? zero;
	$: after = own?.values[key(last, scenario)] ?? zero;
	$: groupMax = Math.max(1, ...GROUPS.map((g) => Math.max(before[g.key], after[g.key])));
	const signed = (v: number) => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))}`;

	// half circles: one dome for the last period above one bowl for the first, on a shared baseline.
	// Areas ∝ totals, so with the energy sources switched on every wedge's area ∝ its own value too.
	// Wedges run left → right in both halves (dome over the top, bowl under the bottom), so a source
	// sits on the same side in both years.
	let bySource = false;
	const HC = {
		W: 560, // viewBox width
		R: 112, // radius of the larger half
		TOP: 70, // room for labels above the dome
		BOTTOM: 70 // room for the label below the bowl
	};
	const COLOR: Record<Tech | 'total', string> = {
		total: 'fill-green-700 dark:fill-green-500 stroke-green-700 dark:stroke-green-500',
		wind: 'fill-[#003B80] dark:fill-blue-400 stroke-[#003B80] dark:stroke-blue-400',
		pv_rooftop: 'fill-[#E0A906] stroke-[#E0A906]',
		pv_groundmounted: 'fill-[#E0A906] stroke-[#E0A906]'
	};
	const TEXT: Record<Tech | 'total', string> = {
		total: 'fill-green-800 dark:fill-green-400',
		wind: 'fill-[#003B80] dark:fill-blue-300',
		pv_rooftop: 'fill-[#8A6800] dark:fill-yellow-400',
		pv_groundmounted: 'fill-[#8A6800] dark:fill-yellow-400'
	};
	$: hcMax = Math.max(before.total, after.total, 1e-9);
	$: rDome = Math.max(HC.R * Math.sqrt(Math.max(after.total, 0) / hcMax), 2);
	$: rBowl = Math.max(HC.R * Math.sqrt(Math.max(before.total, 0) / hcMax), 2);
	$: cx = HC.W / 2;
	$: cy = HC.TOP + rDome;
	$: hcHeight = cy + rBowl + HC.BOTTOM;

	/** point on the circle; angle in degrees, 180 = left, 0 = right; up for the dome, down for the bowl */
	const pt = (r: number, deg: number, up: boolean): [number, number] => {
		const a = (deg * Math.PI) / 180;
		return [cx + r * Math.cos(a), cy + (up ? -1 : 1) * r * Math.sin(a)];
	};
	/** wedge from angle a0 to a1 (a0 > a1, both 0–180) */
	function wedge(r: number, a0: number, a1: number, up: boolean) {
		const [x0, y0] = pt(r, a0, up);
		const [x1, y1] = pt(r, a1, up);
		return `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 0 ${up ? 1 : 0} ${x1} ${y1} Z`;
	}
	/** the sources of one period as wedges, left to right */
	function wedges(v: Values) {
		let a = 180;
		return TECHS.map((t) => {
			const span = v.total > 0 ? (Math.max(v[t], 0) / v.total) * 180 : 0;
			const w = { tech: t, value: v[t], share: v.total > 0 ? v[t] / v.total : 0, a0: a, a1: a - span };
			a -= span;
			return w;
		});
	}
	$: domeWedges = wedges(after);
	$: bowlWedges = wedges(before);

	// tooltip for the half circles
	let hcHover: { title: string; items: { label: string; value: string }[] } | null = null;
	let hx = 0;
	let hy = 0;
	function hcMove(e: MouseEvent, year: number, v: Values, tech: Tech | 'total') {
		hx = e.clientX;
		hy = e.clientY;
		hcHover =
			tech === 'total'
				? {
						title: `${year} · ${SCENARIO_LABELS[scenario]}`,
						items: [
							{ label: 'Wertschöpfung', value: `${fmt(v.total)} Mio. €` },
							...TECHS.map((t) => ({ label: TECH_LABELS[t], value: `${fmt(v[t])} Mio. €` }))
						]
					}
				: {
						title: `${TECH_LABELS[tech]} · ${year}`,
						items: [
							{ label: 'Wertschöpfung', value: `${fmt(v[tech])} Mio. €` },
							{ label: 'Anteil', value: `${formatNumber(v.total ? (v[tech] / v.total) * 100 : 0, 0)} %` }
						]
					};
	}

	let width = 0;
	$: compact = width > 0 && width < 500;

	let hovered: (typeof rows)[number] | null = null;
	let x = 0;
	let y = 0;
	function move(e: MouseEvent, row: (typeof rows)[number]) {
		hovered = row;
		x = e.clientX;
		y = e.clientY;
	}
	$: tooltipItems = hovered
		? [
				...TECHS.map((t) => ({ label: TECH_LABELS[t], value: `${fmt(hovered!.v[t])} Mio. €` })),
				{ label: 'Summe', value: `${fmt(hovered.v.total)} Mio. €` },
				...(rankOf.has(hovered.id)
					? [{ label: 'Rang in Deutschland', value: `${rankOf.get(hovered.id)} von ${data?.total}` }]
					: [])
			]
		: [];
</script>

{#if loading}
	<div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
{:else if !data}
	<div class="h-[300px] flex items-center justify-center text-gray-500 dark:text-gray-400">
		Keine Daten verfügbar
	</div>
{:else}
	{#if data.shownAs}
		<p class="mb-4 text-sm text-gray-700 dark:text-gray-300">
			Daten liegen nur für Kreise vor, gezeigt wird {data.shownAs}.
		</p>
	{/if}
	<ChartSettings>
		<RadioGroup
			label="Ansicht"
			bind:value={view}
			options={[
				{ value: 'halves', label: 'Halbkreise' },
				{ value: 'overview', label: 'Säulen' },
				{ value: 'ranking', label: data.states.length ? 'Rangliste' : 'Kreise' }
			]}
		/>
		<RadioGroup
			label="Szenario"
			bind:value={scenario}
			options={(['minimum', 'potential'] as Scenario[]).map((s) => ({ value: s, label: SCENARIO_LABELS[s] }))}
		/>
		{#if view === 'halves'}
			<Toggle label="Energieträger" bind:checked={bySource} />
		{/if}
		{#if view === 'ranking'}
			<RadioGroup
				label="Jahr"
				bind:value={period}
				options={data.periods.map((p) => ({ value: p, label: String(p) }))}
			/>
		{/if}
		{#if view === 'ranking' && data.states.length}
			<RadioGroup
				label="Ebene"
				bind:value={level}
				options={[
					{ value: 'district', label: 'Kreise' },
					{ value: 'state', label: 'Bundesländer' }
				]}
			/>
		{/if}
	</ChartSettings>

	{#if view === 'overview'}
		<!-- columns per technology: first period pale, last period strong; values and change printed below -->
		<div class="text-sm" role="figure" aria-label="Regionale Wertschöpfung in {ownName}, {first} und {last}">
			<p class="mb-3 text-xs text-gray-600 dark:text-gray-400">
				{ownName} · {SCENARIO_LABELS[scenario]}
			</p>
			<div class="grid grid-cols-4 gap-2 sm:gap-6">
				{#each GROUPS as g, i}
					{@const a = before[g.key]}
					{@const b = after[g.key]}
					<div class="flex flex-col items-center min-w-0">
						<!-- earlier period behind, partly covered by the later one (as in election result charts) -->
						<div class="relative w-[72%] max-w-[4.5rem] h-28 pt-4" aria-hidden="true">
							{#each [{ v: a, y: first, pale: true }, { v: b, y: last, pale: false }] as bar}
								<div
									class="absolute bottom-0 h-[calc(100%-1rem)] flex flex-col justify-end {bar.pale
										? 'left-0 w-[52%]'
										: 'right-0 w-[62%] z-10'}"
								>
									{#if i === 0}
										<span
											class="absolute left-1/2 -translate-x-1/2 text-[11px] leading-none tabular-nums text-gray-400 dark:text-gray-500"
											style="bottom: calc({(bar.v / groupMax) * 100}% + 3px);"
											>{bar.pale ? `'${String(bar.y).slice(2)}` : bar.y}</span
										>
									{/if}
									<div
										class="w-full {g.barClass ?? ''}"
										style="height: {Math.max((bar.v / groupMax) * 100, 1.5)}%; {g.bar} opacity: {bar.pale ? 0.3 : 1};"
									></div>
								</div>
							{/each}
						</div>
						<div class="mt-1.5 text-sm sm:text-base font-bold leading-tight text-center truncate max-w-full {g.text}" title={g.label}>
							{g.label}
						</div>
						<div class="text-lg sm:text-xl font-bold tabular-nums leading-tight whitespace-nowrap {g.text}">
							{fmt(b)}<span class="ml-0.5 text-[10px] sm:text-xs font-bold">Mio.€</span>
						</div>
						<div class="text-xs tabular-nums leading-tight text-gray-500 dark:text-gray-400">
							{signed(b - a)}<span class="sr-only"> Mio. Euro gegenüber {first} ({fmt(a)})</span>
						</div>
					</div>
				{/each}
			</div>
		</div>
	{:else if view === 'halves'}
		<!-- one dome (last period) above one bowl (first period), areas ∝ totals; optional wedges per source.
			Labels are HTML on top of the SVG so they keep their size on small screens. -->
		{@const d0 = pt(rDome + 3, 45, true)}
		{@const d1 = [d0[0] + 26, d0[1] - 22]}
		{@const b0 = pt(rBowl + 3, 135, false)}
		{@const b1 = [b0[0] - 26, b0[1] + 18]}
		{@const px = (v: number) => `${(v / HC.W) * 100}%`}
		{@const py = (v: number) => `${(v / hcHeight) * 100}%`}
		<p class="mb-1 text-xs text-gray-600 dark:text-gray-400">{ownName} · {SCENARIO_LABELS[scenario]}</p>
		<div
			class="relative w-full max-w-[560px] mx-auto"
			role="img"
			aria-label="Regionale Wertschöpfung in {ownName} ({SCENARIO_LABELS[scenario]}): {first} {fmt(before.total)} Mio. Euro, {last} {fmt(after.total)} Mio. Euro.{bySource
				? ' ' + TECHS.map((t) => `${TECH_LABELS[t]}: ${fmt(before[t])} (${first}) und ${fmt(after[t])} (${last})`).join('; ') + '.'
				: ''}"
			on:mouseleave={() => (hcHover = null)}
		>
			<svg class="w-full block overflow-visible" viewBox="0 0 {HC.W} {hcHeight}" aria-hidden="true">
				<defs>
					<pattern id="va-stripes" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
						<rect width="7" height="7" fill="#F0E1C2" />
						<rect width="3.5" height="7" fill="#E0A906" />
					</pattern>
				</defs>

				{#if !bySource}
					<!-- totals only: dome pale with outline, bowl solid -->
					<path
						d={wedge(rDome, 180, 0, true)}
						class={COLOR.total}
						fill-opacity="0.25"
						stroke-width="3"
						on:mousemove={(e) => hcMove(e, last, after, 'total')}
						role="presentation"
					/>
					<path
						d={wedge(rBowl, 180, 0, false)}
						class={COLOR.total}
						stroke-width="0"
						on:mousemove={(e) => hcMove(e, first, before, 'total')}
						role="presentation"
					/>
				{:else}
					<!-- dome: pale wedges with coloured outline; bowl: solid wedges; same order left → right -->
					{#each domeWedges as w (w.tech)}
						{#if w.a0 - w.a1 > 0.01}
							<path
								d={wedge(rDome, w.a0, w.a1, true)}
								class={COLOR[w.tech]}
								fill={w.tech === 'pv_groundmounted' ? 'url(#va-stripes)' : undefined}
								fill-opacity={w.tech === 'pv_groundmounted' ? 0.5 : 0.25}
								stroke-width="2.5"
								stroke-linejoin="round"
								on:mousemove={(e) => hcMove(e, last, after, w.tech)}
								role="presentation"
							/>
						{/if}
					{/each}
					{#each bowlWedges as w (w.tech)}
						{#if w.a0 - w.a1 > 0.01}
							<path
								d={wedge(rBowl, w.a0, w.a1, false)}
								class="{COLOR[w.tech]} stroke-white dark:stroke-gray-900"
								fill={w.tech === 'pv_groundmounted' ? 'url(#va-stripes)' : undefined}
								stroke-width="1.5"
								on:mousemove={(e) => hcMove(e, first, before, w.tech)}
								role="presentation"
							/>
						{/if}
					{/each}
				{/if}

				<!-- shared baseline -->
				<line
					x1={cx - Math.max(rDome, rBowl) - 10}
					x2={cx + Math.max(rDome, rBowl) + 10}
					y1={cy}
					y2={cy}
					class="stroke-gray-400 dark:stroke-gray-500"
					stroke-width="1"
				/>
				<!-- leader lines to the two labels -->
				<line x1={d0[0]} y1={d0[1]} x2={d1[0]} y2={d1[1]} class="stroke-gray-500 dark:stroke-gray-400" stroke-width="1.2" />
				<line x1={b0[0]} y1={b0[1]} x2={b1[0]} y2={b1[1]} class="stroke-gray-500 dark:stroke-gray-400" stroke-width="1.2" />
			</svg>

			<!-- last period: top right of the dome -->
			<div
				class="absolute pointer-events-none whitespace-nowrap leading-tight"
				style="left: {px(d1[0])}; top: {py(d1[1])}; transform: translate(4px, -100%);"
				aria-hidden="true"
			>
				<div class="text-xs text-gray-600 dark:text-gray-400">{last}</div>
				<div class="text-lg sm:text-xl font-bold tabular-nums text-green-800 dark:text-green-400">
					{fmt(after.total)}<span class="ml-0.5 text-xs">Mio. €</span>
				</div>
				<div class="text-xs text-gray-600 dark:text-gray-400">Wertschöpfung</div>
			</div>
			<!-- first period: bottom left of the bowl -->
			<div
				class="absolute pointer-events-none whitespace-nowrap leading-tight text-right"
				style="left: {px(b1[0])}; top: {py(b1[1])}; transform: translate(calc(-100% - 4px), -20%);"
				aria-hidden="true"
			>
				<div class="text-xs text-gray-600 dark:text-gray-400">{first}</div>
				<div class="text-lg sm:text-xl font-bold tabular-nums text-green-800 dark:text-green-400">
					{fmt(before.total)}<span class="ml-0.5 text-xs">Mio. €</span>
				</div>
				<div class="text-xs text-gray-600 dark:text-gray-400">Wertschöpfung</div>
			</div>

			<!-- source names around the dome, at the middle of their wedge -->
			{#if bySource}
				{#each domeWedges as w (w.tech)}
					{#if w.a0 - w.a1 > 0.01}
						{@const mid = (w.a0 + w.a1) / 2}
						{@const p = pt(rDome + 8, mid, true)}
						{@const c = Math.cos((mid * Math.PI) / 180)}
						<div
							class="absolute pointer-events-none whitespace-nowrap text-xs sm:text-sm font-bold {GROUPS.find((g) => g.key === w.tech)?.text}"
							style="left: {px(p[0])}; top: {py(p[1])}; transform: translate({c > 0.35 ? '0' : c < -0.35 ? '-100%' : '-50%'}, {c > 0.35 || c < -0.35 ? '-50%' : '-100%'});"
							aria-hidden="true"
						>
							{GROUPS.find((g) => g.key === w.tech)?.label}
						</div>
					{/if}
				{/each}
			{/if}
		</div>
		{#if bySource}
			<p class="mt-2 text-xs text-gray-600 dark:text-gray-400 text-center">
				Oben {last}, unten {first}. Jeder Energieträger liegt in beiden Jahren an derselben Stelle.
			</p>
		{/if}
		{#if hcHover}
			<Tooltip visible={true} x={hx} y={hy} title={hcHover.title} items={hcHover.items} />
		{/if}
	{:else}

	<!-- totals: the district itself or the region, its parents and the country -->
	<div class="grid gap-3 mb-5" style="grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));">
		{#each data.district ? [{ id: data.district.id, name: data.district.name, values: data.district.values, count: 1 }, ...data.references] : data.references as r (r.id)}
			{@const v = r.values[k] ?? zero}
			<div class="rounded-lg bg-gray-50 dark:bg-gray-800 p-3">
				<div class="text-xs text-gray-600 dark:text-gray-400 truncate" title={r.name}>
					{r.name}{#if r.count > 1}<span> · {r.count} Kreise</span>{/if}
				</div>
				<div class="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
					{fmt(v.total)}<span class="ml-1 text-sm font-normal text-gray-600 dark:text-gray-400">Mio. €</span>
				</div>
				{#if country && r.id !== country.id && country.values[k]?.total}
					<div class="text-xs text-gray-600 dark:text-gray-400">
						{formatNumber((v.total / country.values[k].total) * 100, 1)} % von {country.name}
					</div>
				{/if}
			</div>
		{/each}
	</div>

	<div bind:clientWidth={width} class="text-xs" on:mouseleave={() => (hovered = null)} role="presentation">
		<ol class="space-y-1.5" aria-label="Rangliste {byState ? 'Bundesländer' : 'Kreise'}">
			{#each shown as row (row.id)}
				{@const strong = row.id === data.district?.id}
				<li
					class="{compact ? 'block' : 'flex items-center gap-2'} cursor-default transition-opacity"
					style="opacity: {hovered === null || hovered === row ? 1 : 0.5};"
					on:mouseenter={(e) => move(e, row)}
					on:mousemove={(e) => move(e, row)}
					aria-label="{row.label}: {fmt(row.v.total)} Mio. Euro ({TECHS.map(
						(t) => `${TECH_LABELS[t]} ${fmt(row.v[t])}`
					).join(', ')})"
				>
					<span
						class="{compact ? 'block mb-0.5' : 'w-64 shrink-0 text-right'} min-w-0 truncate leading-tight {strong
							? 'font-bold text-gray-900 dark:text-white'
							: 'text-gray-700 dark:text-gray-300'}"
						title={row.label}
					>
						<span class="mr-1 tabular-nums font-normal text-gray-500 dark:text-gray-400"
							>{rows.indexOf(row) + 1}.</span
						>{row.label}{#if row.note}<span class="ml-1 font-normal text-gray-500 dark:text-gray-400"
								>· {row.note}</span
							>{/if}
					</span>
					<span class="flex flex-1 min-w-0 items-center gap-2">
						<span class="relative h-4 flex-1 min-w-0" aria-hidden="true">
							<span
								class="absolute inset-y-0 left-0 flex {strong
									? 'ring-2 ring-offset-1 ring-gray-900 dark:ring-white dark:ring-offset-gray-900'
									: ''}"
								style="width: {(row.v.total / max) * 100}%;"
							>
								{#each TECHS as t}
									{#if row.v[t] > 0}
										<span class="h-full" style="width: {(row.v[t] / (row.v.total || 1)) * 100}%; {STYLE[t]}"
										></span>
									{/if}
								{/each}
							</span>
						</span>
						<span
							class="w-14 shrink-0 tabular-nums {strong
								? 'font-bold text-gray-900 dark:text-white'
								: 'text-gray-700 dark:text-gray-300'}">{fmt(row.v.total)}</span
						>
					</span>
				</li>
			{/each}
		</ol>
		{#if rows.length > TOP_N}
			<button
				type="button"
				class="mt-3 text-sm text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white underline underline-offset-2"
				aria-expanded={expanded}
				on:click={() => (expanded = !expanded)}
			>
				{expanded ? `Nur die Top ${TOP_N} anzeigen` : `Alle ${rows.length} ${byState ? 'Bundesländer' : 'Kreise'} anzeigen`}
			</button>
		{/if}
		<ul class="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-gray-700 dark:text-gray-300" aria-label="Legende">
			{#each TECHS as t}
				<li class="flex items-center gap-1.5">
					<span class="inline-block w-3 h-3 rounded-sm" style={STYLE[t]} aria-hidden="true"></span>{TECH_LABELS[t]}
				</li>
			{/each}
			<li class="text-gray-500 dark:text-gray-400">Werte in Mio. Euro</li>
		</ul>
	</div>
	{/if}

	{#if hovered}
		<Tooltip visible={true} {x} {y} title={hovered.label} items={tooltipItems} />
	{/if}
{/if}

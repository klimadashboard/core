<script lang="ts">
	import Switch from '$lib/components/Switch.svelte';
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import { Toggle } from '$lib/components/ui';
	import { formatNumber } from '$lib/utils/formatters';
	import {
		fetchGoalGapsData,
		buildChartData,
		type GoalGapsData,
		type StateEntry,
		type TechnologyResult
	} from './config';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	const BAR_H = 28;
	const PAD_Y = 10;
	/** Platz über dem Balken für die Beschriftung der Ziellinie */
	const LABEL_H = 18;
	const ROW_H = BAR_H + PAD_Y * 2;
	/** Höhe der Achse unter jedem Balken */
	const AXIS_H = 24;

	// unique per instance, so clip paths and patterns don't collide when the chart is on a page twice
	const uid = Math.random().toString(36).slice(2, 8);

	const fmt = (v: number) => formatNumber(v, 1);
	const pct = (v: number) => formatNumber(v * 100, 0);

	let data: GoalGapsData | null = null;
	let loading = true;
	let error: string | null = null;
	let scenario = 'eag';
	/** Absolute Werte (TWh) statt Anteil am nationalen Ziel (%) */
	let absolute = false;
	$: view = absolute ? 'abs' : 'pct';

	async function loadData() {
		loading = true;
		error = null;
		try {
			data = await fetchGoalGapsData(fetch);
			if (data.scenarios.length && !data.scenarios.some((s) => s.value === scenario)) {
				scenario = data.scenarios[0].value;
			}
			onChartData?.(buildChartData(data));
		} catch (e) {
			console.error('[renewableGoalGapsShare] Error:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}
	$: region, loadData();

	$: scenarioLabel = data?.scenarios.find((s) => s.value === scenario)?.label ?? '';
	$: techs = data?.byScenario[scenario] ?? [];

	let containerWidth = 0;
	let barWidth = 0;
	$: isMobile = containerWidth < 640;

	// Gemeinsame Skalen für alle Zeilen
	$: maxShare = Math.max(1.2, ...techs.map((t) => (t.target ? (t.sum / t.target) * 1.04 : 0)));
	$: maxAbs = Math.max(1, ...techs.map((t) => Math.max(t.target ?? 0, t.sum) * 1.04));

	/** x-Position eines TWh-Werts in einer Zeile mit dem gegebenen nationalen Ziel */
	$: scale = (twh: number, target: number) =>
		(view === 'pct' ? twh / target / maxShare : twh / maxAbs) * barWidth;

	$: absStep = maxAbs > 60 ? 20 : maxAbs > 25 ? 10 : 5;
	$: ticks =
		view === 'pct'
			? [0, 0.25, 0.5, 0.75, 1].filter((t) => t <= maxShare)
			: Array.from({ length: Math.floor(maxAbs / absStep) + 1 }, (_, i) => i * absStep);

	/** Wie das Bundesland-Kürzel ins Segment passt (geschätzte Breite fetter Großbuchstaben) */
	function labelLayout(label: string, x: number, w: number) {
		if (w >= label.length * 8.5 + 14) return { x: x + 8, size: 12, anchor: 'start', rotate: false };
		if (w >= label.length * 6.8 + 6) return { x: x + w / 2, size: 10, anchor: 'middle', rotate: false };
		if (w >= 13 && label.length * 6.2 <= BAR_H - 4)
			return { x: x + w / 2, size: 9, anchor: 'middle', rotate: true };
		return null;
	}

	// Tooltip: alle Bundesländer der Technologie, das überfahrene fett
	type Tip = { tech: TechnologyResult; state: StateEntry; clientX: number; clientY: number };
	let tip: Tip | null = null;

	function showTip(e: MouseEvent | FocusEvent, tech: TechnologyResult, state: StateEntry) {
		const box = (e.currentTarget as Element).getBoundingClientRect();
		tip = {
			tech,
			state,
			clientX: 'clientX' in e ? e.clientX : box.left + box.width / 2,
			clientY: 'clientY' in e ? e.clientY : box.top
		};
	}

	function tooltipItems({ tech, state }: Tip, scenarioLabel: string) {
		const noGoalNote = tech.key === 'wasserkraft' ? 'Ø 2018–2020' : 'aktuell';
		return [
			...tech.states.map((s) => ({
				label: s.hasGoal ? s.name : `${s.name} (kein Ziel, ${noGoalNote})`,
				value: `${fmt(s.value)} TWh`,
				color: s.hasGoal ? tech.color : '#D1D5DB',
				highlight: s === state
			})),
			{ label: 'Summe Länder', value: `${fmt(tech.sum)} TWh` },
			...(tech.target
				? [{ label: `Nationales ${scenarioLabel}-Ziel`, value: `${formatNumber(tech.target, 0)} TWh` }]
				: [])
		];
	}
	$: tipItems = tip ? tooltipItems(tip, scenarioLabel) : [];

	const icons: Record<string, string> = {
		windkraft:
			'<path d="M12 12c0 3 2.2 3.4 5 3.4s5-.4 5-3.4h-10Z"/><path d="M11.5 12c2.6-1.5 1.9-3.7.5-6s-2.9-4-5.5-2.5l5 8.5Z"/><path d="M12.7 12.3c-2.6-1.5-4.3.1-5.7 2.5s-1.9 4.6.7 6.1l5-8.6Z"/>',
		pv: '<circle cx="12" cy="12" r="4"/><path d="M3 12h1m8-9v1m8 8h1m-9 8v1M5.6 5.6l.7.7m12.1-.7-.7.7m0 11.4.7.7M6.3 17.7l-.7.7"/>',
		wasserkraft:
			'<path d="M3 7c3-2 6-2 9 0s6 2 9 0"/><path d="M3 12c3-2 6-2 9 0s6 2 9 0"/><path d="M3 17c3-2 6-2 9 0s6 2 9 0"/>'
	};

	$: gridCols = isMobile ? 'grid-cols-[1fr_auto]' : 'grid-cols-[150px_1fr_180px]';
</script>

<div bind:clientWidth={containerWidth} class="text-gray-900 dark:text-gray-100">
	{#if loading}
		<div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if error}
		<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
	{:else if !techs.length}
		<div class="h-[300px] flex items-center justify-center text-gray-500 dark:text-gray-400">
			Keine Daten verfügbar
		</div>
	{:else}
		<div class="flex flex-wrap items-center justify-between gap-2 mb-2">
			{#if data && data.scenarios.length > 1}
				<Switch
					label="Nationales Ausbauziel"
					views={data.scenarios.map((o) => ({ key: o.value, label: o.label }))}
					activeView={scenario}
					on:itemClick={(e) => (scenario = e.detail)}
				/>
			{/if}
			<Toggle label="Absolute Werte" bind:checked={absolute} />
		</div>

		<div class="divide-y divide-gray-200 dark:divide-gray-700">
			{#each techs as tech (tech.key)}
				{@const target = tech.target}
				<div class="py-4 grid gap-x-5 gap-y-2 items-center {gridCols}">
					<!-- Technologie -->
					<div class="flex items-center gap-2.5 min-w-0">
						<span
							class="flex-shrink-0 w-9 h-9 rounded-full grid place-items-center text-white"
							style="background: {tech.color}"
							aria-hidden="true"
						>
							<svg
								viewBox="0 0 24 24"
								class="w-5 h-5"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round">{@html icons[tech.key] ?? ''}</svg
							>
						</span>
						<div class="leading-tight">
							<div class="font-semibold">{tech.label}</div>
							{#if target}
								<div class="text-sm text-gray-600 dark:text-gray-400">
									Ziel {formatNumber(target, 0)} TWh
								</div>
							{/if}
						</div>
					</div>

					<!-- Balken -->
					<div class="{isMobile ? 'col-span-2 row-start-2' : ''} min-w-0" bind:clientWidth={barWidth}>
						{#if !target}
							<p class="text-sm text-gray-600 dark:text-gray-400">
								Kein nationales {scenarioLabel}-Ziel für {tech.label}.
							</p>
						{:else if barWidth > 0}
							{@const targetX = scale(target, target)}
							<svg
								width={barWidth}
								height={LABEL_H + ROW_H + AXIS_H}
								class="overflow-visible block"
								role="img"
								aria-label="{tech.label}: Die Ziele der Bundesländer decken {pct(
									tech.sum / target
								)} % des nationalen {scenarioLabel}-Ziels von {formatNumber(target, 0)} TWh ab."
							>
								<defs>
									<clipPath id="clip-{uid}-{tech.key}">
										<rect
											y={PAD_Y}
											width={Math.max(scale(tech.sum, target), targetX)}
											height={BAR_H}
											rx={BAR_H / 2}
										/>
									</clipPath>
									<pattern
										id="hatch-{uid}-{tech.key}"
										width="6"
										height="6"
										patternUnits="userSpaceOnUse"
										patternTransform="rotate(45)"
									>
										<rect width="6" height="6" fill={tech.color} class="opacity-25 dark:opacity-60" />
										<line y2="6" stroke={tech.color} stroke-width="2" class="dark:stroke-white/50" />
									</pattern>
								</defs>

								<!-- Beschriftung bleibt an der Linie: mittig, am Rand bündig -->
								<text
									x={targetX > barWidth - 62 ? targetX + 6 : targetX < 62 ? targetX - 6 : targetX}
									y="11"
									text-anchor={targetX > barWidth - 62 ? 'end' : targetX < 62 ? 'start' : 'middle'}
									font-size="12"
									class="font-semibold underline underline-offset-2 fill-gray-900 dark:fill-gray-100"
									>Nationales {scenarioLabel}-Ziel</text
								>

								<g transform="translate(0,{LABEL_H})">
									<!-- Spur bis zum Ziel -->
									<rect
										y={PAD_Y}
										width={targetX}
										height={BAR_H}
										rx={BAR_H / 2}
										class="fill-gray-200 dark:fill-gray-700"
									/>

									<g clip-path="url(#clip-{uid}-{tech.key})">
										{#each tech.states as state (state.name)}
											{@const sx = scale(state.offset, target)}
											{@const sw = scale(state.value, target)}
											{@const label = labelLayout(state.short, sx, sw)}
											<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
											<g
												tabindex="0"
												role="img"
												aria-label="{state.name}: {state.hasGoal
													? `Ziel ${fmt(state.goal)} TWh bis ${state.goalYear}`
													: `kein Ziel, aktuelle Produktion ${fmt(state.currentProduction)} TWh`}"
												class="outline-none cursor-default"
												on:mousemove={(e) => showTip(e, tech, state)}
												on:mouseleave={() => (tip = null)}
												on:focus={(e) => showTip(e, tech, state)}
												on:blur={() => (tip = null)}
											>
												<rect
													x={sx}
													y={PAD_Y}
													width={sw}
													height={BAR_H}
													fill={state.hasGoal ? tech.color : `url(#hatch-${uid}-${tech.key})`}
													stroke-width="1.5"
													class="stroke-white dark:stroke-gray-900 transition-opacity {tip?.tech.key ===
														tech.key && tip.state !== state
														? 'opacity-60'
														: ''}"
												/>
												{#if label}
													<text
														transform="translate({label.x},{PAD_Y + BAR_H / 2}){label.rotate
															? ' rotate(-90)'
															: ''}"
														text-anchor={label.anchor}
														dominant-baseline="central"
														font-size={label.size}
														stroke-width="4"
														stroke-linejoin="round"
														paint-order="stroke"
														class="font-semibold pointer-events-none {state.hasGoal
															? 'fill-white'
															: 'fill-gray-900 stroke-white dark:fill-gray-100 dark:stroke-gray-900'}"
														>{state.short}</text
													>
												{/if}
											</g>
										{/each}
									</g>

									<!-- Nationales Ziel -->
									<line
										x1={targetX}
										x2={targetX}
										y1={3 - LABEL_H + 12}
										y2={ROW_H - 2}
										stroke-width="2"
										stroke-dasharray="4 3"
										class="stroke-gray-900 dark:stroke-gray-100"
									/>
								</g>

								<!-- Achse -->
								<g transform="translate(0,{LABEL_H + ROW_H})" aria-hidden="true">
									<line x2={barWidth} y1="0.5" y2="0.5" class="stroke-gray-300 dark:stroke-gray-600" />
									{#each ticks as t}
										{@const tx = scale(t, 1)}
										{@const isTarget = view === 'pct' && t === 1}
										<line
											x1={tx}
											x2={tx}
											y2="5"
											stroke-width={isTarget ? 2 : 1}
											class={isTarget
												? 'stroke-gray-900 dark:stroke-gray-100'
												: 'stroke-gray-400 dark:stroke-gray-500'}
										/>
										<text
											x={tx}
											y="18"
											text-anchor={t === 0 ? 'start' : 'middle'}
											class="text-xs {isTarget
												? 'fill-gray-900 dark:fill-gray-100 font-semibold'
												: 'fill-gray-500 dark:fill-gray-400'}"
											>{view === 'pct' ? `${pct(t)} %` : `${formatNumber(t, 0)} TWh`}</text
										>
									{/each}
								</g>
							</svg>
						{/if}
					</div>

					<!-- Kennzahl -->
					{#if target}
						{@const share = tech.sum / target}
						{@const diff = tech.sum - target}
						<div class="text-right {isMobile ? 'row-start-1 col-start-2' : ''}">
							<div class="leading-none whitespace-nowrap">
								{#if view === 'pct'}
									{#if share < 1}<span class="text-sm text-gray-600 dark:text-gray-400">Nur zu</span>{/if}
									<span class="text-2xl font-semibold tabular-nums">{pct(share)}&thinsp;%</span>
									<span class="text-sm text-gray-600 dark:text-gray-400">erfüllt</span>
								{:else}
									<span class="text-2xl font-semibold tabular-nums">{fmt(tech.sum)}</span>
									<span class="text-sm text-gray-600 dark:text-gray-400"
										>von {formatNumber(target, 0)} TWh</span
									>
								{/if}
							</div>
							<div
								class="mt-1 inline-block whitespace-nowrap text-xs font-medium px-2 py-0.5 rounded-full {diff >=
								0
									? 'bg-green-200 text-green-900 dark:bg-green-900 dark:text-green-200'
									: 'bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-200'}"
							>
								{diff >= 0 ? `+${fmt(diff)} TWh über Ziel` : `${fmt(-diff)} TWh Lücke`}
							</div>
						</div>
					{/if}

					{#if tech.statesWithoutGoal.length}
						<p
							class="text-sm text-gray-600 dark:text-gray-400 {isMobile
								? 'col-span-2'
								: 'col-start-2 col-span-2'}"
						>
							Ohne Ausbauziel: {tech.statesWithoutGoal.join(', ')}
						</p>
					{/if}
				</div>
			{/each}
		</div>

		<Tooltip
			visible={!!tip}
			x={tip?.clientX ?? 0}
			y={tip?.clientY ?? 0}
			title={tip ? `${tip.tech.label} · ${tip.state.name}` : ''}
			items={tipItems}
		/>
	{/if}
</div>

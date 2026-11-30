<script lang="ts">
	import type { Region } from '$lib/utils/getRegion';
	import type { ChartData } from '$lib/components/charts/types';
	import Tooltip from '$lib/components/charts/primitives/Tooltip.svelte';
	import { RadioGroup } from '$lib/components/ui';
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

	let data: GoalGapsData | null = null;
	let loading = true;
	let error: string | null = null;
	let scenario = 'eag';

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
	$: techs = (data?.byScenario[scenario] ?? []) as TechnologyResult[];

	// Gemeinsame Skala für alle Zeilen: mindestens 120 %, sonst bis zur größten Übererfüllung
	$: maxShare = Math.max(
		1.2,
		...techs.filter((t) => t.target).map((t) => (t.sum / t.target!) * 1.04)
	);

	let containerWidth = 0;
	let barWidth = 0;
	$: isMobile = containerWidth < 640;

	const barH = 28;
	const padY = 10;
	// Ansicht: Anteil am nationalen Ziel (%) oder absolute Werte (TWh)
	let view: 'pct' | 'abs' = 'pct';
	const viewOptions = [
		{ value: 'pct', label: 'Prozent' },
		{ value: 'abs', label: 'TWh' }
	];

	// Gemeinsame TWh-Skala: bis zum größten Ziel bzw. zur größten Summe
	$: maxAbs = Math.max(1, ...techs.map((t) => Math.max(t.target ?? 0, t.sum) * 1.04));
	$: absStep = maxAbs > 60 ? 20 : maxAbs > 25 ? 10 : 5;

	/** x-Position eines Anteils am Ziel (share) für eine Zeile mit gegebenem Ziel */
	$: rowX = (share: number, target: number) =>
		view === 'pct' ? (share / maxShare) * barWidth : ((share * target) / maxAbs) * barWidth;

	// Achse
	$: ticks =
		view === 'pct'
			? [0, 0.25, 0.5, 0.75, 1].filter((t) => t <= maxShare)
			: Array.from({ length: Math.floor(maxAbs / absStep) + 1 }, (_, i) => i * absStep);
	$: axisX = (t: number) => (view === 'pct' ? (t / maxShare) * barWidth : (t / maxAbs) * barWidth);
	$: tickLabel = (t: number) => (view === 'pct' ? `${pct(t)} %` : `${formatNumber(t, 0)} TWh`);

	// Tooltip
	let tip: { tech: TechnologyResult; state: StateEntry; clientX: number; clientY: number } | null =
		null;
	function showTip(e: MouseEvent | FocusEvent, tech: TechnologyResult, state: StateEntry) {
		const target = e.currentTarget as SVGGraphicsElement;
		const box = target.getBoundingClientRect();
		const clientX = 'clientX' in e ? e.clientX : box.left + box.width / 2;
		const clientY = 'clientY' in e ? e.clientY : box.top;
		tip = { tech, state, clientX, clientY };
	}

	// Alle Bundesländer der Technologie, das überfahrene fett
	$: tipItems = tip
		? [
				...tip.tech.states.map((s) => ({
					label: s.hasGoal ? s.name : `${s.name} (kein Ziel, ${tip!.tech.key === 'wasserkraft' ? 'Ø 2018–2020' : 'aktuell'})`,
					value: `${fmt(s.value)} TWh`,
					color: s.hasGoal ? tip!.tech.color : '#D1D5DB',
					highlight: s === tip!.state
				})),
				{ label: 'Summe Länder', value: `${fmt(tip.tech.sum)} TWh` },
				...(tip.tech.target
					? [
							{
								label: `Nationales ${scenarioLabel}-Ziel`,
								value: `${formatNumber(tip.tech.target, 0)} TWh`
							}
						]
					: [])
			]
		: [];

	/** Wie das Bundesland-Kürzel in ein Segment passt (geschätzte Breite fetter Großbuchstaben) */
	function getLabelMode(label: string, segmentWidth: number): 'full' | 'small' | 'vertical' | null {
		if (segmentWidth >= label.length * 8.5 + 14) return 'full';
		if (segmentWidth >= label.length * 6.8 + 6) return 'small';
		if (segmentWidth >= 13 && label.length * 6.2 <= barH - 4) return 'vertical';
		return null;
	}

	const fmt = (v: number) => formatNumber(v, 1);
	const pct = (v: number) => formatNumber(v * 100, 0);

	const icons: Record<string, string> = {
		windkraft:
			'<path d="M12 12c0 3 2.2 3.4 5 3.4s5-.4 5-3.4h-10Z"/><path d="M11.5 12c2.6-1.5 1.9-3.7.5-6s-2.9-4-5.5-2.5l5 8.5Z"/><path d="M12.7 12.3c-2.6-1.5-4.3.1-5.7 2.5s-1.9 4.6.7 6.1l5-8.6Z"/>',
		pv: '<circle cx="12" cy="12" r="4"/><path d="M3 12h1m8-9v1m8 8h1m-9 8v1M5.6 5.6l.7.7m12.1-.7-.7.7m0 11.4.7.7M6.3 17.7l-.7.7"/>',
		wasserkraft:
			'<path d="M3 7c3-2 6-2 9 0s6 2 9 0"/><path d="M3 12c3-2 6-2 9 0s6 2 9 0"/><path d="M3 17c3-2 6-2 9 0s6 2 9 0"/>'
	};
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
		<div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 mb-5">
			<div class="flex flex-wrap items-end gap-x-6 gap-y-3">
				{#if data && data.scenarios.length > 1}
					<RadioGroup label="Nationales Ausbauziel" bind:value={scenario} options={data.scenarios} />
				{/if}
				<RadioGroup label="Ansicht" bind:value={view} options={viewOptions} />
			</div>
		</div>

		<div class="divide-y divide-gray-200 dark:divide-gray-700">
			{#each techs as tech, ti (tech.key)}
				{@const labelPad = 18}
				{@const share = tech.target ? tech.sum / tech.target : null}
				{@const diff = tech.target ? tech.sum - tech.target : null}
				{@const xt = ((f) => (s: number) => f(s, tech.target ?? 1))(rowX)}
				<div
					class="py-4 grid gap-x-5 gap-y-2 items-center {isMobile
						? 'grid-cols-[1fr_auto]'
						: 'grid-cols-[150px_1fr_180px]'}"
				>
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
							{#if tech.target}
								<div class="text-sm text-gray-600 dark:text-gray-400">
									Ziel {formatNumber(tech.target, 0)} TWh
								</div>
							{/if}
						</div>
					</div>

					<!-- Balken -->
					<div
						class="{isMobile ? 'col-span-2 row-start-2' : ''} min-w-0"
						bind:clientWidth={barWidth}
					>
						{#if tech.target && barWidth > 0}
							<svg
								width={barWidth}
								height={barH + padY * 2 + labelPad}
								class="overflow-visible block"
								role="img"
								aria-label="{tech.label}: Die Ziele der Bundesländer decken {pct(
									share ?? 0
								)} % des nationalen {scenarioLabel}-Ziels von {formatNumber(tech.target, 0)} TWh ab."
							>
								<defs>
									<clipPath id="clip-{tech.key}">
										<rect x="0" y={padY} width={Math.max(xt(tech.sum / tech.target), xt(1))} height={barH} rx={barH / 2} />
									</clipPath>
									<pattern
										id="hatch-{tech.key}"
										width="6"
										height="6"
										patternUnits="userSpaceOnUse"
										patternTransform="rotate(45)"
									>
										<rect width="6" height="6" fill={tech.color} opacity="0.25" />
										<line x1="0" y1="0" x2="0" y2="6" stroke={tech.color} stroke-width="2" />
									</pattern>
								</defs>

								{#if labelPad}
									<text
										x={Math.max(62, Math.min(xt(1), barWidth - 62))}
										y="11"
										text-anchor="middle"
										font-size="12"
										class="font-semibold fill-gray-900 dark:fill-gray-100"
										>Nationales {scenarioLabel}-Ziel</text
									>
								{/if}
								<g transform="translate(0,{labelPad})">
								<!-- Spur bis 100 % -->
								<rect
									x="0"
									y={padY}
									width={xt(1)}
									height={barH}
									rx={barH / 2}
									class="fill-gray-200 dark:fill-gray-700"
								/>

								<g clip-path="url(#clip-{tech.key})">
									{#each tech.states as state, i (state.name)}
										{@const start = tech.states.slice(0, i).reduce((a, s) => a + s.value, 0)}
										{@const sx = xt(start / tech.target)}
										{@const sw = xt(state.value / tech.target)}
										{@const labelMode = getLabelMode(state.short, sw)}
										{@const labelClass = `font-semibold pointer-events-none ${state.hasGoal ? 'fill-white' : 'fill-gray-900 stroke-white dark:fill-gray-100 dark:stroke-gray-900'}`}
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
												y={padY}
												width={Math.max(sw, 0)}
												height={barH}
												fill={state.hasGoal ? tech.color : `url(#hatch-${tech.key})`}
												class="stroke-white dark:stroke-gray-900 transition-opacity {tip?.tech.key === tech.key &&
												tip.state !== state
													? 'opacity-60'
													: ''}"
												stroke-width="1.5"
											/>
											{#if labelMode === 'full'}
												<text
													x={sx + 8}
													y={padY + barH / 2}
													dominant-baseline="central"
													font-size="12"
													stroke-width="4"
													stroke-linejoin="round"
													paint-order="stroke"
													class={labelClass}>{state.short}</text
												>
											{:else if labelMode === 'small'}
												<text
													x={sx + sw / 2}
													y={padY + barH / 2}
													text-anchor="middle"
													dominant-baseline="central"
													font-size="10"
													stroke-width="4"
													stroke-linejoin="round"
													paint-order="stroke"
													class={labelClass}>{state.short}</text
												>
											{:else if labelMode === 'vertical'}
												<text
													transform="translate({sx + sw / 2},{padY + barH / 2}) rotate(-90)"
													text-anchor="middle"
													dominant-baseline="central"
													font-size="9"
													stroke-width="4"
													stroke-linejoin="round"
													paint-order="stroke"
													class={labelClass}>{state.short}</text
												>
											{/if}
										</g>
									{/each}
								</g>

								<!-- Nationales Ziel -->
								<line
									x1={xt(1)}
									x2={xt(1)}
									y1="2"
									y2={barH + padY * 2 - 2}
									class="stroke-gray-900 dark:stroke-gray-100"
									stroke-width="2"
									stroke-dasharray="4 3"
								/>
								</g>
							</svg>
						{:else if !tech.target}
							<p class="text-sm text-gray-600 dark:text-gray-400">
								Kein nationales {scenarioLabel}-Ziel für {tech.label}.
							</p>
						{/if}
					</div>

					<!-- Kennzahl -->
					{#if share !== null && diff !== null}
						<div class="text-right {isMobile ? 'row-start-1 col-start-2' : ''}">
							<div class="leading-none whitespace-nowrap">
								{#if view === 'pct'}
									{#if share < 1}<span class="text-sm text-gray-600 dark:text-gray-400">Nur zu</span>{/if}
									<span class="text-2xl font-semibold tabular-nums">{pct(share)}&thinsp;%</span>
									<span class="text-sm text-gray-600 dark:text-gray-400">erfüllt</span>
								{:else}
									<span class="text-2xl font-semibold tabular-nums">{fmt(tech.sum)}</span>
									<span class="text-sm text-gray-600 dark:text-gray-400"
										>von {formatNumber(tech.target ?? 0, 0)} TWh</span
									>
								{/if}
							</div>
							<div
								class="mt-1 inline-block whitespace-nowrap text-xs font-medium px-2 py-0.5 rounded-full {diff >= 0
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

		<!-- Achse -->
		{#if barWidth > 0}
			<div class="grid gap-x-5 {isMobile ? '' : 'grid-cols-[150px_1fr_180px]'}">
				<svg
					width={barWidth}
					height="26"
					class="overflow-visible {isMobile ? '' : 'col-start-2'}"
					aria-hidden="true"
				>
					<line
						x1="0"
						x2={barWidth}
						y1="0.5"
						y2="0.5"
						class="stroke-gray-300 dark:stroke-gray-600"
					/>
					{#each ticks as t}
						{@const isTarget = view === 'pct' && t === 1}
						<line
							x1={axisX(t)}
							x2={axisX(t)}
							y1="0"
							y2="6"
							stroke-width={isTarget ? 2 : 1}
							class={isTarget
								? 'stroke-gray-900 dark:stroke-gray-100'
								: 'stroke-gray-400 dark:stroke-gray-500'}
						/>
						<text
							x={axisX(t)}
							y="20"
							text-anchor={t === 0 ? 'start' : 'middle'}
							class="text-xs {isTarget
								? 'fill-gray-900 dark:fill-gray-100 font-semibold'
								: 'fill-gray-500 dark:fill-gray-400'}">{tickLabel(t)}</text
						>
					{/each}
				</svg>
			</div>
		{/if}

		<Tooltip
			visible={!!tip}
			x={tip?.clientX ?? 0}
			y={tip?.clientY ?? 0}
			title={tip ? `${tip.tech.label} · ${tip.state.name}` : ''}
			items={tipItems}
		/>
	{/if}
</div>

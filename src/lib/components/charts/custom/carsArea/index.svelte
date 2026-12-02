<!-- $lib/components/charts/custom/carsArea/index.svelte -->
<!--
	Parking area vs. living space: 8 parking stalls (left) next to an average German
	apartment (right), both drawn in the same isometric projection and metric scale.
	Below: the region's total parking area expressed as average apartments.
-->
<script lang="ts">
	import { formatNumber } from '$lib/utils/formatters';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import { theme } from '$lib/stores/theme';
	import { page } from '$app/state';
	import { t } from '$lib/utils/t';
	import {
		fetchData,
		buildChartData,
		getColor,
		SQM_PER_CAR,
		SQM_PER_APARTMENT,
		STALL_W,
		STALL_D,
		STALLS_PER_APARTMENT,
		roundApartments,
		type CarDensityData
	} from './config';
	import { getLatestData } from '$lib/components/charts/custom/carsDensity/config';

	// Props from Card slot
	export let region: Region | null = null;
	export let regionLoading: boolean = false;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	// State
	let loading = true;
	let error: string | null = null;
	let data: CarDensityData | null = null;

	// Theme-aware colors
	$: isDark = $theme === 'dark';
	$: carsColor = getColor('cars', isDark);

	// Load data when region changes
	$: if (!regionLoading) {
		loadData();
	}

	async function loadData() {
		loading = true;
		error = null;

		try {
			data = await fetchData(fetch, region);

			if (onChartData && data) {
				const privacyNote = t(page.data.translations, 'ui.card.privacyNote');
				onChartData(buildChartData(data, region, privacyNote));
			}
		} catch (e) {
			console.error('[CarsArea] Error loading data:', e);
			error = e instanceof Error ? e.message : t(page.data.translations, 'status.error');
			data = null;
			onChartData?.(null);
		} finally {
			loading = false;
		}
	}

	// Derived data
	$: latestData = data ? getLatestData(data.region, data.periods) : null;
	$: totalCars = latestData?.cars ?? 0;
	$: parkingAreaSqm = totalCars * SQM_PER_CAR;
	$: apartments = parkingAreaSqm / SQM_PER_APARTMENT;

	// ===========================================================================
	// Isometric projection (geometry in metres; x → right-down, y → left-down)
	// ===========================================================================

	const COS = Math.cos(Math.PI / 6);
	const SIN = 0.5;

	type Pt = [number, number];
	type Box = { x: number; y: number; w: number; d: number; h: number; kind: 'wall' | 'furniture' };

	/** Project a world point (metres) to screen px, relative to the block origin */
	const P = (x: number, y: number, z: number, s: number): Pt => [
		(x - y) * COS * s,
		(x + y) * SIN * s - z * s
	];
	const poly = (pts: Pt[]) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

	/** The three visible faces of an axis-aligned box */
	function faces(b: Box, s: number) {
		const { x, y, w, d, h } = b;
		return {
			top: poly([P(x, y, h, s), P(x + w, y, h, s), P(x + w, y + d, h, s), P(x, y + d, h, s)]),
			front: poly([
				P(x, y + d, 0, s),
				P(x + w, y + d, 0, s),
				P(x + w, y + d, h, s),
				P(x, y + d, h, s)
			]),
			side: poly([
				P(x + w, y, 0, s),
				P(x + w, y + d, 0, s),
				P(x + w, y + d, h, s),
				P(x + w, y, h, s)
			])
		};
	}

	/**
	 * Painter's order for non-intersecting axis-aligned boxes: A is drawn before B
	 * when A lies completely behind B in x or y (and not the other way round).
	 */
	function depthSort(boxes: Box[]): Box[] {
		const n = boxes.length;
		const behind = (a: Box, b: Box) => a.x + a.w <= b.x + 1e-6 || a.y + a.d <= b.y + 1e-6;
		const deps: number[][] = boxes.map(() => []);
		for (let i = 0; i < n; i++)
			for (let j = 0; j < n; j++)
				if (i !== j && behind(boxes[j], boxes[i]) && !behind(boxes[i], boxes[j])) deps[i].push(j);
		const out: Box[] = [];
		const done = new Set<number>();
		while (out.length < n) {
			let progressed = false;
			for (let i = 0; i < n; i++) {
				if (!done.has(i) && deps[i].every((j) => done.has(j))) {
					done.add(i);
					out.push(boxes[i]);
					progressed = true;
				}
			}
			if (!progressed) {
				for (let i = 0; i < n; i++) {
					if (!done.has(i)) {
						done.add(i);
						out.push(boxes[i]);
					}
				}
			}
		}
		return out;
	}

	// ---------------------------------------------------------------------------
	// Parking block: 4 stalls wide x 2 rows deep = 9.2 m x 10 m = 92 m²
	// ---------------------------------------------------------------------------
	const COLS = 4;
	const ROWS = STALLS_PER_APARTMENT / COLS;
	const PARK_W = COLS * STALL_W;
	const PARK_D = ROWS * STALL_D;

	// ---------------------------------------------------------------------------
	// Low-poly compact hatchback with VW Golf 8 dimensions
	// (4.284 m long, 1.789 m wide, 1.456 m high). Side profiles are drawn in the
	// (length, height) plane with the nose at 0 and extruded across the width.
	// ---------------------------------------------------------------------------
	const CAR_L = 4.284;
	const CAR_W = 1.789;
	const CAR_H = 1.456;
	const CABIN_INSET = 0.12;
	type Profile = [number, number][];
	// lower body: bumper, bonnet, belt line, tailgate
	const BODY: Profile = [
		[0, 0.3],
		[0, 0.68],
		[0.22, 0.8],
		[1.2, 0.93],
		[4.15, 0.97],
		[CAR_L, 0.86],
		[CAR_L, 0.3]
	];
	// greenhouse: windscreen, roof, rear window
	const CABIN: Profile = [
		[1.2, 0.93],
		[2.05, CAR_H - 0.04],
		[3.55, CAR_H],
		[4.0, 1.3],
		[4.15, 0.97]
	];
	const GLASS_EDGES = new Set([0, 2]); // windscreen + rear window quads of CABIN
	const SIDE_WINDOW: Profile = [
		[1.42, 0.99],
		[2.1, 1.38],
		[3.45, 1.4],
		[3.85, 1.25],
		[3.9, 0.99]
	];
	const WHEELS = [0.86, 0.86 + 2.62]; // wheelbase 2.62 m
	const WHEEL_R = 0.33;
	const RED_CAR = { r: 1, c: 0 }; // highlighted stall, front-left

	type Shade = 'top' | 'front' | 'side' | 'glass' | 'wheel' | 'shadow';
	type Face = { pts: string; shade: Shade };

	/** All visible faces of one car, back to front, in block-local screen px */
	function carFaces(x0: number, y0: number, flip: boolean, s: number): Face[] {
		const Y = (l: number) => y0 + (flip ? CAR_L - l : l);
		const out: Face[] = [];

		// soft ground shadow
		out.push({
			shade: 'shadow',
			pts: poly([
				P(x0 - 0.05, Y(-0.05), 0, s),
				P(x0 + CAR_W + 0.1, Y(-0.05), 0, s),
				P(x0 + CAR_W + 0.1, Y(CAR_L + 0.05), 0, s),
				P(x0 - 0.05, Y(CAR_L + 0.05), 0, s)
			])
		});

		const extrude = (prof: Profile, xa: number, xb: number, glass?: Set<number>) => {
			const cy = prof.reduce((a, p) => a + Y(p[0]), 0) / prof.length;
			const cz = prof.reduce((a, p) => a + p[1], 0) / prof.length;
			prof.forEach((pa, i) => {
				const pb = prof[(i + 1) % prof.length];
				const ya = Y(pa[0]);
				const yb = Y(pb[0]);
				// outward normal in the (y, z) plane
				let ny = -(pb[1] - pa[1]);
				let nz = yb - ya;
				const my = (ya + yb) / 2 - cy;
				const mz = (pa[1] + pb[1]) / 2 - cz;
				if (ny * my + nz * mz < 0) {
					ny = -ny;
					nz = -nz;
				}
				if (ny + nz <= 1e-6) return; // faces away from the viewer
				out.push({
					shade: glass?.has(i) ? 'glass' : nz > Math.abs(ny) ? 'top' : 'front',
					pts: poly([
						P(xa, ya, pa[1], s),
						P(xb, ya, pa[1], s),
						P(xb, yb, pb[1], s),
						P(xa, yb, pb[1], s)
					])
				});
			});
			// right-hand side face (the visible flank)
			out.push({ shade: 'side', pts: poly(prof.map((p) => P(xb, Y(p[0]), p[1], s))) });
		};

		extrude(BODY, x0, x0 + CAR_W);
		extrude(CABIN, x0 + CABIN_INSET, x0 + CAR_W - CABIN_INSET, GLASS_EDGES);
		out.push({
			shade: 'glass',
			pts: poly(SIDE_WINDOW.map((p) => P(x0 + CAR_W - CABIN_INSET + 0.001, Y(p[0]), p[1], s)))
		});
		// wheels on the visible flank (octagons)
		for (const wc of WHEELS) {
			const pts = Array.from({ length: 8 }, (_, k) => {
				const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
				return P(x0 + CAR_W + 0.01, Y(wc + Math.cos(a) * WHEEL_R), WHEEL_R + Math.sin(a) * WHEEL_R, s);
			});
			out.push({ shade: 'wheel', pts: poly(pts) });
		}
		return out;
	}

	// Cars, back to front
	const cars = Array.from({ length: ROWS * COLS }, (_, i) => {
		const r = Math.floor(i / COLS);
		const c = i % COLS;
		return {
			r,
			c,
			x: c * STALL_W + (STALL_W - CAR_W) / 2,
			y: r * STALL_D + (STALL_D - CAR_L) / 2,
			red: r === RED_CAR.r && c === RED_CAR.c
		};
	}).sort((a, b) => a.x + a.y - (b.x + b.y));
	const CAR_BODY_H = CAR_H; // tallest thing on the lot, for layout

	// ---------------------------------------------------------------------------
	// Apartment: 9.6 m x 9.6 m = 92.2 m², after a typical 4-room plan (no stairwell):
	// living + kitchen at the back, bath / hallway / WC in the middle,
	// child + parents in front
	// ---------------------------------------------------------------------------
	const A = Math.sqrt(SQM_PER_APARTMENT);
	const T = 0.2; // wall thickness
	const Y1 = 4.2; // back rooms | middle band
	const Y2 = 6.2; // middle band | front rooms
	const BATH_X = 2.8; // bath | hallway
	const WC_X = 8.4; // hallway | WC
	const KIDS_X = 3.6; // kids | parents
	const LIVING_X = 5.4; // living | kitchen
	const APT_H = 2.5; // back walls; front + interior walls are cut low
	const LOW = 0.6;
	const MID = 1.0;

	const rooms = [
		{ key: 'living', label: 'Wohnen', x: 0, y: 0, w: LIVING_X, d: Y1 },
		{ key: 'kitchen', label: 'Kochen/Essen', x: LIVING_X, y: 0, w: A - LIVING_X, d: Y1 },
		{ key: 'bath', label: 'Bad', x: 0, y: Y1, w: BATH_X, d: Y2 - Y1 },
		{ key: 'hall', label: 'Flur', x: BATH_X, y: Y1, w: WC_X - BATH_X, d: Y2 - Y1 },
		{ key: 'wc', label: 'WC', x: WC_X, y: Y1, w: A - WC_X, d: Y2 - Y1 },
		{ key: 'kids', label: 'Kind', x: 0, y: Y2, w: KIDS_X, d: A - Y2 },
		{ key: 'parents', label: 'Eltern', x: KIDS_X, y: Y2, w: A - KIDS_X, d: A - Y2 }
	];

	const wallX = (x: number, y0: number, y1: number, h: number): Box => ({
		x: x - T / 2,
		y: y0,
		w: T,
		d: y1 - y0,
		h,
		kind: 'wall'
	});
	const wallY = (y: number, x0: number, x1: number, h: number): Box => ({
		x: x0,
		y: y - T / 2,
		w: x1 - x0,
		d: T,
		h,
		kind: 'wall'
	});
	const item = (x: number, y: number, w: number, d: number, h: number): Box => ({
		x,
		y,
		w,
		d,
		h,
		kind: 'furniture'
	});

	const backWalls: Box[] = [
		{ x: 0, y: 0, w: A, d: T, h: APT_H, kind: 'wall' },
		{ x: 0, y: T, w: T, d: A - T, h: APT_H, kind: 'wall' }
	];
	const frontWalls: Box[] = [
		{ x: A - T, y: T, w: T, d: A - 2 * T, h: LOW, kind: 'wall' },
		{ x: T, y: A - T, w: A - T, d: T, h: LOW, kind: 'wall' }
	];
	const innerBoxes: Box[] = depthSort([
		// back rooms | middle band (doors living→hall, kitchen→hall)
		wallY(Y1, T, 3.6, MID),
		wallY(Y1, 4.5, 6.0, MID),
		wallY(Y1, 6.9, A - T, MID),
		// middle band | front rooms (doors hall→kids, hall→parents)
		wallY(Y2, T, 2.9, MID),
		wallY(Y2, 3.55, 4.6, MID),
		wallY(Y2, 5.5, A - T, MID),
		// living | kitchen, wide opening
		wallX(LIVING_X, T, 1.2, MID),
		wallX(LIVING_X, 3.2, Y1 - T / 2, MID),
		// bath | hall and hall | WC, each with a door
		wallX(BATH_X, Y1 + T / 2, 4.5, MID),
		wallX(BATH_X, 5.3, Y2 - T / 2, MID),
		wallX(WC_X, Y1 + T / 2, 4.7, MID),
		wallX(WC_X, 5.5, Y2 - T / 2, MID),
		// kids | parents
		wallX(KIDS_X, Y2 + T / 2, A - T, MID),
		// living: sofa (seat + back) and coffee table
		item(1.2, 0.45, 2.2, 0.85, 0.42),
		item(1.2, T, 2.2, 0.25, 0.8),
		item(1.75, 2.0, 1.1, 0.6, 0.4),
		// kitchen: counter along back wall, dining table
		item(5.9, T, A - 5.9 - T, 0.6, 0.9),
		item(6.9, 2.2, 1.5, 0.9, 0.75),
		// bath: shower tray, sink
		item(T + 0.05, Y1 + 0.2, 0.9, 0.9, 0.12),
		item(1.5, Y1 + 0.2, 0.6, 0.45, 0.85),
		// WC: toilet
		item(A - T - 0.45, Y1 + 0.5, 0.4, 0.6, 0.4),
		// kids: bed + desk
		item(T + 0.1, 7.4, 0.9, 2.0, 0.45),
		item(1.4, A - T - 0.6, 0.95, 0.55, 0.75),
		// parents: double bed
		item(7.2, 7.0, 2.0, 1.6, 0.45)
	]);
	const aptBoxes = [...backWalls, ...innerBoxes, ...frontWalls];

	// ---------------------------------------------------------------------------
	// Layout
	// ---------------------------------------------------------------------------
	const SCALE_BAR_M = 5;
	const labelH = 44;
	const blockGap = 40;

	let containerWidth = 600;

	const parkIsoW = (PARK_W + PARK_D) * COS;
	const aptIsoW = (A + A) * COS;
	// parking: car height on top, scale bar in front
	const parkIsoH = (PARK_W + PARK_D + 1.6) * SIN + CAR_BODY_H;
	const aptIsoH = (A + A) * SIN + APT_H;

	$: stacked = containerWidth < 520;
	$: s = stacked
		? Math.min(containerWidth / Math.max(parkIsoW, aptIsoW), 22)
		: Math.min((containerWidth - blockGap) / (parkIsoW + aptIsoW), 18);

	$: parkLeft = 0;
	$: aptLeft = stacked ? 0 : parkIsoW * s + blockGap;
	$: parkTop = labelH;
	$: aptTop = stacked ? labelH + parkIsoH * s + labelH : labelH;
	// screen position of world point (0,0,0) of each block
	$: parkOrigin = [parkLeft + PARK_D * COS * s, parkTop + CAR_BODY_H * s] as Pt;
	$: aptOrigin = [aptLeft + A * COS * s, aptTop + APT_H * s] as Pt;
	$: svgH = stacked ? aptTop + aptIsoH * s + 4 : labelH + Math.max(parkIsoH, aptIsoH) * s + 4;

	/** Ground-plane transform so paths can be drawn directly in metres */
	$: ground = (o: Pt, z = 0) =>
		`translate(${o[0]} ${o[1] - z * s}) matrix(${COS * s} ${SIN * s} ${-COS * s} ${SIN * s} 0 0)`;

	$: sb0 = P(0, PARK_D + 1.0, 0, s);
	$: sb1 = P(SCALE_BAR_M, PARK_D + 1.0, 0, s);

	$: roomFont = Math.max(8, Math.min(11, s * 0.6));
</script>

{#if loading || regionLoading}
	<div class="h-48 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
{:else if error}
	<div class="h-48 flex items-center justify-center text-red-500">{error}</div>
{:else if !data || !latestData?.cars}
	<p class="text-lg leading-snug">
		{t(page.data.translations, 'domain.transport.selectRegionArea')}
	</p>
{:else}
	<div class="flex flex-col gap-4" bind:clientWidth={containerWidth}>
		<svg
			viewBox="0 0 {containerWidth} {svgH}"
			width={containerWidth}
			height={svgH}
			class="w-full text-gray-900 dark:text-gray-100"
			role="img"
			aria-label="{STALLS_PER_APARTMENT} Pkw-Stellplätze mit zusammen {formatNumber(
				STALLS_PER_APARTMENT * SQM_PER_CAR
			)} m² neben einer Durchschnittswohnung mit {formatNumber(
				SQM_PER_APARTMENT,
				1
			)} m² Wohnfläche, im gleichen Maßstab."
		>
			<!-- ── Labels ─────────────────────────────────────────────── -->
			<text x={parkLeft} y={parkTop - 26} font-size="14" font-weight="600" fill={carsColor}>
				{STALLS_PER_APARTMENT} Stellplätze
			</text>
			<text x={parkLeft} y={parkTop - 10} font-size="12" class="fill-gray-500 dark:fill-gray-400">
				{formatNumber(STALLS_PER_APARTMENT * SQM_PER_CAR)} m²
			</text>
			<text x={aptLeft} y={aptTop - 26} font-size="14" font-weight="600" fill="currentColor">
				1 Wohnung
			</text>
			<text x={aptLeft} y={aptTop - 10} font-size="12" class="fill-gray-500 dark:fill-gray-400">
				{formatNumber(SQM_PER_APARTMENT, 1)} m²
			</text>

			<!-- ── Parking lot ─────────────────────────────────────────── -->
			<g transform={ground(parkOrigin)}>
				<rect
					x="0"
					y="0"
					width={PARK_W}
					height={PARK_D}
					class="fill-gray-300 dark:fill-gray-700"
				/>
				{#each Array(COLS + 1) as _, i}
					<line
						x1={i * STALL_W}
						y1="0"
						x2={i * STALL_W}
						y2={PARK_D}
						class="stroke-white dark:stroke-gray-400"
						stroke-width="1.5"
						vector-effect="non-scaling-stroke"
					/>
				{/each}
				<line
					x1="0"
					y1={STALL_D}
					x2={PARK_W}
					y2={STALL_D}
					class="stroke-white dark:stroke-gray-400"
					stroke-width="1.5"
					vector-effect="non-scaling-stroke"
				/>
				<!-- highlighted stall (≈ children's room) -->
				<rect
					x={RED_CAR.c * STALL_W}
					y={RED_CAR.r * STALL_D}
					width={STALL_W}
					height={STALL_D}
					fill={carsColor}
					fill-opacity="0.25"
				/>
			</g>

			<g transform="translate({parkOrigin[0]} {parkOrigin[1]})" stroke-linejoin="round">
				{#each cars as car}
					{#each carFaces(car.x, car.y, car.r === 1, s) as f}
						{#if f.shade === 'shadow'}
							<polygon points={f.pts} fill="black" fill-opacity="0.12" />
						{:else if f.shade === 'glass'}
							<polygon
								points={f.pts}
								class="fill-gray-500 stroke-gray-600 dark:fill-gray-800 dark:stroke-gray-900"
								stroke-width="0.5"
							/>
						{:else if f.shade === 'wheel'}
							<polygon points={f.pts} class="fill-gray-800 dark:fill-gray-900" />
						{:else if car.red}
							<polygon
								points={f.pts}
								fill={carsColor}
								stroke={carsColor}
								stroke-width="0.5"
								style="filter: brightness({f.shade === 'top' ? 1 : f.shade === 'front' ? 0.85 : 0.7})"
							/>
						{:else}
							<polygon
								points={f.pts}
								class="stroke-gray-400 dark:stroke-gray-900 {f.shade === 'top'
									? 'fill-white dark:fill-gray-300'
									: f.shade === 'front'
										? 'fill-gray-200 dark:fill-gray-400'
										: 'fill-gray-300 dark:fill-gray-500'}"
								stroke-width="0.5"
							/>
						{/if}
					{/each}
				{/each}
			</g>

			<!-- Scale bar on the ground in front of the lot -->
			<g class="stroke-gray-500 dark:stroke-gray-400" stroke-width="1">
				<line
					x1={parkOrigin[0] + sb0[0]}
					y1={parkOrigin[1] + sb0[1]}
					x2={parkOrigin[0] + sb1[0]}
					y2={parkOrigin[1] + sb1[1]}
				/>
				<line
					x1={parkOrigin[0] + sb0[0]}
					y1={parkOrigin[1] + sb0[1] - 4}
					x2={parkOrigin[0] + sb0[0]}
					y2={parkOrigin[1] + sb0[1] + 4}
				/>
				<line
					x1={parkOrigin[0] + sb1[0]}
					y1={parkOrigin[1] + sb1[1] - 4}
					x2={parkOrigin[0] + sb1[0]}
					y2={parkOrigin[1] + sb1[1] + 4}
				/>
			</g>
			<text
				x={parkOrigin[0] + sb1[0] + 6}
				y={parkOrigin[1] + sb1[1] + 8}
				font-size="11"
				class="fill-gray-500 dark:fill-gray-400"
			>
				{SCALE_BAR_M} m
			</text>

			<!-- ≈ -->
			{#if !stacked}
				<text
					x={parkIsoW * s + blockGap / 2}
					y={labelH + (Math.max(parkIsoH, aptIsoH) * s) / 2 + 8}
					text-anchor="middle"
					font-size="22"
					class="fill-gray-400"
					aria-hidden="true">≈</text
				>
			{/if}

			<!-- ── Apartment ───────────────────────────────────────────── -->
			<g transform="translate({aptOrigin[0]} {aptOrigin[1]})">
				<!-- floors -->
				{#each rooms as room}
					{@const isKids = room.key === 'kids'}
					<polygon
						points={poly([
							P(room.x, room.y, 0, s),
							P(room.x + room.w, room.y, 0, s),
							P(room.x + room.w, room.y + room.d, 0, s),
							P(room.x, room.y + room.d, 0, s)
						])}
						class={isKids ? '' : 'fill-gray-50 dark:fill-gray-800'}
						fill={isKids ? carsColor : undefined}
						fill-opacity={isKids ? 0.2 : undefined}
					/>
				{/each}

				<!-- walls + furniture, back to front -->
				{#each aptBoxes as box}
					{@const f = faces(box, s)}
					{@const isWall = box.kind === 'wall'}
					<g
						class="stroke-gray-400 dark:stroke-gray-900"
						stroke-width="0.5"
						stroke-linejoin="round"
					>
						<polygon
							points={f.front}
							class={isWall ? 'fill-gray-300 dark:fill-gray-600' : 'fill-gray-200 dark:fill-gray-500'}
						/>
						<polygon
							points={f.side}
							class={isWall ? 'fill-gray-400 dark:fill-gray-700' : 'fill-gray-300 dark:fill-gray-600'}
						/>
						<polygon
							points={f.top}
							class={isWall ? 'fill-gray-200 dark:fill-gray-500' : 'fill-white dark:fill-gray-400'}
						/>
					</g>
				{/each}

				<!-- only the children's room is labelled: it is about one parking stall -->
				{#each rooms.filter((r) => r.key === 'kids') as room}
					{@const c = P(room.x + room.w / 2, room.y + room.d / 2 + 0.6, 0, s)}
					<text
						x={c[0]}
						y={c[1]}
						text-anchor="middle"
						font-size={roomFont}
						letter-spacing="0.04em"
						fill={carsColor}
						font-weight="600"
					>
						{room.label.toUpperCase()}
					</text>
					<text
						x={c[0]}
						y={c[1] + roomFont * 1.75}
						text-anchor="middle"
						font-size={roomFont * 1.5}
						font-weight="700"
						fill={carsColor}
						stroke-width="3"
						stroke-linejoin="round"
						paint-order="stroke"
						class="stroke-white dark:stroke-gray-800"
					>
						{formatNumber(room.w * room.d)} m²
					</text>
				{/each}
			</g>
		</svg>

		<!-- Legend-style key figures (same pattern as PKW-Antriebsarten) -->
		<div class="flex flex-wrap gap-x-8 gap-y-3">
			<div class="flex items-start gap-2">
				<div class="mt-1 w-3 h-3 rounded-sm shrink-0" style="background-color: {carsColor}"></div>
				<div class="flex flex-col leading-tight">
					<span class="text-sm font-semibold" style="color: {carsColor}"
						>{formatNumber(parkingAreaSqm / 1_000_000, 1)} km² Parkfläche</span
					>
					<span class="text-xs text-gray-500 dark:text-gray-400"
						>{formatNumber(totalCars)} Autos × {formatNumber(SQM_PER_CAR, 1)} m²</span
					>
				</div>
			</div>
			<div class="flex items-start gap-2">
				<div
					class="mt-1 w-3 h-3 rounded-sm shrink-0 border-2 border-gray-900 dark:border-gray-100"
				></div>
				<div class="flex flex-col leading-tight">
					<span class="text-sm font-semibold text-gray-900 dark:text-gray-100"
						>≈ {formatNumber(roundApartments(apartments))} Wohnungen</span
					>
					<span class="text-xs text-gray-500 dark:text-gray-400"
						>Ø {formatNumber(SQM_PER_APARTMENT, 1)} m² Wohnfläche</span
					>
				</div>
			</div>
		</div>

		<p class="text-xs text-gray-500 dark:text-gray-400">
			Reiner Flächenvergleich, keine Aussage über Bebaubarkeit. Stellplätze ohne Fahrgassen gerechnet.
		</p>
	</div>
{/if}

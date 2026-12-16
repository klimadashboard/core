<!--
	A public transport vehicle in side view whose body is the bar: it stretches over `length` px.
	Rear and front keep their shape, the middle repeats cars/sections with windows, doors and wheels.
	Origin: rear end on top of the rails/road (y = 0); the vehicle extends right and upwards.
-->
<script lang="ts">
	import { graphicFillVars } from '$lib/utils/themedColor';
	import type { Vehicle } from './config';

	export let vehicle: Vehicle;
	export let length: number;
	export let color: string;
	/** Internal: draw exactly one vehicle (used for each bus of a convoy) */
	export let single = false;

	// Buses don't grow into one endless bus: a long bar becomes a row of solo/articulated buses
	// with small gaps; together they still span exactly `length`
	const BUS_LENGTH = 90;
	const BUS_GAP = 9;
	$: convoy =
		vehicle === 'bus' && !single
			? (() => {
					const n = Math.max(1, Math.round((length + BUS_GAP) / (BUS_LENGTH + BUS_GAP)));
					const each = (length - BUS_GAP * (n - 1)) / n;
					return Array.from({ length: n }, (_, i) => ({ x: i * (each + BUS_GAP), len: each }));
				})()
			: null;

	const DARK = '#1f2937';
	const LIGHT = '#ffffff';

	type Spec = {
		height: number; // body height
		lift: number; // gap between body and rails (wheels)
		car: number; // preferred length of one car/section
		nose: number; // length of the front
		joint: 'gap' | 'bellows';
		windows: 'band' | 'single';
		wheel: number; // wheel radius
		roof?: 'pantograph' | 'unit';
	};

	const SPECS: Record<Vehicle, Spec> = {
		train: {
			height: 26,
			lift: 4.5,
			car: 84,
			nose: 17,
			joint: 'gap',
			windows: 'band',
			wheel: 2.3,
			roof: 'pantograph'
		},
		suburban_train: {
			height: 24,
			lift: 4.5,
			car: 66,
			nose: 15,
			joint: 'gap',
			windows: 'single',
			wheel: 2.1,
			roof: 'pantograph'
		},
		metro: { height: 22, lift: 4.5, car: 52, nose: 7, joint: 'gap', windows: 'single', wheel: 2 },
		tram: {
			height: 21,
			lift: 3,
			car: 44,
			nose: 10,
			joint: 'bellows',
			windows: 'band',
			wheel: 1.6,
			roof: 'pantograph'
		},
		bus: {
			height: 21,
			lift: 5,
			car: 90,
			nose: 3,
			joint: 'gap',
			windows: 'band',
			wheel: 4,
			roof: 'unit'
		}
	};

	$: s = SPECS[vehicle] ?? SPECS.train;
	$: L = Math.max(0, length);
	// short bars: shrink the nose so rear and front still fit
	$: nose = Math.min(s.nose, L * 0.35);
	$: top = -(s.lift + s.height);
	$: bottom = -s.lift;
	$: cars = Math.max(1, Math.round(L / s.car));
	$: carLen = L / cars;
	$: joints = Array.from({ length: cars - 1 }, (_, i) => (i + 1) * carLen);
	$: jointW = s.joint === 'bellows' ? 2.5 : 1;

	// body outline: rounded rear, straight roof, vehicle-specific front
	$: body = (() => {
		const r = Math.min(2, L / 4);
		const f = L - nose;
		const h = s.height;
		const rear = `M0,${bottom} V${top + r} Q0,${top} ${r},${top}`;
		if (vehicle === 'bus') {
			return `${rear} H${L - 1.5} Q${L},${top} ${L},${top + 1.5} V${bottom - 1.5} Q${L},${bottom} ${L - 1.5},${bottom} Z`;
		}
		if (vehicle === 'metro') {
			return `${rear} H${f} C${f + nose * 0.8},${top} ${L},${top + h * 0.3} ${L},${top + h * 0.6} V${bottom} Z`;
		}
		// trains and trams: long rounded/sloped nose
		return `${rear} H${f} C${f + nose * 0.55},${top} ${L},${top + h * 0.35} ${L},${top + h * 0.75} Q${L},${bottom} ${L - 1},${bottom} Z`;
	})();

	// windows per car: evenly spread between the joints, leaving the cab free
	$: windowRow = (() => {
		const out: { x: number; w: number }[] = [];
		const w = s.windows === 'single' ? 5 : 7;
		const gap = s.windows === 'single' ? 2 : 1.2;
		for (let c = 0; c < cars; c++) {
			const start = c * carLen + (c === 0 ? 2.5 : jointW + 1.5);
			const end = c === cars - 1 ? L - nose - 1 : (c + 1) * carLen - 1.5;
			const n = Math.floor((end - start + gap) / (w + gap));
			if (n < 1) continue;
			const ww = (end - start - gap * (n - 1)) / n;
			for (let i = 0; i < n; i++) out.push({ x: start + i * (ww + gap), w: ww });
		}
		return out;
	})();

	// one door per car, in its middle
	$: doors = Array.from({ length: cars }, (_, c) => c * carLen + carLen / 2).filter(
		(x) => x < L - nose - 4
	);

	// wheels: bogies at both ends of each rail car, two axles per bus section
	$: wheels = (() => {
		const out: number[] = [];
		for (let c = 0; c < cars; c++) {
			const a = c * carLen;
			const b = c === cars - 1 ? L - nose * 0.5 : (c + 1) * carLen;
			if (b - a < 12) {
				out.push(a + (b - a) / 2);
				continue;
			}
			if (vehicle === 'bus') out.push(a + 7, b - 7);
			else {
				const d = s.wheel * 2 + 0.6;
				out.push(a + 4, a + 4 + d, b - 4 - d, b - 4);
			}
		}
		return out;
	})();

	// a long train is several coupled multiple units, each with its own pantograph on its
	// middle car (regional train: 3 cars per unit, tram: 5 sections per vehicle)
	$: pantographs = (() => {
		const perUnit = vehicle === 'tram' ? 5 : 3;
		const out: number[] = [];
		for (let first = 0; first < cars; first += perUnit) {
			const c = Math.min(first + Math.floor(perUnit / 2), cars - 1);
			const end = c === cars - 1 ? L - nose : (c + 1) * carLen;
			out.push(c * carLen + (end - c * carLen) * 0.45);
		}
		return out;
	})();

	$: windowY = top + s.height * 0.2;
	$: windowH = s.height * (s.windows === 'single' ? 0.38 : 0.42);

	// city bus in side view: three double doors, large panes, white band, wheel arches,
	// destination display and mirror at the front (right)
	const GLASS = '#8aa4cc';
	$: bus = (() => {
		if (vehicle !== 'bus') return null;
		const winTop = top + 3;
		const winH = s.height * 0.42;
		const front = Math.min(4.2, L * 0.08); // windscreen
		const dw = L * 0.11; // door width
		const doors = [L * 0.07, L * 0.45, L - front - 0.6 - dw];
		const segments = [
			[1.6, doors[0]],
			[doors[0] + dw, doors[1]],
			[doors[1] + dw, doors[2]]
		];
		const panes: { x: number; w: number }[] = [];
		for (const [a, b] of segments) {
			const n = Math.max(1, Math.round((b - a) / (L * 0.15)));
			const w = (b - a - 0.8 - 0.9 * (n - 1)) / n;
			if (w <= 0.5) continue;
			for (let i = 0; i < n; i++) panes.push({ x: a + 0.4 + i * (w + 0.9), w });
		}
		return {
			winTop,
			winH,
			front,
			dw,
			doors,
			panes,
			axles: [L * 0.27, L * 0.77],
			arch: s.wheel + 1.2
		};
	})();

	// Vehicle colours that miss 3:1 against the card are drawn in the nearest shade that passes
	$: fillVars = graphicFillVars(color);
</script>

{#if convoy && convoy.length > 1}
	<g aria-hidden="true">
		{#each convoy as bus}
			<g transform="translate({bus.x},0)">
				<svelte:self vehicle="bus" length={bus.len} {color} single />
			</g>
		{/each}
	</g>
{:else if bus && L > 0}
	<g aria-hidden="true">
		{#if L > 30}
			<!-- roof units -->
			<rect x={L * 0.12} y={top - 1.4} width={L * 0.13} height="1.8" rx="0.5" fill={color} style={fillVars} class="fill-[color:var(--graphic-fill)] dark:fill-[color:var(--graphic-fill-dark)]" />
			<rect x={L * 0.7} y={top - 1.4} width={L * 0.13} height="1.8" rx="0.5" fill={color} style={fillVars} class="fill-[color:var(--graphic-fill)] dark:fill-[color:var(--graphic-fill-dark)]" />
		{/if}

		<rect x="0" y={top} width={L} height={s.height} rx="1.5" fill={color} style={fillVars} class="fill-[color:var(--graphic-fill)] dark:fill-[color:var(--graphic-fill-dark)]" />
		<!-- roof edge with light strip -->
		<rect x="0" y={top} width={L} height="2.2" rx="1" fill={DARK} opacity="0.18" />
		{#if L > 30}
			<rect x="2" y={top + 0.8} width={L * 0.62} height="0.6" fill={LIGHT} opacity="0.9" />
			<!-- destination display -->
			<rect x={L * 0.72} y={top + 0.3} width={L * 0.11} height="1.9" rx="0.3" fill="#111827" />
			<rect x={L * 0.72 + 0.6} y={top + 0.8} width={L * 0.025} height="0.9" fill="#facc15" />
			<rect
				x={L * 0.72 + 0.6 + L * 0.035}
				y={top + 1}
				width={L * 0.06}
				height="0.5"
				fill="#facc15"
				opacity="0.8"
			/>
		{/if}

		<!-- window band: dark frames, glass panes -->
		<rect
			x="1.2"
			y={bus.winTop}
			width={Math.max(0, L - bus.front - 1.8)}
			height={bus.winH}
			fill={DARK}
		/>
		{#each bus.panes as pane}
			<rect x={pane.x} y={bus.winTop + 0.5} width={pane.w} height={bus.winH - 1} fill={GLASS} />
		{/each}

		<!-- light band, interrupted by the doors -->
		<rect x="0" y={bottom - 4.8} width={L} height="1.4" fill={LIGHT} opacity="0.9" />
		<rect x="0" y={bottom - 1} width={L} height="1" fill={DARK} opacity="0.2" />

		<!-- double doors -->
		{#if bus.dw > 3}
			{#each bus.doors as d}
				{@const leaf = (bus.dw - 1.6) / 2}
				<rect x={d} y={bus.winTop} width={bus.dw} height={bottom - 0.8 - bus.winTop} fill={DARK} />
				<rect
					x={d + 0.5}
					y={bus.winTop + 0.5}
					width={leaf}
					height={bottom - 2.6 - bus.winTop}
					fill={GLASS}
				/>
				<rect
					x={d + 1.1 + leaf}
					y={bus.winTop + 0.5}
					width={leaf}
					height={bottom - 2.6 - bus.winTop}
					fill={GLASS}
				/>
			{/each}
		{/if}

		<!-- windscreen, headlight, mirror -->
		{#if bus.front >= 2}
			<path
				d="M{L - bus.front},{bus.winTop} H{L - 0.5} L{L - 0.2},{bottom - 6.5} H{L - bus.front} Z"
				fill={DARK}
			/>
			<path
				d="M{L - bus.front + 0.5},{bus.winTop + 0.5} H{L - 0.9} L{L - 0.7},{bottom - 7} H{L -
					bus.front +
					0.5} Z"
				fill={GLASS}
			/>
			<rect x={L - 1.2} y={bottom - 4.6} width="1.2" height="1.6" rx="0.3" fill="#fde047" />
			<path
				d="M{L - 0.3},{top + 2.6} Q{L + 2.2},{top + 2.6} {L + 2.2},{top + 4.8} V{top + 7}"
				fill="none"
				class="stroke-gray-800 dark:stroke-gray-300"
				stroke-width="0.8"
				stroke-linecap="round"
			/>
		{/if}

		<!-- wheel arches and wheels -->
		{#each bus.axles as x}
			<path
				d="M{x - bus.arch},{bottom} A{bus.arch},{bus.arch} 0 0 1 {x + bus.arch},{bottom} Z"
				fill={DARK}
			/>
			<circle cx={x} cy={-s.wheel} r={s.wheel} class="fill-gray-700 dark:fill-gray-500" />
			<circle cx={x} cy={-s.wheel} r={s.wheel * 0.55} fill="#9ca3af" />
			<circle cx={x} cy={-s.wheel} r={s.wheel * 0.22} fill="#e5e7eb" />
		{/each}
	</g>
{:else if L > 0}
	<g aria-hidden="true">
		<!-- roof equipment: one pantograph per multiple unit -->
		{#if s.roof === 'pantograph' && L > 30}
			{#each pantographs as px}
				<path
					d="M{px},{top} L{px + 4},{top - 4.5} L{px + 1},{top - 7} M{px - 1},{top - 7} H{px + 3}"
					fill="none"
					class="stroke-gray-800 dark:stroke-gray-300"
					stroke-width="0.9"
					stroke-linejoin="round"
				/>
			{/each}
		{:else if s.roof === 'unit' && L > 24}
			<rect
				x={Math.max(2, L - nose - 16)}
				y={top - 1.6}
				width="10"
				height="1.8"
				rx="0.6"
				fill="#9ca3af"
			/>
		{/if}

		<path d={body} fill={color} style={fillVars} class="fill-[color:var(--graphic-fill)] dark:fill-[color:var(--graphic-fill-dark)]" />

		<!-- light stripe along the bottom -->
		<rect
			x="0.5"
			y={bottom - s.height * 0.22}
			width={Math.max(0, L - nose)}
			height="1.4"
			fill={LIGHT}
			opacity="0.85"
		/>

		{#each windowRow as win}
			{#if s.windows === 'single'}
				<rect
					x={win.x}
					y={windowY}
					width={win.w}
					height={windowH}
					rx="0.8"
					fill={LIGHT}
					stroke={DARK}
					stroke-width="0.6"
				/>
			{:else}
				<rect
					x={win.x}
					y={windowY}
					width={win.w}
					height={windowH}
					rx="0.6"
					fill={DARK}
					opacity="0.85"
				/>
			{/if}
		{/each}

		{#each doors as x}
			<rect
				x={x - 1.8}
				y={windowY - 0.5}
				width="3.6"
				height={bottom - windowY - 0.5}
				rx="0.4"
				fill={DARK}
				opacity="0.75"
			/>
		{/each}

		<!-- couplings between cars, bellows between sections -->
		{#each joints as x}
			{#if s.joint === 'bellows'}
				<rect x={x - jointW / 2} y={top + 1} width={jointW} height={s.height - 1} fill="#9ca3af" />
			{:else}
				<rect x={x - 0.5} y={top} width="1" height={s.height} fill={DARK} opacity="0.45" />
			{/if}
		{/each}

		<!-- windscreen + headlight -->
		{#if nose >= 3}
			<path
				d="M{L - nose + 0.5},{windowY} H{L - nose * 0.45} Q{L - 0.6},{windowY + windowH * 0.3} {L -
					0.4},{windowY + windowH} H{L - nose + 0.5} Z"
				fill={DARK}
				opacity="0.9"
			/>
			<circle cx={L - 1.4} cy={bottom - 2.6} r="0.8" fill={LIGHT} />
		{/if}

		{#each wheels as x}
			<circle cx={x} cy={-s.wheel} r={s.wheel} class="fill-gray-800 dark:fill-gray-400" />
			{#if vehicle === 'bus'}
				<circle cx={x} cy={-s.wheel} r={s.wheel * 0.4} fill="#d1d5db" />
			{/if}
		{/each}
	</g>
{/if}

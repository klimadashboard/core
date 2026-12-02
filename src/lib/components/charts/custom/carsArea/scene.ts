// $lib/components/charts/custom/carsArea/scene.ts
//
// Isometric scene for the carsArea chart: 8 parking stalls with low-poly cars
// (VW Golf 8 dimensions) and a furnished average apartment (92.2 m²), both in
// metres and drawn with the same projection and scale.
//
// Everything is returned as a flat, back-to-front list of SVG polygons
// (2-point polygons are detail lines), so the component only loops over it.

import { STALL_W, STALL_D, SQM_PER_APARTMENT } from './config';

type Pt = [number, number];
type Face = { p: string; fill: string; opacity: number; stroke: string; sw: number };
type Palette = (typeof PALETTE)['light'];

const PALETTE = {
	light: {
		edge: '#A3A6AB', wall: '#E7E7E7', wood: '#F3F1ED', tile: '#ECEEF0',
		white: '#FAFAFA', light: '#E3E3E3', mid: '#C9CBCE', dark: '#4B5058',
		glass: '#5C6670', winGlass: '#CFD9E2', frame: '#FFFFFF', fabric: '#CDD0D4',
		fabricLight: '#E2E4E7', rug: '#E2DED7', rug2: '#E6E3DE', woodFurn: '#D8CDBE',
		plant: '#A9BFAE', pot: '#D6C7B5', blanket: '#C3CFDB', blanket2: '#D3D6DB',
		asphalt: '#D6D7D9', marking: '#FFFFFF', car: '#F2F2F2', tire: '#2B2F35', hub: '#B8BCC2',
		lightF: '#FFF8D6', lightR: '#B23A3A', plate: '#FFFFFF', shadowOpacity: 0.1
	},
	dark: {
		edge: '#121417', wall: '#6B7079', wood: '#3A3B40', tile: '#33373D',
		white: '#C9CDD3', light: '#A9AEB6', mid: '#8A9099', dark: '#22262C',
		glass: '#2E3642', winGlass: '#3D4A5A', frame: '#9AA0A8', fabric: '#7D838C',
		fabricLight: '#959BA4', rug: '#45484F', rug2: '#40434A', woodFurn: '#8B8178',
		plant: '#6F8C76', pot: '#8C7E70', blanket: '#5F7287', blanket2: '#7A808A',
		asphalt: '#3A3E45', marking: '#8A9099', car: '#B9BEC6', tire: '#111317', hub: '#7A808A',
		lightF: '#E9E4C8', lightR: '#9A3A3A', plate: '#D1D5DB', shadowOpacity: 0.35
	}
};

// ---------------------------------------------------------------------------
// Dimensions (metres)
// ---------------------------------------------------------------------------
const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;

const COLS = 4;
const ROWS = 2;
const PARK_W = COLS * STALL_W;
const PARK_D = ROWS * STALL_D;

const CAR_L = 4.284;
const CAR_W = 1.789;
const CAR_H = 1.456;

const APT = Math.sqrt(SQM_PER_APARTMENT); // 9.6 m x 9.6 m
const APT_H = 2.6; // back walls; front + interior walls are cut low
const T = 0.2; // wall thickness
const MID = 1.05;
const LOW = 0.5;

// Room grid, after a typical 4-room plan (no stairwell):
// living + kitchen at the back, bath / hall / WC in the middle, child + parents in front
const Y1 = 4.2;
const Y2 = 6.2;
const BATH_X = 2.8;
const WC_X = 8.4;
const KIDS_X = 3.6;
const LIVING_X = 5.4;

const KIDS_ROOM = { x: 0, y: Y2, w: KIDS_X, d: APT - Y2 };
const RED_STALL = { r: 1, c: 0 }; // highlighted stall, front-left

/** Project a world point (metres) to screen px around origin `o` */
const project = (o: Pt, s: number, x: number, y: number, z: number): Pt => [
	o[0] + (x - y) * COS * s,
	o[1] + (x + y) * SIN * s - z * s
];

// ---------------------------------------------------------------------------
// Layout: side by side, stacked below 520 px; one px-per-metre scale `s`
// ---------------------------------------------------------------------------
const LABEL_H = 44; // block labels above the drawings
const GAP = 40; // between the blocks, room for the "≈"
const SCALE_BAR_M = 5;
const PARK_ISO = { w: (PARK_W + PARK_D) * COS, h: (PARK_W + PARK_D + 1.6) * SIN + CAR_H }; // incl. scale bar
const APT_ISO = { w: (APT + APT) * COS, h: (APT + APT) * SIN + APT_H };

export function buildScene(width: number, dark: boolean, accent: string) {
	const pal = dark ? PALETTE.dark : PALETTE.light;
	const stacked = width < 520;
	const s = stacked
		? Math.min(width / Math.max(PARK_ISO.w, APT_ISO.w), 24)
		: Math.min((width - GAP) / (PARK_ISO.w + APT_ISO.w), 22);

	// side by side: both blocks share the bottom line
	const blockH = Math.max(PARK_ISO.h, APT_ISO.h) * s;
	const park = { x: 0, y: stacked ? LABEL_H : LABEL_H + blockH - PARK_ISO.h * s };
	const apt = {
		x: stacked ? 0 : PARK_ISO.w * s + GAP,
		y: stacked ? park.y + PARK_ISO.h * s + LABEL_H : LABEL_H + blockH - APT_ISO.h * s
	};
	// screen position of world point (0,0,0) of each block
	const parkO: Pt = [park.x + PARK_D * COS * s, park.y + CAR_H * s];
	const aptO: Pt = [apt.x + APT * COS * s, apt.y + APT_H * s];

	const kids = project(aptO, s, KIDS_ROOM.x + KIDS_ROOM.w / 2 - 0.3, KIDS_ROOM.y + KIDS_ROOM.d / 2 + 0.35, 0);
	return {
		height: stacked ? apt.y + APT_ISO.h * s + 4 : LABEL_H + blockH + 4,
		faces: [...buildParking(parkO, s, pal, accent), ...buildApartment(aptO, s, pal, accent)],
		/** top-left of each block's labels */
		parkLabel: { x: park.x, y: park.y },
		aptLabel: { x: apt.x, y: apt.y },
		approx: stacked ? null : { x: PARK_ISO.w * s + GAP / 2, y: LABEL_H + blockH / 2 + 8 },
		scaleBar: {
			m: SCALE_BAR_M,
			a: project(parkO, s, 0, PARK_D + 1.1, 0),
			b: project(parkO, s, SCALE_BAR_M, PARK_D + 1.1, 0)
		},
		kids: { x: kids[0], y: kids[1], area: KIDS_ROOM.w * KIDS_ROOM.d },
		labelFont: Math.max(9, Math.min(12, s * 0.5))
	};
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------
const shade = (hex: string, f: number) => {
	const n = parseInt(hex.slice(1), 16);
	return (
		'#' +
		[(n >> 16) & 255, (n >> 8) & 255, n & 255]
			.map((v) => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0'))
			.join('')
	);
};

type V3 = [number, number, number];

class Painter {
	faces: Face[] = [];
	constructor(
		private o: Pt,
		private s: number,
		private pal: Palette
	) {}

	private str(pts: V3[]) {
		return pts
			.map((q) => project(this.o, this.s, q[0], q[1], q[2]).map((v) => v.toFixed(1)).join(','))
			.join(' ');
	}

	quad(pts: V3[], fill: string, opacity = 1, noEdge = false) {
		this.faces.push({
			p: this.str(pts),
			fill,
			opacity,
			stroke: noEdge ? 'none' : this.pal.edge,
			sw: noEdge ? 0 : 0.6
		});
	}

	/** Detail line, kept in paint order so nearer objects still cover it */
	line(a: V3, b: V3, stroke: string, sw = 1) {
		this.faces.push({ p: this.str([a, b]), fill: 'none', opacity: 1, stroke, sw });
	}

	/** Axis-aligned box: x, y, w (along x), d (along y), h, base z */
	box(x: number, y: number, w: number, d: number, h: number, z: number, c: string, opacity = 1) {
		const z1 = z + h;
		if (h > 0.02) {
			this.quad([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z1], [x, y + d, z1]], shade(c, 0.88), opacity);
			this.quad([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z1], [x + w, y, z1]], shade(c, 0.76), opacity);
		}
		this.quad([[x, y, z1], [x + w, y, z1], [x + w, y + d, z1], [x, y + d, z1]], c, opacity);
	}

	/** Four legs and a top */
	table(x: number, y: number, w: number, d: number, h: number, c: string) {
		const L = 0.05;
		const leg = shade(c, 0.8);
		this.box(x + 0.04, y + 0.04, L, L, h - 0.04, 0, leg);
		this.box(x + w - 0.09, y + 0.04, L, L, h - 0.04, 0, leg);
		this.box(x + 0.04, y + d - 0.09, L, L, h - 0.04, 0, leg);
		this.box(x + w - 0.09, y + d - 0.09, L, L, h - 0.04, 0, leg);
		this.box(x, y, w, d, 0.04, h - 0.04, c);
	}

	/** Chair with its backrest on side n | s */
	chair(x: number, y: number, back: 'n' | 's', c: string) {
		const W = 0.42;
		const L = 0.04;
		const leg = shade(c, 0.75);
		for (const [dx, dy] of [[0.03, 0.03], [W - 0.07, 0.03], [0.03, W - 0.07], [W - 0.07, W - 0.07]])
			this.box(x + dx, y + dy, L, L, 0.44, 0, leg);
		const seat = () => this.box(x, y, W, W, 0.05, 0.44, c);
		const backrest = () => this.box(x, back === 'n' ? y : y + W - 0.05, W, 0.05, 0.45, 0.49, c);
		if (back === 'n') {
			backrest();
			seat();
		} else {
			seat();
			backrest();
		}
	}
}

/** Painter's order for objects with axis-aligned footprints */
type Obj = { x: number; y: number; w: number; d: number; draw: () => void };
function depthSort(objs: Obj[]): Obj[] {
	const n = objs.length;
	const behind = (a: Obj, b: Obj) => a.x + a.w <= b.x + 1e-6 || a.y + a.d <= b.y + 1e-6;
	const deps = objs.map(() => [] as number[]);
	for (let i = 0; i < n; i++)
		for (let j = 0; j < n; j++)
			if (i !== j && behind(objs[j], objs[i]) && !behind(objs[i], objs[j])) deps[i].push(j);
	const out: Obj[] = [];
	const done = new Set<number>();
	while (out.length < n) {
		let progressed = false;
		for (let i = 0; i < n; i++) {
			if (!done.has(i) && deps[i].every((j) => done.has(j))) {
				done.add(i);
				out.push(objs[i]);
				progressed = true;
			}
		}
		if (!progressed) {
			for (let i = 0; i < n; i++) {
				if (!done.has(i)) {
					done.add(i);
					out.push(objs[i]);
				}
			}
		}
	}
	return out;
}

// ---------------------------------------------------------------------------
// Parking lot with 8 cars
// ---------------------------------------------------------------------------
type Profile = [number, number][];
// Side profiles (length, height) with the nose at 0, extruded across the width
const BODY: Profile = [[0, 0.3], [0, 0.68], [0.22, 0.8], [1.2, 0.93], [4.15, 0.97], [CAR_L, 0.86], [CAR_L, 0.3]];
const CABIN: Profile = [[1.2, 0.93], [2.05, CAR_H - 0.04], [3.55, CAR_H], [4.0, 1.3], [4.15, 0.97]];
const CABIN_GLASS = [0, 2]; // windscreen + rear window
const SIDE_WIN: Profile = [[1.42, 0.99], [2.1, 1.38], [3.45, 1.4], [3.85, 1.25], [3.9, 0.99]];
const WHEELS = [0.86, 0.86 + 2.62]; // wheelbase 2.62 m

function buildParking(o: Pt, s: number, pal: Palette, accent: string): Face[] {
	const g = new Painter(o, s, pal);

	g.quad([[0, 0, 0], [PARK_W, 0, 0], [PARK_W, PARK_D, 0], [0, PARK_D, 0]], pal.asphalt);
	// highlighted stall (≈ children's room)
	const rs = RED_STALL;
	g.quad(
		[
			[rs.c * STALL_W, rs.r * STALL_D, 0.001],
			[(rs.c + 1) * STALL_W, rs.r * STALL_D, 0.001],
			[(rs.c + 1) * STALL_W, (rs.r + 1) * STALL_D, 0.001],
			[rs.c * STALL_W, (rs.r + 1) * STALL_D, 0.001]
		],
		accent,
		0.22,
		true
	);
	// bay markings (in paint order, so the cars cover them)
	for (let i = 0; i <= COLS; i++) g.line([i * STALL_W, 0, 0], [i * STALL_W, PARK_D, 0], pal.marking, 2);
	g.line([0, STALL_D, 0], [PARK_W, STALL_D, 0], pal.marking, 2);
	// wheel stops, back row
	for (let c = 0; c < COLS; c++) g.box(c * STALL_W + 0.45, 0.12, 1.4, 0.16, 0.1, 0, pal.mid);

	const car = (x0: number, y0: number, flip: boolean, red: boolean) => {
		const Y = (l: number) => y0 + (flip ? CAR_L - l : l);
		const base = red ? accent : pal.car;
		g.quad(
			[[x0 - 0.06, Y(-0.06), 0.003], [x0 + CAR_W + 0.14, Y(-0.06), 0.003], [x0 + CAR_W + 0.14, Y(CAR_L + 0.08), 0.003], [x0 - 0.06, Y(CAR_L + 0.08), 0.003]],
			'#000000',
			pal.shadowOpacity,
			true
		);
		const extrude = (prof: Profile, xa: number, xb: number, glass: number[], top: string) => {
			const cy = prof.reduce((a, p) => a + Y(p[0]), 0) / prof.length;
			const cz = prof.reduce((a, p) => a + p[1], 0) / prof.length;
			prof.forEach((pa, i) => {
				const pb = prof[(i + 1) % prof.length];
				const ya = Y(pa[0]);
				const yb = Y(pb[0]);
				// outward normal in the (y, z) plane; draw only faces towards the viewer
				let ny = -(pb[1] - pa[1]);
				let nz = yb - ya;
				if (ny * ((ya + yb) / 2 - cy) + nz * ((pa[1] + pb[1]) / 2 - cz) < 0) {
					ny = -ny;
					nz = -nz;
				}
				if (ny + nz <= 1e-6) return;
				const fill = glass.includes(i) ? pal.glass : nz > Math.abs(ny) ? top : shade(base, 0.88);
				g.quad([[xa, ya, pa[1]], [xb, ya, pa[1]], [xb, yb, pb[1]], [xa, yb, pb[1]]], fill);
			});
			g.quad(prof.map((p) => [xb, Y(p[0]), p[1]] as V3), shade(base, 0.76));
		};
		extrude(BODY, x0, x0 + CAR_W, [], base);
		extrude(CABIN, x0 + 0.12, x0 + CAR_W - 0.12, CABIN_GLASS, shade(base, 1.04));
		g.quad(SIDE_WIN.map((p) => [x0 + CAR_W - 0.118, Y(p[0]), p[1]] as V3), pal.glass, 1, true);

		// door gaps and handles on the visible flank
		const fx = x0 + CAR_W + 0.003;
		g.line([fx, Y(2.3), 0.36], [fx, Y(2.3), 0.95], shade(base, 0.55), 0.8);
		g.line([fx, Y(3.35), 0.4], [fx, Y(3.35), 0.97], shade(base, 0.55), 0.8);
		g.line([fx, Y(1.95), 0.84], [fx, Y(2.12), 0.84], shade(base, 0.5), 1.4);
		g.line([fx, Y(3.0), 0.86], [fx, Y(3.17), 0.86], shade(base, 0.5), 1.4);

		// the end facing the viewer: tail lights + plate (back row) or headlights, grille + plate
		const ye = y0 + CAR_L + 0.004;
		const endQ = (xa: number, xb: number, za: number, zb: number, c: string) =>
			g.quad([[xa, ye, za], [xb, ye, za], [xb, ye, zb], [xa, ye, zb]], c, 1, true);
		if (!flip) {
			endQ(x0 + 0.1, x0 + 0.48, 0.66, 0.79, pal.lightR);
			endQ(x0 + CAR_W - 0.48, x0 + CAR_W - 0.1, 0.66, 0.79, pal.lightR);
			endQ(x0 + CAR_W / 2 - 0.26, x0 + CAR_W / 2 + 0.26, 0.42, 0.53, pal.plate);
		} else {
			endQ(x0 + 0.12, x0 + 0.5, 0.56, 0.65, pal.lightF);
			endQ(x0 + CAR_W - 0.5, x0 + CAR_W - 0.12, 0.56, 0.65, pal.lightF);
			endQ(x0 + 0.58, x0 + CAR_W - 0.58, 0.44, 0.58, pal.dark);
			endQ(x0 + CAR_W / 2 - 0.26, x0 + CAR_W / 2 + 0.26, 0.32, 0.42, pal.plate);
		}
		// mirror
		g.box(x0 + CAR_W, Y(1.9) - 0.09, 0.13, 0.18, 0.1, 0.92, shade(base, 0.9));
		// wheels: tyre + hub
		for (const wc of WHEELS) {
			const ring = (r: number, dx: number) =>
				Array.from({ length: 10 }, (_, k) => {
					const a = (k / 10) * Math.PI * 2;
					return [x0 + CAR_W + dx, Y(wc + Math.cos(a) * r), 0.33 + Math.sin(a) * r] as V3;
				});
			g.quad(ring(0.33, 0.01), pal.tire, 1, true);
			g.quad(ring(0.17, 0.015), pal.hub, 1, true);
		}
	};

	const cars: { x: number; y: number; r: number; c: number }[] = [];
	for (let r = 0; r < ROWS; r++)
		for (let c = 0; c < COLS; c++)
			cars.push({
				x: c * STALL_W + (STALL_W - CAR_W) / 2,
				y: r === 0 ? 0.42 : PARK_D - 0.42 - CAR_L,
				r,
				c
			});
	cars.sort((a, b) => a.x + a.y - (b.x + b.y));
	for (const k of cars) car(k.x, k.y, k.r === 1, k.r === rs.r && k.c === rs.c);

	// wheel stops, front row (in front of the cars)
	for (let c = 0; c < COLS; c++) g.box(c * STALL_W + 0.45, PARK_D - 0.28, 1.4, 0.16, 0.1, 0, pal.mid);

	return g.faces;
}

// ---------------------------------------------------------------------------
// Furnished apartment
// ---------------------------------------------------------------------------
function buildApartment(o: Pt, s: number, pal: Palette, accent: string): Face[] {
	const g = new Painter(o, s, pal);
	const A = APT;

	// floors (wood with boards, tiles in kitchen / bath / WC)
	const rooms = [
		{ k: 'living', x: 0, y: 0, w: LIVING_X, d: Y1, c: pal.wood },
		{ k: 'kitchen', x: LIVING_X, y: 0, w: A - LIVING_X, d: Y1, c: pal.tile },
		{ k: 'bath', x: 0, y: Y1, w: BATH_X, d: Y2 - Y1, c: pal.tile },
		{ k: 'hall', x: BATH_X, y: Y1, w: WC_X - BATH_X, d: Y2 - Y1, c: pal.wood },
		{ k: 'wc', x: WC_X, y: Y1, w: A - WC_X, d: Y2 - Y1, c: pal.tile },
		{ k: 'kids', ...KIDS_ROOM, c: pal.wood },
		{ k: 'parents', x: KIDS_X, y: Y2, w: A - KIDS_X, d: A - Y2, c: pal.wood }
	];
	for (const r of rooms) {
		const rect = (z: number): V3[] => [[r.x, r.y, z], [r.x + r.w, r.y, z], [r.x + r.w, r.y + r.d, z], [r.x, r.y + r.d, z]];
		g.quad(rect(0), r.c);
		if (r.k === 'kids') g.quad(rect(0.001), accent, 0.18, true);
		if (r.c === pal.wood)
			for (let gx = r.x + 0.6; gx < r.x + r.w - 0.1; gx += 0.6)
				g.line([gx, r.y + 0.02, 0], [gx, r.y + r.d - 0.02, 0], shade(r.c, 0.93), 0.6);
	}

	// window on the inner face of a back wall: 'x' = wall along x (plane y = T), 'y' = along y (x = T)
	const win = (axis: 'x' | 'y', a0: number, a1: number, z0: number, z1: number) => {
		const pt = (u: number, z: number): V3 => (axis === 'x' ? [u, T + 0.003, z] : [T + 0.003, u, z]);
		const i = 0.07;
		g.quad([pt(a0, z0), pt(a1, z0), pt(a1, z1), pt(a0, z1)], pal.frame);
		g.quad([pt(a0 + i, z0 + i), pt(a1 - i, z0 + i), pt(a1 - i, z1 - i), pt(a0 + i, z1 - i)], pal.winGlass);
		const m = (a0 + a1) / 2;
		g.line(pt(m, z0 + i), pt(m, z1 - i), pal.frame, 2);
		if (axis === 'x') g.box(a0 - 0.05, T, a1 - a0 + 0.1, 0.12, 0.03, z0 - 0.03, pal.white);
		else g.box(T, a0 - 0.05, 0.12, a1 - a0 + 0.1, 0.03, z0 - 0.03, pal.white);
	};

	// back walls with windows
	g.box(0, 0, A, T, APT_H, 0, pal.wall);
	win('x', 1.5, 2.9, 0.95, 2.15);
	win('x', 7.0, 8.3, 1.25, 2.15);
	g.box(0, T, T, A - T, APT_H, 0, pal.wall);
	win('y', 0.9, 2.3, 0.95, 2.15);
	win('y', 4.75, 5.5, 1.5, 2.15);
	win('y', 7.4, 8.8, 0.95, 2.15);

	const ob = (x: number, y: number, w: number, d: number, draw: () => void): Obj => ({ x, y, w, d, draw });
	const wall = (x: number, y: number, w: number, d: number) => ob(x, y, w, d, () => g.box(x, y, w, d, MID, 0, pal.wall));
	const wallX = (x: number, y0: number, y1: number) => wall(x - T / 2, y0, T, y1 - y0);
	const wallY = (y: number, x0: number, x1: number) => wall(x0, y - T / 2, x1 - x0, T);

	const objs: Obj[] = [
		// interior walls with door openings
		wallY(Y1, T, 3.6), wallY(Y1, 4.5, 6.0), wallY(Y1, 6.9, A - T),
		wallY(Y2, T, 2.9), wallY(Y2, 3.55, 4.6), wallY(Y2, 5.5, A - T),
		wallX(LIVING_X, T, 1.2), wallX(LIVING_X, 3.2, Y1 - T / 2),
		wallX(BATH_X, Y1 + T / 2, 4.5), wallX(BATH_X, 5.3, Y2 - T / 2),
		wallX(WC_X, Y1 + T / 2, 4.7), wallX(WC_X, 5.5, Y2 - T / 2),
		wallX(KIDS_X, Y2 + T / 2, A - T),

		// ---- living: rug, sofa, coffee table, armchair, plant, sideboard with TV
		ob(0.75, 1.5, 3.1, 2.05, () => g.box(0.75, 1.5, 3.1, 2.05, 0.012, 0, pal.rug)),
		ob(1.0, 0.25, 2.55, 0.98, () => {
			const c = pal.fabric;
			g.box(1.0, 0.25, 2.55, 0.98, 0.36, 0, shade(c, 0.95));
			g.box(1.0, 0.25, 2.55, 0.24, 0.84, 0, c);
			g.box(1.0, 0.25, 0.2, 0.98, 0.6, 0, c);
			g.box(1.22, 0.49, 1.03, 0.72, 0.12, 0.36, pal.fabricLight);
			g.box(2.29, 0.49, 1.03, 0.72, 0.12, 0.36, pal.fabricLight);
			g.box(1.25, 0.5, 0.42, 0.14, 0.34, 0.48, pal.blanket);
			g.box(2.85, 0.5, 0.42, 0.14, 0.34, 0.48, pal.fabricLight);
			g.box(3.35, 0.25, 0.2, 0.98, 0.6, 0, c);
		}),
		ob(1.7, 2.05, 1.3, 0.68, () => {
			g.table(1.7, 2.05, 1.3, 0.68, 0.4, pal.woodFurn);
			g.box(2.45, 2.2, 0.3, 0.22, 0.05, 0.4, pal.mid);
			g.box(1.95, 2.25, 0.12, 0.12, 0.18, 0.4, pal.white);
		}),
		ob(4.05, 1.6, 0.92, 0.9, () => {
			const c = pal.fabric;
			g.box(4.05, 1.6, 0.92, 0.9, 0.38, 0, shade(c, 0.95));
			g.box(4.05, 1.6, 0.92, 0.16, 0.6, 0, c);
			g.box(4.12, 1.76, 0.65, 0.58, 0.1, 0.38, pal.fabricLight);
			g.box(4.77, 1.6, 0.2, 0.9, 0.88, 0, c);
			g.box(4.05, 2.34, 0.92, 0.16, 0.6, 0, c);
		}),
		ob(0.35, 3.45, 0.5, 0.5, () => {
			g.box(0.42, 3.52, 0.36, 0.36, 0.42, 0, pal.pot);
			g.box(0.33, 3.43, 0.54, 0.54, 0.34, 0.42, pal.plant);
			g.box(0.42, 3.52, 0.36, 0.36, 0.3, 0.76, shade(pal.plant, 1.06));
			g.box(0.5, 3.6, 0.2, 0.2, 0.22, 1.06, shade(pal.plant, 1.1));
		}),
		ob(T + 0.05, 2.7, 0.42, 1.3, () => {
			g.box(T + 0.05, 2.7, 0.42, 1.3, 0.55, 0, pal.white);
			g.box(T + 0.12, 2.95, 0.12, 0.7, 0.42, 0.55, pal.dark);
		}),

		// ---- kitchen: base units, worktop, sink, hob, wall unit, fridge, dining set
		ob(5.6, T, 3.12, 0.62, () => {
			g.box(5.6, T, 3.12, 0.6, 0.86, 0, pal.white);
			for (const gx of [6.22, 6.84, 7.46, 8.08]) g.line([gx, T + 0.603, 0.06], [gx, T + 0.603, 0.8], pal.mid, 0.8);
			g.box(5.58, T, 3.16, 0.64, 0.04, 0.86, pal.mid);
			g.box(5.95, 0.32, 0.6, 0.4, 0.006, 0.9, pal.light);
			g.box(6.02, 0.37, 0.46, 0.3, 0.004, 0.906, shade(pal.light, 0.85));
			g.box(6.22, 0.23, 0.05, 0.05, 0.26, 0.9, pal.dark);
			g.box(7.35, 0.3, 0.62, 0.48, 0.006, 0.9, pal.dark);
			for (const [bx, by] of [[7.42, 0.35], [7.72, 0.35], [7.42, 0.58], [7.72, 0.58]])
				g.box(bx, by, 0.16, 0.14, 0.003, 0.906, shade(pal.dark, 1.5));
			g.box(5.6, T, 1.3, 0.35, 0.72, 1.45, pal.white);
			g.line([6.25, T + 0.353, 1.5], [6.25, T + 0.353, 2.12], pal.mid, 0.8);
		}),
		ob(8.76, T, 0.64, 0.66, () => {
			g.box(8.76, T, 0.64, 0.66, 1.9, 0, pal.white);
			g.line([8.78, T + 0.663, 1.2], [9.38, T + 0.663, 1.2], pal.mid, 0.8);
			g.line([8.86, T + 0.663, 1.32], [8.86, T + 0.663, 1.62], pal.dark, 1.4);
			g.line([8.86, T + 0.663, 0.8], [8.86, T + 0.663, 1.08], pal.dark, 1.4);
		}),
		ob(7.05, 1.52, 0.42, 0.42, () => g.chair(7.05, 1.52, 'n', pal.woodFurn)),
		ob(7.75, 1.52, 0.42, 0.42, () => g.chair(7.75, 1.52, 'n', pal.woodFurn)),
		ob(6.75, 2.0, 1.45, 0.88, () => {
			g.table(6.75, 2.0, 1.45, 0.88, 0.74, pal.woodFurn);
			g.box(7.3, 2.3, 0.3, 0.3, 0.02, 0.74, pal.white);
			g.box(7.4, 2.38, 0.1, 0.1, 0.16, 0.76, pal.plant);
		}),
		ob(7.05, 2.94, 0.42, 0.42, () => g.chair(7.05, 2.94, 's', pal.woodFurn)),
		ob(7.75, 2.94, 0.42, 0.42, () => g.chair(7.75, 2.94, 's', pal.woodFurn)),

		// ---- bath: shower with glass, vanity with basin, mat
		ob(T + 0.05, Y1 + 0.15, 1.0, 1.0, () => {
			g.box(T + 0.05, Y1 + 0.15, 0.95, 0.95, 0.07, 0, pal.white);
			g.box(T + 0.4, Y1 + 0.5, 0.12, 0.12, 0.002, 0.07, pal.mid);
			g.box(T + 0.1, Y1 + 0.2, 0.04, 0.04, 1.9, 0, pal.mid);
			g.box(T + 0.98, Y1 + 0.15, 0.03, 0.97, 1.9, 0, pal.winGlass, 0.45);
			g.box(T + 0.05, Y1 + 1.09, 0.96, 0.03, 1.9, 0, pal.winGlass, 0.45);
		}),
		ob(1.55, Y1 + 0.12, 0.95, 0.5, () => {
			g.box(1.55, Y1 + 0.12, 0.95, 0.48, 0.8, 0, pal.woodFurn);
			g.line([2.02, Y1 + 0.603, 0.08], [2.02, Y1 + 0.603, 0.74], shade(pal.woodFurn, 0.7), 0.8);
			g.box(1.53, Y1 + 0.12, 0.99, 0.5, 0.05, 0.8, pal.white);
			g.box(1.78, Y1 + 0.2, 0.5, 0.32, 0.004, 0.85, pal.light);
			g.box(2.0, Y1 + 0.14, 0.05, 0.05, 0.2, 0.85, pal.dark);
		}),
		ob(1.45, Y1 + 1.15, 0.75, 0.5, () => g.box(1.45, Y1 + 1.15, 0.75, 0.5, 0.01, 0, pal.blanket2)),

		// ---- hall: shoe cabinet with vase, runner
		ob(4.6, Y1 + 0.12, 1.3, 0.36, () => {
			g.box(4.6, Y1 + 0.12, 1.3, 0.36, 0.9, 0, pal.white);
			g.line([5.25, Y1 + 0.483, 0.06], [5.25, Y1 + 0.483, 0.84], pal.mid, 0.8);
			g.box(5.3, Y1 + 0.2, 0.18, 0.18, 0.12, 0.9, pal.pot);
		}),
		ob(3.1, Y1 + 0.75, 4.9, 0.55, () => g.box(3.1, Y1 + 0.75, 4.9, 0.55, 0.01, 0, pal.rug2)),

		// ---- WC: toilet with cistern, small basin
		ob(A - T - 0.7, Y1 + 0.55, 0.7, 0.5, () => {
			g.box(A - T - 0.66, Y1 + 0.6, 0.46, 0.38, 0.4, 0, pal.white);
			g.box(A - T - 0.64, Y1 + 0.62, 0.42, 0.34, 0.03, 0.4, pal.light);
			g.box(A - T - 0.2, Y1 + 0.58, 0.2, 0.42, 0.82, 0, pal.white);
		}),
		ob(WC_X + 0.15, Y1 + 1.45, 0.4, 0.3, () => g.box(WC_X + 0.15, Y1 + 1.45, 0.4, 0.3, 0.12, 0.72, pal.white)),

		// ---- kids: play rug, bed, bookcase, desk with chair
		ob(0.95, 6.55, 1.35, 1.05, () => g.box(0.95, 6.55, 1.35, 1.05, 0.012, 0, pal.rug)),
		ob(T + 0.08, 7.3, 1.02, 2.1, () => {
			g.box(T + 0.08, 7.3, 1.02, 2.1, 0.28, 0, pal.woodFurn);
			g.box(T + 0.08, 7.3, 1.02, 0.07, 0.72, 0, pal.woodFurn);
			g.box(T + 0.13, 7.37, 0.92, 1.98, 0.15, 0.28, pal.white);
			g.box(T + 0.25, 7.42, 0.68, 0.38, 0.1, 0.43, pal.light);
			g.box(T + 0.1, 7.98, 0.98, 1.38, 0.05, 0.43, pal.blanket);
			g.box(T + 0.1, 7.98, 0.98, 0.1, 0.052, 0.43, shade(pal.blanket, 1.1));
		}),
		ob(KIDS_X - 0.48, Y2 + 0.2, 0.36, 0.95, () => {
			g.box(KIDS_X - 0.48, Y2 + 0.2, 0.36, 0.95, 1.3, 0, pal.white);
			for (const z of [0.42, 0.85]) g.box(KIDS_X - 0.48, Y2 + 0.2, 0.36, 0.95, 0.02, z, pal.light);
			g.box(KIDS_X - 0.45, Y2 + 0.3, 0.3, 0.18, 0.28, 0.87, pal.blanket);
			g.box(KIDS_X - 0.45, Y2 + 0.55, 0.3, 0.12, 0.24, 0.87, pal.mid);
			g.box(KIDS_X - 0.45, Y2 + 0.35, 0.3, 0.3, 0.2, 0.44, pal.pot);
		}),
		ob(1.75, A - T - 1.2, 0.45, 0.45, () => g.chair(1.75, A - T - 1.2, 'n', pal.blanket2)),
		ob(1.5, A - T - 0.62, 1.1, 0.58, () => {
			g.table(1.5, A - T - 0.62, 1.1, 0.58, 0.72, pal.white);
			g.box(2.25, A - T - 0.5, 0.14, 0.14, 0.32, 0.72, pal.dark);
			g.box(1.65, A - T - 0.5, 0.36, 0.26, 0.03, 0.72, pal.blanket);
		}),

		// ---- parents: wardrobe, night stands with lamp, double bed, plant
		ob(5.75, Y2 + 0.12, 1.45, 0.62, () => {
			g.box(5.75, Y2 + 0.12, 1.45, 0.62, 1.95, 0, pal.white);
			g.line([6.475, Y2 + 0.743, 0.05], [6.475, Y2 + 0.743, 1.9], pal.mid, 0.8);
			g.line([6.4, Y2 + 0.743, 0.95], [6.4, Y2 + 0.743, 1.2], pal.dark, 1.4);
			g.line([6.55, Y2 + 0.743, 0.95], [6.55, Y2 + 0.743, 1.2], pal.dark, 1.4);
		}),
		ob(A - T - 0.5, 6.42, 0.44, 0.44, () => {
			g.box(A - T - 0.5, 6.42, 0.44, 0.44, 0.5, 0, pal.woodFurn);
			g.box(A - T - 0.36, 6.55, 0.16, 0.16, 0.05, 0.5, pal.white);
			g.box(A - T - 0.33, 6.58, 0.1, 0.1, 0.24, 0.55, pal.lightF);
		}),
		ob(7.1, 6.95, A - T - 7.1, 1.72, () => {
			g.box(7.1, 6.95, A - T - 7.2, 1.72, 0.3, 0, pal.woodFurn);
			g.box(7.15, 7.0, 2.05, 1.62, 0.18, 0.3, pal.white);
			g.box(8.72, 7.1, 0.42, 0.66, 0.12, 0.48, pal.light);
			g.box(8.72, 7.86, 0.42, 0.66, 0.12, 0.48, pal.light);
			g.box(7.12, 6.97, 1.5, 1.68, 0.05, 0.48, pal.blanket2);
			g.box(8.5, 6.97, 0.14, 1.68, 0.052, 0.48, shade(pal.blanket2, 1.08));
			g.box(A - T - 0.12, 6.95, 0.12, 1.72, 0.95, 0, pal.woodFurn);
		}),
		ob(A - T - 0.5, 8.78, 0.44, 0.44, () => g.box(A - T - 0.5, 8.78, 0.44, 0.44, 0.5, 0, pal.woodFurn)),
		ob(3.85, A - T - 0.5, 0.42, 0.42, () => {
			g.box(3.9, A - T - 0.45, 0.32, 0.32, 0.36, 0, pal.pot);
			g.box(3.82, A - T - 0.53, 0.48, 0.48, 0.3, 0.36, pal.plant);
			g.box(3.9, A - T - 0.45, 0.32, 0.32, 0.26, 0.66, shade(pal.plant, 1.08));
		})
	];
	for (const o2 of depthSort(objs)) o2.draw();

	// front walls, cut low, last
	g.box(A - T, T, T, A - 2 * T, LOW, 0, pal.wall);
	g.box(T, A - T, A - T, T, LOW, 0, pal.wall);

	return g.faces;
}

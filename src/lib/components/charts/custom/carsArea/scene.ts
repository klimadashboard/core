// $lib/components/charts/custom/carsArea/scene.ts
//
// Isometric drawings for the carsArea chart, three stages of the same comparison:
//   1. one parking stall          ≈ the children's room
//   2. 8 stalls (low-poly cars)   ≈ a furnished average apartment (92.2 m²)
//   3. all cars of the region     ≈ a square over the largest town of the region
// Stages 1 and 2 are true to scale in metres (both drawings of a stage share one scale).
//
// Each drawing is a flat, back-to-front list of SVG polygons (2-point polygons are
// detail lines), so the component only loops over it.

import { STALL_W, STALL_D, SQM_PER_APARTMENT } from './config';

type Pt = [number, number];
type V3 = [number, number, number];
type Face = { p: string; fill: string; opacity: number; stroke: string; sw: number };
type Palette = (typeof PALETTE)['light'];

const PALETTE = {
	light: {
		edge: '#A3A6AB', wall: '#E7E7E7', wood: '#F3F1ED', tile: '#ECEEF0',
		white: '#FAFAFA', light: '#E3E3E3', mid: '#C9CBCE', dark: '#4B5058',
		glass: '#5C6670', winGlass: '#CFD9E2', frame: '#FFFFFF', fabric: '#CDD0D4',
		fabricLight: '#E2E4E7', rug: '#E2DED7', woodFurn: '#D8CDBE',
		pot: '#D6C7B5', blanket: '#C3CFDB', blanket2: '#D3D6DB',
		asphalt: '#D6D7D9', marking: '#FFFFFF', car: '#F2F2F2', tire: '#2B2F35', hub: '#B8BCC2',
		lightF: '#F4F8FC', lightR: '#E0453C', lightHousing: '#6B1A1A', plate: '#FFFFFF', house: '#F4F4F5', shadowOpacity: 0.1
	},
	dark: {
		edge: '#121417', wall: '#6B7079', wood: '#3A3B40', tile: '#33373D',
		white: '#C9CDD3', light: '#A9AEB6', mid: '#8A9099', dark: '#22262C',
		glass: '#2E3642', winGlass: '#3D4A5A', frame: '#9AA0A8', fabric: '#7D838C',
		fabricLight: '#959BA4', rug: '#45484F', woodFurn: '#8B8178',
		pot: '#8C7E70', blanket: '#5F7287', blanket2: '#7A808A',
		asphalt: '#3A3E45', marking: '#8A9099', car: '#B9BEC6', tire: '#111317', hub: '#7A808A',
		lightF: '#E3EAF2', lightR: '#D0483F', lightHousing: '#4A1515', plate: '#D1D5DB', house: '#B9BEC6', shadowOpacity: 0.35
	}
};

// ---------------------------------------------------------------------------
// Dimensions (metres)
// ---------------------------------------------------------------------------
const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;

const CAR_L = 4.284;
const CAR_W = 1.789;
const CAR_H = 1.456;

const APT = Math.sqrt(SQM_PER_APARTMENT); // 9.6 m x 9.6 m
const ROOM_H = 2.6; // back walls; front + interior walls are cut low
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
const KIDS_D = APT - Y2;

/** Floor area of the children's room (≈ one parking stall) */
export const KIDS_AREA = KIDS_X * KIDS_D;

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------
const project = (o: Pt, s: number, x: number, y: number, z: number): Pt => [
	o[0] + (x - y) * COS * s,
	o[1] + (x + y) * SIN * s - z * s
];

const shade = (hex: string, f: number) => {
	const n = parseInt(hex.slice(1), 16);
	return (
		'#' +
		[(n >> 16) & 255, (n >> 8) & 255, n & 255]
			.map((v) => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0'))
			.join('')
	);
};

class Painter {
	faces: Face[] = [];
	constructor(
		private o: Pt,
		private s: number,
		readonly pal: Palette,
		readonly accent: string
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

	/** Floor of a room: wood gets boards, `tint` marks the children's room */
	floor(x: number, y: number, w: number, d: number, c: string, tint = false) {
		const rect = (z: number): V3[] => [[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]];
		this.quad(rect(0), c);
		if (tint) this.quad(rect(0.001), this.accent, 0.18, true);
		if (c === this.pal.wood)
			for (let gx = x + 0.6; gx < x + w - 0.1; gx += 0.6)
				this.line([gx, y + 0.02, 0], [gx, y + d - 0.02, 0], shade(c, 0.93), 0.6);
	}

	/** Window on the inner face of a back wall: 'x' = wall along x (plane y = T), 'y' = along y */
	window(axis: 'x' | 'y', a0: number, a1: number, z0: number, z1: number) {
		const pt = (u: number, z: number): V3 => (axis === 'x' ? [u, T + 0.003, z] : [T + 0.003, u, z]);
		const i = 0.07;
		this.quad([pt(a0, z0), pt(a1, z0), pt(a1, z1), pt(a0, z1)], this.pal.frame);
		this.quad([pt(a0 + i, z0 + i), pt(a1 - i, z0 + i), pt(a1 - i, z1 - i), pt(a0 + i, z1 - i)], this.pal.winGlass);
		this.line(pt((a0 + a1) / 2, z0 + i), pt((a0 + a1) / 2, z1 - i), this.pal.frame, 2);
		if (axis === 'x') this.box(a0 - 0.05, T, a1 - a0 + 0.1, 0.12, 0.03, z0 - 0.03, this.pal.white);
		else this.box(T, a0 - 0.05, 0.12, a1 - a0 + 0.1, 0.03, z0 - 0.03, this.pal.white);
	}

	/** Four legs and a top */
	table(x: number, y: number, w: number, d: number, h: number, c: string) {
		const L = 0.05;
		const leg = shade(c, 0.8);
		for (const [lx, ly] of [[x + 0.04, y + 0.04], [x + w - 0.09, y + 0.04], [x + 0.04, y + d - 0.09], [x + w - 0.09, y + d - 0.09]])
			this.box(lx, ly, L, L, h - 0.04, 0, leg);
		this.box(x, y, w, d, 0.04, h - 0.04, c);
	}

	/** Chair with its backrest on side n | s */
	chair(x: number, y: number, back: 'n' | 's', c: string) {
		const W = 0.42;
		const leg = shade(c, 0.75);
		for (const [dx, dy] of [[0.03, 0.03], [W - 0.07, 0.03], [0.03, W - 0.07], [W - 0.07, W - 0.07]])
			this.box(x + dx, y + dy, 0.04, 0.04, 0.44, 0, leg);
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
const ob = (x: number, y: number, w: number, d: number, draw: () => void): Obj => ({ x, y, w, d, draw });
function drawSorted(objs: Obj[]) {
	const n = objs.length;
	const behind = (a: Obj, b: Obj) => a.x + a.w <= b.x + 1e-6 || a.y + a.d <= b.y + 1e-6;
	const deps = objs.map(() => [] as number[]);
	for (let i = 0; i < n; i++)
		for (let j = 0; j < n; j++)
			if (i !== j && behind(objs[j], objs[i]) && !behind(objs[i], objs[j])) deps[i].push(j);
	const done = new Set<number>();
	while (done.size < n) {
		let progressed = false;
		for (let i = 0; i < n; i++) {
			if (!done.has(i) && deps[i].every((j) => done.has(j))) {
				done.add(i);
				objs[i].draw();
				progressed = true;
			}
		}
		if (!progressed) {
			for (let i = 0; i < n; i++) {
				if (!done.has(i)) {
					done.add(i);
					objs[i].draw();
				}
			}
		}
	}
}

// ---------------------------------------------------------------------------
// Parking: low-poly compact hatchback with VW Golf 8 dimensions
// ---------------------------------------------------------------------------
type Profile = [number, number][];
// Side profiles (length, height) with the nose at 0, extruded across the width
const BODY: Profile = [[0, 0.3], [0, 0.68], [0.22, 0.8], [1.2, 0.93], [4.15, 0.97], [CAR_L, 0.86], [CAR_L, 0.3]];
const CABIN: Profile = [[1.2, 0.93], [2.05, CAR_H - 0.04], [3.55, CAR_H], [4.0, 1.3], [4.15, 0.97]];
const CABIN_GLASS = [0, 2]; // windscreen + rear window
const SIDE_WIN: Profile = [[1.42, 0.99], [2.1, 1.38], [3.45, 1.4], [3.85, 1.25], [3.9, 0.99]];
const WHEELS = [0.86, 0.86 + 2.62]; // wheelbase 2.62 m

function drawCar(g: Painter, x0: number, y0: number, flip: boolean, red: boolean) {
	const { pal } = g;
	const Y = (l: number) => y0 + (flip ? CAR_L - l : l);
	const base = red ? g.accent : pal.car;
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

	// the end facing the viewer (Golf 8 style): slim LED headlights joined by a light
	// strip, or flat tail lights; both wrap round the corner onto the visible flank
	const ye = y0 + CAR_L + 0.004;
	const xr = x0 + CAR_W; // right corner
	const end = (pts: [number, number][], c: string) => g.quad(pts.map(([x, z]) => [x, ye, z] as V3), c, 1, true);
	const flank = (l0: number, l1: number, z0: number, z1: number, c: string) =>
		g.quad([[fx, Y(l0), z0], [fx, Y(l1), z0], [fx, Y(l1), z1], [fx, Y(l0), z1]], c, 1, true);
	const plate = (z: number) => end([[x0 + CAR_W / 2 - 0.26, z], [x0 + CAR_W / 2 + 0.26, z], [x0 + CAR_W / 2 + 0.26, z + 0.11], [x0 + CAR_W / 2 - 0.26, z + 0.11]], pal.plate);
	if (flip) {
		// headlights taper towards the middle; thin daytime-running-light strip in between
		end([[x0 + 0.06, 0.585], [x0 + 0.5, 0.605], [x0 + 0.56, 0.665], [x0 + 0.06, 0.665]], pal.lightF);
		end([[xr - 0.5, 0.605], [xr - 0.06, 0.585], [xr - 0.06, 0.665], [xr - 0.56, 0.665]], pal.lightF);
		end([[x0 + 0.56, 0.648], [xr - 0.56, 0.648], [xr - 0.56, 0.662], [x0 + 0.56, 0.662]], pal.lightF);
		flank(0.004, 0.3, 0.6, 0.665, pal.lightF); // nose is at l = 0
		end([[x0 + 0.4, 0.31], [xr - 0.4, 0.31], [xr - 0.4, 0.37], [x0 + 0.4, 0.37]], pal.dark); // air intake
		plate(0.41);
	} else {
		// flat tail lights: dark red housing with a brighter light band
		for (const [a, b] of [[x0 + 0.06, x0 + 0.6], [xr - 0.6, xr - 0.06]]) {
			end([[a, 0.7], [b, 0.7], [b, 0.8], [a, 0.8]], pal.lightHousing);
			end([[a + 0.03, 0.735], [b - 0.03, 0.735], [b - 0.03, 0.765], [a + 0.03, 0.765]], pal.lightR);
		}
		flank(CAR_L - 0.004, CAR_L - 0.32, 0.7, 0.8, pal.lightHousing);
		flank(CAR_L - 0.004, CAR_L - 0.28, 0.735, 0.765, pal.lightR);
		plate(0.45);
	}
	g.box(x0 + CAR_W, Y(1.9) - 0.09, 0.13, 0.18, 0.1, 0.92, shade(base, 0.9)); // mirror
	for (const wc of WHEELS) {
		const ring = (r: number, dx: number) =>
			Array.from({ length: 10 }, (_, k) => {
				const a = (k / 10) * Math.PI * 2;
				return [x0 + CAR_W + dx, Y(wc + Math.cos(a) * r), 0.33 + Math.sin(a) * r] as V3;
			});
		g.quad(ring(0.33, 0.01), pal.tire, 1, true);
		g.quad(ring(0.17, 0.015), pal.hub, 1, true);
	}
}

/** Lot of cols x rows stalls; the stall `red` is highlighted (≈ children's room) */
function drawLot(g: Painter, cols: number, rows: number, red: { r: number; c: number }) {
	const { pal } = g;
	const W = cols * STALL_W;
	const D = rows * STALL_D;
	g.quad([[0, 0, 0], [W, 0, 0], [W, D, 0], [0, D, 0]], pal.asphalt);
	g.quad(
		[[red.c * STALL_W, red.r * STALL_D, 0.001], [(red.c + 1) * STALL_W, red.r * STALL_D, 0.001], [(red.c + 1) * STALL_W, (red.r + 1) * STALL_D, 0.001], [red.c * STALL_W, (red.r + 1) * STALL_D, 0.001]],
		g.accent,
		0.22,
		true
	);
	// bay markings (in paint order, so the cars cover them)
	for (let i = 0; i <= cols; i++) g.line([i * STALL_W, 0, 0], [i * STALL_W, D, 0], pal.marking, 2);
	for (let r = 1; r < rows; r++) g.line([0, r * STALL_D, 0], [W, r * STALL_D, 0], pal.marking, 2);
	// back row faces away (nose to the back), the front row faces the viewer
	const cars: { x: number; y: number; flip: boolean; red: boolean }[] = [];
	for (let r = 0; r < rows; r++)
		for (let c = 0; c < cols; c++) {
			const back = rows > 1 && r === 0;
			cars.push({
				x: c * STALL_W + (STALL_W - CAR_W) / 2,
				y: back ? 0.42 : (r + 1) * STALL_D - 0.42 - CAR_L,
				flip: !back,
				red: r === red.r && c === red.c
			});
		}
	cars.sort((a, b) => a.x + a.y - (b.x + b.y));
	for (const k of cars) drawCar(g, k.x, k.y, k.flip, k.red);
}

// ---------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------
/** Children's room furniture, relative to the room's back corner (ox, oy) */
function kidsFurniture(g: Painter, ox: number, oy: number): Obj[] {
	const { pal } = g;
	const KW = KIDS_X;
	const back = oy + KIDS_D - T; // inner face of the front wall
	return [
		ob(ox + 0.95, oy + 0.35, 1.35, 1.05, () => g.box(ox + 0.95, oy + 0.35, 1.35, 1.05, 0.012, 0, pal.rug)),
		ob(ox + T + 0.08, oy + 1.1, 1.02, 2.1, () => {
			g.box(ox + T + 0.08, oy + 1.1, 1.02, 2.1, 0.28, 0, pal.woodFurn);
			g.box(ox + T + 0.08, oy + 1.1, 1.02, 0.07, 0.72, 0, pal.woodFurn);
			g.box(ox + T + 0.13, oy + 1.17, 0.92, 1.98, 0.15, 0.28, pal.white);
			g.box(ox + T + 0.25, oy + 1.22, 0.68, 0.38, 0.1, 0.43, pal.light);
			g.box(ox + T + 0.1, oy + 1.78, 0.98, 1.38, 0.05, 0.43, pal.blanket);
			g.box(ox + T + 0.1, oy + 1.78, 0.98, 0.1, 0.052, 0.43, shade(pal.blanket, 1.1));
		}),
		ob(ox + KW - 0.48, oy + 0.2, 0.36, 0.95, () => {
			g.box(ox + KW - 0.48, oy + 0.2, 0.36, 0.95, 1.3, 0, pal.white);
			for (const z of [0.42, 0.85]) g.box(ox + KW - 0.48, oy + 0.2, 0.36, 0.95, 0.02, z, pal.light);
			g.box(ox + KW - 0.45, oy + 0.3, 0.3, 0.18, 0.28, 0.87, pal.blanket);
			g.box(ox + KW - 0.45, oy + 0.55, 0.3, 0.12, 0.24, 0.87, pal.mid);
			g.box(ox + KW - 0.45, oy + 0.35, 0.3, 0.3, 0.2, 0.44, pal.pot);
		}),
		ob(ox + 1.75, back - 1.2, 0.45, 0.45, () => g.chair(ox + 1.75, back - 1.2, 'n', pal.blanket2)),
		ob(ox + 1.5, back - 0.62, 1.1, 0.58, () => {
			g.table(ox + 1.5, back - 0.62, 1.1, 0.58, 0.72, pal.white);
			g.box(ox + 2.25, back - 0.5, 0.14, 0.14, 0.32, 0.72, pal.dark);
			g.box(ox + 1.65, back - 0.5, 0.36, 0.26, 0.03, 0.72, pal.blanket);
		})
	];
}

/** The children's room on its own (stage 1) */
function drawKidsRoom(g: Painter) {
	const { pal } = g;
	g.floor(0, 0, KIDS_X, KIDS_D, pal.wood, true);
	g.box(0, 0, KIDS_X, T, ROOM_H, 0, pal.wall);
	g.box(0, T, T, KIDS_D - T, ROOM_H, 0, pal.wall);
	g.window('y', 1.2, 2.6, 0.95, 2.15);
	drawSorted(kidsFurniture(g, 0, 0));
	g.box(KIDS_X - T, T, T, KIDS_D - 2 * T, LOW, 0, pal.wall);
	g.box(T, KIDS_D - T, KIDS_X - T, T, LOW, 0, pal.wall);
}

/** The furnished average apartment (stage 2) */
function drawApartment(g: Painter) {
	const { pal } = g;
	const A = APT;

	g.floor(0, 0, LIVING_X, Y1, pal.wood);
	g.floor(LIVING_X, 0, A - LIVING_X, Y1, pal.tile);
	g.floor(0, Y1, BATH_X, Y2 - Y1, pal.tile);
	g.floor(BATH_X, Y1, WC_X - BATH_X, Y2 - Y1, pal.wood);
	g.floor(WC_X, Y1, A - WC_X, Y2 - Y1, pal.tile);
	g.floor(0, Y2, KIDS_X, KIDS_D, pal.wood, true);
	g.floor(KIDS_X, Y2, A - KIDS_X, KIDS_D, pal.wood);

	// back walls with windows
	g.box(0, 0, A, T, ROOM_H, 0, pal.wall);
	g.window('x', 1.5, 2.9, 0.95, 2.15);
	g.window('x', 7.0, 8.3, 1.25, 2.15);
	g.box(0, T, T, A - T, ROOM_H, 0, pal.wall);
	g.window('y', 0.9, 2.3, 0.95, 2.15);
	g.window('y', 4.75, 5.5, 1.5, 2.15);
	g.window('y', 7.4, 8.8, 0.95, 2.15);

	const wall = (x: number, y: number, w: number, d: number) => ob(x, y, w, d, () => g.box(x, y, w, d, MID, 0, pal.wall));
	const wallX = (x: number, y0: number, y1: number) => wall(x - T / 2, y0, T, y1 - y0);
	const wallY = (y: number, x0: number, x1: number) => wall(x0, y - T / 2, x1 - x0, T);

	drawSorted([
		// interior walls with door openings
		wallY(Y1, T, 3.6), wallY(Y1, 4.5, 6.0), wallY(Y1, 6.9, A - T),
		wallY(Y2, T, 2.9), wallY(Y2, 3.55, 4.6), wallY(Y2, 5.5, A - T),
		wallX(LIVING_X, T, 1.2), wallX(LIVING_X, 3.2, Y1 - T / 2),
		wallX(BATH_X, Y1 + T / 2, 4.5), wallX(BATH_X, 5.3, Y2 - T / 2),
		wallX(WC_X, Y1 + T / 2, 4.7), wallX(WC_X, 5.5, Y2 - T / 2),
		wallX(KIDS_X, Y2 + T / 2, A - T),

		// living: rug, sofa, coffee table (kept sparse so the rooms read at small sizes)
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

		// kitchen: base units, worktop, sink, hob, wall unit, fridge, table with two chairs
		ob(5.6, T, 3.12, 0.62, () => {
			g.box(5.6, T, 3.12, 0.6, 0.86, 0, pal.white);
			for (const gx of [6.22, 6.84, 7.46, 8.08]) g.line([gx, T + 0.603, 0.06], [gx, T + 0.603, 0.8], pal.mid, 0.8);
			g.box(5.58, T, 3.16, 0.64, 0.04, 0.86, pal.mid);
			g.box(5.95, 0.32, 0.6, 0.4, 0.006, 0.9, pal.light);
			g.box(6.22, 0.23, 0.05, 0.05, 0.26, 0.9, pal.dark);
			g.box(7.35, 0.3, 0.62, 0.48, 0.006, 0.9, pal.dark);
			g.box(5.6, T, 1.3, 0.35, 0.72, 1.45, pal.white);
		}),
		ob(8.76, T, 0.64, 0.66, () => {
			g.box(8.76, T, 0.64, 0.66, 1.9, 0, pal.white);
			g.line([8.78, T + 0.663, 1.2], [9.38, T + 0.663, 1.2], pal.mid, 0.8);
		}),
		ob(7.05, 1.52, 0.42, 0.42, () => g.chair(7.05, 1.52, 'n', pal.woodFurn)),
		ob(7.75, 1.52, 0.42, 0.42, () => g.chair(7.75, 1.52, 'n', pal.woodFurn)),
		ob(6.75, 2.0, 1.45, 0.88, () => g.table(6.75, 2.0, 1.45, 0.88, 0.74, pal.woodFurn)),

		// bath: shower with glass, vanity with basin; WC: toilet
		ob(T + 0.05, Y1 + 0.15, 1.0, 1.0, () => {
			g.box(T + 0.05, Y1 + 0.15, 0.95, 0.95, 0.07, 0, pal.white);
			g.box(T + 0.98, Y1 + 0.15, 0.03, 0.97, 1.9, 0, pal.winGlass, 0.45);
			g.box(T + 0.05, Y1 + 1.09, 0.96, 0.03, 1.9, 0, pal.winGlass, 0.45);
		}),
		ob(1.55, Y1 + 0.12, 0.95, 0.5, () => {
			g.box(1.55, Y1 + 0.12, 0.95, 0.48, 0.8, 0, pal.woodFurn);
			g.box(1.53, Y1 + 0.12, 0.99, 0.5, 0.05, 0.8, pal.white);
			g.box(1.78, Y1 + 0.2, 0.5, 0.32, 0.004, 0.85, pal.light);
		}),
		ob(A - T - 0.7, Y1 + 0.55, 0.7, 0.5, () => {
			g.box(A - T - 0.66, Y1 + 0.6, 0.46, 0.38, 0.4, 0, pal.white);
			g.box(A - T - 0.2, Y1 + 0.58, 0.2, 0.42, 0.82, 0, pal.white);
		}),

		// children's room (same furniture as stage 1)
		...kidsFurniture(g, 0, Y2),

		// parents: wardrobe, double bed
		ob(5.75, Y2 + 0.12, 1.45, 0.62, () => {
			g.box(5.75, Y2 + 0.12, 1.45, 0.62, 1.95, 0, pal.white);
			g.line([6.475, Y2 + 0.743, 0.05], [6.475, Y2 + 0.743, 1.9], pal.mid, 0.8);
		}),
		ob(7.1, 6.95, A - T - 7.1, 1.72, () => {
			g.box(7.1, 6.95, A - T - 7.2, 1.72, 0.3, 0, pal.woodFurn);
			g.box(7.15, 7.0, 2.05, 1.62, 0.18, 0.3, pal.white);
			g.box(8.72, 7.1, 0.42, 0.66, 0.12, 0.48, pal.light);
			g.box(8.72, 7.86, 0.42, 0.66, 0.12, 0.48, pal.light);
			g.box(7.12, 6.97, 1.5, 1.68, 0.05, 0.48, pal.blanket2);
			g.box(A - T - 0.12, 6.95, 0.12, 1.72, 0.95, 0, pal.woodFurn);
		})
	]);

	// front walls, cut low, last
	g.box(A - T, T, T, A - 2 * T, LOW, 0, pal.wall);
	g.box(T, A - T, A - T, T, LOW, 0, pal.wall);
}

// ---------------------------------------------------------------------------
// Stages 1 and 2
// ---------------------------------------------------------------------------
type Item = { w: number; d: number; h: number; draw: (g: Painter) => void };

export function buildStages(boxW: number, boxH: number, dark: boolean, accent: string) {
	const pal = dark ? PALETTE.dark : PALETTE.light;
	const stages: [Item, Item][] = [
		[
			{ w: STALL_W, d: STALL_D, h: CAR_H, draw: (g) => drawLot(g, 1, 1, { r: 0, c: 0 }) },
			{ w: KIDS_X, d: KIDS_D, h: ROOM_H, draw: drawKidsRoom }
		],
		[
			{ w: 4 * STALL_W, d: 2 * STALL_D, h: CAR_H, draw: (g) => drawLot(g, 4, 2, { r: 1, c: 0 }) },
			{ w: APT, d: APT, h: ROOM_H, draw: drawApartment }
		]
	];
	// one scale per stage, so both drawings of a stage compare true to size
	return stages.map((pair) => {
		const isoW = (it: Item) => (it.w + it.d) * COS;
		const isoH = (it: Item) => (it.w + it.d) * SIN + it.h;
		const s = 0.94 * Math.min(...pair.map((it) => Math.min(boxW / isoW(it), boxH / isoH(it))));
		const [top, bottom] = pair.map((it) => {
			const o: Pt = [(boxW - isoW(it) * s) / 2 + it.d * COS * s, (boxH - isoH(it) * s) / 2 + it.h * s];
			const g = new Painter(o, s, pal, accent);
			it.draw(g);
			return g.faces;
		});
		return { top, bottom };
	});
}

// ---------------------------------------------------------------------------
// Stage 3: the parking area as a lot over a real town, drawn like stages 1 and 2:
// the town as an isometric ground plate, the parking area as an asphalt slab on it
// ---------------------------------------------------------------------------
const KM_PER_DEG_LAT = 110.57;
const KM_PER_DEG_LON = 111.32;

/**
 * Town outline (GeoJSON MultiPolygon, [lon, lat]) with a square of `squareKm2` around its
 * centre. Local equirectangular projection in km (x east, y south), so plate and lot share one
 * true scale. Returns the faces and where the lot's top face sits on screen (for its label).
 */
export function buildCityMap(
	boxW: number,
	boxH: number,
	dark: boolean,
	accent: string,
	city: { center: [number, number]; outline: number[][][][] },
	squareKm2: number
) {
	const pal = dark ? PALETTE.dark : PALETTE.light;
	const [lon0, lat0] = city.center;
	const kx = KM_PER_DEG_LON * Math.cos((lat0 * Math.PI) / 180);
	const toKm = ([lon, lat]: number[]): Pt => [(lon - lon0) * kx, (lat0 - lat) * KM_PER_DEG_LAT];

	// outer rings only: enclaves don't matter at this size
	const rings = city.outline.map((poly) => poly[0].map(toKm));
	const L = Math.sqrt(squareKm2);
	const half = L / 2;
	const pts = [...rings.flat(), [-half, -half] as Pt, [half, half] as Pt];
	const span = Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]));
	const plate = span * 0.0175; // thickness of the ground plate
	const slab = Math.max(span * 0.012, L * 0.04); // height of the parking lot

	// fit the iso drawing (plate bottom to lot top) to the width, at most boxH high; room above
	// for a label over a small lot and below for the town's name
	const PAD_T = 22;
	const PAD_B = 22;
	const isoX = (p: Pt) => (p[0] - p[1]) * COS;
	const isoY = (p: Pt, z: number) => (p[0] + p[1]) * SIN - z;
	const xs = pts.map(isoX);
	const ys = [...pts.map((p) => isoY(p, -plate)), ...pts.map((p) => isoY(p, slab))];
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const s = Math.min((0.96 * boxW) / (x1 - x0), (boxH - PAD_T - PAD_B) / (y1 - y0));
	const o: Pt = [(boxW - (x1 - x0) * s) / 2 - x0 * s, PAD_T - y0 * s];
	const height = Math.ceil(PAD_T + (y1 - y0) * s + PAD_B);
	const g = new Painter(o, s, pal, accent);

	// ground plate, a cool grey that sets off the warm lot but still reads against the card:
	// side walls first (only the front ones stay visible), then the top
	const plateTop = dark ? '#3A404A' : '#DDE1E7';
	const side = shade(plateTop, dark ? 0.7 : 0.86);
	for (const r of rings) {
		for (let i = 0; i < r.length - 1; i++) {
			const [a, b] = [r[i], r[i + 1]];
			g.quad([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], -plate], [a[0], a[1], -plate]], side, 1, true);
		}
	}
	for (const r of rings) g.quad(r.map(([x, y]) => [x, y, 0] as V3), plateTop);
	const cityFaces = g.faces.length;

	// soft shadow of the lot on the town: a few stacked squares, growing and fading towards
	// the back right, so the lot seems to float a little above the plate
	const sh = L * 0.09;
	for (const k of [1, 0.66, 0.33]) {
		const e = sh * k;
		g.quad(
			[[-half + e * 0.4, -half + e * 0.4, 0], [half + e, -half + e * 0.4, 0], [half + e, half + e, 0], [-half + e * 0.4, half + e, 0]],
			'#000000',
			dark ? 0.22 : 0.1,
			true
		);
	}
	const shadowFaces = g.faces.length;

	// parking lot: a slab in the car colour with a light rim on its top face
	g.box(-half, -half, L, L, slab, 0, accent);
	const rim = shade(accent, dark ? 1.15 : 1.6);
	const c: V3[] = [[-half, -half, slab], [half, -half, slab], [half, half, slab], [-half, half, slab]];
	for (let i = 0; i < 4; i++) g.line(c[i], c[(i + 1) % 4], rim, 1.2);

	// screen positions: the lot's top face (for its label) and a spot on the plate in front of
	// the lot (for the town's name)
	const top = project(o, s, -half, -half, slab);
	const [cx, cy] = project(o, s, 0, 0, slab);
	const front = project(o, s, half, half, 0);
	return {
		// split so the lot and its shadow can be animated on their own
		faces: g.faces.slice(0, cityFaces),
		shadow: g.faces.slice(cityFaces, shadowFaces),
		lot: g.faces.slice(shadowFaces),
		height,
		label: { cx, cy, top: top[1], width: 2 * L * COS * s, km: L },
		name: { x: front[0], y: front[1] + 16 }
	};
}

<script lang="ts">
	import { createRegionSwitch } from '$lib/utils/regionSwitch';
	import { graphicColor, graphicLineVars } from '$lib/utils/themedColor';
	import { regionPhrases } from '$lib/utils/regionPhrase';
	import type { ChartData } from '$lib/components/charts/types';
	import type { Region } from '$lib/utils/getRegion';
	import ChartSettings from '$lib/components/charts/ChartSettings.svelte';
	import RegionDrilldown from '$lib/components/charts/RegionDrilldown.svelte';
	import { RangeSlider } from '$lib/components/ui';
	import { hasDrilldown } from '$lib/utils/regionTree';
	import {
		IconBuildingFactory2,
		IconHome,
		IconCategory,
		IconCheck
	} from '@tabler/icons-svelte-runes';
	import { formatNumber } from '$lib/utils/formatters';
	import {
		fetchData,
		buildChartData,
		USES,
		PART_LABELS,
		FOOTBALL_PITCH_HA,
		COARSE_BELOW_HA,
		formatHa,
		formatHaPerDay,
		formatPitchesPerDay,
		formatFactor,
		type LandUseMosaicData
	} from './config';
	import { layoutMosaic, type MosaicCell, type MosaicWedge, type Point } from './layout';

	export let region: Region | null = null;
	export let onChartData: ((data: ChartData | null) => void) | undefined = undefined;

	const R = 300; // mosaic radius in layout units
	const MAX_H = 460; // px, height of the figure in the wide layout at most
	const MAX_RADII = 250; // px, both circles' radii together at most (wide layout), so a large target circle doesn't blow up the figure
	const TARGET_COLOR = '#5C9A6C';
	const TONES = [0.82, 1.0, 1.12, 0.92, 1.2, 1.05, 0.96, 1.16];
	/** Hex colour with every channel scaled by `f` (like CSS brightness, but only on the fill) */
	function shade(hex: string, f: number) {
		const ch = (i: number) =>
			Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * f))
				.toString(16)
				.padStart(2, '0');
		return `#${ch(1)}${ch(3)}${ch(5)}`;
	}
	const COLOR = Object.fromEntries(USES.map((u) => [u.key, u.color]));
	/** Light tones fall under 3:1 on white (1.4.11): there they are darkened, keeping the hue */
	const cellFillVars = (fill: string) =>
		`--cell-fill: ${graphicColor(fill, 'light') ?? fill}; --cell-fill-dark: ${graphicColor(fill, 'dark') ?? fill};`;
	const ICON = {
		industry: IconBuildingFactory2,
		residential: IconHome,
		other: IconCategory
	} as const;

	let data: LandUseMosaicData | null = null;
	let loading = true;
	let error: string | null = null;
	let width = 0;
	let tip: { wedge: MosaicWedge; cell: MosaicCell; x: number; y: number } | null = null;
	let figEl: HTMLDivElement;

	// --- Region switcher, as in the other regional charts
	const picked = createRegionSwitch();
	$: picked.follow(region);
	$: activeRegion = $picked ?? region;

	// Only offer the dropdown (and its settings row) where there is something to drill into
	let drillable = false;
	$: hasDrilldown(region, 'all').then((v) => (drillable = v));

	// --- Layout
	$: wedges = data
		? layoutMosaic(
				USES.map((u) => ({
					key: u.key,
					name: u.name,
					parts: data!.parts.map((p) => ({ id: p.id, name: p.name, value: p[u.key] }))
				})),
				R
			)
		: [];
	$: gross = wedges.reduce((a, w) => a + w.value, 0);
	$: partsLabel = PART_LABELS[data?.parts[0]?.layer ?? ''] ?? 'Teilregionen';
	// Target circle: same scale as the mosaic, so its area compares directly
	// The mosaic stands for the net Flächeninanspruchnahme (the target's measure), not the wedge sum
	// Target met: the target circle is the larger one, up to MAX_R2. Beyond that, or with no net
	// increase at all, it can't be to scale and the footnote says so
	const MAX_R2 = R * 1.6;
	$: met = !!data?.target2030 && data.net <= data.target2030;
	// To scale; infinite without a net increase
	$: r2Exact = data?.target2030 ? R * Math.sqrt(data.target2030 / Math.max(data.net, 0)) : 0;
	$: r2 = met ? Math.min(r2Exact, MAX_R2) : r2Exact;
	$: notToScale = met && r2Exact > MAX_R2;
	// Wide: the taller of the two circles sets the height
	$: RMAX = Math.max(R, r2);

	// Side by side on desktop (the target circle to the right), stacked below that (target below).
	// 640: the 56rem chart column of the region pages and every desktop card is wider.
	const WIDE_MIN = 640;
	$: wide = width >= WIDE_MIN;
	// Side by side comes in two forms. With room, the group names sit around the mosaic on leader
	// lines. Those labels keep their screen size, so with long labels on both sides (e.g. the
	// Metropolregion Nürnberg) they alone can be wider than the card: then the circles stay side by
	// side without them (the legend below names the groups) — never stacked, so the layout doesn't
	// change from one region or year to the next.

	// Headlines over the two circles, also used to estimate their width
	$: head = data
		? [
				data.net > 0
					? formatHaPerDay(data.net, data.days, [data.target2030 ?? 0])
					: 'Netto kein Flächenzuwachs',
				data.net > 0
					? `≈ ${formatPitchesPerDay(data.net, data.days)}`
					: `Zuwächse: ${formatHa(gross)}`,
				`Neuinanspruchnahme in ${data.year}: ${formatHa(data.net)}`
			]
		: ['', '', ''];
	$: tHead = data?.target2030
		? [
				formatHaPerDay(data.target2030, data.days, [Math.max(data.net, 0)]),
				`≈ ${formatPitchesPerDay(data.target2030, data.days)}`,
				`Anteil am Bundesziel 2030: ${formatHa(data.target2030)}`
			]
		: null;
	/** Half the width of a headline block (22 px title, 14 px lines), estimated, in screen px */
	const halfPx = (lines: string[]) =>
		Math.max(lines[0].length * 22 * 0.55, ...lines.slice(1).map((l) => l.length * 14 * 0.5)) / 2;
	$: headHalfPx = halfPx(head);
	// Half the target headline, plus a margin, in screen px (0 without a target)
	$: tHalf = tHead ? halfPx(tHead) + 12 : 0;

	// Room left of the mosaic for the labels on their leader lines: at least 320, more when a
	// left-hand label is wider (labels keep their screen size, so this depends on k too)
	$: leftFor = (kk: number) =>
		Math.max(320, ...placeLabels(kk).filter((l) => l.dir < 0).map((l) => -l.end - R + kk * 8));
	$: GAP = 250; // between the two rings, side by side with labels
	// Smallest k (largest drawing): the figure at most MAX_H high, the two circles at most MAX_RADII
	$: kHeight = Math.max((2 * RMAX + 120) / (MAX_H - 96), (R + r2) / MAX_RADII);

	// With labels: extra room between the circles so the right-hand labels clear the target circle
	// and its headline. Labels keep their screen size, so this depends on k, and k on W: iterate.
	// null when the labels don't fit the card at any scale.
	$: labelledW = (() => {
		if (!wide || !width) return null;
		const at = (kk: number) =>
			leftFor(kk) +
			Math.max(2 * R + GAP + 2 * r2 + 40, 2 * R + GAP + r2 + tHalf * kk) +
			gapFor(kk);
		let kk = kHeight;
		for (let i = 0; i < 8; i++) kk = Math.max(at(kk) / width, kHeight);
		// Settled when the figure at this scale fits the width; otherwise the fixed-size parts
		// outgrow it and the scale would keep growing (the drawing shrinking towards a dot).
		// Also dropped when the labels would shrink the circles by more than a fifth: the circles
		// are the point, the legend names the groups too.
		return at(kk) <= kk * width * 1.02 && kk <= kHeight * 1.25 ? at(kk) : null;
	})();
	$: showLabels = labelledW != null;

	// Without labels: left of the mosaic, between the centres, right of the target, in SVG units
	// at scale kk. Each side takes its ring or half its headline, whichever is wider; between the
	// circles there is room for the "x-mal" text (150 px) and the headlines don't touch.
	$: compact = (kk: number) => {
		const left = Math.max(R + 22, headHalfPx * kk) + 8 * kk;
		const dist = !r2
			? 0
			: Math.max(
					R + r2 + 140,
					R + r2 + 36 + 150 * kk,
					(headHalfPx + tHalf + 12) * kk, // both headlines above the circles
					R + 18 + (tHalf + 12) * kk // a small target's headline beside the mosaic's ring
				);
		const right = r2 ? Math.max(r2 + 22, tHalf * kk) + 8 * kk : 0;
		return { left, dist, w: left + dist + right };
	};
	// Largest drawing (smallest k) whose width fits the card, at most as large as kHeight allows.
	// The width in screen px, compact(kk).w / kk, only shrinks as kk grows: bisect.
	$: compactK = (() => {
		if (!wide || showLabels || !width) return kHeight;
		const fits = (kk: number) => compact(kk).w / kk <= width;
		if (fits(kHeight)) return kHeight;
		let lo = kHeight,
			hi = kHeight * 2;
		while (!fits(hi) && hi < kHeight * 64) hi *= 2;
		for (let i = 0; i < 30; i++) {
			const mid = (lo + hi) / 2;
			if (fits(mid)) hi = mid;
			else lo = mid;
		}
		return hi;
	})();

	// Stacked: as wide as the larger circle (a met target is drawn up to 1.6 times the mosaic)
	$: W = !wide ? 2 * (24 + RMAX) : showLabels ? labelledW! : compact(compactK).w;
	// Side by side: drawn width capped by those limits. Stacked: no wider than a phone column.
	$: figWidth = !wide
		? Math.min(width, 560)
		: showLabels
			? Math.min(width, W / kHeight)
			: W / compactK;
	// SVG units per screen pixel, so text keeps a readable size at any card width
	$: k = figWidth ? W / figWidth : 1;
	$: px = (n: number) => n * k;
	$: LABEL = !wide ? 24 + RMAX - R : showLabels ? leftFor(k) : compact(k).left - R;
	// Headline above each circle: actual increase on the left, the target on the right
	$: HEAD = px(wide ? 96 : 76);
	$: c1 = [LABEL + R, (wide ? RMAX : R) + 18 + HEAD + 12] as Point;
	$: c2 = (
		!wide
			? [c1[0], c1[1] + R + stackGap + r2]
			: [c1[0] + (showLabels ? R + GAP + gx + r2 : compact(k).dist), c1[1]]
	) as Point;
	// Stacked: between the two circles, holding the "x-mal" text, which keeps its screen size
	// (about 40 px high), so small screens need more than 150
	$: stackGap = Math.max(150, 36 + 60 * k);
	$: H = wide
		? c1[1] + Math.max(RMAX + (showLabels ? 90 : 30), tBelow ? r2 + 18 + px(76) : 0)
		: c2[1] + (r2 || 0) + 18 + px(76);
	// Text inside the target circle only where it fits (very small targets: the headline says it)
	$: r2Px = r2 / k;

	/**
	 * Polygon with rounded corners: each corner is cut at `radius` along both edges (at most a
	 * third of the edge, so the many short edges along the circle stay smooth) and joined by a curve.
	 */
	function roundedPath(p: Point[], radius: number) {
		const n = p.length;
		const cut = (a: Point, b: Point, d: number): Point => {
			const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
			const t = Math.min(d, len / 3) / len;
			return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
		};
		let d = '';
		for (let i = 0; i < n; i++) {
			const prev = p[(i - 1 + n) % n],
				cur = p[i],
				next = p[(i + 1) % n];
			const a = cut(cur, prev, radius),
				b = cut(cur, next, radius);
			d += `${i ? 'L' : 'M'}${a[0]},${a[1]}Q${cur[0]},${cur[1]} ${b[0]},${b[1]}`;
		}
		return d + 'Z';
	}
	// Helpers that read reactive values (c1, wide, px, gross) are `$:` so the template re-runs them
	$: polar = (r: number, a: number): Point => [c1[0] + r * Math.cos(a), c1[1] + r * Math.sin(a)];
	const ha = (v: number) => formatHa(v, 'ha');
	const pct = (v: number, of: number) => `${formatNumber((v / of) * 100, 1)} %`;
	// Rendered width of each group label (name and share), in screen px, so its rule ends right after it
	let labelPx: Record<string, number> = {};
	// The further params only make Svelte call `update` (re-measure) when the text or scale changes
	function measure(node: SVGTextElement, [key]: [string, ...unknown[]]) {
		const run = () => {
			const w = node.getBBox().width / k; // SVG units to screen px, unaffected by CSS transforms
			if (w && Math.abs((labelPx[key] ?? 0) - w) > 0.5) labelPx = { ...labelPx, [key]: w };
		};
		requestAnimationFrame(run);
		return { update: () => requestAnimationFrame(run) };
	}

	// Band between the rings: S-curves, drawn along the axis c1 → c2 and rotated into place
	$: band = (() => {
		if (!r2) return null;
		const dist = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]);
		const angle = (Math.atan2(c2[1] - c1[1], c2[0] - c1[0]) * 180) / Math.PI;
		const R1 = R + 30,
			R2 = r2 + 30,
			a = Math.PI / 3;
		const sx = c1[0] + R1 * Math.cos(a),
			sy = R1 * Math.sin(a),
			ex = c1[0] + dist,
			ey = R2,
			mx = (sx + ex) / 2,
			cy = c1[1];
		const d =
			`M${sx},${cy - sy} C${mx},${cy - sy} ${mx},${cy - ey} ${ex},${cy - ey}` +
			` A${R2},${R2} 0 0 0 ${ex},${cy + ey}` +
			` C${mx},${cy + ey} ${mx},${cy + sy} ${sx},${cy + sy}` +
			` A${R1},${R1} 0 0 0 ${sx},${cy - sy}Z`;
		// Midway between the two rings, for the "x-mal" text
		const m = (R + 18 + dist - r2 - 18) / 2;
		const mid: Point = wide ? [c1[0] + m, cy] : [c1[0], c1[1] + m];
		return { d, angle, mid, gradTo: dist - r2 };
	})();

	// Group label direction: the wedge's middle, unless that falls into the band (wide layout, the
	// band leaves the circle at ±60°): then just below or above it, whichever the wedge reaches
	$: labelAngle = (w: MosaicWedge) => {
		const a = (w.a0 + w.a1) / 2,
			edge = Math.PI / 3 + 0.3;
		if (!wide || !r2 || Math.abs(a) >= Math.PI / 3 + 0.15) return a;
		if (w.a1 > edge) return Math.min(w.a1 - 0.15, edge);
		if (w.a0 < -edge) return Math.max(w.a0 + 0.15, -edge);
		return a;
	};

	/**
	 * Group labels (wide layout), relative to the mosaic's centre, for a given k: a diagonal from
	 * the arc to `elbow`, then a rule from `x0` to `end` with icon, name and share sitting on it.
	 */
	$: placeLabels = (kk: number) => {
		if (!wide || !data) return [];
		const p = (n: number) => n * kk;
		const labels = wedges.map((w) => {
			const a = labelAngle(w);
			const share = pct(w.value, gross);
			const textW = labelPx[w.key] ?? w.name.length * 10 + share.length * 7.5;
			return {
				key: w.key,
				a,
				dir: Math.cos(a) >= 0 ? 1 : -1,
				share,
				len: p(textW + 38), // with icon and gaps before the text
				ry: (R + 52) * Math.sin(a),
				dy: 0, // distance of the text block (above the rule) from the centre line
				ex: 0,
				x0: 0,
				end: 0
			};
		});
		// Labels on the same side and half that would sit on each other: the one nearer the
		// equator moves further toward it
		for (const dir of [1, -1])
			for (const top of [true, false]) {
				const g = labels
					.filter((l) => l.dir === dir && l.ry < 0 === top)
					.sort((x, y) => (top ? x.ry - y.ry : y.ry - x.ry));
				for (let i = 1; i < g.length; i++) {
					const lim = g[i - 1].ry + (top ? p(34) : -p(34));
					if (top ? g[i].ry < lim : g[i].ry > lim) g[i].ry = lim;
				}
			}
		for (const l of labels) {
			// Elbow on the label's ray, or just outside the ring when stacking moved the rule
			const onRay = Math.abs(Math.sin(l.a)) > 0.2 ? l.ry / Math.tan(l.a) : (R + 52) * Math.cos(l.a);
			l.ex = l.dir * Math.max(Math.abs(onRay), Math.sqrt(Math.max(0, (R + 40) ** 2 - l.ry ** 2)));
			// Text block clear of the ring, and beside the headline when above the circle
			const yTop = l.ry - p(24);
			l.dy = l.ry >= 0 && yTop <= 0 ? 0 : Math.min(Math.abs(l.ry), Math.abs(yTop));
			const ring = Math.sqrt(Math.max(0, (R + 18 + p(6)) ** 2 - l.dy ** 2)) - p(10);
			const head = l.ry < -R * 0.7 ? p(headHalfPx + 20) : 0;
			l.x0 = l.dir * Math.max(Math.abs(l.ex), ring, head);
			l.end = l.x0 + l.dir * l.len;
		}
		return labels;
	};
	/** Extra gap between the circles the right-hand labels need, for a given k, with the target
	 * headline above (default) or below the target circle */
	$: gapAt = (kk: number, below: boolean) => {
		if (!wide || !r2) return 0;
		const p = (n: number) => n * kk;
		// Target headline, top to bottom
		const tTop = below ? r2 + 18 : -(r2 + 18 + p(96));
		const tBottom = tTop + p(72);
		// Right edge of the figure, relative to the mosaic's centre, without the extra gap
		const right = Math.max(R + GAP + 2 * r2 + 40, R + GAP + r2 + tHalf * kk);
		let need = 0;
		for (const l of placeLabels(kk)) {
			if (l.dir < 0) continue;
			need = Math.max(need, l.end + p(8) - right); // the label itself inside the figure
			// Distance left of the target's centre that must stay free at the label's height
			let free = Math.sqrt(Math.max(0, (r2 + 18) ** 2 - l.dy ** 2));
			if (l.ry - p(24) < tBottom && l.ry > tTop) free = Math.max(free, tHalf * kk);
			if (free) need = Math.max(need, l.end + p(14) + free - (R + GAP + r2));
		}
		// The "x-mal" text between the rings keeps its screen size: its wider line ("so viel wie
		// das Ziel") needs about 150 px between the two rings (each ring is 18 outside its circle)
		need = Math.max(need, p(150) - (GAP - 36));
		return need;
	};
	// The target headline goes below the target circle when a right-hand label sits beside the
	// headline's place above it (e.g. a top-right group) and below needs less room
	$: tBelowFor = (kk: number) => gapAt(kk, true) < gapAt(kk, false) - 1;
	$: gapFor = (kk: number) => gapAt(kk, tBelowFor(kk));
	$: tBelow = showLabels && tBelowFor(k);
	$: gx = showLabels ? gapFor(k) : 0;
	$: labelMap = showLabels ? Object.fromEntries(placeLabels(k).map((l) => [l.key, l])) : {};
	// The "x-mal" text (from -22 to +19 px around the band's middle, about 55 px either side) moves
	// up or down when a right-hand label in the band reaches it
	$: bandDy = (() => {
		if (!showLabels || !band) return 0;
		let dy = 0;
		for (const l of Object.values(labelMap)) {
			if (l.dir < 0 || c1[0] + l.end + px(8) < band.mid[0] - px(55)) continue;
			const top = l.ry - px(30), bottom = l.ry + px(9); // the label's text and rule, with a gap
			if (bottom <= dy - px(22) || top >= dy + px(19)) continue;
			dy = l.ry >= 0 ? Math.min(dy, top - px(19)) : Math.max(dy, bottom + px(22));
		}
		return dy;
	})();

	function inside([x, y]: Point, poly: Point[]) {
		let hit = false;
		for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
			const [xi, yi] = poly[i],
				[xj, yj] = poly[j];
			if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
		}
		return hit;
	}

	/** Label lines and size for a cell, or null when the text block would not fit inside it */
	$: cellLabel = (c: MosaicCell) => {
		// Names only (values are in the tooltip and table). Municipalities: none, the names would
		// mostly repeat the region's own
		if (partsLabel === 'Gemeinden') return null;
		const lines = cellLines(c.name);
		for (const size of [14, 11]) {
			const fs = px(size);
			const w = Math.max(...lines.map((l) => l.length * fs * 0.56)) + px(6);
			const h = lines.length * fs * 1.1 + px(4);
			const [cx, cy] = c.centroid;
			const corners: Point[] = [
				[cx - w / 2, cy - h / 2],
				[cx + w / 2, cy - h / 2],
				[cx - w / 2, cy + h / 2],
				[cx + w / 2, cy + h / 2]
			];
			if (corners.every((p) => inside(p, c.polygon))) return { lines, fs };
		}
		return null;
	};

	function cellLines(name: string) {
		const words = name.split(/(?<=[\s-])/);
		const lines: string[] = [];
		let cur = '';
		for (const w of words) {
			if ((cur + w).length > 15 && cur) {
				lines.push(cur.trim());
				cur = w;
			} else cur += w;
		}
		lines.push(cur.trim());
		return lines;
	}

	function showTip(wedge: MosaicWedge, cell: MosaicCell, clientX: number, clientY: number) {
		const r = figEl.getBoundingClientRect();
		tip = { wedge, cell, x: clientX - r.left, y: clientY - r.top };
	}
	// Roving focus: the mosaic is one Tab stop (the first cell, or the last one focused);
	// arrow keys move through the cells in wedge order, Home/End jump to the ends.
	let focusedCell: string | null = null;
	$: cellOrder = wedges.flatMap((w) => w.cells.map((c) => `${w.key}:${c.id}`));
	$: tabCell = focusedCell && cellOrder.includes(focusedCell) ? focusedCell : cellOrder[0];

	function cellKeydown(e: KeyboardEvent) {
		const i = cellOrder.indexOf(focusedCell ?? '');
		if (i < 0) return;
		let next = -1;
		if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % cellOrder.length;
		else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
			next = (i - 1 + cellOrder.length) % cellOrder.length;
		else if (e.key === 'Home') next = 0;
		else if (e.key === 'End') next = cellOrder.length - 1;
		else if (e.key === 'Escape') {
			tip = null;
			return;
		}
		if (next < 0) return;
		e.preventDefault();
		const svg = (e.currentTarget as SVGElement).ownerSVGElement;
		svg?.querySelector<SVGElement>(`[data-cell="${CSS.escape(cellOrder[next])}"]`)?.focus();
	}

	function focusTip(e: FocusEvent, wedge: MosaicWedge, cell: MosaicCell) {
		focusedCell = `${wedge.key}:${cell.id}`;
		const el = e.currentTarget as SVGGraphicsElement;
		const m = el.getScreenCTM();
		if (!m) return;
		const pt = new DOMPoint(cell.centroid[0], cell.centroid[1]).matrixTransform(m);
		showTip(wedge, cell, pt.x, pt.y);
	}

	// --- Year: the latest by default; the slider (as in ptSupply) picks another one
	let selectedYear: string | null = null;
	let sliderYear = 0;
	let years: string[] = [];
	// Another region starts again at its latest year
	$: activeRegion, (selectedYear = null);

	let loadToken = 0;
	async function loadData(r: Region | null, year: string | null) {
		const token = ++loadToken;
		loading = true;
		error = null;
		tip = null;
		try {
			const result = await fetchData(r, fetch, year);
			if (token !== loadToken) return; // a newer region or year was picked meanwhile
			data = result;
			if (data) {
				years = data.years;
				sliderYear = Number(data.year);
			}
			onChartData?.(data ? buildChartData(data, r) : null);
		} catch (e) {
			if (token !== loadToken) return;
			console.error('[LandUseMosaic] Error:', e);
			error = e instanceof Error ? e.message : 'Fehler beim Laden';
			data = null;
			onChartData?.(null);
		} finally {
			if (token === loadToken) loading = false;
		}
	}

	$: loadData(activeRegion, selectedYear);
</script>

<svelte:window
	on:pointerdown={(e) => {
		if (!(e.target as Element)?.closest?.('[data-cell]')) tip = null;
	}}
/>

<div bind:clientWidth={width}>
	<!-- Outside the loading state so focus stays on the dropdown while the data reloads -->
	{#if (region && drillable) || years.length > 1}
		<ChartSettings>
			{#if years.length > 1}
				<!-- Year: narrow, right of the region picker (narrower on small screens, to share its row) -->
				<div class="w-32 shrink-0 md:w-48">
					<RangeSlider
						label="Jahr"
						bind:value={sliderYear}
						min={Number(years[0])}
						max={Number(years.at(-1))}
						step={1}
						ticks
						small
						format={(v) => String(v)}
						on:input={(e) => (selectedYear = String(e.detail))}
					/>
				</div>
			{/if}
			{#if region && drillable}
				<!-- Region: drill down to a Kreis / Gemeinde of the card's region. On small screens it takes
				     shrinks (its name truncates) so both share one row, the year right beside it. -->
				<!-- (at most the row minus the year's 8rem and the 1rem gap, else the row would wrap) -->
				<div class="order-first flex min-w-0 max-w-[calc(100%-9rem)] items-center md:max-w-none [&>*]:min-w-0">
					<RegionDrilldown {region} activeId={activeRegion?.id ?? null} onSelect={picked.select} />
				</div>
			{/if}
		</ChartSettings>
	{/if}

	{#if loading}
		<div class="h-[300px] bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
	{:else if error}
		<div class="h-[300px] flex items-center justify-center text-red-500">{error}</div>
	{:else if !data || !wedges.length}
		<div class="h-[300px] flex items-center justify-center t-small">
			Keine Daten verfügbar
		</div>
	{:else}
		<div class="relative mx-auto" style="max-width: {figWidth}px" bind:this={figEl}>
			<svg
				viewBox="0 0 {W} {H}"
				class="block w-full h-auto"
				role="group"
				aria-label="Zuwachs der Siedlungs- und Verkehrsfläche {data.year} {regionPhrases(data.regionName).inRegion} nach Nutzung, aufgeteilt auf {partsLabel}"
			>
				{#if band}
					<defs>
						<linearGradient
							id="land-use-band"
							gradientUnits="userSpaceOnUse"
							x1={c1[0] + R}
							y1="0"
							x2={c1[0] + band.gradTo}
							y2="0"
						>
							<stop offset="0" stop-color={TARGET_COLOR} stop-opacity="0.04" />
							<stop offset="1" stop-color={TARGET_COLOR} stop-opacity="0.32" />
						</linearGradient>
					</defs>
					<path
						d={band.d}
						fill="url(#land-use-band)"
						transform="rotate({band.angle} {c1[0]} {c1[1]})"
					/>
				{/if}

				<!-- Mosaic -->
				<g transform="translate({c1[0] - R},{c1[1] - R})">
					{#each wedges as w (w.key)}
						{#each w.cells as c (c.id)}
							<!-- Focusable on purpose: keyboard users reach each cell's tooltip; one Tab stop,
							     arrow keys move between cells (roving tabindex) -->
							<!-- svelte-ignore a11y_no_noninteractive_tabindex a11y_no_noninteractive_element_interactions -->
							<path
								d={roundedPath(c.polygon, px(10))}
								fill={shade(COLOR[w.key], c.rank === 1 ? 0.82 : TONES[c.rank % TONES.length])}
								style={cellFillVars(shade(COLOR[w.key], c.rank === 1 ? 0.82 : TONES[c.rank % TONES.length]))}
								class="fill-[color:var(--cell-fill)] dark:fill-[color:var(--cell-fill-dark)] stroke-white dark:stroke-gray-900 outline-none hover:opacity-80 focus:opacity-80 focus-visible:stroke-gray-900 dark:focus-visible:stroke-white cursor-default"
								stroke-width={px(3)}
								stroke-linejoin="round"
								tabindex={`${w.key}:${c.id}` === tabCell ? 0 : -1}
								role="graphics-symbol"
								aria-label="{w.name}: {c.name}, plus {formatHa(c.value)}"
								data-cell="{w.key}:{c.id}"
								on:keydown={cellKeydown}
								on:pointerenter={(e) => showTip(w, c, e.clientX, e.clientY)}
								on:pointermove={(e) => showTip(w, c, e.clientX, e.clientY)}
								on:pointerleave={(e) => {
									if (e.pointerType === 'mouse') tip = null;
								}}
								on:focus={(e) => focusTip(e, w, c)}
								on:blur={() => (tip = null)}
							/>
						{/each}
					{/each}

					<!-- Cell labels only where the whole text block fits inside the cell -->
					{#each wedges as w (w.key)}
						{#each w.cells as c (c.id)}
							{@const label = Math.sqrt(c.area) / k >= 60 ? cellLabel(c) : null}
							{#if label}
								{@const fs = label.fs}
								{@const top = c.centroid[1] - (label.lines.length * fs * 1.1) / 2 + fs * 0.8}
								<g class="pointer-events-none fill-white" text-anchor="middle">
									{#each label.lines as line, i}
										<text x={c.centroid[0]} y={top + i * fs * 1.1} font-size={fs} font-weight="600"
											>{line}</text
										>
									{/each}
								</g>
							{/if}
						{/each}
					{/each}
				</g>

				<!-- Wedge borders -->
				{#each wedges as w (w.key)}
					{@const p = polar(R, w.a0)}
					<line
						x1={c1[0]}
						y1={c1[1]}
						x2={p[0]}
						y2={p[1]}
						class="stroke-white dark:stroke-gray-900"
						stroke-width={px(3)}
					/>
				{/each}

				<!-- Arcs outside the circle, and in the wide layout the group names next to them -->
				{#each wedges as w (w.key)}
					{@const pad = 0.025}
					{@const ra = R + 18}
					{@const s = polar(ra, w.a0 + pad)}
					{@const e = polar(ra, w.a1 - pad)}
					<path
						d="M{s[0]},{s[1]} A{ra},{ra} 0 {w.a1 - w.a0 - 2 * pad > Math.PI
							? 1
							: 0} 1 {e[0]},{e[1]}"
						fill="none"
						stroke={COLOR[w.key]}
						style={graphicLineVars(COLOR[w.key])}
						class="stroke-[color:var(--graphic-line)] dark:stroke-[color:var(--graphic-line-dark)]"
						stroke-width={px(4)}
						stroke-linecap="round"
					/>
					{#if showLabels}
						<!-- Leader line from the arc: a short diagonal, then a horizontal rule with the
						     name and share sitting on it, as in "Preventable causes of death | 44 %" -->
						{@const L = labelMap[w.key]}
						{@const dir = L.dir}
						{@const start = polar(R + 22, L.a)}
						{@const elbow = [c1[0] + L.ex, c1[1] + L.ry]}
						{@const iconSize = px(20)}
						{@const x0 = c1[0] + L.x0}
						{@const end = [
							dir > 0 ? Math.min(W - px(8), c1[0] + L.end) : Math.max(px(8), c1[0] + L.end),
							elbow[1]
						]}
						<path
							d="M{start[0]},{start[1]} L{elbow[0]},{elbow[1]} L{end[0]},{end[1]}"
							fill="none"
							stroke={COLOR[w.key]}
							style={graphicLineVars(COLOR[w.key])}
							class="stroke-[color:var(--graphic-line)] dark:stroke-[color:var(--graphic-line-dark)]"
							stroke-width={px(3)}
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
						<!-- Icon, then name and share, always read from the left end of the text block -->
						{@const iconX = dir > 0 ? x0 + px(10) : end[0]}
						{@const Icon = ICON[w.key as keyof typeof ICON]}
						<Icon
							x={iconX}
							y={elbow[1] - px(8) - iconSize + px(3)}
							size={iconSize}
							stroke={1.8}
							color="currentColor"
							style={graphicLineVars(COLOR[w.key])}
							class="text-[color:var(--graphic-line)] dark:text-[color:var(--graphic-line-dark)]"
						/>
						<text
							x={iconX + iconSize + px(8)}
							y={elbow[1] - px(8)}
							font-size={px(18)}
							use:measure={[w.key, L.share, k]}
						>
							<tspan font-weight="600" class="fill-gray-900 dark:fill-gray-100">{w.name}</tspan>
							<tspan font-size={px(14)} class="fill-gray-500 dark:fill-gray-400"> | {L.share}</tspan>
						</text>
					{/if}
				{/each}

				<!-- Headline over the mosaic: what was actually added in the latest year -->
				<text
					x={c1[0]}
					y={c1[1] - R - 18 - HEAD + px(22)}
					text-anchor="middle"
					font-size={px(22)}
					font-weight="600"
					class="fill-gray-900 dark:fill-gray-100"
				>
					{head[0]}
				</text>
				<text
					x={c1[0]}
					y={c1[1] - R - 18 - HEAD + px(42)}
					text-anchor="middle"
					font-size={px(14)}
					class="fill-gray-600 dark:fill-gray-400"
				>
					{head[1]}
				</text>
				<text
					x={c1[0]}
					y={c1[1] - R - 18 - HEAD + px(62)}
					text-anchor="middle"
					font-size={px(14)}
					class="fill-gray-600 dark:fill-gray-400"
				>
					{head[2]}
				</text>

				<!-- Target circle, same scale, same design: disc, ring, label -->
				{#if r2 && data.target2030}
					<circle cx={c2[0]} cy={c2[1]} r={r2} fill={TARGET_COLOR} />
					<circle
						cx={c2[0]}
						cy={c2[1]}
						r={r2 + 18}
						fill="none"
						stroke={TARGET_COLOR}
						stroke-width={px(4)}
					/>
					<!-- Inside the circle only what fits: small targets keep just the tick, or nothing (the
					     headline above names the target) -->
					{#if met && r2Px < 92}
						{#if r2Px >= 26}
							<IconCheck
								x={c2[0] - px(18)}
								y={c2[1] - px(18)}
								size={px(36)}
								stroke={2.5}
								color="white"
							/>
						{/if}
					{:else if met}
						<IconCheck
							x={c2[0] - px(18)}
							y={c2[1] - px(44)}
							size={px(36)}
							stroke={2.5}
							color="white"
						/>
						<text
							x={c2[0]}
							y={c2[1] + px(14)}
							text-anchor="middle"
							font-size={px(20)}
							font-weight="600"
							class="fill-white">Bundesziel 2030</text
						>
						<text
							x={c2[0]}
							y={c2[1] + px(36)}
							text-anchor="middle"
							font-size={px(16)}
							class="fill-white">eingehalten</text
						>
					{:else if r2Px >= 62}
						<text
							x={c2[0]}
							y={c2[1] - px(2)}
							text-anchor="middle"
							font-size={px(20)}
							font-weight="600"
							class="fill-white">Bundesziel</text
						>
						<text
							x={c2[0]}
							y={c2[1] + px(18)}
							text-anchor="middle"
							font-size={px(16)}
							class="fill-white">2030</text
						>
					{/if}
					<!-- Wide: above the target circle, as far from its ring as the left title from the mosaic's
					     (below it when a group label needs that room). Narrow: below it. -->
					{@const ty = wide && !tBelow ? c2[1] - r2 - 18 - HEAD + px(22) : c2[1] + r2 + 18 + px(26)}
					<text
						x={c2[0]}
						y={ty}
						text-anchor="middle"
						font-size={px(22)}
						font-weight="600"
						class="fill-gray-900 dark:fill-gray-100"
					>
						{tHead?.[0]}
					</text>
					<text
						x={c2[0]}
						y={ty + px(20)}
						text-anchor="middle"
						font-size={px(14)}
						class="fill-gray-600 dark:fill-gray-400"
					>
						{tHead?.[1]}
					</text>
					<text
						x={c2[0]}
						y={ty + px(40)}
						text-anchor="middle"
						font-size={px(14)}
						class="fill-gray-600 dark:fill-gray-400"
					>
						{tHead?.[2]}
					</text>
					{#if band}
						<text
							x={band.mid[0]}
							y={band.mid[1] + bandDy - px(2)}
							text-anchor="middle"
							font-size={px(24)}
							font-weight="600"
							class="fill-gray-900 dark:fill-gray-100"
						>
							{!met
								? `${formatFactor(data.net / data.target2030)}-mal`
								: data.net > 0
									? `${formatNumber((data.net / data.target2030) * 100, 0)} %`
									: ha(data.net)}
						</text>
						<text
							x={band.mid[0]}
							y={band.mid[1] + bandDy + px(16)}
							text-anchor="middle"
							font-size={px(12)}
							class="fill-gray-600 dark:fill-gray-400"
							>{!met
								? 'so viel wie erlaubt'
								: data.net > 0
									? 'des erlaubten Werts'
									: 'netto'}</text
						>
					{/if}
				{/if}
			</svg>

			{#if tip}
				{@const right = tip.x > (figEl?.clientWidth ?? 0) - 290}
				{@const TipIcon = ICON[tip.wedge.key as keyof typeof ICON]}
				<div
					class="kd-tooltip absolute z-10 pointer-events-none w-[17rem] rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg p-3 t-small text-gray-900 dark:text-gray-100"
					style="left: {right ? tip.x - 288 : tip.x + 16}px; top: {tip.y + 16}px"
					role="tooltip"
				>
					<div class="flex items-center gap-1.5 t-meta">
						<TipIcon size={16} stroke={1.8} color={COLOR[tip.wedge.key]} />
						{tip.wedge.name}
					</div>
					<div class="mt-0.5 t-label">{tip.cell.name}</div>
					<div class="mt-1 t-display-sm">
						+{formatHa(tip.cell.value)}
						<span class="t-small font-normal">in {data.year}</span>
					</div>
					<div class="t-meta">
						≈ {formatNumber(tip.cell.value / FOOTBALL_PITCH_HA, tip.cell.value / FOOTBALL_PITCH_HA < 10 ? 1 : 0)} Fußballfelder
					</div>
				</div>
			{/if}
		</div>

		<!-- Legend below the figure, in both layouts -->
		<div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 t-small">
			{#each wedges as w (w.key)}
				{@const LegendIcon = ICON[w.key as keyof typeof ICON]}
				<span class="inline-flex items-center gap-1.5">
					<LegendIcon
						size={18}
						stroke={1.8}
						color="currentColor"
						style={graphicLineVars(COLOR[w.key])}
						class="text-[color:var(--graphic-line)] dark:text-[color:var(--graphic-line-dark)]"
					/>
					{w.name}: {ha(w.value)} ({pct(w.value, gross)})
				</span>
			{/each}
		</div>

		<p class="mt-3 t-meta">
			{#if data.net > 0}
				Flächeninanspruchnahme {data.year}: {ha(data.net)} mehr Siedlungs- und Verkehrsfläche als
				{data.previousYear} (netto).
			{:else}
				Netto ist die Siedlungs- und Verkehrsfläche {data.year} gegenüber {data.previousYear} nicht
				gewachsen ({ha(data.net)}). Rückgänge entstehen oft durch Umwidmungen oder Korrekturen im
				Kataster, nicht unbedingt durch Entsiegelung.
			{/if}
			Flächeninanspruchnahme ist nicht gleich Versiegelung: Zur Siedlungs- und Verkehrsfläche
			zählen auch Gärten, Parks und Friedhöfe, versiegelt ist knapp die Hälfte davon.
			Das Mosaik zeigt nur Zuwächse je {partsLabel === 'Bundesländer'
				? 'Bundesland'
				: partsLabel === 'Kreise'
					? 'Kreis'
					: 'Gemeinde'} und Nutzung, ohne Rückgänge{Math.round(gross) !== Math.round(data.net)
				? `, daher ${ha(gross)} statt ${ha(data.net)}`
				: ''}.
			{#if notToScale}Der Zielkreis ist nicht maßstäblich, da er sonst zu groß würde.{/if}
			{#if Math.abs(data.net) < COARSE_BELOW_HA}Die Statistik weist Flächen nur in ganzen Hektar
				aus. Bei so kleinen Werten sind die Werte pro Tag und der Vergleich mit dem Ziel daher nur
				grob.{/if}
			Verkehrsflächen zählen zu den übrigen Nutzungen.
			{#each data.notes as note}{' '}{note}{/each}
		</p>
	{/if}
</div>

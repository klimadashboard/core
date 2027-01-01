// Sector colours like industry (#373949) are nearly invisible on the dark background.
// These helpers give such colours a lighter variant for dark mode, keeping their hue.
//
// Usage: put `themedColorVars(color)` in a `style` attribute and use the classes
// `text-[color:var(--themed-color)] dark:text-[color:var(--themed-color-dark)]`
// (or `bg-[…]` instead of `text-[…]`).

/**
 * Lighter variant of a hex colour for dark mode if it is too dark to read there, else the
 * colour itself. Keeps the hue and raises saturation, so a dark slate (industry #373949)
 * turns into a clear blue-violet rather than a neutral grey that looks like other UI greys.
 */
export function darkModeColor(color: string): string {
	const rgb = hexToRgb(color);
	if (!rgb || relativeLuminance(rgb) >= 0.1) return color;
	const [h, s] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
	return `hsl(${Math.round(h)} ${Math.round(Math.max(s, 0.45) * 100)}% 68%)`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
	r /= 255;
	g /= 255;
	b /= 255;
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	if (max === min) return [0, 0, l];
	const d = max - min;
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	const h =
		max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
	return [h, s, l];
}

/** CSS custom properties `--themed-color` and `--themed-color-dark` for an inline style. */
export function themedColorVars(color: string | null | undefined): string {
	if (!color) return '';
	return `--themed-color: ${color}; --themed-color-dark: ${darkModeColor(color)};`;
}

// ---- Text in a data colour ----
// A series colour that works as a fill (e.g. amber #F59E0B) is often too light for text on white,
// or too dark on the dark background. These keep the hue and move the lightness just far enough
// for WCAG AA (4.5:1) against the card background in each mode.

function hexToRgb(color: string): [number, number, number] | null {
	const match = /^#([0-9a-f]{6})$/i.exec(color);
	if (!match) return null;
	const n = parseInt(match[1], 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function relativeLuminance([r, g, b]: number[]): number {
	const [lr, lg, lb] = [r, g, b].map((c) => {
		const s = c / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/** WCAG contrast ratio of two relative luminances */
export function contrast(a: number, b: number): number {
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
	const k = (n: number) => (n + h / 30) % 12;
	const a = s * Math.min(l, 1 - l);
	const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
	return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** Relative luminance of a #rrggbb colour (0 black – 1 white) */
export function luminanceOf(hex: string): number {
	return relativeLuminance(hexToRgb(hex) ?? [0, 0, 0]);
}

/** WCAG contrast ratio of two #rrggbb colours */
export function contrastRatio(a: string, b: string): number {
	return contrast(luminanceOf(a), luminanceOf(b));
}

/**
 * Black or white text on a #rrggbb fill, whichever contrasts more: one of them always reaches
 * 4.58:1 (WCAG 1.4.3), unlike a fixed luminance threshold
 */
export function textOnFill(hex: string): '#000000' | '#ffffff' {
	const l = luminanceOf(hex);
	return contrast(l, 0) >= contrast(l, 1) ? '#000000' : '#ffffff';
}

/**
 * Backgrounds to read against: the lighter end of what text sits on in each mode, so the colour
 * also works on tinted or raised surfaces (light: gray-100 #f4f4f5; dark: gray-800 #27272a,
 * which covers the gray-900/950 card and page backgrounds as well)
 */
const LIGHT_BG = relativeLuminance([244, 244, 245]);
const DARK_BG = relativeLuminance([39, 39, 42]);

/** `color` with its lightness moved until it reads on the given background (4.5:1) */
export function readableTextColor(color: string, mode: 'light' | 'dark' = 'light'): string {
	const rgb = hexToRgb(color);
	if (!rgb) return color;
	const bg = mode === 'light' ? LIGHT_BG : DARK_BG;
	if (contrast(relativeLuminance(rgb), bg) >= 4.5) return color;
	const [h, s, l0] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
	const step = mode === 'light' ? -0.01 : 0.01;
	for (let l = l0; l >= 0 && l <= 1; l += step) {
		const c = hslToRgb(h, s, l);
		if (contrast(relativeLuminance(c), bg) >= 4.5) {
			// round away from the background so the rounded colour still passes
			const pct = mode === 'light' ? Math.floor(l * 100) : Math.ceil(l * 100);
			return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${pct}%)`;
		}
	}
	return mode === 'light' ? '#000000' : '#ffffff';
}

/**
 * CSS custom properties `--text-color` and `--text-color-dark` for an inline style; use with
 * `text-[color:var(--text-color)] dark:text-[color:var(--text-color-dark)]`.
 */
export function textColorVars(color: string | null | undefined): string {
	if (!color) return '';
	return `--text-color: ${readableTextColor(color, 'light')}; --text-color-dark: ${readableTextColor(color, 'dark')};`;
}

// ---- Data marks (WCAG 1.4.11) ----
// Bars, areas and lines need 3:1 against the card background. Light fills like amber #F5AF4A
// (1.9:1 on white) or dark ones like industry #373949 (1.6:1 on gray-900) fall short. Such a
// colour is drawn in the nearest shade of the same hue that passes (`graphicColor`), per mode;
// colours that already pass stay exactly as they are.

/** Card backgrounds the marks sit on: white and gray-900 */
const CARD_LIGHT: [number, number, number] = [255, 255, 255];
const CARD_DARK: [number, number, number] = [24, 24, 27];

function parseColor(color: string): [number, number, number] | null {
	const hex = hexToRgb(color.length === 4 ? color.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3') : color);
	if (hex) return hex;
	const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(color);
	return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** `rgb` drawn with `opacity` over `bg` */
function blend(rgb: number[], bg: number[], opacity: number): number[] {
	return rgb.map((c, i) => c * opacity + bg[i] * (1 - opacity));
}

/**
 * Yellows and ambers drawn as they are even though they miss 3:1 on white (about 2–2.3:1):
 * darkened to 3:1 they turn mustard or brown, so they keep a lighter shade by editorial choice.
 * PV #E0A906, Verkehr/Mobilität #EE9A30, Strom #E5A91E, Schnellladepunkte #EBAA00.
 */
const KEEP_AS_IS = new Set(['#e0a906', '#ee9a30', '#e5a91e', '#ebaa00']);

/**
 * `color`, or the same hue moved in lightness until it reaches 3:1 against the card background
 * of `mode` when drawn with `opacity`. Returns null if `color` already passes (or can't be read).
 */
export function graphicColor(
	color: string | null | undefined,
	mode: 'light' | 'dark' = 'light',
	opacity = 1
): string | null {
	const rgb = color && !KEEP_AS_IS.has(color.toLowerCase()) ? parseColor(color) : null;
	if (!rgb) return null;
	const bg = mode === 'light' ? CARD_LIGHT : CARD_DARK;
	const bgL = relativeLuminance(bg);
	// 3.1 rather than 3: the result is rounded to whole HSL percentages, which can land a hair below 3
	const passes = (c: number[]) => contrast(relativeLuminance(blend(c, bg, opacity)), bgL) >= 3.1;
	if (passes(rgb)) return null;
	const [h, s0, l0] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
	// Darkened colours lose vividness (yellow turns olive), so they get a little more saturation
	const s = mode === 'light' ? Math.min(1, s0 * 1.25) : s0;
	const step = mode === 'light' ? -0.01 : 0.01;
	for (let l = l0; l >= 0 && l <= 1; l += step) {
		if (passes(hslToRgb(h, s, l))) {
			const pct = mode === 'light' ? Math.floor(l * 100) : Math.ceil(l * 100);
			return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${pct}%)`;
		}
	}
	return mode === 'light' ? '#000000' : '#ffffff';
}

/**
 * CSS custom properties `--graphic-fill` / `--graphic-fill-dark` for a data mark filled with
 * `color`; use with `fill-[color:var(--graphic-fill)] dark:fill-[color:var(--graphic-fill-dark)]`
 * (only when the result is non-empty). A translucent fill that can't reach 3:1 in any shade
 * keeps its colour.
 */
export function graphicFillVars(color: string | null | undefined, opacity = 1): string {
	if (!color) return '';
	const shade = (mode: 'light' | 'dark') => {
		const c = graphicColor(color, mode, opacity);
		return !c || (opacity < 1 && (c === '#000000' || c === '#ffffff')) ? color : c;
	};
	return `--graphic-fill: ${shade('light')}; --graphic-fill-dark: ${shade('dark')};`;
}

/**
 * CSS custom properties `--graphic-line` / `--graphic-line-dark` for a line in `color`; use with
 * `stroke-[color:var(--graphic-line)] dark:stroke-[color:var(--graphic-line-dark)]`.
 */
export function graphicLineVars(color: string | null | undefined, opacity = 1): string {
	if (!color) return '';
	return `--graphic-line: ${graphicColor(color, 'light', opacity) ?? color}; --graphic-line-dark: ${graphicColor(color, 'dark', opacity) ?? color};`;
}

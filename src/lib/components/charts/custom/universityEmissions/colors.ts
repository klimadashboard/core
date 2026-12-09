// Colour helpers shared by universityEmissions and universityEmissionsBreakdown.

const hexToRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Mix `hex` with white: strength 1 = full colour, 0 = white */
export function tint(hex: string, strength: number) {
	const rgb = hexToRgb(hex).map((c) => Math.round(c * strength + 255 * (1 - strength)));
	return `rgb(${rgb.join(',')})`;
}

/** Darker shade of a colour (factor < 1), e.g. for text or icons in a light sector colour */
export function shade(hex: string, factor: number) {
	return `rgb(${hexToRgb(hex).map((c) => Math.round(c * factor)).join(',')})`;
}

/** Text colour (white or near-black) with the higher WCAG contrast on `tint(hex, strength)` */
export function textOn(hex: string, strength = 1) {
	const lum = hexToRgb(hex)
		.map((c) => (c * strength + 255 * (1 - strength)) / 255)
		.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
	const l = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
	return 1.05 / (l + 0.05) >= (l + 0.05) / 0.062 ? '#ffffff' : '#111827';
}

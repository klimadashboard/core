// Class breaks and colours of the renewable-share map, shared with the ranking bars so both views
// read the same: a district has the same colour in the map and in the ranking.
// Below 100 % four blues with evenly spaced lightness (ColorBrewer Blues 800/–/500/300), the
// palest closest to the midpoint; above it a light yellow-green and a strong green
// (ColorBrewer RdYlGn), so 75–100 % and 100–125 % differ in hue, not only in lightness
import { interpolateLab } from 'd3-interpolate';

export const BREAKS = [25, 50, 75, 100, 125];
export const COLORS = ['#08519C', '#3182BD', '#6BAED6', '#C6DBEF', '#A6D96A', '#1A9641'];
// Dark mode: the same hues pulled slightly towards the page background, so the light classes
// don't glare
export const DARK_COLORS = COLORS.map((c) => interpolateLab(c, '#18181B')(0.1));
/** Index of the class a share (in %) falls into */
export const classOf = (share: number) => BREAKS.filter((b) => share >= b).length;

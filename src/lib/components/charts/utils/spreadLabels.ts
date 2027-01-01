/**
 * Vertical positions for end labels that would overlap: each label wants to sit at its `target`
 * (e.g. the y of its line end); labels closer than `spacing` form a cluster that is centred on
 * the mean of its targets (instead of only pushing downwards), clamped to [top, bottom].
 * Returns the items sorted top to bottom, each with `adjustedY`.
 */
export function spreadLabels<T extends { target: number }>(
	labels: T[],
	spacing: number,
	top = -Infinity,
	bottom = Infinity
): Array<T & { adjustedY: number }> {
	const items = labels.map((l) => ({ ...l, adjustedY: l.target })).sort((a, b) => a.target - b.target);
	type Cluster = { items: typeof items; start: number };
	const place = (c: Cluster) => {
		const mean = c.items.reduce((s, it) => s + it.target, 0) / c.items.length;
		const span = (c.items.length - 1) * spacing;
		c.start = Math.max(top, Math.min(bottom - span, mean - span / 2));
	};
	const clusters: Cluster[] = items.map((it) => ({ items: [it], start: it.target }));
	clusters.forEach(place);
	for (let i = 1; i < clusters.length; ) {
		const a = clusters[i - 1];
		const b = clusters[i];
		if (a.start + a.items.length * spacing > b.start) {
			a.items.push(...b.items);
			clusters.splice(i, 1);
			place(a);
			i = Math.max(1, i - 1);
		} else i++;
	}
	for (const c of clusters) c.items.forEach((it, k) => (it.adjustedY = c.start + k * spacing));
	return items;
}

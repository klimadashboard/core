/**
 * Whether a region's name already says what kind of region it is ("Landkreis Fürth",
 * "Metropolregion Nürnberg"), so the layer label need not follow it. Whole words only:
 * "Wiener Neustadt" is still a "Stadt", "Vogtlandkreis" a "Landkreis", "Deutschland" a "Land".
 */
export function nameHasLabel(name: string | null | undefined, label: string | null | undefined): boolean {
	if (!name || !label) return false;
	const escaped = label.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	if (!escaped) return false;
	return new RegExp(`(^|[\\s(/-])${escaped}($|[\\s)/,-])`, 'iu').test(name.trim());
}

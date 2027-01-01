/**
 * Hidden series after a click on `key` in a legend that focuses: all visible → only that one;
 * only that one → all again; otherwise toggle it (hiding the last visible one shows all).
 */
export function soloToggle<K>(hidden: Set<K>, all: K[], key: K): Set<K> {
	const visible = all.filter((k) => !hidden.has(k));
	if (visible.length === all.length) return new Set(all.filter((k) => k !== key));
	if (visible.length === 1 && visible[0] === key) return new Set();
	const next = new Set(hidden);
	if (next.has(key)) next.delete(key);
	else next.add(key);
	return next.size === all.length ? new Set() : next;
}

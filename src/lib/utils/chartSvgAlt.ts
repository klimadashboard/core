// Text alternative for chart SVGs (WCAG 1.1.1, 1.3.1).
//
// Without a role, screen readers walk through every <text> of a chart SVG and read the axis
// labels as one string ("1990 1995 2000 …"). This action, set on the chart panel of a Card,
// turns each top-level chart SVG that has no accessible name of its own into
// role="img" with a short name (chart title and headline) that points to the table view, where
// the values are. SVGs with focusable content (e.g. interactive end labels) must stay
// reachable: they get role="group" with the same name instead. SVGs that already have a role,
// a name or aria-hidden, and small icons are left alone.

type Params = { label: string };

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
const MARK = 'data-kd-alt';

function labelSvgs(root: HTMLElement, label: string) {
	if (!label) return;
	for (const svg of root.querySelectorAll<SVGSVGElement>('svg')) {
		if (svg.parentElement?.closest('svg')) continue; // nested
		const owned = svg.hasAttribute(MARK);
		if (!owned) {
			if (
				svg.hasAttribute('role') ||
				svg.hasAttribute('aria-label') ||
				svg.hasAttribute('aria-labelledby') ||
				svg.closest('[aria-hidden="true"]')
			)
				continue;
			const { width, height } = svg.getBoundingClientRect();
			const w = width || Number(svg.getAttribute('width')) || 0;
			const h = height || Number(svg.getAttribute('height')) || 0;
			if (w < 100 || h < 60) continue; // icons, legend swatches
			svg.setAttribute(MARK, '');
		}
		// re-checked on every change: content may become focusable after the data arrives
		const role = svg.querySelector(FOCUSABLE) ? 'group' : 'img';
		if (svg.getAttribute('role') !== role) svg.setAttribute('role', role);
		if (svg.getAttribute('aria-label') !== label) svg.setAttribute('aria-label', label);
	}
}

export function chartSvgAlt(node: HTMLElement, params: Params) {
	let { label } = params;
	let frame = 0;
	const run = () => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => labelSvgs(node, label));
	};
	const observer = new MutationObserver(run);
	observer.observe(node, { childList: true, subtree: true });
	run();
	return {
		update(next: Params) {
			label = next.label;
			run();
		},
		destroy() {
			cancelAnimationFrame(frame);
			observer.disconnect();
		}
	};
}

/**
 * Scroll an element to the top of the viewport and keep it there while content above it
 * (charts that load on the way) pushes it down: once the page has settled, jump to its final
 * position again. Ends when it stayed in place twice in a row, after about 8 s, when the reader
 * scrolls themself, or when `cancelled()` returns true.
 *
 * @param offset distance from the top of the viewport; default: the element's scroll-margin-top
 */
export async function scrollToSettled(
	el: HTMLElement,
	{ offset, cancelled = () => false }: { offset?: number; cancelled?: () => boolean } = {}
) {
	const gap = offset ?? (parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
	const top = () => el.getBoundingClientRect().top + window.scrollY - gap;
	const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	window.scrollTo({ top: top(), behavior: reduceMotion ? 'auto' : 'smooth' });

	let interrupted = false;
	const interrupt = () => (interrupted = true);
	const USER_SCROLL = ['wheel', 'touchstart', 'keydown', 'mousedown'];
	for (const type of USER_SCROLL) window.addEventListener(type, interrupt, { passive: true });
	try {
		let settled = 0;
		for (let i = 0; i < 13 && settled < 2; i++) {
			await new Promise((resolve) => setTimeout(resolve, i === 0 ? 900 : 600));
			if (interrupted || cancelled()) return;
			if (Math.abs(el.getBoundingClientRect().top - gap) < 8) {
				settled++;
				continue;
			}
			settled = 0;
			window.scrollTo({ top: top(), behavior: 'auto' });
		}
	} finally {
		for (const type of USER_SCROLL) window.removeEventListener(type, interrupt);
	}
}

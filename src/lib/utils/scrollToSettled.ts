/**
 * Scroll an element to the top of the viewport and keep it there while the page around it is
 * still changing (charts load when they come into view and grow from their placeholder).
 *
 * - A target more than about a screen away is reached in one jump, not smoothly: a smooth scroll
 *   passes every chart on the way, makes them all load and pushes the target further down.
 * - Every change of the page height moves the target back into place, until the page stayed
 *   unchanged for QUIET ms, after at most MAX ms, when the reader scrolls themself, or when
 *   `cancelled()` returns true.
 *
 * @param offset distance from the top of the viewport; default: the element's scroll-margin-top
 * @returns a promise that resolves once the position is final (or the reader took over)
 */
export function scrollToSettled(
	el: HTMLElement,
	{ offset, cancelled = () => false }: { offset?: number; cancelled?: () => boolean } = {}
): Promise<void> {
	const QUIET = 1200;
	const MAX = 10000;
	const gap = offset ?? (parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
	const top = () => el.getBoundingClientRect().top + window.scrollY - gap;
	const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const smooth = !reduceMotion && Math.abs(top() - window.scrollY) < window.innerHeight * 1.5;
	window.scrollTo({ top: top(), behavior: smooth ? 'smooth' : 'instant' });

	return new Promise((resolve) => {
		const USER_SCROLL = ['wheel', 'touchstart', 'keydown', 'mousedown'];
		let quiet: ReturnType<typeof setTimeout>;
		let done = false;
		const finish = () => {
			if (done) return;
			done = true;
			clearTimeout(quiet);
			clearTimeout(limit);
			observer.disconnect();
			for (const type of USER_SCROLL) window.removeEventListener(type, finish);
			resolve();
		};
		// The page changed: put the target back (instantly, a smooth scroll would lag behind) and
		// wait for the next quiet moment
		const realign = () => {
			if (cancelled()) return finish();
			if (Math.abs(el.getBoundingClientRect().top - gap) > 4)
				window.scrollTo({ top: top(), behavior: 'instant' });
			clearTimeout(quiet);
			quiet = setTimeout(finish, QUIET);
		};
		const observer = new ResizeObserver(() => realign());
		const limit = setTimeout(finish, MAX);
		for (const type of USER_SCROLL) window.addEventListener(type, finish, { passive: true });
		// A smooth scroll is still on its way: only correct once it has arrived
		if (smooth) {
			let started = false;
			const start = () => {
				if (done || started) return;
				started = true;
				observer.observe(document.body);
				realign();
			};
			// scrollend does not fire when there was nothing to scroll; the timeout covers that
			window.addEventListener('scrollend', start, { once: true });
			setTimeout(start, 1000);
		} else {
			observer.observe(document.body);
			quiet = setTimeout(finish, QUIET);
		}
	});
}

/**
 * Height reporting for auto-height embeds (`?auto=true`): posts
 * `{ type: 'klimadashboard-resize', chartId, height }` to the parent window whenever the content
 * height changes. The parent (embed.js, the TYPO3 extension) matches the message by its source
 * window and resizes the iframe.
 *
 * `measure` returns the height to report; `chartId` is sent along for parents that need it.
 * Returns a cleanup function.
 */
export function reportEmbedHeight(measure: () => number, chartId: () => string): () => void {
	let lastHeight = 0;

	function report() {
		const height = measure();
		if (Math.abs(height - lastHeight) > 1 && height > 0) {
			lastHeight = height;
			window.parent.postMessage(
				{ type: 'klimadashboard-resize', chartId: chartId(), height: Math.ceil(height) },
				'*'
			);
		}
	}

	// Report several times during the initial load, while content is still arriving
	const timers = [100, 500, 1000, 2000].map((ms) => setTimeout(report, ms));

	const resizeObserver = new ResizeObserver(report);
	resizeObserver.observe(document.body);

	// The chart card mounts after the first paint: observe it once it is there
	const checkForCard = setInterval(() => {
		const card = document.querySelector('.chart-card');
		if (card) {
			resizeObserver.observe(card);
			clearInterval(checkForCard);
		}
	}, 100);

	const mutationObserver = new MutationObserver(report);
	mutationObserver.observe(document.body, { childList: true, subtree: true });

	window.addEventListener('resize', report);

	return () => {
		timers.forEach(clearTimeout);
		clearInterval(checkForCard);
		resizeObserver.disconnect();
		mutationObserver.disconnect();
		window.removeEventListener('resize', report);
	};
}

/** Height of the document, for embeds without a single element to measure */
export function documentHeight(): number {
	return Math.max(
		document.body.scrollHeight,
		document.body.offsetHeight,
		document.documentElement.scrollHeight
	);
}

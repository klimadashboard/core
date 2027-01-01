// Limits how many region pages are rendered at the same time.
//
// There are more than 10,000 region pages and each one needs data of its own, so no cache
// helps when a crawler opens them all. On 1 January 2027 one asked for 13 a second: requests
// piled up faster than Directus could answer, the heap filled and all sites went down for
// almost two hours. Above the limit a page is refused at once with 503 and Retry-After, which
// crawlers understand, and every other page keeps working.

/** A page takes 1 to 2 seconds, so this is about 10 to 20 pages a second */
export const MAX_ACTIVE = 20;
/** A page that never ends must not hold its place forever */
const MAX_HOLD_MS = 60_000;

let active = 0;

/** Takes a place; returns the function that gives it back, or null when all are taken */
export function enter() {
	if (active >= MAX_ACTIVE) return null;
	active++;
	let done = false;
	const leave = () => {
		if (done) return;
		done = true;
		clearTimeout(timer);
		active--;
	};
	const timer = setTimeout(leave, MAX_HOLD_MS);
	timer.unref?.();
	return leave;
}

/**
 * Calls `leave` when the body has been sent or the visitor has gone. The key figures are
 * streamed after the page itself, and they are the expensive part.
 * @param {Response} response
 * @param {() => void} leave
 */
export function leaveAfter(response, leave) {
	if (!response.body) {
		leave();
		return response;
	}
	const reader = response.body.getReader();
	const body = new ReadableStream({
		async pull(controller) {
			try {
				const { done, value } = await reader.read();
				if (done) {
					leave();
					controller.close();
				} else controller.enqueue(value);
			} catch (error) {
				leave();
				controller.error(error);
			}
		},
		cancel(reason) {
			leave();
			return reader.cancel(reason);
		}
	});
	return new Response(body, {
		status: response.status,
		statusText: response.statusText,
		headers: response.headers
	});
}

export function busy() {
	return new Response(
		'Gerade sind sehr viele Anfragen unterwegs. Bitte in einer halben Minute neu laden.\n' +
			'Too many requests right now. Please reload in half a minute.\n',
		{
			status: 503,
			headers: {
				'content-type': 'text/plain; charset=utf-8',
				'retry-after': '30',
				'cache-control': 'no-store'
			}
		}
	);
}

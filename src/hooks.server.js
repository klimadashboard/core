import { busy, enter, leaveAfter } from '$lib/server/regionGate.js';

// ---------------------------------------------------------------------------
// Keep the Node server alive when a promise rejects without a handler.
//
// Since Node 15 an unhandled rejection terminates the process. With
// adapter-node that means a single floating promise — e.g. a Directus call
// that gets a 503 "Under pressure" from base.klimadashboard.org during a load
// spike — takes the whole site down and drops every in-flight request until
// the container has restarted. Log it and keep serving instead; a request that
// depends on the rejected promise still fails on its own.
// ---------------------------------------------------------------------------
if (!globalThis.__kdProcessGuardsInstalled) {
	globalThis.__kdProcessGuardsInstalled = true;

	process.on('unhandledRejection', (reason) => {
		console.error('[unhandledRejection]', reason);
	});

	process.on('uncaughtException', (err) => {
		console.error('[uncaughtException]', err);
	});
}

// ---------------------------------------------------------------------------
// CSRF: SvelteKit's built-in origin check, minus one route.
//
// Mollie posts `id=tr_…` form-encoded and without an Origin header, which the
// built-in check rejects with 403 — so no donation would ever be booked. That
// check is switched off in svelte.config.js and reproduced here. The webhook is
// safe without it: it trusts nothing in the request except the id, and fetches
// the payment from Mollie with our own key.
// ---------------------------------------------------------------------------
const CSRF_EXEMPT = new Set(['/api/mollie-webhook']);
const FORM_CONTENT_TYPES = [
	'application/x-www-form-urlencoded',
	'multipart/form-data',
	'text/plain'
];
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** @param {Request} request */
function isFormContentType(request) {
	const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() ?? '';
	return FORM_CONTENT_TYPES.includes(type);
}

/** @param {import('@sveltejs/kit').RequestEvent} event */
function isCrossSiteFormSubmission({ request, url }) {
	return (
		UNSAFE_METHODS.has(request.method) &&
		isFormContentType(request) &&
		request.headers.get('origin') !== url.origin &&
		!CSRF_EXEMPT.has(url.pathname)
	);
}

/** @type {import('@sveltejs/kit').Handle} */ export async function handle({ event, resolve }) {
	if (isCrossSiteFormSubmission(event)) {
		const message = `Cross-site ${event.request.method} form submissions are forbidden`;
		return event.request.headers.get('accept') === 'application/json'
			? new Response(JSON.stringify({ message }), {
					status: 403,
					headers: { 'content-type': 'application/json' }
				})
			: new Response(message, { status: 403 });
	}
	const render = () =>
		resolve(event, {
			transformPageChunk: ({ html }) => html.replace('%lang%', 'de')
		});

	if (!event.route.id?.endsWith('/regions/[id]')) return render();

	const leave = enter();
	if (!leave) return busy();
	try {
		return leaveAfter(await render(), leave);
	} catch (error) {
		leave();
		throw error;
	}
}

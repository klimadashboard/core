import type { PageServerLoad } from './$types';
import { getPayment, mollieConfigured } from '$lib/server/mollie';
import { DONATION_COOKIE } from '$lib/server/donations';

export type ReturnStatus = 'success' | 'processing' | 'canceled' | 'failed' | 'unknown';

/**
 * Mollie redirects back here without saying which payment it was — the payment id
 * sits in the httpOnly cookie set when the checkout started. Status comes from
 * Mollie's API, never from the URL, so nobody is congratulated for a payment that
 * didn't happen.
 */
export const load: PageServerLoad = async ({ cookies, fetch }) => {
	const id = cookies.get(DONATION_COOKIE);
	if (!id || !/^tr_[A-Za-z0-9]+$/.test(id) || !mollieConfigured()) {
		return { status: 'unknown' as ReturnStatus, recurring: false, firstName: '', resumeUrl: null };
	}
	try {
		const payment = await getPayment(fetch, id);
		// "open" means the donor never finished the checkout (Mollie's back link lands
		// here with the payment still open); only "pending" is genuinely in progress.
		const status: ReturnStatus =
			payment.status === 'paid' || payment.status === 'authorized'
				? 'success'
				: payment.status === 'pending'
					? 'processing'
					: payment.status === 'open' || payment.status === 'canceled'
						? 'canceled'
						: 'failed';
		return {
			status,
			recurring: payment.metadata?.type === 'recurring',
			// Only the first name, for a friendlier thank-you — nothing else leaves the server.
			firstName: (payment.metadata?.name ?? '').trim().split(/\s+/)[0] ?? '',
			// Still open → the same checkout can be resumed, amount and details intact.
			resumeUrl: payment.status === 'open' ? (payment._links.checkout?.href ?? null) : null
		};
	} catch (e) {
		console.error('[donate/danke] payment lookup failed', e);
		return { status: 'unknown' as ReturnStatus, recurring: false, firstName: '', resumeUrl: null };
	}
};

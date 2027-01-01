import type { Actions, PageServerLoad } from './$types';
import { fail } from '@sveltejs/kit';
import {
	cancelSubscription,
	findCustomersByEmail,
	getCustomer,
	getSubscription,
	listSubscriptions,
	toAmount,
	updateSubscription,
	type Fetch
} from '$lib/server/mollie';
import { verifyManageToken } from '$lib/server/donationGuard';
import { MIN_DONATION_EUR, MAX_MONTHLY_DONATION_EUR } from '$lib/utils/donationFee';

export interface ManagedSubscription {
	customerId: string;
	id: string;
	status: string;
	amount: number;
	startDate: string;
	nextPaymentDate: string | null;
}

async function subscriptionsFor(fetch: Fetch, email: string): Promise<ManagedSubscription[]> {
	const out: ManagedSubscription[] = [];
	for (const c of await findCustomersByEmail(fetch, email)) {
		for (const s of await listSubscriptions(fetch, c.id)) {
			if (s.status === 'canceled' || s.status === 'completed') continue;
			out.push({
				customerId: c.id,
				id: s.id,
				status: s.status,
				amount: Number(s.amount.value),
				startDate: s.startDate,
				nextPaymentDate: s.nextPaymentDate ?? null
			});
		}
	}
	return out;
}

export const load: PageServerLoad = async ({ params, fetch }) => {
	const email = verifyManageToken(params.token);
	if (!email) return { valid: false as const, subscriptions: [] };
	try {
		return { valid: true as const, email, subscriptions: await subscriptionsFor(fetch, email) };
	} catch (e) {
		console.error('[donate/manage] load failed', e);
		return { valid: true as const, email, subscriptions: [], loadError: true };
	}
};

/**
 * The token proves control of the email; every action re-checks that the
 * subscription really belongs to a Mollie customer with that email, so ids posted
 * from the form are never trusted on their own.
 */
async function authorise(fetch: Fetch, token: string, fd: FormData) {
	const email = verifyManageToken(token);
	if (!email) return null;
	const customerId = String(fd.get('customerId') ?? '');
	const subscriptionId = String(fd.get('subscriptionId') ?? '');
	if (!/^cst_\w+$/.test(customerId) || !/^sub_\w+$/.test(subscriptionId)) return null;
	const customer = await getCustomer(fetch, customerId);
	if (customer.email?.trim().toLowerCase() !== email) return null;
	await getSubscription(fetch, customerId, subscriptionId); // 404s if it isn't this customer's
	return { customerId, subscriptionId };
}

export const actions: Actions = {
	cancel: async ({ params, request, fetch }) => {
		try {
			const ids = await authorise(fetch, params.token, await request.formData());
			if (!ids) return fail(403, { error: 'Dieser Link ist abgelaufen. Bitte fordere einen neuen an.' });
			await cancelSubscription(fetch, ids.customerId, ids.subscriptionId);
			console.info('[donate/manage] subscription canceled', { subscription: ids.subscriptionId });
			return { done: 'Deine monatliche Spende ist beendet. Danke für deine Unterstützung bisher! 💚' };
		} catch (e) {
			console.error('[donate/manage] cancel failed', e);
			return fail(502, { error: 'Das hat nicht geklappt. Bitte versuche es erneut oder schreib uns.' });
		}
	},
	amount: async ({ params, request, fetch }) => {
		const fd = await request.formData();
		const amount = Number(String(fd.get('amount') ?? '').replace(',', '.'));
		if (!(amount >= MIN_DONATION_EUR && amount <= MAX_MONTHLY_DONATION_EUR)) {
			return fail(400, {
				error: `Bitte einen Betrag zwischen €${MIN_DONATION_EUR} und €${MAX_MONTHLY_DONATION_EUR} angeben.`
			});
		}
		try {
			const ids = await authorise(fetch, params.token, fd);
			if (!ids) return fail(403, { error: 'Dieser Link ist abgelaufen. Bitte fordere einen neuen an.' });
			await updateSubscription(fetch, ids.customerId, ids.subscriptionId, { amount: toAmount(amount) });
			console.info('[donate/manage] subscription amount changed', { subscription: ids.subscriptionId });
			return { done: `Gespeichert — ab der nächsten Abbuchung spendest du €${amount.toFixed(2).replace('.', ',')} im Monat.` };
		} catch (e) {
			console.error('[donate/manage] amount change failed', e);
			return fail(502, { error: 'Das hat nicht geklappt. Bitte versuche es erneut oder schreib uns.' });
		}
	}
};

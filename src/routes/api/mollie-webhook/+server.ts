import type { RequestHandler } from './$types';
import {
	createSubscription,
	getPayment,
	listSubscriptions,
	amountEUR,
	MollieError,
	mollieConfigured,
	type Fetch,
	type Payment
} from '$lib/server/mollie';
import {
	bookPayment,
	donationUrls,
	maybeSubscribeToNewsletter,
	parseDonor,
	receiptNumberFor,
	sendThankYouEmail
} from '$lib/server/donations';
import { alertTeam, recordFailedPayment } from '$lib/server/donationGuard';
import { taxRegime } from '$lib/donationTax';

/**
 * Mollie webhook — the only place a donation gets booked into Campai.
 *
 * Mollie posts just `id=tr_…`, unsigned. That's safe by design: we never trust the
 * request, only what Mollie's API returns for that id with our own key. Mollie
 * calls this on every status change, for refunds and chargebacks, and retries any
 * non-200 for ~26h — so every step below is idempotent (see bookPayment).
 */

// Two calls for the same payment at once (a retry overlapping a slow first run)
// must not both book. Within this process that's enough; across restarts the
// Campai receipt-number check in bookPayment takes over.
const inFlight = new Set<string>();
const alertedChargebacks = new Set<string>();
// Test-mode payments that already went through the dry run, so retries stay quiet.
const testHandled = new Set<string>();

const ok = () => new Response('ok', { status: 200 });

export const POST: RequestHandler = async ({ request, fetch, url }) => {
	const form = await request.formData().catch(() => null);
	const id = String(form?.get('id') ?? '');

	// Mollie recommends answering 200 to ids we don't know, so probing tells nobody anything.
	if (!/^tr_[A-Za-z0-9]+$/.test(id) || !mollieConfigured()) return ok();
	if (inFlight.has(id)) return new Response('busy', { status: 503 });

	inFlight.add(id);
	try {
		let payment: Payment;
		try {
			payment = await getPayment(fetch, id);
		} catch (e) {
			if (e instanceof MollieError && e.status === 404) return ok();
			throw e;
		}
		await handlePayment(fetch, payment, url.origin);
		return ok();
	} catch (e) {
		console.error(`[mollie-webhook] ${id} failed — Mollie will retry`, e);
		return new Response('error', { status: 500 });
	} finally {
		inFlight.delete(id);
	}
};

async function handlePayment(fetch: Fetch, payment: Payment, origin: string) {
	const dbg = payment.metadata?.dbg ?? 'NOMETA';
	const log = { payment: payment.id, mode: payment.mode, status: payment.status };

	if (amountEUR(payment.amountChargedBack) > 0 || amountEUR(payment.amountRefunded) > 0) {
		reportReversal(payment, dbg);
	}

	switch (payment.status) {
		case 'paid':
			await handlePaid(fetch, payment, origin, dbg);
			return;
		case 'failed':
			// Renewals fail for ordinary reasons (empty account, expired card) and
			// Mollie retries them itself; only checkout failures hint at card testing.
			if (payment.sequenceType !== 'recurring') recordFailedPayment(payment.id, dbg);
			console.warn(`[${dbg}] payment failed`, { ...log, sequence: payment.sequenceType });
			return;
		case 'expired':
			// In Mollie's hosted checkout a declined card doesn't fail the payment: it
			// stays open for another try and later expires. A failure reason on an
			// expired payment is the card-testing signal, so it counts as well.
			if (payment.details?.failureReason && payment.sequenceType !== 'recurring') {
				recordFailedPayment(payment.id, dbg);
				console.warn(`[${dbg}] payment expired after failed attempt`, {
					...log,
					reason: payment.details.failureReason
				});
			} else {
				console.info(`[${dbg}] payment expired`, log);
			}
			return;
		default:
			// open / pending / authorized: wait for the next call. canceled / expired:
			// the donor left the checkout — nothing to book.
			console.info(`[${dbg}] payment ${payment.status}`, log);
	}
}

async function handlePaid(fetch: Fetch, payment: Payment, origin: string, dbg: string) {
	// Renewals carry the subscription's metadata, which is the first payment's.
	const donor = parseDonor(payment.metadata);
	if (!donor) {
		console.error(`[${dbg}] paid payment without donor metadata — book manually`, payment.id);
		return;
	}

	const isRenewal = Boolean(payment.subscriptionId) || payment.sequenceType === 'recurring';
	const isFirstMonthly = !isRenewal && payment.metadata?.type === 'recurring';

	if (isFirstMonthly) await ensureSubscription(fetch, payment, origin, dbg);

	// Test payments (test_ key) must never reach the books, the Finanzamt record or
	// a donor's inbox: log what would have happened instead.
	if (payment.mode === 'test') {
		if (testHandled.has(payment.id)) return;
		testHandled.add(payment.id);
		console.info(`[${dbg}] TEST MODE — not booked, no emails sent`, {
			payment: payment.id,
			wouldBook: receiptNumberFor(payment.id),
			amount: payment.amount.value,
			regime: taxRegime(donor.country),
			kind: isRenewal ? 'renewal' : isFirstMonthly ? 'first-monthly' : 'one-time',
			wouldEmail: !isRenewal,
			wouldSubscribeNewsletter: !isRenewal && donor.newsletter
		});
		return;
	}

	const booked = await bookPayment({
		fetch,
		payment,
		donor,
		description:
			isRenewal || isFirstMonthly
				? 'Monatliche Spende an den Verein Klimadashboard'
				: 'Spende an den Verein Klimadashboard'
	});
	if (!booked) return; // already handled by an earlier call

	// Only on the donor's first payment — renewals must not re-trigger the opt-in
	// or fill their inbox every month.
	if (!isRenewal) {
		await sendThankYouEmail({
			fetch,
			donor,
			payment,
			monthly: isFirstMonthly,
			baseUrl: donationUrls(origin).base
		});
		await maybeSubscribeToNewsletter(fetch, donor);
	}

	console.info(`[${dbg}] donation booked`, {
		payment: payment.id,
		mode: payment.mode,
		kind: isRenewal ? 'renewal' : isFirstMonthly ? 'first-monthly' : 'one-time'
	});
}

/**
 * Turns a paid "first" payment into a monthly subscription, starting a month later
 * (the first month is this payment). Idempotent: the subscription remembers which
 * payment created it, and the request carries an idempotency key.
 */
async function ensureSubscription(fetch: Fetch, payment: Payment, origin: string, dbg: string) {
	const customerId = payment.customerId;
	if (!customerId) throw new Error(`first payment ${payment.id} has no customer`);

	const existing = await listSubscriptions(fetch, customerId);
	if (existing.some((s) => s.metadata?.firstPayment === payment.id)) return;

	const sub = await createSubscription(
		fetch,
		customerId,
		{
			amount: payment.amount,
			interval: '1 month',
			startDate: oneMonthLater(payment.paidAt ?? payment.createdAt),
			description: 'Monatliche Spende an den Verein Klimadashboard',
			webhookUrl: donationUrls(origin).webhookUrl,
			metadata: { ...(payment.metadata ?? {}), firstPayment: payment.id }
		},
		`sub-${payment.id}`
	);
	console.info(`[${dbg}] subscription created`, { subscription: sub.id, customer: customerId });
}

/** "2027-01-31T…" → "2027-02-28": same day next month, clamped to that month's length. */
function oneMonthLater(iso: string): string {
	const d = new Date(iso);
	const y = d.getUTCFullYear();
	const m = d.getUTCMonth() + 1;
	const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
	return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay))).toISOString().slice(0, 10);
}

/**
 * Refunds and chargebacks aren't reversed automatically: the Campai receipt and,
 * for Austria, the Finanzamt record have to be corrected by hand. A burst of
 * chargebacks is also exactly how card testing surfaces later — so tell the team.
 */
function reportReversal(payment: Payment, dbg: string) {
	if (alertedChargebacks.has(payment.id)) return;
	alertedChargebacks.add(payment.id);
	const chargedBack = amountEUR(payment.amountChargedBack);
	const refunded = amountEUR(payment.amountRefunded);
	console.warn(`[${dbg}] payment reversed`, { payment: payment.id, chargedBack, refunded });
	void alertTeam(
		`reversal-${payment.id}`,
		chargedBack > 0 ? 'Rückbuchung (Chargeback) erhalten' : 'Spende erstattet',
		`<p>Zahlung <b>${payment.id}</b> (${payment.mode}): ${
			chargedBack > 0 ? `€${chargedBack.toFixed(2)} zurückgebucht` : `€${refunded.toFixed(2)} erstattet`
		}.</p>
		<p>Bitte in Campai den Beleg <b>${receiptNumberFor(payment.id)}</b> stornieren und — bei Spenden aus Österreich — die Meldung ans Finanzamt korrigieren. Mehrere Rückbuchungen kurz hintereinander deuten auf Card Testing hin.</p>`
	);
}

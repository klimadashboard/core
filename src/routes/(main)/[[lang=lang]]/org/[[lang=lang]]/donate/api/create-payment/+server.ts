import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { guardPaymentCreation, onlineDonationsEnabled } from '$lib/server/donationGuard';
import { createCustomer, createPayment, toAmount, mollieMode } from '$lib/server/mollie';
import {
	DONATION_COOKIE,
	donationRequestSchema,
	donationUrls,
	donorToMetadata,
	mollieLocale
} from '$lib/server/donations';
import { calculateFee } from '$lib/utils/donationFee';

const debugId = () => Math.random().toString(36).slice(2, 8).toUpperCase();

/**
 * Starts an online donation: validates, runs the card-testing defences, then
 * creates a Mollie customer + payment and hands back the hosted checkout URL.
 *
 * Nothing is booked here — Campai only hears about a donation once Mollie reports
 * it paid (see /api/mollie-webhook). Monthly donations start with a "first" payment
 * that creates the mandate; the webhook sets up the subscription once it's paid.
 */
export const POST: RequestHandler = async (event) => {
	const dbg = debugId();
	// Switched off → say so before anything else, so the form can fall back to bank transfer.
	if (!onlineDonationsEnabled()) {
		throw error(503, {
			message: 'Online-Zahlung ist gerade nicht verfügbar. Bitte spende per Überweisung.'
		});
	}
	const raw = await event.request.json().catch(() => null);
	const parsed = donationRequestSchema.safeParse(raw);
	if (!parsed.success) {
		console.warn(`[${dbg}] create-payment validation failed`, parsed.error.flatten().fieldErrors);
		throw error(400, { message: 'Ungültige Eingabe.' });
	}
	const data = parsed.data;

	// Honeypot: invisible to people, irresistible to form-filling bots.
	if (data.website) {
		console.warn(`[${dbg}] honeypot filled — rejected`);
		throw error(400, { message: 'Ungültige Eingabe.' });
	}

	await guardPaymentCreation(event, { altchaPayload: data.altcha, email: data.email, dbg });

	const recurring = data.frequency === 'recurring';
	const chargeEUR = data.coverFee ? calculateFee(data.amount).total : data.amount;
	const { redirectUrl, webhookUrl } = donationUrls(event.url.origin);
	const locale = mollieLocale(data.country);

	try {
		// Every donor gets a Mollie customer: monthly donations need one for the
		// mandate, and it's where the webhook remembers the Campai debtor.
		const customer = await createCustomer(event.fetch, {
			name: data.name,
			email: data.email,
			locale,
			metadata: { dbg }
		});

		const payment = await createPayment(event.fetch, {
			amount: toAmount(chargeEUR),
			description: recurring
				? 'Monatliche Spende an den Verein Klimadashboard'
				: 'Spende an den Verein Klimadashboard',
			redirectUrl,
			webhookUrl,
			locale,
			customerId: customer.id,
			sequenceType: recurring ? 'first' : 'oneoff',
			metadata: donorToMetadata(data, {
				dbg,
				type: data.frequency,
				donationEUR: data.amount
			})
		});

		const checkoutUrl = payment._links.checkout?.href;
		if (!checkoutUrl) throw new Error('Mollie returned no checkout URL');

		event.cookies.set(DONATION_COOKIE, payment.id, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax', // must survive the top-level redirect back from Mollie
			secure: event.url.protocol === 'https:',
			maxAge: 60 * 60 * 24
		});

		console.info(`[${dbg}] payment created`, {
			payment: payment.id,
			mode: mollieMode(),
			type: data.frequency
		});
		return json({ checkoutUrl });
	} catch (e) {
		console.error(`[${dbg}] Mollie payment create failed`, e);
		throw error(502, { message: 'Zahlung konnte nicht gestartet werden. Bitte versuche es erneut.' });
	}
};

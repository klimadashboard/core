/**
 * Donation bookkeeping shared by the payment endpoint, the Mollie webhook and the
 * donation manager: request validation, the donor metadata that travels with a
 * payment, and the (idempotent) booking into Campai.
 */
import { z } from 'zod';
import { env } from '$env/dynamic/private';
import {
	MIN_DONATION_EUR,
	MAX_DONATION_EUR,
	MAX_MONTHLY_DONATION_EUR
} from '$lib/utils/donationFee';
import { needsAddress, needsBirthdate, taxRegime } from '$lib/donationTax';
import {
	createDebtor,
	createRevenueReceipt,
	createDonationReceipt,
	createAustrianDonationRecord,
	findReceiptByNumber,
	markReceiptPaid,
	type Address
} from '$lib/server/campai';
import { sendTransactionalEmail, subscribeToNewsletter } from '$lib/server/brevo';
import { getCustomer, updateCustomer, type Fetch, type Payment } from '$lib/server/mollie';

// ───────────────────────────────── Request

const addressSchema = z.object({
	addressLine: z.string().trim().min(1).max(120),
	zip: z.string().trim().min(1).max(12),
	city: z.string().trim().min(1).max(60),
	state: z.string().trim().max(40).optional(),
	details2: z.string().trim().max(80).optional()
});

/**
 * Field limits are tight on purpose: everything here ends up in Mollie metadata,
 * which is capped at roughly 1 kB.
 */
export const donationRequestSchema = z
	.object({
		amount: z.number().min(MIN_DONATION_EUR).max(MAX_DONATION_EUR),
		frequency: z.enum(['onetime', 'recurring']).default('onetime'),
		coverFee: z.boolean().default(false),
		name: z.string().trim().min(2).max(81),
		email: z.string().trim().email().max(120),
		country: z.string().length(2),
		birthdate: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/)
			.optional(),
		wantsReceipt: z.boolean().default(false),
		newsletter: z.boolean().default(false),
		address: addressSchema.optional(),
		/** Solved ALTCHA proof-of-work, checked by guardPaymentCreation. */
		altcha: z.string().max(20_000).optional(),
		/** Honeypot: a field real visitors never see. Anything in it means a bot. */
		website: z.string().max(200).optional()
	})
	.superRefine((data, ctx) => {
		if (data.frequency === 'recurring' && data.amount > MAX_MONTHLY_DONATION_EUR) {
			ctx.addIssue({ code: 'custom', message: 'Betrag zu hoch.', path: ['amount'] });
		}
		// Same rules as the form, from the same module — a mismatch here would let a
		// donation through without the data its country's tax authority requires.
		if (needsBirthdate(data.country, data.wantsReceipt) && !data.birthdate) {
			ctx.addIssue({ code: 'custom', message: 'Geburtsdatum fehlt.', path: ['birthdate'] });
		}
		if (needsAddress(data.country, data.wantsReceipt) && !data.address) {
			ctx.addIssue({ code: 'custom', message: 'Adresse fehlt.', path: ['address'] });
		}
	});

export type DonationRequest = z.infer<typeof donationRequestSchema>;

// ───────────────────────────────── URLs

/** httpOnly cookie holding the payment id, so /donate/danke knows whose return it is. */
export const DONATION_COOKIE = 'kd_donation';

/**
 * Public origin for Mollie's redirect and webhook. Behind Coolify's proxy the
 * request's own origin isn't reliable (http vs https), so it's configured.
 * Locally (no DONATION_BASE_URL), the request origin is used and webhooks are
 * skipped, since Mollie can't reach localhost.
 */
export function donationUrls(requestOrigin: string) {
	const configured = env.DONATION_BASE_URL?.replace(/\/$/, '');
	const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(requestOrigin);
	const base = configured || (isLocal ? requestOrigin : 'https://klimadashboard.org');
	return {
		base,
		redirectUrl: `${base}/donate/danke`,
		webhookUrl: isLocal && !configured ? undefined : `${base}/api/mollie-webhook`
	};
}

/** Mollie checkout language: German for the DACH region, English elsewhere. */
export function mollieLocale(country: string): string {
	if (country === 'AT') return 'de_AT';
	if (country === 'CH' || country === 'LI') return 'de_CH';
	if (country === 'LU') return 'de_LU';
	if (country === 'DE') return 'de_DE';
	return 'en_US';
}

// ───────────────────────────────── Donor metadata

export interface Donor {
	dbg: string;
	name: string;
	email: string;
	country: string;
	birthdate?: string;
	wantsReceipt: boolean;
	newsletter: boolean;
	address?: Address;
}

/** Flat string map, as stored on Mollie payments and subscriptions. */
export function donorToMetadata(
	d: DonationRequest,
	extra: { dbg: string; type: 'onetime' | 'recurring'; donationEUR: number }
): Record<string, string> {
	return {
		dbg: extra.dbg,
		type: extra.type,
		donationEUR: String(extra.donationEUR),
		name: d.name,
		email: d.email,
		country: d.country,
		...(d.birthdate ? { birthdate: d.birthdate } : {}),
		...(d.wantsReceipt ? { wantsReceipt: 'true' } : {}),
		...(d.newsletter ? { newsletter: 'true' } : {}),
		...(d.address
			? {
					addressLine: d.address.addressLine,
					zip: d.address.zip,
					city: d.address.city,
					...(d.address.state ? { state: d.address.state } : {}),
					...(d.address.details2 ? { details2: d.address.details2 } : {})
				}
			: {})
	};
}

export function parseDonor(meta: Record<string, string> | null | undefined): Donor | null {
	if (!meta?.name || !meta?.email) return null;
	const country = meta.country || 'AT';
	const wantsReceipt = meta.wantsReceipt === 'true';
	return {
		dbg: meta.dbg || 'NOMETA',
		name: meta.name,
		email: meta.email,
		country,
		birthdate: meta.birthdate || undefined,
		wantsReceipt,
		newsletter: meta.newsletter === 'true',
		address:
			needsAddress(country, wantsReceipt) && meta.addressLine
				? {
						country,
						addressLine: meta.addressLine,
						zip: meta.zip || '',
						city: meta.city || '',
						state: meta.state || undefined,
						details2: meta.details2 || undefined
					}
				: undefined
	};
}

// ───────────────────────────────── Campai booking

/**
 * Unique per Mollie payment; alphanumeric so Campai's fuzzy search finds it exactly.
 * Campai caps receipt numbers at 30 characters and today's Mollie ids are 21 after
 * "tr_", so the prefix stays short: "SPENDE-" + id = 28. (Stripe-era receipts are
 * "SPENDE-<13 digits>" — no clash.)
 */
export function receiptNumberFor(paymentId: string): string {
	return `SPENDE-${paymentId.replace(/^tr_/, '')}`.slice(0, 30);
}

/**
 * The Campai debtor for this Mollie customer — created once and remembered on the
 * customer, so monthly renewals (and webhook retries) never create duplicates.
 */
async function ensureDebtor(fetch: Fetch, customerId: string | undefined, donor: Donor) {
	const customer = customerId ? await getCustomer(fetch, customerId) : null;
	const known = Number(customer?.metadata?.campaiDebtorAccount || 0);
	if (known) return known;

	const debtor = await createDebtor({
		fetch,
		name: donor.name,
		email: donor.email,
		birthdate: donor.birthdate,
		address: donor.address,
		dbg: donor.dbg
	});
	if (customer) {
		await updateCustomer(fetch, customer.id, {
			metadata: { ...(customer.metadata ?? {}), campaiDebtorAccount: String(debtor.account) }
		});
	}
	return debtor.account;
}

/**
 * Books one paid Mollie payment into Campai, exactly once. Mollie calls the webhook
 * on every status change and again for refunds and chargebacks, and retries on
 * errors — so the receipt number (derived from the payment id) is checked first.
 * Returns false when it was already booked.
 */
export async function bookPayment(opts: {
	fetch: Fetch;
	payment: Payment;
	donor: Donor;
	description: string;
}): Promise<boolean> {
	const { fetch, payment, donor, description } = opts;
	const receiptNumber = receiptNumberFor(payment.id);
	// The whole amount the donor paid is their donation (a covered fee included);
	// the provider's fee is our expense, booked from the Mollie settlement.
	const amountEUR = Number(payment.amount.value);
	const date = (payment.paidAt ?? payment.createdAt).slice(0, 10);
	const regime = taxRegime(donor.country);

	const existing = await findReceiptByNumber({ fetch, receiptNumber, dbg: donor.dbg });
	if (existing?.paymentStatus === 'paid') return false;

	let receiptId = existing?._id;
	if (!receiptId) {
		const debtorAccount = await ensureDebtor(fetch, payment.customerId, donor);
		// Germany always, elsewhere on opt-in: a donation-type receipt, which Campai's
		// year-end createDonationsFromReceipts run turns into the formal (annual,
		// collective) confirmation. Everyone else: a plain revenue receipt.
		const wantsConfirmation = regime === 'DE' || (regime === 'none' && donor.wantsReceipt);
		if (wantsConfirmation && donor.address) {
			({ receiptId } = await createDonationReceipt({
				fetch,
				debtorAccount,
				debtorName: donor.name,
				name: donor.name,
				email: donor.email,
				birthdate: donor.birthdate,
				amountEUR,
				address: donor.address,
				intro: 'Vielen Dank für deine Unterstützung!',
				receiptNumber,
				dbg: donor.dbg
			}));
		} else {
			const receipt = await createRevenueReceipt({
				fetch,
				debtorAccount,
				accountName: donor.name,
				amountEUR,
				description,
				receiptNumber,
				dbg: donor.dbg
			});
			receiptId = receipt._id;
		}
	}

	// Paid online already — and only a paid receipt qualifies for the confirmation run.
	await markReceiptPaid({ fetch, receiptId: receiptId!, amountEUR, dbg: donor.dbg });

	if (regime === 'AT') {
		const debtorAccount = await ensureDebtor(fetch, payment.customerId, donor);
		await createAustrianDonationRecord({
			fetch,
			debtorAccount,
			name: donor.name,
			email: donor.email,
			amountEUR,
			date,
			description,
			dbg: donor.dbg
		});
	}
	return true;
}

/**
 * Newsletter opt-in, only ever after a payment actually succeeded. Swallows its own
 * errors: the donation is booked by now, and a webhook error would make Mollie retry.
 */
export async function maybeSubscribeToNewsletter(fetch: Fetch, donor: Donor) {
	if (!donor.newsletter) return;
	try {
		await subscribeToNewsletter({ fetch, email: donor.email });
	} catch (e) {
		console.error(`[${donor.dbg}] newsletter opt-in failed (non-fatal)`, e);
	}
}

// ───────────────────────────────── Donor emails

const esc = (s: string) =>
	s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Thank-you email after a donor's first successful payment (not for renewals).
 * Mollie, unlike Stripe, sends donors no receipt of its own, so this is their
 * confirmation. Never throws: the donation is booked by the time this runs.
 */
export async function sendThankYouEmail(opts: {
	fetch: Fetch;
	donor: Donor;
	payment: Payment;
	monthly: boolean;
	baseUrl: string;
}) {
	const { fetch, donor, payment, monthly, baseUrl } = opts;
	const amount = Number(payment.amount.value).toLocaleString('de-AT', {
		style: 'currency',
		currency: 'EUR'
	});
	const firstName = esc(donor.name.trim().split(/\s+/)[0] ?? '');
	const regime = taxRegime(donor.country);
	const taxNote =
		regime === 'AT'
			? 'Deine Spende ist in Österreich steuerlich absetzbar — wir melden sie automatisch mit deinem Namen und Geburtsdatum ans Finanzamt. Du musst nichts weiter tun.'
			: regime === 'DE'
				? 'Deine Zuwendungsbestätigung für das Finanzamt schicken wir dir per E-Mail — mehrere Spenden eines Jahres fassen wir in einer Sammelbestätigung zusammen.'
				: donor.wantsReceipt
					? 'Deine Spendenbescheinigung schicken wir dir per E-Mail.'
					: '';
	try {
		await sendTransactionalEmail({
			fetch,
			to: donor.email,
			subject: monthly
				? 'Danke für deine monatliche Spende 💚'
				: 'Danke für deine Spende ans Klimadashboard 💚',
			htmlContent: `
				<div style="font-family:sans-serif;max-width:520px;line-height:1.5">
					<p>Hallo ${firstName},</p>
					<p>${
						monthly
							? `vielen Dank für deine monatliche Spende von <b>${amount}</b>! Die erste Zahlung ist bei uns angekommen, ab nächstem Monat buchen wir sie automatisch ab.`
							: `vielen Dank für deine Spende von <b>${amount}</b>! Sie ist bei uns angekommen.`
					}</p>
					<p>Damit hilfst du uns, Klimadaten frei zugänglich, verständlich und unabhängig zu machen.</p>
					${taxNote ? `<p>${taxNote}</p>` : ''}
					${
						monthly
							? `<p>Ändern oder beenden kannst du deine monatliche Spende jederzeit unter <a href="${baseUrl}/donate/manage">${baseUrl.replace(/^https?:\/\//, '')}/donate/manage</a>.</p>`
							: ''
					}
					<p style="font-size:13px;color:#666">Zahlungsreferenz: ${esc(payment.id)} · abgewickelt über Mollie B.V. (Amsterdam)<br>
					Wofür wir das Geld ausgeben, legen wir offen: <a href="${baseUrl}/finance">${baseUrl.replace(/^https?:\/\//, '')}/finance</a></p>
					<p>Danke &amp; liebe Grüße<br>dein Klimadashboard-Team</p>
				</div>`
		});
	} catch (e) {
		console.error(`[${donor.dbg}] thank-you email failed (non-fatal)`, e);
	}
}

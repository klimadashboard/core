import type { Actions } from './$types';
import { fail } from '@sveltejs/kit';
import { findCustomersByEmail, listSubscriptions, mollieConfigured, mollieMode } from '$lib/server/mollie';
import { sendTransactionalEmail } from '$lib/server/brevo';
import { allowManageRequest, createManageToken } from '$lib/server/donationGuard';
import { donationUrls } from '$lib/server/donations';

const GENERIC_MESSAGE =
	'Falls wir eine monatliche Spende mit dieser E-Mail-Adresse finden, bekommst du in Kürze einen Link zur Verwaltung zugeschickt.';

/**
 * Sends a signed, 24h link to /donate/manage/<token> — Mollie has no customer
 * portal, so this is ours. Always the same answer, found or not, so the form can't
 * be used to find out who donates.
 */
export const actions: Actions = {
	default: async (event) => {
		const fd = await event.request.formData();
		const email = String(fd.get('email') ?? '').trim();
		if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
			return fail(400, { error: 'Bitte eine gültige E-Mail-Adresse angeben.' });
		}
		if (String(fd.get('website') ?? '')) return { success: true, message: GENERIC_MESSAGE }; // honeypot
		if (!allowManageRequest(event, email)) {
			return fail(429, { error: 'Zu viele Anfragen. Bitte versuche es in einer Stunde erneut.' });
		}

		try {
			if (!mollieConfigured()) return { success: true, message: GENERIC_MESSAGE };
			const customers = await findCustomersByEmail(event.fetch, email);
			let hasSubscription = false;
			for (const c of customers) {
				const subs = await listSubscriptions(event.fetch, c.id);
				if (subs.some((s) => s.status === 'active' || s.status === 'pending' || s.status === 'suspended')) {
					hasSubscription = true;
					break;
				}
			}
			if (hasSubscription) {
				const link = `${donationUrls(event.url.origin).base}/donate/manage/${createManageToken(email)}`;
				// Test customers are test data: log the link rather than email it.
				if (mollieMode() === 'test') {
					console.info('[donate/manage] TEST MODE — manage link not emailed:', link);
					return { success: true, message: GENERIC_MESSAGE };
				}
				await sendTransactionalEmail({
					fetch: event.fetch,
					to: email,
					subject: 'Deine monatliche Spende verwalten – Klimadashboard',
					htmlContent: `
						<div style="font-family:sans-serif;max-width:480px;line-height:1.5">
							<p>Hallo,</p>
							<p>über diesen Link kannst du den Betrag deiner monatlichen Spende ans Klimadashboard ändern oder sie beenden:</p>
							<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#15803d;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">Spende verwalten</a></p>
							<p style="font-size:12px;color:#888">Der Link ist 24 Stunden gültig. Falls du das nicht angefordert hast, kannst du diese E-Mail einfach ignorieren.</p>
						</div>`
				});
			}
		} catch (e) {
			console.error('[donate/manage] failed', e);
		}
		return { success: true, message: GENERIC_MESSAGE };
	}
};

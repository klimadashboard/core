import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { altchaChallengeResponse, onlineDonationsEnabled } from '$lib/server/donationGuard';

/**
 * Issues the proof-of-work challenge the donate form solves before every payment
 * creation. Self-hosted: no visitor data goes to any third party.
 */
export const GET: RequestHandler = async () => {
	if (!onlineDonationsEnabled()) throw error(503, 'Online-Zahlung ist gerade nicht verfügbar.');
	return altchaChallengeResponse();
};

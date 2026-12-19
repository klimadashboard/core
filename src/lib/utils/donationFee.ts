/**
 * Smallest online donation we accept. Shared by the form and the API so the two can
 * never drift apart — if they did, the form would happily submit an amount the
 * server then rejects. Bank transfers have no minimum.
 */
export const MIN_DONATION_EUR = 10;

/** Largest online donation (EPS caps at €10,000); larger gifts go by bank transfer. */
export const MAX_DONATION_EUR = 10_000;

/**
 * Largest monthly donation: renewals after an EPS first payment run as SEPA Direct
 * Debit, which Mollie caps at €1,000 per charge by default.
 */
export const MAX_MONTHLY_DONATION_EUR = 1_000;

/**
 * Mollie EEA consumer card fee: 1.8% + €0.25 (Dec 2026). The checkout method is only
 * chosen on Mollie's page, so the most common expensive case is what a donor covers;
 * EPS (1.5% + €0.25) and SEPA (€0.35) cost us less. Rounded up so our net never
 * falls short of the donation.
 */
export function calculateFee(donationEUR: number): { fee: number; total: number } {
	const rate = 0.018;
	const fixed = 0.25;
	const rawFee = (donationEUR + fixed) / (1 - rate) - donationEUR;
	const fee = Math.ceil(rawFee * 100) / 100;
	const total = Math.round((donationEUR + fee) * 100) / 100;
	return { fee, total };
}

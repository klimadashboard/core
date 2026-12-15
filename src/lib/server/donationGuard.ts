/**
 * Protection for the endpoints that create card payments.
 *
 * Why this exists: Stripe closed our account in December 2026 after payments that
 * "don't appear to have been authorised by the customer" — the classic signature of
 * card testing, where stolen card numbers are run through a donation form to find
 * out which still work. Our create-payment-intent endpoint used to hand out a
 * payment for any anonymous POST, which made it an ideal target. Any new payment
 * provider will close us just the same unless that endpoint is defended, so every
 * payment creation now has to pass three gates, cheapest first:
 *
 *  1. Card payments must be switched on (DONATION_CARD_ENABLED). Off by default, so a
 *     deployment without a working payment provider never exposes the endpoint.
 *  2. Rate limits per IP, per donor email and globally. The global cap is the one
 *     that matters against a botnet rotating IPs: it bounds the damage per hour.
 *  3. A self-hosted ALTCHA proof-of-work. Costs a real donor about a second of
 *     invisible computation; costs an attacker that second for every single card.
 *     No third party is involved (DSGVO), the challenge is signed and verified here.
 *
 * All state is in memory, which is fine for our single Node process: a restart
 * only resets the counters and invalidates challenges issued in the last minutes.
 */
import { error, type RequestEvent } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { create, CappedMap, deriveHmacKeySecret, randomInt } from 'altcha-lib/frameworks/sveltekit';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { randomBytes } from 'node:crypto';

// ───────────────────────────────── Feature switch

/** Read at request time, so it can be flipped in Coolify without a rebuild. */
export function cardPaymentsEnabled(): boolean {
	return env.DONATION_CARD_ENABLED === 'true';
}

// ───────────────────────────────── ALTCHA

// Without a configured secret, a random one per process still works — challenges
// are issued and verified by this same process. Configure it anyway so challenges
// survive a restart and stay valid if we ever run more than one instance.
const hmacSecret = env.ALTCHA_HMAC_SECRET || randomBytes(32).toString('hex');
if (!env.ALTCHA_HMAC_SECRET && cardPaymentsEnabled()) {
	console.warn('[donationGuard] ALTCHA_HMAC_SECRET not set — using a per-process random secret');
}
const hmacKeySecretPromise = deriveHmacKeySecret(hmacSecret);

const CHALLENGE_TTL_MS = 10 * 60 * 1000;

// Every solved challenge may be used exactly once.
const usedChallenges = new CappedMap<string, boolean>({ maxSize: 50_000 });

let altchaInstance: Promise<ReturnType<typeof create>> | null = null;
function altcha() {
	altchaInstance ??= hmacKeySecretPromise.then((hmacKeySignatureSecret) =>
		create({
			deriveKey,
			hmacSignatureSecret: hmacSecret,
			hmacKeySignatureSecret,
			store: usedChallenges,
			createChallengeParameters: () => ({
				algorithm: 'PBKDF2/SHA-256',
				cost: 5_000,
				counter: randomInt(5_000, 10_000),
				expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS)
			})
		})
	);
	return altchaInstance;
}

/** GET handler body for the challenge endpoint the widget fetches from. */
export async function altchaChallengeResponse(): Promise<Response> {
	return (await altcha()).challengeHandler();
}

async function verifyAltcha(payload: unknown): Promise<string | null> {
	const a = await altcha();
	const result = await a.verify(
		payload,
		deriveKey,
		hmacSecret,
		await hmacKeySecretPromise,
		usedChallenges
	);
	return result.error;
}

// ───────────────────────────────── Rate limiting

const WINDOW_15M = 15 * 60 * 1000;
const WINDOW_1H = 60 * 60 * 1000;
const WINDOW_24H = 24 * 60 * 60 * 1000;

// Generous enough for a real donor who changes amount and frequency a few times
// (every change creates a new payment), tight enough to make testing cards slow.
const LIMITS = {
	ipShort: { max: 10, windowMs: WINDOW_15M },
	ipDay: { max: 30, windowMs: WINDOW_24H },
	emailDay: { max: 15, windowMs: WINDOW_24H },
	// Our busiest campaign day so far stayed far below this. When it trips, every
	// donor is blocked for a while — that is the point: it caps a distributed attack.
	global: { max: 120, windowMs: WINDOW_1H }
} as const;

const hits = new Map<string, number[]>();
let lastSweep = Date.now();

/** Records a hit and returns whether the key is still within its limit. */
function take(key: string, { max, windowMs }: { max: number; windowMs: number }): boolean {
	const now = Date.now();
	sweep(now);
	const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
	if (recent.length >= max) {
		hits.set(key, recent);
		return false;
	}
	recent.push(now);
	hits.set(key, recent);
	return true;
}

/** Drops keys with no hit in the last 24h, so the map can't grow without bound. */
function sweep(now: number) {
	if (now - lastSweep < WINDOW_15M) return;
	lastSweep = now;
	for (const [key, times] of hits) {
		if (!times.some((t) => now - t < WINDOW_24H)) hits.delete(key);
	}
}

/**
 * The visitor's IP. Behind Coolify's proxy, getClientAddress() is the proxy itself
 * unless ADDRESS_HEADER is configured, so prefer the right-most X-Forwarded-For
 * entry: it is the one our own proxy appended, which a client cannot forge.
 */
function clientIp(event: RequestEvent): string {
	const xff = event.request.headers.get('x-forwarded-for');
	if (xff) {
		const parts = xff
			.split(',')
			.map((p) => p.trim())
			.filter(Boolean);
		if (parts.length) return parts[parts.length - 1];
	}
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}

// ───────────────────────────────── The gate

/**
 * Throws a SvelteKit error unless this request may create a payment. Call it
 * before talking to the payment provider at all.
 */
export async function guardPaymentCreation(
	event: RequestEvent,
	opts: { altchaPayload: unknown; email: string; dbg: string }
): Promise<void> {
	if (!cardPaymentsEnabled()) {
		throw error(503, {
			message: 'Online-Zahlung ist gerade nicht verfügbar. Bitte spende per Überweisung.'
		});
	}

	// Proof-of-work first: a request without a solved challenge must not count
	// against the limits, or a bot could burn the global budget for real donors.
	const altchaError = await verifyAltcha(opts.altchaPayload);
	if (altchaError) {
		console.warn(`[${opts.dbg}] ALTCHA verification failed: ${altchaError}`);
		throw error(403, { message: 'Sicherheitsprüfung fehlgeschlagen. Bitte lade die Seite neu.' });
	}

	const ip = clientIp(event);
	const email = opts.email.trim().toLowerCase();
	// Narrowest first, stopping at the first one that trips: a single noisy IP is
	// turned away before it can eat into the global budget everyone shares.
	const checks: [string, string, { max: number; windowMs: number }][] = [
		['ip-15m', `ip15:${ip}`, LIMITS.ipShort],
		['ip-24h', `ip24:${ip}`, LIMITS.ipDay],
		['email-24h', `mail:${email}`, LIMITS.emailDay],
		['global', 'global', LIMITS.global]
	];
	const tripped = checks.find(([, key, limit]) => !take(key, limit));
	if (tripped) {
		// No IP or email in the log — the limit name is enough to see an attack.
		console.warn(`[${opts.dbg}] payment creation rate-limited (${tripped[0]})`);
		throw error(429, {
			message:
				'Zu viele Zahlungsversuche. Bitte versuche es später erneut oder spende per Überweisung.'
		});
	}
}

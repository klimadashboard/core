/**
 * Protection for everything that creates or manages online donations.
 *
 * Why this exists: Stripe closed our account in December 2026 after payments that
 * "don't appear to have been authorised by the customer" — the classic signature of
 * card testing, where stolen card numbers are run through a donation form to find
 * out which still work. Our payment endpoint used to hand out a payment for any
 * anonymous POST, which made it an ideal target. Mollie (or anyone else) will close
 * us just the same unless that is defended, so every payment creation has to pass:
 *
 *  1. The switch: DONATION_ONLINE_ENABLED=true and a Mollie key, and the circuit
 *     breaker below must not have tripped.
 *  2. A honeypot field the form never fills (checked by the endpoint).
 *  3. A self-hosted ALTCHA proof-of-work. Costs a real donor about a second of
 *     invisible computation; costs an attacker that second for every attempt.
 *     No third party is involved (DSGVO).
 *  4. Rate limits per IP, per donor email and globally. The global cap is the one
 *     that matters against a botnet rotating IPs: it bounds the damage per hour.
 *
 * And afterwards, a circuit breaker: if Mollie reports a burst of failed payments
 * (what card testing looks like from our side), online donations switch themselves
 * off for a few hours and the team gets an email.
 *
 * All state is in memory, which is fine for our single Node process: a restart
 * resets the counters and invalidates challenges issued in the last minutes.
 */
import { error, type RequestEvent } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { create, CappedMap, randomInt } from 'altcha-lib/frameworks/sveltekit';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { mollieConfigured, mollieMode } from '$lib/server/mollie';
import { sendTransactionalEmail } from '$lib/server/brevo';

// ───────────────────────────────── Secrets

// Without DONATION_SECRET a random one per process still works for ALTCHA, but
// management links in emails then die with every deploy — so set it in production.
const masterSecret = env.DONATION_SECRET || randomBytes(32).toString('hex');
if (!env.DONATION_SECRET && env.DONATION_ONLINE_ENABLED === 'true') {
	console.warn('[donationGuard] DONATION_SECRET not set — using a per-process random secret');
}
const subkey = (label: string) => createHmac('sha256', masterSecret).update(label).digest('hex');
const ALTCHA_SECRET = subkey('altcha-signature');
const ALTCHA_KEY_SECRET = subkey('altcha-key-signature');
const LINK_SECRET = subkey('manage-link');

// ───────────────────────────────── Circuit breaker

const FAILURE_WINDOW_MS = 60 * 60 * 1000;
/** Real donors almost never fail a payment; card testers fail most of theirs. */
const FAILURES_TO_TRIP = 10;
const PAUSE_MS = 6 * 60 * 60 * 1000;

let failureTimes: number[] = [];
let pausedUntil = 0;

/** Called by the webhook for every payment Mollie reports as failed. */
// Each failed payment counts once: the webhook can be called by anyone with a
// payment id, so repeated calls for one failure must not trip the breaker.
const countedFailures = new CappedMap<string, boolean>({ maxSize: 10_000 });

export function recordFailedPayment(paymentId: string, dbg: string) {
	if (countedFailures.has(paymentId)) return;
	countedFailures.set(paymentId, true);
	const now = Date.now();
	failureTimes = failureTimes.filter((t) => now - t < FAILURE_WINDOW_MS);
	failureTimes.push(now);
	console.warn(`[${dbg}] failed payment counted: ${failureTimes.length}/${FAILURES_TO_TRIP} in the last hour`);
	if (failureTimes.length >= FAILURES_TO_TRIP && now >= pausedUntil) {
		pausedUntil = now + PAUSE_MS;
		console.error(
			`[${dbg}] CIRCUIT BREAKER: ${failureTimes.length} failed payments within an hour — online donations paused for 6h`
		);
		void alertTeam(
			'breaker',
			'Online-Spenden automatisch pausiert',
			`<p>Innerhalb einer Stunde sind ${failureTimes.length} Zahlungen bei Mollie fehlgeschlagen — das sieht nach Card Testing aus.</p>
			<p>Online-Spenden sind deshalb bis ${new Date(pausedUntil).toLocaleString('de-AT', { timeZone: 'Europe/Vienna' })} pausiert (nur Überweisung). Bitte im Mollie-Dashboard die fehlgeschlagenen Zahlungen prüfen. Ein Neustart des Servers hebt die Pause sofort auf.</p>`
		);
	}
}

// ───────────────────────────────── Feature switch

/** Read at request time, so DONATION_ONLINE_ENABLED can be flipped in Coolify without a rebuild. */
export function onlineDonationsEnabled(): boolean {
	return env.DONATION_ONLINE_ENABLED === 'true' && mollieConfigured() && Date.now() >= pausedUntil;
}

// ───────────────────────────────── Alerts

const lastAlert = new Map<string, number>();

/**
 * Emails DONATION_ALERT_EMAIL, at most once per kind every 6h. Never throws and
 * never carries donor data beyond what the team needs to find the case in Mollie.
 */
export async function alertTeam(kind: string, subject: string, html: string) {
	const to = env.DONATION_ALERT_EMAIL;
	const now = Date.now();
	if (!to || now - (lastAlert.get(kind) ?? 0) < PAUSE_MS) return;
	lastAlert.set(kind, now);
	try {
		await sendTransactionalEmail({
			fetch: globalThis.fetch,
			to,
			subject: `[Klimadashboard Spenden${mollieMode() === 'test' ? ' TEST' : ''}] ${subject}`,
			htmlContent: `<div style="font-family:sans-serif;max-width:560px">${html}</div>`
		});
	} catch (e) {
		console.error('[donationGuard] alert email failed', e);
	}
}

// ───────────────────────────────── ALTCHA

const CHALLENGE_TTL_MS = 10 * 60 * 1000;

// Every solved challenge may be used exactly once.
const usedChallenges = new CappedMap<string, boolean>({ maxSize: 50_000 });

const altcha = create({
	deriveKey,
	hmacSignatureSecret: ALTCHA_SECRET,
	hmacKeySignatureSecret: ALTCHA_KEY_SECRET,
	store: usedChallenges,
	createChallengeParameters: () => ({
		algorithm: 'PBKDF2/SHA-256',
		cost: 5_000,
		counter: randomInt(5_000, 10_000),
		expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS)
	})
});

/** GET handler body for the challenge endpoint the widget fetches from. */
export function altchaChallengeResponse(): Promise<Response> {
	return altcha.challengeHandler();
}

async function verifyAltcha(payload: unknown): Promise<string | null> {
	const result = await altcha.verify(
		payload,
		deriveKey,
		ALTCHA_SECRET,
		ALTCHA_KEY_SECRET,
		usedChallenges
	);
	return result.error;
}

// ───────────────────────────────── Rate limiting

const WINDOW_15M = 15 * 60 * 1000;
const WINDOW_1H = 60 * 60 * 1000;
const WINDOW_24H = 24 * 60 * 60 * 1000;

type Limit = { max: number; windowMs: number };

// A donor creates one payment per attempt now (hosted checkout, created on submit),
// so these are generous for humans who retry and tight for anything automated.
const PAYMENT_LIMITS = {
	ipShort: { max: 6, windowMs: WINDOW_15M },
	ipDay: { max: 20, windowMs: WINDOW_24H },
	emailDay: { max: 8, windowMs: WINDOW_24H },
	// Far above our busiest campaign day. When it trips, every donor is turned
	// away for a while — that is the point: it caps a distributed attack.
	global: { max: 60, windowMs: WINDOW_1H }
} satisfies Record<string, Limit>;

// "Manage my donation" sends an email — limit it so nobody can mail-bomb a donor.
const MANAGE_LIMITS = {
	ip: { max: 10, windowMs: WINDOW_1H },
	email: { max: 3, windowMs: WINDOW_1H }
} satisfies Record<string, Limit>;

const hits = new Map<string, number[]>();
let lastSweep = Date.now();

/** Records a hit and returns whether the key is still within its limit. */
function take(key: string, { max, windowMs }: Limit): boolean {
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

/** Narrowest first, stopping at the first that trips, so one noisy IP can't eat the shared budget. */
function firstTripped(checks: [name: string, key: string, limit: Limit][]): string | null {
	return checks.find(([, key, limit]) => !take(key, limit))?.[0] ?? null;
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

// ───────────────────────────────── The gates

/**
 * Throws a SvelteKit error unless this request may create a payment. Call it
 * before talking to Mollie at all.
 */
export async function guardPaymentCreation(
	event: RequestEvent,
	opts: { altchaPayload: unknown; email: string; dbg: string }
): Promise<void> {
	if (!onlineDonationsEnabled()) {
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
	const tripped = firstTripped([
		['ip-15m', `pay-ip15:${ip}`, PAYMENT_LIMITS.ipShort],
		['ip-24h', `pay-ip24:${ip}`, PAYMENT_LIMITS.ipDay],
		['email-24h', `pay-mail:${opts.email.trim().toLowerCase()}`, PAYMENT_LIMITS.emailDay],
		['global', 'pay-global', PAYMENT_LIMITS.global]
	]);
	if (tripped) {
		// No IP or email in the log — the limit name is enough to see an attack.
		console.warn(`[${opts.dbg}] payment creation rate-limited (${tripped})`);
		if (tripped === 'global') {
			void alertTeam(
				'global-limit',
				'Ungewöhnlich viele Zahlungsversuche',
				'<p>Das globale Limit für neue Online-Spenden (60 pro Stunde) wurde erreicht. Das kann eine erfolgreiche Kampagne sein — oder ein Angriff. Bitte im Mollie-Dashboard nachsehen.</p>'
			);
		}
		throw error(429, {
			message:
				'Zu viele Zahlungsversuche. Bitte versuche es später erneut oder spende per Überweisung.'
		});
	}
}

/** Returns false when a "manage my donation" email may not be sent right now. */
export function allowManageRequest(event: RequestEvent, email: string): boolean {
	const tripped = firstTripped([
		['ip', `manage-ip:${clientIp(event)}`, MANAGE_LIMITS.ip],
		['email', `manage-mail:${email.trim().toLowerCase()}`, MANAGE_LIMITS.email]
	]);
	if (tripped) console.warn(`[donate/manage] rate-limited (${tripped})`);
	return !tripped;
}

// ───────────────────────────────── Management links

const LINK_TTL_MS = 24 * 60 * 60 * 1000;
const LINK_KEY = Buffer.from(LINK_SECRET, 'hex'); // 32 bytes → AES-256

/**
 * An opaque token proving the holder received email at this address, valid 24h.
 * Encrypted (AES-256-GCM, which also authenticates it), so the link itself reveals
 * no email address to server logs or anyone it's forwarded to.
 */
export function createManageToken(email: string): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', LINK_KEY, iv);
	const plain = JSON.stringify({ e: email.trim().toLowerCase(), x: Date.now() + LINK_TTL_MS });
	const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
	return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString('base64url');
}

/** The email the token was issued for, or null if forged, tampered with or expired. */
export function verifyManageToken(token: string): string | null {
	try {
		const raw = Buffer.from(token, 'base64url');
		if (raw.length < 29) return null;
		const decipher = createDecipheriv('aes-256-gcm', LINK_KEY, raw.subarray(0, 12));
		decipher.setAuthTag(raw.subarray(12, 28));
		const plain = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
		const { e, x } = JSON.parse(plain) as { e: string; x: number };
		return typeof e === 'string' && x > Date.now() ? e : null;
	} catch {
		return null;
	}
}

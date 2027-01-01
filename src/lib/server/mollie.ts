/**
 * Thin client for the Mollie REST API v2 (https://docs.mollie.com/reference).
 *
 * Mollie B.V. (Amsterdam) processes our online donations since Stripe closed our
 * account in December 2026. We use the hosted checkout: donors enter card or bank
 * details on Mollie's page, never on ours, so no payment data touches our servers.
 *
 * Deliberately no SDK: the handful of calls we need are plain REST, and a thin
 * wrapper keeps every request auditable.
 */
import { env } from '$env/dynamic/private';

const API = 'https://api.mollie.com/v2';

export type Fetch = typeof globalThis.fetch;

export interface Amount {
	currency: 'EUR';
	/** Always two decimals, dot separator: "10.00". */
	value: string;
}

export type PaymentStatus =
	| 'open'
	| 'pending'
	| 'authorized'
	| 'paid'
	| 'canceled'
	| 'expired'
	| 'failed';

export type SequenceType = 'oneoff' | 'first' | 'recurring';

/** Donor details travel with the payment/subscription — Mollie caps metadata at ~1 kB. */
export type DonorMetadata = Record<string, string>;

export interface Payment {
	id: string;
	mode: 'live' | 'test';
	status: PaymentStatus;
	amount: Amount;
	amountRefunded?: Amount;
	amountChargedBack?: Amount;
	description: string;
	method: string | null;
	metadata: DonorMetadata | null;
	sequenceType: SequenceType;
	customerId?: string;
	mandateId?: string;
	subscriptionId?: string;
	createdAt: string;
	paidAt?: string;
	/** Method-specific; for cards it carries the last failed attempt's reason. */
	details?: { failureReason?: string; failureMessage?: string } | null;
	_links: { checkout?: { href: string } };
}

export interface Customer {
	id: string;
	name: string | null;
	email: string | null;
	metadata: DonorMetadata | null;
	createdAt: string;
}

export type SubscriptionStatus = 'pending' | 'active' | 'canceled' | 'suspended' | 'completed';

export interface Subscription {
	id: string;
	customerId: string;
	status: SubscriptionStatus;
	amount: Amount;
	interval: string;
	description: string;
	startDate: string;
	nextPaymentDate?: string;
	createdAt: string;
	canceledAt?: string;
	metadata: DonorMetadata | null;
}

export class MollieError extends Error {
	constructor(
		readonly status: number,
		readonly title: string,
		readonly detail: string,
		readonly field?: string
	) {
		super(`Mollie ${status} ${title}: ${detail}${field ? ` (${field})` : ''}`);
	}
}

export function mollieConfigured(): boolean {
	return /^(test|live)_\w{20,}$/.test(env.MOLLIE_API_KEY ?? '');
}

/** "test" or "live", from the key — shown in logs so a test payment is never mistaken for a real one. */
export function mollieMode(): 'test' | 'live' | null {
	const key = env.MOLLIE_API_KEY ?? '';
	return key.startsWith('live_') ? 'live' : key.startsWith('test_') ? 'test' : null;
}

async function request<T>(
	fetch: Fetch,
	method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
	path: string,
	body?: unknown,
	opts: { idempotencyKey?: string } = {}
): Promise<T> {
	if (!mollieConfigured()) throw new Error('Server misconfiguration: MOLLIE_API_KEY is not set');
	const url = path.startsWith('https://') ? path : `${API}${path}`;
	const res = await fetch(url, {
		method,
		headers: {
			Authorization: `Bearer ${env.MOLLIE_API_KEY}`,
			...(body ? { 'Content-Type': 'application/json' } : {}),
			...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {})
		},
		body: body ? JSON.stringify(body) : undefined
	});
	if (res.status === 204) return undefined as T;
	const json = await res.json().catch(() => null);
	if (!res.ok) {
		throw new MollieError(
			res.status,
			json?.title ?? res.statusText,
			json?.detail ?? 'unknown error',
			json?.field
		);
	}
	return json as T;
}

/** 12.5 → "12.50" */
export function toAmount(eur: number): Amount {
	return { currency: 'EUR', value: (Math.round(eur * 100) / 100).toFixed(2) };
}

export function amountEUR(a: Amount | undefined | null): number {
	return a ? Number(a.value) : 0;
}

// ───────────────────────────────── Payments

export function createPayment(
	fetch: Fetch,
	p: {
		amount: Amount;
		description: string;
		redirectUrl: string;
		cancelUrl?: string;
		webhookUrl?: string;
		locale?: string;
		metadata: DonorMetadata;
		sequenceType?: SequenceType;
		customerId?: string;
	},
	idempotencyKey?: string
): Promise<Payment> {
	return request<Payment>(fetch, 'POST', '/payments', p, { idempotencyKey });
}

export function getPayment(fetch: Fetch, id: string): Promise<Payment> {
	return request<Payment>(fetch, 'GET', `/payments/${encodeURIComponent(id)}`);
}

// ───────────────────────────────── Customers

export function createCustomer(
	fetch: Fetch,
	c: { name: string; email: string; locale?: string; metadata?: DonorMetadata }
): Promise<Customer> {
	return request<Customer>(fetch, 'POST', '/customers', c);
}

export function getCustomer(fetch: Fetch, id: string): Promise<Customer> {
	return request<Customer>(fetch, 'GET', `/customers/${encodeURIComponent(id)}`);
}

export function updateCustomer(
	fetch: Fetch,
	id: string,
	patch: { name?: string; email?: string; metadata?: DonorMetadata }
): Promise<Customer> {
	return request<Customer>(fetch, 'PATCH', `/customers/${encodeURIComponent(id)}`, patch);
}

/**
 * Mollie can't filter customers by email, so the donation manager walks the full
 * list. Fine at our scale (a few hundred monthly donors); revisit beyond ~10k.
 */
export async function findCustomersByEmail(fetch: Fetch, email: string): Promise<Customer[]> {
	const wanted = email.trim().toLowerCase();
	const found: Customer[] = [];
	let next: string | null = '/customers?limit=250';
	for (let page = 0; next && page < 100; page++) {
		const res: {
			_embedded: { customers: Customer[] };
			_links: { next: { href: string } | null };
		} = await request(fetch, 'GET', next);
		for (const c of res._embedded.customers) {
			if (c.email?.trim().toLowerCase() === wanted) found.push(c);
		}
		next = res._links.next?.href ?? null;
	}
	return found;
}

// ───────────────────────────────── Subscriptions

export function createSubscription(
	fetch: Fetch,
	customerId: string,
	s: {
		amount: Amount;
		interval: string;
		startDate: string;
		description: string;
		webhookUrl?: string;
		metadata?: DonorMetadata;
	},
	idempotencyKey?: string
): Promise<Subscription> {
	return request<Subscription>(
		fetch,
		'POST',
		`/customers/${encodeURIComponent(customerId)}/subscriptions`,
		s,
		{ idempotencyKey }
	);
}

export function getSubscription(
	fetch: Fetch,
	customerId: string,
	subscriptionId: string
): Promise<Subscription> {
	return request<Subscription>(
		fetch,
		'GET',
		`/customers/${encodeURIComponent(customerId)}/subscriptions/${encodeURIComponent(subscriptionId)}`
	);
}

export async function listSubscriptions(fetch: Fetch, customerId: string): Promise<Subscription[]> {
	const res = await request<{ _embedded?: { subscriptions: Subscription[] } }>(
		fetch,
		'GET',
		`/customers/${encodeURIComponent(customerId)}/subscriptions?limit=250`
	);
	return res._embedded?.subscriptions ?? [];
}

export function updateSubscription(
	fetch: Fetch,
	customerId: string,
	subscriptionId: string,
	patch: { amount?: Amount }
): Promise<Subscription> {
	return request<Subscription>(
		fetch,
		'PATCH',
		`/customers/${encodeURIComponent(customerId)}/subscriptions/${encodeURIComponent(subscriptionId)}`,
		patch
	);
}

export function cancelSubscription(
	fetch: Fetch,
	customerId: string,
	subscriptionId: string
): Promise<Subscription> {
	return request<Subscription>(
		fetch,
		'DELETE',
		`/customers/${encodeURIComponent(customerId)}/subscriptions/${encodeURIComponent(subscriptionId)}`
	);
}

<script lang="ts">
	import { browser } from '$app/environment';
	import Projects from './Projects.svelte';
	import PaymentMethods from '$lib/components/PaymentMethods.svelte';
	import { IconLock, IconBuildingBank, IconCreditCard } from '@tabler/icons-svelte-runes';
	import { page } from '$app/state';
	import getDirectusInstance from '$lib/utils/directus';
	import {
		calculateFee,
		MIN_DONATION_EUR,
		MAX_DONATION_EUR,
		MAX_MONTHLY_DONATION_EUR
	} from '$lib/utils/donationFee';
	import { taxRegime, needsAddress, needsBirthdate } from '$lib/donationTax';
	import { isDonationBannerVariantId } from '$lib/donationBannerVariants';
	import { onMount, tick } from 'svelte';
	import QRCode from 'qrcode';

	// Online donations run through Mollie's hosted checkout. When they're switched
	// off (or the fraud circuit breaker has tripped) the form is a bank-transfer
	// helper only: IBAN, payment reference and GiroCode, with no server calls.
	const onlineEnabled = page.data.onlineEnabled === true;

	// ───────────────────────────────── Payment method & frequency
	type Method = 'online' | 'bank';
	let method: Method = onlineEnabled ? 'online' : 'bank';

	type Frequency = 'onetime' | 'recurring';
	let frequency: Frequency = 'onetime';

	// Monthly gifts are smaller — offering one-time amounts there scares people off.
	const presets: Record<Frequency, number[]> = {
		onetime: [30, 50, 100, 200],
		recurring: [10, 20, 30, 50]
	};
	const defaults: Record<Frequency, number> = { onetime: 50, recurring: 20 };
	$: suggestedAmounts = presets[frequency];

	// Amount = the DONATION, excluding any covered fee. `customAmount` stays separate
	// so the free-text field is empty while a preset is selected.
	let amount: number | '' = defaults.onetime;
	let customAmount = '';

	// ───────────────────────────────── Donor fields
	let name = '';
	let email = '';
	let birthdate = ''; // "YYYY-MM-DD" — AT tax reporting, or an opted-in receipt
	let country = 'AT';
	let wantsReceipt = false; // only offered outside AT/DE
	let state = '';
	let zip = '';
	let city = '';
	let addressLine = '';
	let details2 = '';
	let coverFee = false;
	let newsletter = false; // optional, opt-in — the only genuine consent on this form
	let website = ''; // honeypot, never shown to people

	type CountryOption = { id: string; name_de: string };
	let countries: CountryOption[] = [];

	$: regime = taxRegime(country);
	$: euro = amountEUR(amount);
	$: maxOnline = frequency === 'recurring' ? MAX_MONTHLY_DONATION_EUR : MAX_DONATION_EUR;
	$: fee = euro > 0 ? calculateFee(euro) : { fee: 0, total: 0 };
	$: chargedEUR = coverFee ? fee.total : euro;

	/** The address as the API expects it, or undefined when this country needs none. */
	$: addressPayload =
		needsAddress(country, wantsReceipt) && addressLine && zip && city
			? { addressLine, zip, city, state: state || undefined, details2: details2 || undefined }
			: undefined;

	// ───────────────────────────────── Validation — shown after the first submit,
	// instead of a greyed-out button nobody can explain to themselves.
	let submitted = false;
	$: errors = validate(
		method,
		euro,
		name,
		email,
		country,
		wantsReceipt,
		birthdate,
		addressLine,
		zip,
		city,
		maxOnline
	);
	function validate(
		m: Method,
		eur: number,
		n: string,
		e: string,
		c: string,
		receipt: boolean,
		dob: string,
		line: string,
		z: string,
		ci: string,
		max: number
	): Record<string, string> {
		const out: Record<string, string> = {};
		if (m === 'online') {
			if (eur < MIN_DONATION_EUR)
				out.amount = `Online geht es ab €${MIN_DONATION_EUR} — per Überweisung ist jeder Betrag willkommen.`;
			else if (eur > max)
				out.amount = `Online geht es bis €${max.toLocaleString('de-AT')} — für größere Beträge bitte per Überweisung.`;
			if (n.trim().length < 2) out.name = 'Bitte gib deinen Namen an.';
			if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()))
				out.email = 'Bitte gib eine gültige E-Mail-Adresse an.';
			if (needsBirthdate(c, receipt) && !dob) out.birthdate = 'Bitte gib dein Geburtsdatum an.';
			if (needsAddress(c, receipt) && !(line && z && ci))
				out.address = 'Bitte gib deine vollständige Anschrift an.';
		}
		return out;
	}

	// ───────────────────────────────── Setup
	let bannerVariant: string | null = null;
	let altchaWidget:
		| (HTMLElement & {
				reset: () => void;
				verify: () => Promise<{ payload: string } | null>;
		  })
		| null = null;

	onMount(async () => {
		// Registers <altcha-widget>; browser-only, and only needed for online payments.
		if (onlineEnabled) import('altcha').catch((e) => console.error('ALTCHA failed to load', e));

		if (location.hash === '#ueberweisung') method = 'bank';

		const presetAmount = page.url.searchParams.get('amount');
		if (presetAmount) {
			const parsed = parseFloat(presetAmount);
			if (!isNaN(parsed) && parsed > 0) {
				amount = parsed;
				if (!suggestedAmounts.includes(parsed)) customAmount = String(parsed);
			}
		}

		// Which donation-banner headline brought the donor here (A/B test).
		const bannerParam = page.url.searchParams.get('banner');
		if (isDonationBannerVariantId(bannerParam)) bannerVariant = bannerParam;

		if (presetAmount || bannerParam) {
			const url = new URL(window.location.href);
			url.searchParams.delete('amount');
			url.searchParams.delete('banner');
			window.history.replaceState({}, '', url.toString());
		}

		try {
			const directus = getDirectusInstance(fetch);
			// @ts-ignore
			const res = await directus.request<any[]>(
				// @ts-ignore
				(await import('@directus/sdk')).readItems('countries', {
					fields: ['id', 'name_de'],
					limit: 500,
					sort: ['name_de']
				})
			);
			if (Array.isArray(res)) countries = res as CountryOption[];
			if (!countries.find((c) => c.id === country)) {
				country = countries.find((c) => c.id === 'AT')?.id ?? countries[0]?.id ?? 'AT';
			}
		} catch (e) {
			console.error('Failed to load countries from Directus', e);
		}
	});

	function amountEUR(a: number | ''): number {
		return typeof a === 'number' && isFinite(a) ? Math.max(0, a) : 0;
	}
	function selectSuggestedAmount(val: number) {
		amount = val;
		customAmount = '';
		window.rybbit?.event('Donation Amount', { amount: val, preset: 'true' });
	}
	function handleCustomAmount(e: Event) {
		customAmount = (e.currentTarget as HTMLInputElement).value;
		const parsed = parseFloat(customAmount.replace(',', '.'));
		amount = isNaN(parsed) ? '' : parsed;
	}
	function selectFrequency(f: Frequency) {
		if (f === frequency) return;
		// Moving between the two preset rows: follow along, unless the donor typed
		// their own amount — that one stays.
		if (!customAmount) amount = defaults[f];
		frequency = f;
		window.rybbit?.event('Donation Frequency', { frequency: f });
	}
	function selectMethod(m: Method) {
		method = m;
		window.rybbit?.event('Donation Method', { method: m });
	}
	function toggleWantsReceipt() {
		wantsReceipt = !wantsReceipt;
		window.rybbit?.event('Donation Receipt Toggle', { wantsReceipt: String(wantsReceipt) });
	}

	// ───────────────────────────────── Online checkout

	let starting = false;
	let error = '';

	async function solveAltcha(): Promise<string> {
		if (!altchaWidget) throw new Error('Sicherheitsprüfung nicht geladen. Bitte lade die Seite neu.');
		altchaWidget.reset();
		const result = await altchaWidget.verify();
		if (!result?.payload) throw new Error('Sicherheitsprüfung fehlgeschlagen. Bitte lade die Seite neu.');
		return result.payload;
	}

	async function startCheckout() {
		submitted = true;
		error = '';
		if (Object.keys(errors).length) {
			await tick();
			document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			return;
		}
		starting = true;
		try {
			const altcha = await solveAltcha();
			const res = await fetch(`${window.location.pathname}/api/create-payment`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					amount: euro,
					frequency,
					coverFee,
					newsletter,
					name: name.trim(),
					email: email.trim(),
					country,
					birthdate: birthdate || undefined,
					wantsReceipt,
					address: addressPayload,
					altcha,
					website
				})
			});
			const body = await res.json().catch(() => null);
			if (!res.ok || !body?.checkoutUrl) {
				throw new Error(body?.message || 'Zahlung konnte nicht gestartet werden.');
			}
			window.rybbit?.event('Donation Checkout', {
				frequency,
				amount: euro,
				coverFee: String(coverFee),
				...(bannerVariant && { banner: bannerVariant })
			});
			window.location.href = body.checkoutUrl;
			// Stay in the "starting" state while the browser navigates away.
		} catch (e: any) {
			error = e?.message || 'Zahlung konnte nicht gestartet werden. Bitte versuche es erneut.';
			window.rybbit?.event('Donation Error', { method: 'online', message: error });
			starting = false;
		}
	}

	// ───────────────────────────────── Bank transfer

	const iban = 'AT10 3468 0000 0133 6452';
	const bic = 'RZOOAT2L680';
	const receiverName = 'Klimadashboard';

	/** "1990-04-23" → "23.04.1990" */
	function formatDob(iso: string): string {
		const [y, m, d] = iso.split('-');
		return y && m && d ? `${d}.${m}.${y}` : '';
	}

	// SEPA allows 140 characters of unstructured reference. Name (and, for Austria,
	// birthdate) is what lets us match the transfer and report it to the Finanzamt.
	$: remittance = [
		'Spende',
		name.trim().slice(0, 100),
		regime === 'AT' && birthdate ? formatDob(birthdate) : ''
	]
		.filter(Boolean)
		.join(' ');

	/** EPC069-12 "GiroCode" payload, read by most AT/DE banking apps. */
	function epcPayload(amountNum: number, reference: string): string {
		return [
			'BCD',
			'002',
			'1', // UTF-8
			'SCT',
			bic,
			receiverName,
			iban.replace(/\s+/g, ''),
			amountNum > 0 ? `EUR${amountNum.toFixed(2)}` : '',
			'', // purpose code
			'', // structured reference
			reference,
			''
		].join('\n');
	}

	// Rendered locally in the browser — donor data must never leave the device.
	// EPC requires error correction "M" and a single UTF-8 byte-mode segment.
	let qrSvg = '';
	let qrToken = 0;
	$: if (browser && method === 'bank') renderQr(epcPayload(euro, remittance));
	async function renderQr(data: string) {
		const token = ++qrToken;
		try {
			const svg = await QRCode.toString(
				[{ data: new TextEncoder().encode(data), mode: 'byte' }],
				{ type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#000000', light: '#ffffff' } }
			);
			if (token === qrToken) qrSvg = svg;
		} catch (e) {
			console.error('GiroCode rendering failed', e);
		}
	}

	let copied = '';
	let copiedTimer: ReturnType<typeof setTimeout>;
	async function copy(field: string, value: string) {
		try {
			await navigator.clipboard.writeText(value);
			copied = field;
			clearTimeout(copiedTimer);
			copiedTimer = setTimeout(() => (copied = ''), 2000);
			window.rybbit?.event('Donation Bank Copy', { field });
		} catch {
			// Clipboard blocked: the value is on screen and selectable anyway.
		}
	}

	const fmt = (v: number) => v.toFixed(2).replace('.', ',');

	/** Germany needs the address for the Zuwendungsbestätigung — a transfer doesn't carry it. */
	$: receiptMailto = `mailto:team@klimadashboard.org?subject=${encodeURIComponent(
		'Zuwendungsbestätigung für meine Überweisung'
	)}&body=${encodeURIComponent(
		[
			'Hallo Klimadashboard-Team,',
			'',
			`ich habe ${euro > 0 ? `${fmt(euro)} € ` : ''}überwiesen (Verwendungszweck: ${remittance}) und hätte gern eine Zuwendungsbestätigung an:`,
			'',
			name,
			[addressLine, details2].filter(Boolean).join(', '),
			[zip, city].filter(Boolean).join(' '),
			countries.find((c) => c.id === country)?.name_de ?? country
		].join('\n')
	)}`;

	const returnTo = page.url.searchParams.get('returnTo');
	function cleanURL(url: string) {
		return url.replace(/^https?:\/\//, '');
	}

	const inputClass =
		'w-full rounded-xl bg-white dark:bg-gray-800 border px-3 py-2 focus:outline-none focus:ring-2 focus:ring-green-600';
	const borderFor = (field: string, errs: Record<string, string>, show: boolean) =>
		show && errs[field]
			? 'border-red-500 dark:border-red-400'
			: 'border-gray-200 dark:border-gray-700';
</script>

<div class="max-w-3xl mx-auto p-4">
	<p class="text-sm">
		<a
			href={returnTo ?? 'https://klimadashboard.org'}
			class="opacity-80 underline hover:opacity-100 underline-offset-2"
		>
			&larr; zurück zu
			{#if returnTo}{cleanURL(returnTo)}{:else}klimadashboard.org{/if}
		</a>
	</p>
	<h1 class="text-4xl mb-4 mt-8 text-balance">
		<img src="/logo.svg" class="inline w-8 rounded -translate-y-1" alt="Klimadashboard" />
		Deine Spende für
		<em class="not-italic underline underline-offset-4 decoration-green-600">mehr Fakten</em>
		und
		<em class="not-italic underline underline-offset-4 decoration-green-600">mehr Tempo</em>
		in der Klimawende
	</h1>

	<p class="text-lg mt-4">
		Fundierte Klimapolitik braucht klare Fakten. Mit deiner Spende stärkst du den Verein
		Klimadashboard, sicherst unsere Arbeit langfristig, ermöglichst neue Datenvisualisierungen,
		schaffst Jobs und bringst mehr Transparenz in Klimadaten.
	</p>

	<p class="text-lg mt-4">
		Unsere Einnahmen & Ausgaben <a href="/finance" class="underline underline-offset-2"
			>legen wir transparent offen</a
		>.
	</p>

	<form
		class="relative mt-8 bg-white dark:bg-gray-900 border border-current/10 rounded-3xl shadow-sm p-5 sm:p-6"
		novalidate
		on:submit|preventDefault={() => (method === 'online' ? startCheckout() : null)}
	>
		{#if !onlineEnabled}
			<div
				role="status"
				class="mb-5 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/25 px-4 py-3 text-sm text-amber-950 dark:text-amber-100"
			>
				<b>Online-Zahlung ist gerade vorübergehend nicht möglich.</b> Per Überweisung kommt deine Spende
				ganz einfach und ohne Gebühren an: Betrag wählen, Daten ausfüllen und den QR-Code mit deiner
				Banking-App scannen.
			</div>
		{/if}

		<!-- ───────────────── Einmalig / Monatlich -->
		<fieldset class="mb-5">
			<legend class="sr-only">Wie oft möchtest du spenden?</legend>
			<div class="flex p-1 gap-1 rounded-full bg-gray-100 dark:bg-gray-800 max-w-xs mx-auto">
				{#each [{ value: 'onetime', label: 'Einmalig' }, { value: 'recurring', label: '♥ Monatlich' }] as opt}
					<label class="flex-1 relative">
						<input
							type="radio"
							name="frequency"
							value={opt.value}
							checked={frequency === opt.value}
							on:change={() => selectFrequency(opt.value as Frequency)}
							class="sr-only peer"
						/>
						<span
							class="block text-center text-sm font-medium py-2 rounded-full cursor-pointer transition-colors
								peer-focus-visible:ring-2 peer-focus-visible:ring-green-600 peer-focus-visible:ring-offset-1
								{frequency === opt.value
								? 'bg-green-600 text-white shadow-sm'
								: 'hover:bg-white/70 dark:hover:bg-gray-700'}"
						>
							{opt.label}
						</span>
					</label>
				{/each}
			</div>
			{#if frequency === 'recurring'}
				<p class="text-center text-sm opacity-70 mt-2">
					Monatliche Spenden geben uns Planungssicherheit — jederzeit online änderbar oder kündbar.
				</p>
			{/if}
		</fieldset>

		<!-- ───────────────── Amount -->
		<fieldset>
			<legend
				class="block w-full text-center text-sm font-bold uppercase tracking-wide opacity-70 mb-3"
			>
				{frequency === 'recurring' ? 'Deine monatliche Spende' : 'Deine Spende'}
			</legend>
			<div class="grid grid-cols-4 gap-2">
				{#each suggestedAmounts as amt}
					<label class="relative">
						<input
							type="radio"
							name="amount"
							value={amt}
							checked={amount === amt && !customAmount}
							on:change={() => selectSuggestedAmount(amt)}
							class="sr-only peer"
						/>
						<span
							class="block text-center py-2.5 rounded-xl border font-medium cursor-pointer transition-colors
								peer-focus-visible:ring-2 peer-focus-visible:ring-green-600 peer-focus-visible:ring-offset-1
								{amount === amt && !customAmount
								? 'bg-green-600 text-white border-transparent'
								: 'border-gray-200 dark:border-gray-700 hover:border-green-600'}"
						>
							€{amt}
						</span>
					</label>
				{/each}
			</div>

			<label
				class="mt-2 flex items-center gap-2 rounded-xl border px-3 py-2.5 focus-within:ring-2 focus-within:ring-green-600 {borderFor(
					'amount',
					errors,
					submitted
				)}"
			>
				<span class="opacity-60" aria-hidden="true">€</span>
				<span class="sr-only">Anderer Betrag in Euro</span>
				<input
					type="text"
					inputmode="decimal"
					placeholder="Anderer Betrag"
					class="w-full bg-transparent outline-none"
					value={customAmount}
					on:input={handleCustomAmount}
					aria-invalid={submitted && !!errors.amount}
					aria-describedby={submitted && errors.amount ? 'err-amount' : undefined}
				/>
				{#if frequency === 'recurring'}
					<span class="text-sm opacity-60 whitespace-nowrap">/ Monat</span>
				{/if}
			</label>
			{#if submitted && errors.amount}
				<p id="err-amount" class="text-sm mt-2 text-red-600 dark:text-red-400">
					{errors.amount}
					{#if method === 'online'}
						<button
							type="button"
							class="underline underline-offset-2 font-medium"
							on:click={() => selectMethod('bank')}>Zur Überweisung</button
						>
					{/if}
				</p>
			{/if}
		</fieldset>

		<!-- ───────────────── Payment method -->
		{#if onlineEnabled}
			<fieldset class="mt-6">
				<legend class="block text-sm font-bold uppercase tracking-wide opacity-70 mb-2">
					Wie möchtest du zahlen?
				</legend>
				<div class="grid grid-cols-2 gap-2" id="ueberweisung">
					{#each [{ value: 'online', label: 'Online', sub: 'Karte, Apple Pay, Google Pay, eps', icon: IconCreditCard }, { value: 'bank', label: 'Überweisung', sub: 'per QR-Code, ohne Gebühren', icon: IconBuildingBank }] as opt}
						<label class="relative">
							<input
								type="radio"
								name="method"
								value={opt.value}
								checked={method === opt.value}
								on:change={() => selectMethod(opt.value as Method)}
								class="sr-only peer"
							/>
							<span
								class="flex items-start gap-2 h-full rounded-xl border px-3 py-2.5 cursor-pointer transition-colors
									peer-focus-visible:ring-2 peer-focus-visible:ring-green-600 peer-focus-visible:ring-offset-1
									{method === opt.value
									? 'border-green-600 bg-green-50 dark:bg-green-900/25'
									: 'border-gray-200 dark:border-gray-700 hover:border-green-600'}"
							>
								<opt.icon size={20} stroke={1.5} class="shrink-0 mt-0.5" aria-hidden="true" />
								<span>
									<span class="block font-medium">{opt.label}</span>
									<span class="block text-xs opacity-70">{opt.sub}</span>
								</span>
							</span>
						</label>
					{/each}
				</div>
			</fieldset>
		{/if}

		<!-- ───────────────── Donor info -->
		<div class="grid gap-3 mt-6">
			<div class="grid sm:grid-cols-2 gap-3">
				<div class="flex flex-col gap-1">
					<label for="name">Name</label>
					<input
						id="name"
						type="text"
						autocomplete="name"
						class="{inputClass} {borderFor('name', errors, submitted)}"
						bind:value={name}
						aria-invalid={submitted && !!errors.name}
						aria-describedby={submitted && errors.name ? 'err-name' : undefined}
					/>
					{#if submitted && errors.name}
						<p id="err-name" class="text-sm text-red-600 dark:text-red-400">{errors.name}</p>
					{/if}
				</div>
				{#if method === 'online'}
					<div class="flex flex-col gap-1">
						<label for="email">E-Mail <span class="text-xs opacity-60">für deine Bestätigung</span></label>
						<input
							id="email"
							type="email"
							autocomplete="email"
							bind:value={email}
							class="{inputClass} {borderFor('email', errors, submitted)}"
							aria-invalid={submitted && !!errors.email}
							aria-describedby={submitted && errors.email ? 'err-email' : undefined}
						/>
						{#if submitted && errors.email}
							<p id="err-email" class="text-sm text-red-600 dark:text-red-400">{errors.email}</p>
						{/if}
					</div>
				{/if}
			</div>

			<div class="flex flex-col gap-1 sm:max-w-xs">
				<label for="country">Land</label>
				<select
					id="country"
					autocomplete="country"
					class="{inputClass} border-gray-200 dark:border-gray-700"
					bind:value={country}
				>
					{#if !countries.length}
						<option value="AT">Österreich</option>
					{:else}
						{#each countries as c}
							<option value={c.id}>{c.name_de}</option>
						{/each}
					{/if}
				</select>
			</div>

			{#if regime === 'AT'}
				<div
					class="rounded-2xl border border-green-300 dark:border-green-800 bg-green-100 dark:bg-green-900/25 px-4 py-3 text-green-900 dark:text-green-200 text-sm"
				>
					<b>Deine Spende ist in Österreich steuerlich absetzbar.</b> Wir melden sie automatisch mit deinem
					Namen & Geburtsdatum ans Finanzamt — dafür brauchen wir nur dein Geburtsdatum, keine Adresse.
				</div>
				{@render birthdateField()}
			{:else if regime === 'DE'}
				<!-- Germany: foreign recipient → every deductible donation needs a
				     Bestätigung nach amtlichem Muster (§ 50 Abs. 1 EStDV), which requires
				     the address. No simplified-proof shortcut, so this isn't optional. -->
				<div
					class="rounded-2xl border border-green-300 dark:border-green-800 bg-green-100 dark:bg-green-900/25 px-4 py-3 text-green-900 dark:text-green-200 text-sm"
				>
					<b>Deine Spende ist in Deutschland steuerlich absetzbar.</b> Wir sind beim Bundeszentralamt
					für Steuern im
					<a href="https://zer.bzst.de/" target="_blank" rel="noopener" class="underline underline-offset-2"
						>Zuwendungsempfängerregister</a
					> eingetragen. Für die Zuwendungsbestätigung schreibt das Finanzamt uns deine Anschrift vor.
				</div>
				{@render addressFields()}
			{:else}
				<div
					class="rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-4 py-3 text-sm"
				>
					Spenden aus {countries.find((c) => c.id === country)?.name_de ?? 'diesem Land'} sind bei uns
					aktuell nicht steuerlich absetzbar.
					<button type="button" class="underline underline-offset-2 font-medium ml-1" on:click={toggleWantsReceipt}>
						{wantsReceipt ? 'Doch keine Spendenbescheinigung nötig' : 'Ich möchte trotzdem eine Spendenbescheinigung'}
					</button>
				</div>
				{#if wantsReceipt}
					{@render birthdateField()}
					{@render addressFields()}
				{/if}
			{/if}
		</div>

		{#snippet birthdateField()}
			<div class="flex flex-col gap-1 sm:max-w-xs">
				<label for="birthdate">Geburtsdatum</label>
				<input
					id="birthdate"
					type="date"
					autocomplete="bday"
					bind:value={birthdate}
					class="{inputClass} {borderFor('birthdate', errors, submitted)}"
					min="1900-01-01"
					aria-invalid={submitted && !!errors.birthdate}
					aria-describedby={submitted && errors.birthdate ? 'err-birthdate' : undefined}
				/>
				{#if submitted && errors.birthdate}
					<p id="err-birthdate" class="text-sm text-red-600 dark:text-red-400">{errors.birthdate}</p>
				{/if}
			</div>
		{/snippet}

		{#snippet addressFields()}
			<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
				<div class="flex flex-col gap-1 sm:col-span-2">
					<label for="addressLine">Straße & Nr.</label>
					<input
						id="addressLine"
						type="text"
						autocomplete="street-address"
						bind:value={addressLine}
						class="{inputClass} {borderFor('address', errors, submitted && !addressLine)}"
						aria-invalid={submitted && !!errors.address && !addressLine}
					/>
				</div>
				<div class="flex flex-col gap-1">
					<label for="zip">PLZ</label>
					<input
						id="zip"
						type="text"
						autocomplete="postal-code"
						bind:value={zip}
						class="{inputClass} {borderFor('address', errors, submitted && !zip)}"
						aria-invalid={submitted && !!errors.address && !zip}
					/>
				</div>
				<div class="flex flex-col gap-1">
					<label for="city">Ort</label>
					<input
						id="city"
						type="text"
						autocomplete="address-level2"
						bind:value={city}
						class="{inputClass} {borderFor('address', errors, submitted && !city)}"
						aria-invalid={submitted && !!errors.address && !city}
					/>
				</div>
				<div class="flex flex-col gap-1">
					<label for="details2">Adresszusatz (optional)</label>
					<input id="details2" type="text" bind:value={details2} class="{inputClass} border-gray-200 dark:border-gray-700" />
				</div>
				{#if submitted && errors.address}
					<p class="text-sm text-red-600 dark:text-red-400 sm:col-span-2">{errors.address}</p>
				{/if}
			</div>
		{/snippet}

		<!-- Honeypot: off-screen and out of the tab order, so only bots fill it. -->
		<div class="absolute -left-[9999px] w-px h-px overflow-hidden" aria-hidden="true">
			<label>Website <input type="text" name="website" tabindex="-1" autocomplete="off" bind:value={website} /></label>
		</div>

		{#if method === 'online'}
			<div class="mt-4 grid gap-2">
				{#if euro >= MIN_DONATION_EUR}
					<label class="flex items-start gap-2 text-sm cursor-pointer opacity-80">
						<input type="checkbox" bind:checked={coverFee} class="mt-0.5" />
						<span>
							Ich übernehme die {frequency === 'recurring' ? 'monatliche ' : ''}Transaktionsgebühr von
							<b>€{fmt(fee.fee)}</b>, damit meine Spende vollständig ankommt.
						</span>
					</label>
				{/if}
				<!-- Optional and unticked: marketing email is the one thing here that
				     genuinely needs consent, so it stays separate from the donation. -->
				<label class="flex items-start gap-2 text-sm cursor-pointer opacity-80">
					<input type="checkbox" bind:checked={newsletter} class="mt-0.5" />
					<span>
						Ja, ich möchte den Klimadashboard-Newsletter mit neuen Datenvisualisierungen erhalten.
						Abmeldung jederzeit möglich.
					</span>
				</label>
			</div>

			<!-- Invisible proof-of-work, solved before each payment is created. -->
			<altcha-widget
				bind:this={altchaWidget}
				challenge={`${page.url.pathname}/api/altcha-challenge`}
				display="invisible"
				auto="off"
				hidelogo
				hidefooter
			></altcha-widget>

			{#if error}
				<p role="alert" class="text-red-600 dark:text-red-400 text-sm mt-4">
					{error}
					<button
						type="button"
						class="underline underline-offset-2 font-medium"
						on:click={() => selectMethod('bank')}>Stattdessen per Überweisung spenden</button
					>
				</p>
			{/if}

			<div class="mt-6">
				<button
					type="submit"
					disabled={starting}
					class="w-full py-3.5 rounded-full bg-green-700 hover:bg-green-800 text-white text-lg font-bold disabled:opacity-60 cursor-pointer disabled:cursor-wait flex items-center justify-center gap-2 focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2"
				>
					{#if starting}
						<span
							class="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
							aria-hidden="true"
						></span>
						Sichere Zahlung wird geöffnet …
					{:else}
						{euro > 0 ? `€${fmt(chargedEUR)}${frequency === 'recurring' ? ' monatlich' : ''} spenden` : 'Jetzt spenden'}
					{/if}
				</button>

				<!-- Trust strip + Art. 13 DSGVO notice (an information duty, not a consent
				     one: the donation is processed on the basis of contract and legal
				     obligation, so there is nothing to tick — only to disclose). -->
				<div class="mt-4 flex flex-col items-center gap-2 text-center">
					<p class="flex items-center gap-1.5 text-xs opacity-80">
						<IconLock size={15} stroke={1.5} aria-hidden="true" />
						Sichere Zahlung über Mollie, einen europäischen Zahlungsdienstleister (Amsterdam). Deine
						Zahlungsdaten gibst du nur bei Mollie ein — wir sehen sie nie.
					</p>
					<PaymentMethods />
					<p class="text-xs opacity-70 max-w-md">
						Wir verarbeiten deine Angaben, um deine Spende abzuwickeln, sie zu verbuchen und — in
						Österreich — ans Finanzamt zu melden. Mehr dazu in unserer
						<a href="/datenschutz" class="underline underline-offset-2">Datenschutzerklärung</a>.
					</p>
				</div>
			</div>
		{:else}
			<div class="mt-6">{@render bankTransfer()}</div>
		{/if}
	</form>

	{#snippet bankTransfer()}
		{@const fields = [
			{ id: 'receiver', label: 'Empfänger', value: receiverName },
			{ id: 'iban', label: 'IBAN', value: iban, mono: true },
			{ id: 'bic', label: 'BIC', value: bic, mono: true },
			...(euro > 0 ? [{ id: 'amount', label: 'Betrag', value: fmt(euro) }] : []),
			{ id: 'reference', label: 'Verwendungszweck', value: remittance }
		]}
		<div class="rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 p-4 sm:p-5">
			<h2 class="font-bold text-lg">Deine Überweisung</h2>
			<div class="mt-3 grid sm:grid-cols-[1fr_auto] gap-5 items-start">
				<dl class="grid gap-2 text-sm">
					{#each fields as f}
						<div class="flex items-center gap-2 justify-between">
							<div class="min-w-0">
								<dt class="text-xs uppercase tracking-wide opacity-60">{f.label}</dt>
								<dd class="break-words {f.mono ? 'font-mono' : ''}">
									{f.id === 'amount' ? `€ ${f.value}` : f.value}
								</dd>
							</div>
							<button
								type="button"
								on:click={() => copy(f.id, f.value)}
								class="shrink-0 text-xs font-medium rounded-full border border-gray-300 dark:border-gray-600 px-3 py-1 hover:border-green-600 focus-visible:ring-2 focus-visible:ring-green-600"
								aria-label="{f.label} kopieren"
							>
								{copied === f.id ? 'Kopiert ✓' : 'Kopieren'}
							</button>
						</div>
					{/each}
				</dl>
				{#if qrSvg}
					<figure class="flex flex-col items-center gap-1 mx-auto">
						<div
							class="w-44 h-44 bg-white rounded-xl p-1.5 [&>svg]:w-full [&>svg]:h-full"
							role="img"
							aria-label="GiroCode (QR-Code) mit allen Überweisungsdaten"
						>
							{@html qrSvg}
						</div>
						<figcaption class="text-xs opacity-60 text-center max-w-44">
							Mit deiner Banking-App scannen
						</figcaption>
					</figure>
				{/if}
			</div>

			<div class="mt-4 grid gap-2 text-sm">
				{#if !name.trim()}
					<p class="text-amber-800 dark:text-amber-300">
						Gib oben deinen Namen an, damit er im Verwendungszweck steht — sonst können wir deine Spende
						nicht zuordnen.
					</p>
				{/if}
				{#if regime === 'AT'}
					<p class={birthdate ? '' : 'text-amber-800 dark:text-amber-300'}>
						{birthdate
							? 'Mit Name und Geburtsdatum im Verwendungszweck melden wir deine Spende automatisch ans Finanzamt.'
							: 'Für die automatische Meldung ans Finanzamt brauchen wir dein Geburtsdatum im Verwendungszweck — bitte oben eintragen.'}
					</p>
				{/if}
				{#if regime === 'DE' || wantsReceipt}
					<p>
						Für deine Zuwendungsbestätigung brauchen wir deine Anschrift, die bei einer Überweisung nicht
						mitkommt.
						<a href={receiptMailto} class="underline underline-offset-2 font-medium"
							>Schick sie uns nach der Überweisung per E-Mail</a
						> — die Nachricht ist schon vorausgefüllt.
					</p>
				{/if}
				{#if frequency === 'recurring'}
					<p>
						<b>Monatlich spenden:</b> Richte mit diesen Daten in deinem Online-Banking einen monatlichen
						Dauerauftrag ein. Ändern oder beenden kannst du ihn dort jederzeit.
					</p>
				{/if}
			</div>
		</div>
	{/snippet}

	<!-- Info blocks -->
	<div class="text-lg my-16">
		<h3 class="font-bold">Kann ich meine Spende von der Steuer absetzen?</h3>
		<p>
			In Österreich und in Deutschland ja. In Österreich melden wir deine Spende mit Namen &
			Geburtsdatum automatisch ans Finanzamt. In Deutschland sind wir beim Bundeszentralamt für
			Steuern im Zuwendungsempfängerregister eingetragen; dort brauchst du für den
			Sonderausgabenabzug eine Zuwendungsbestätigung, die wir dir zuschicken — dafür benötigen wir
			deine Anschrift. In allen anderen Ländern ist deine Spende nicht absetzungsfähig; du kannst
			aber trotzdem eine formale Spendenbescheinigung anfordern.
		</p>

		<h3 class="font-bold mt-4">Wie kann ich online bezahlen?</h3>
		<p>
			Mit Kredit- oder Debitkarte, Apple Pay, Google Pay oder eps-Überweisung. Die Zahlung wickelt
			Mollie ab, ein von der niederländischen Zentralbank (De Nederlandsche Bank) beaufsichtigter
			Zahlungsdienstleister mit Sitz in Amsterdam. Deine Karten- oder Kontodaten gibst du nur auf der
			gesicherten Zahlungsseite von Mollie ein; wir bekommen sie nie zu sehen.
		</p>

		<h3 class="font-bold mt-4">Kann ich meine monatliche Spende ändern oder kündigen?</h3>
		<p>
			Ja, jederzeit — in der <a href="/donate/manage" class="underline underline-offset-2"
				>Spendenverwaltung</a
			> schicken wir dir einen Link, mit dem du den Betrag ändern oder deine Spende beenden kannst. Spendest
			du per Dauerauftrag, änderst du ihn direkt in deinem Online-Banking.
		</p>

		<h3 class="font-bold mt-4">Kann ich auch per Banküberweisung spenden?</h3>
		<p>Ja, ganz ohne Gebühren. Überweise deinen Wunschbetrag an:</p>
		<p class="font-mono text-base mt-2 leading-relaxed">
			{receiverName}<br />
			IBAN: {iban}<br />
			BIC: {bic}<br />
			Raiffeisenbank Gunskirchen
		</p>
		<p class="mt-2">
			Bitte gib als Verwendungszweck deinen Namen an. Bist du in Österreich steuerpflichtig, ergänze
			zusätzlich dein Geburtsdatum (TT.MM.JJJJ) — nur so können wir deine Spende deinem Namen
			zuordnen und automatisch ans Finanzamt melden.
		</p>

		<h3 class="font-bold mt-4">Wofür gibt der Verein Klimadashboard Geld aus und wie finanziert er sich?</h3>
		<p>
			Auf unserer <a href="/finance" class="font-bold underline underline-offset-3 decoration-[#EA9010]"
				>Open Finance</a
			>
			Seite bekommst du einen detaillierten Blick in unsere Einnahmen und Ausgaben.
		</p>

		<h3 class="font-bold mt-4">Wofür wird mein Geld verwendet?</h3>
		<p>Mit deiner Spende hilfst du uns, u. a. folgende Projekte umzusetzen und zu beschleunigen:</p>
		<Projects />

		<p class="mt-4">
			Interesse, mit einer größeren Spende gleich ein ganzes Projekt zu finanzieren? Schreib uns gern
			an <a href="mailto:team@klimadashboard.org" class="underline">team@klimadashboard.org</a>.
		</p>

		<h3 class="font-bold mt-4">Bekomme ich eine Spendenbestätigung?</h3>
		<p>
			Nach jeder Online-Spende bekommst du eine Bestätigung per E-Mail. Bist du in Österreich
			steuerpflichtig, melden wir deine Spende automatisch ans Finanzamt — eine gesonderte
			Spendenbescheinigung brauchst du dafür nicht. Spendest du aus Deutschland, bekommst du eine
			Zuwendungsbestätigung nach amtlichem Muster; spendest du regelmäßig, fassen wir das Jahr in einer
			einzigen Sammelbestätigung zusammen. Aus allen anderen Ländern kannst du beim Spenden angeben,
			dass du eine formale Spendenbescheinigung möchtest.
		</p>

		<p class="mt-4 opacity-70">♥ Danke für deine Unterstützung.</p>
	</div>
</div>

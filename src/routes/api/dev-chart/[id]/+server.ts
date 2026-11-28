// Draft preview for charts (local dev server only).
// Loads a chart that is not published yet (e.g. "In Planung") with the personal DIRECTUS_TOKEN from
// .env, so draft pages can show their draft charts locally. The token never reaches the browser.
// In production builds (and without a token) this route always answers 404.
import { error, json } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { createDirectus, readItem, rest, staticToken } from '@directus/sdk';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, url, fetch }) => {
	if (!dev || !env.DIRECTUS_TOKEN) error(404, 'Not found');

	const locale = url.searchParams.get('locale') || 'de';
	const directus = createDirectus('https://base.klimadashboard.org', { globals: { fetch } })
		.with(staticToken(env.DIRECTUS_TOKEN))
		.with(rest());

	try {
		const chart = await directus.request(
			readItem('charts', params.id, {
				fields: ['*', 'translations.*', 'translations.variables.*'],
				deep: { translations: { _filter: { languages_code: { _eq: locale } } } }
			})
		);
		return json(chart);
	} catch {
		error(404, 'Chart not found');
	}
};

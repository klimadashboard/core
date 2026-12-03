/**
 * Staging route for trying a new regional dashboard layout.
 *
 * Reuses the data load of /regions/[id] unchanged, so no Directus config
 * (regions_config, sections, …) has to be touched. Only canonical redirects
 * are rewritten so they stay inside /staging/regions/.
 * Adds the data of the intro tiles, streamed so it does not hold up the page.
 */
import { isRedirect, redirect } from '@sveltejs/kit';
import { load as regionLoad } from '../../../regions/[id]/+page.server.js';
import { loadIntroTiles } from './introTiles.server';

/** @type {import('./$types').PageServerLoad} */
export async function load(event) {
	try {
		// Same event shape as /regions/[id]; only the route id differs
		const result = await regionLoad(/** @type {any} */ (event));
		const page = result.page;
		const introTiles = loadIntroTiles({
			regionId: page.id,
			parentIds: (page.parents || [])
				.map((/** @type {{ id: string }} */ p) => p.id)
				.filter(Boolean),
			regionName: page.name,
			lang: event.params.lang || 'de',
			fetch: event.fetch
		}).catch((e) => {
			console.warn('[staging] intro tiles failed:', e?.message || e);
			return [];
		});
		return { ...result, introTiles };
	} catch (err) {
		if (isRedirect(err) && /^(\/[a-z]{2})?\/regions\//.test(err.location)) {
			throw redirect(err.status, err.location.replace('/regions/', '/staging/regions/'));
		}
		throw err;
	}
}

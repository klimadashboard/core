/**
 * The new regional layout was tried here before it became /regions/[id]; links to the
 * staging pages now lead to the region page itself.
 */
import { redirect } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export function load({ params, url }) {
	const prefix = params.lang ? `/${params.lang}` : '';
	throw redirect(308, `${prefix}/regions/${params.id}${url.search}`);
}

// POST /api/quiz-answers/[id]/vote — counts one vote for a climate quiz answer.
//
// Replaces the generic /api/items/[collection]/update endpoint, which wrote any field of any
// collection with the server's Directus token. This one can only raise answer_count of an
// existing quiz answer by one; the new count is computed here, not taken from the client.
import { error, json } from '@sveltejs/kit';
import { readItem, updateItem } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus.server';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, fetch }) => {
	const id = params.id;
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) error(400, 'Invalid answer id');

	const directus = getDirectusInstance(fetch);
	let answer: { answer_count?: number | null };
	try {
		answer = await directus.request(readItem('quiz_answers', id, { fields: ['answer_count'] }));
	} catch {
		error(404, 'Answer not found');
	}

	const answer_count = (answer.answer_count ?? 0) + 1;
	try {
		await directus.request(updateItem('quiz_answers', id, { answer_count }));
	} catch {
		error(502, 'Could not save vote');
	}
	return json({ answer_count });
};

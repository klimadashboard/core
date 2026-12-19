import type { PageLoad } from './$types';

// Interner Entwurf: Inventar der Textstile und Vorschlag zur Vereinheitlichung.
export const load: PageLoad = () => {
	return {
		content: {
			title: 'Typografie: Inventar & Vorschlag',
			seo: { title: 'Typografie: Inventar & Vorschlag | Klimadashboard' }
		}
	};
};

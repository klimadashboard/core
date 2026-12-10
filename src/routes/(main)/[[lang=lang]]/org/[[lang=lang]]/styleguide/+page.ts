import type { PageLoad } from './$types';

// Interner Entwurf: nicht verlinkt, nicht in der Sitemap (die kommt aus Directus),
// per <meta name="robots"> von Suchmaschinen ausgeschlossen.
export const load: PageLoad = () => {
	return {
		content: {
			title: 'Styleguide (Entwurf)',
			seo: { title: 'Styleguide (Entwurf) | Klimadashboard' }
		}
	};
};

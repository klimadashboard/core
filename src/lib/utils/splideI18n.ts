// German labels for Splide carousels (its defaults are English: "Go to slide 1", "1 of 2" …),
// so screen readers announce them in the page language (WCAG 3.1.2). `item` names one slide
// ("Seite", "Illustration" …); `label` names the carousel region, so several carousels on a page
// stay distinguishable. Other languages keep Splide's English defaults.

export function splideA11y(
	lang: string | null | undefined,
	{ label, item = 'Seite' }: { label: string; item?: string }
) {
	if (lang && !lang.startsWith('de')) return { label };
	return {
		label,
		i18n: {
			prev: `Vorherige ${item}`,
			next: `Nächste ${item}`,
			first: `Zur ersten ${item}`,
			last: `Zur letzten ${item}`,
			slideX: `Zu ${item} %s`,
			pageX: `Zu ${item} %s`,
			play: 'Automatisches Weiterblättern starten',
			pause: 'Automatisches Weiterblättern anhalten',
			carousel: 'Karussell',
			select: `${item} auswählen`,
			slide: item,
			slideLabel: '%s von %s'
		}
	};
}

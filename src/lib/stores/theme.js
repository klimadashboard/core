import { writable } from 'svelte/store';
import { browser } from '$app/environment';

// The one source of truth for light/dark: the saved choice, else the system preference.
var defaultValue = 'light';

if (browser) {
	if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
		defaultValue = 'dark';
	}
}

const stored = browser ? window.localStorage.theme ?? defaultValue : defaultValue;

export let theme = writable(stored || defaultValue);

// Anytime the store changes, save it and apply it. Tailwind's `dark:` variant matches `.dark`
// on any ancestor, so it is set on <html> and mirrored on <body>, which maps and other
// components observe; both must change together or a leftover `.dark` keeps the page dark.
if (browser) {
	theme.subscribe((value) => {
		window.localStorage.setItem('theme', value);
		const dark = value === 'dark';
		document.documentElement.classList.toggle('dark', dark);
		document.body.classList.toggle('dark', dark);
		document.body.classList.toggle('light', !dark);
	});
}

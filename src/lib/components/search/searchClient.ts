import { writable } from 'svelte/store';
import { PUBLIC_VERSION } from '$env/static/public';
import type { RecentSearchItem } from '$lib/stores/search';

export interface SearchItem {
	id?: string;
	type: 'region' | 'page' | 'chart' | 'company' | 'policy' | 'university' | 'recent';
	title: string;
	subtitle?: string;
	url: string;
	match?: string;
	meta?: Record<string, any>;
}

export interface SearchGroup {
	key: string;
	total: number;
	items: SearchItem[];
}

export interface SearchSection {
	key: string;
	label: string;
	items: SearchItem[];
	total?: number;
}

export interface SearchState {
	query: string;
	loading: boolean;
	error: boolean;
	groups: SearchGroup[];
	suggestions: SearchItem[];
}

const LABELS: Record<string, Record<string, string>> = {
	de: {
		region: 'Regionen',
		topic: 'Themen & Grafiken',
		company: 'Unternehmen',
		policy: 'Maßnahmen',
		university: 'Hochschulen',
		recent: 'Zuletzt geöffnet',
		suggestTopics: 'Themen entdecken',
		suggestPlaces: 'Beliebte Orte',
		placeholder: 'Ort, PLZ oder Thema suchen …',
		placeholderWithCompanies: 'Ort, PLZ, Thema oder Unternehmen suchen …',
		noResults: 'Keine Treffer für',
		noResultsHint: 'Prüfe die Schreibweise, versuche eine Postleitzahl oder ein allgemeineres Thema.',
		error: 'Die Suche ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.',
		clearRecent: 'Verlauf löschen',
		close: 'Schließen',
		search: 'Suche',
		inhabitants: 'Einw.',
		neutralBy: 'Klimaneutral bis',
		chart: 'Grafik',
		page: 'Thema',
		on: 'auf',
		resultsCount: 'Treffer',
		navigate: 'navigieren',
		open: 'öffnen',
		status_implemented: 'Umgesetzt',
		status_inProgress: 'In Umsetzung',
		status_notStarted: 'Nicht begonnen',
		status_goal: 'Ziel',
		status_goalOnTrack: 'Auf Kurs',
		status_goalOffTrack: 'Nicht auf Kurs'
	},
	en: {
		region: 'Regions',
		topic: 'Topics & charts',
		company: 'Companies',
		policy: 'Policies',
		university: 'Universities',
		recent: 'Recently opened',
		suggestTopics: 'Explore topics',
		suggestPlaces: 'Popular places',
		placeholder: 'Search a place, postcode or topic …',
		placeholderWithCompanies: 'Search a place, postcode, topic or company …',
		noResults: 'No results for',
		noResultsHint: 'Check the spelling, try a postcode or a broader topic.',
		error: 'Search is unavailable right now. Please try again in a moment.',
		clearRecent: 'Clear history',
		close: 'Close',
		search: 'Search',
		inhabitants: 'inhabitants',
		neutralBy: 'Climate neutral by',
		chart: 'Chart',
		page: 'Topic',
		on: 'on',
		resultsCount: 'results',
		navigate: 'navigate',
		open: 'open',
		status_implemented: 'Implemented',
		status_inProgress: 'In progress',
		status_notStarted: 'Not started',
		status_goal: 'Goal',
		status_goalOnTrack: 'On track',
		status_goalOffTrack: 'Off track'
	}
};

export function searchLabels(lang: string) {
	const labels = LABELS[lang] ?? LABELS.de;
	// Companies are only indexed on klimadashboard.at – don't promise them elsewhere.
	return PUBLIC_VERSION === 'at' ? { ...labels, placeholder: labels.placeholderWithCompanies } : labels;
}

/** Debounced, race-safe client for /api/search. */
export function createSearch(lang: string) {
	const state = writable<SearchState>({
		query: '',
		loading: false,
		error: false,
		groups: [],
		suggestions: []
	});
	let timer: ReturnType<typeof setTimeout> | undefined;
	let controller: AbortController | undefined;
	let suggestionsLoaded = false;

	async function fetchResults(q: string) {
		controller?.abort();
		controller = new AbortController();
		try {
			const res = await fetch(`/api/search?lang=${encodeURIComponent(lang)}&q=${encodeURIComponent(q)}`, {
				signal: controller.signal
			});
			if (!res.ok) throw new Error(String(res.status));
			const body = await res.json();
			state.update((s) => {
				if (s.query.trim() !== q.trim()) return s; // stale answer
				return {
					...s,
					loading: false,
					error: false,
					groups: body.groups ?? [],
					suggestions: body.suggestions ?? s.suggestions
				};
			});
			if (!q.trim()) suggestionsLoaded = true;
		} catch (err) {
			if ((err as Error).name === 'AbortError') return;
			state.update((s) => ({ ...s, loading: false, error: true }));
		}
	}

	function setQuery(q: string) {
		clearTimeout(timer);
		state.update((s) => ({ ...s, query: q, loading: !!q.trim(), error: false, groups: q.trim() ? s.groups : [] }));
		if (!q.trim()) {
			controller?.abort();
			if (!suggestionsLoaded) fetchResults('');
			return;
		}
		timer = setTimeout(() => fetchResults(q), 120);
	}

	function loadSuggestions() {
		if (!suggestionsLoaded) fetchResults('');
	}

	return { state, setQuery, loadSuggestions };
}

/** Turns the API state (and the local history) into the sections the list renders. */
export function buildSections(
	s: SearchState,
	recent: RecentSearchItem[],
	labels: Record<string, string>
): SearchSection[] {
	if (s.query.trim()) {
		return s.groups.map((g) => ({ key: g.key, label: labels[g.key] ?? g.key, items: g.items, total: g.total }));
	}
	const sections: SearchSection[] = [];
	if (recent.length) {
		sections.push({
			key: 'recent',
			label: labels.recent,
			items: recent.map((r) => ({ ...r, type: r.type as SearchItem['type'], meta: { recent: true } }))
		});
	}
	const topics = s.suggestions.filter((i) => i.type === 'page');
	const places = s.suggestions.filter((i) => i.type === 'region');
	if (topics.length) sections.push({ key: 'suggestTopics', label: labels.suggestTopics, items: topics });
	if (places.length) sections.push({ key: 'suggestPlaces', label: labels.suggestPlaces, items: places });
	return sections;
}

import { writable } from 'svelte/store';

/** Whether the global search overlay is open. Any component (header, page) can open it. */
export const searchOpen = writable(false);

export function openSearch() {
	searchOpen.set(true);
}

export function closeSearch() {
	searchOpen.set(false);
}

export interface RecentSearchItem {
	type: string;
	title: string;
	subtitle?: string;
	url: string;
}

const RECENT_KEY = 'kd-search-recent';

/** Recently opened results – stays in the visitor's own browser (localStorage), never sent anywhere. */
export function getRecent(): RecentSearchItem[] {
	try {
		return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]').slice(0, 5);
	} catch {
		return [];
	}
}

export function addRecent(item: RecentSearchItem) {
	try {
		const next = [
			{ type: item.type, title: item.title, subtitle: item.subtitle, url: item.url },
			...getRecent().filter((r) => r.url !== item.url)
		].slice(0, 5);
		localStorage.setItem(RECENT_KEY, JSON.stringify(next));
	} catch {
		/* storage disabled – ignore */
	}
}

export function clearRecent() {
	try {
		localStorage.removeItem(RECENT_KEY);
	} catch {
		/* ignore */
	}
}

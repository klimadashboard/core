// Page-wide selection shared by all university charts (universityEmissions,
// universityEmissionsBreakdown, universityEmissionsKeyFigures): choosing a university,
// year or accounting method in one chart updates the others on the same page.
// Components only write to it once a university is chosen, which happens after data loads in
// the browser, so no selection is shared between server-side renders.
import { writable, get } from 'svelte/store';
import type { AccountingType } from './config';

export interface UniversitySelection {
	slug: string;
	year: number | null;
	accounting: AccountingType;
}

export const selection = writable<UniversitySelection>({
	slug: '',
	year: null,
	accounting: 'market_based'
});

/** Current page-wide university slug (empty if none chosen yet) */
export const selectedSlugNow = () => get(selection).slug;

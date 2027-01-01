import { writable } from 'svelte/store';
import { fetchRegion, type Region } from '$lib/utils/getRegion';

/**
 * Region picked in a chart's RegionDrilldown, as a store of the picked region (null: the card's own).
 *
 *   const picked = createRegionSwitch();
 *   $: picked.follow(region);
 *   $: activeRegion = $picked ?? region;
 *   <RegionDrilldown {region} activeId={activeRegion?.id ?? null} onSelect={picked.select} />
 *
 * A new card region drops the pick; when two picks overlap, the later one wins.
 */
export function createRegionSwitch() {
	const { subscribe, set } = writable<Region | null>(null);
	let followed: string | null | undefined = undefined;
	let token = 0;

	return {
		subscribe,
		/** Call reactively with the card's region; true when it changed (and the pick was dropped) */
		follow(region: Pick<Region, 'id'> | null | undefined): boolean {
			if (region?.id === followed) return false;
			followed = region?.id;
			token++;
			set(null);
			return true;
		},
		/**
		 * Show `r` instead of the card's region (picking the card's region goes back to it).
		 * Resolves to the region now shown, or undefined if the pick failed or was overtaken.
		 */
		async select(r: { id: string }): Promise<Region | null | undefined> {
			const t = ++token;
			if (r.id === followed) {
				set(null);
				return null;
			}
			const next = await fetchRegion(r.id);
			if (t !== token || !next) return undefined;
			set(next);
			return next;
		}
	};
}

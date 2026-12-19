import { getContext, setContext, type Snippet } from 'svelte';
import { writable, type Writable } from 'svelte/store';

/**
 * Lets a chart hand its own controls to the surrounding Card, which renders them in its
 * settings area (next to the view switch and the download options). See ChartSettings.svelte.
 */
export interface ChartSetting {
	snippet: Snippet;
	/** Shown behind the "Mehr Einstellungen" toggle */
	secondary: boolean;
	/** Only shown on the chart tab: controls that don't change the table (it lists every case) */
	chartOnly: boolean;
}

const KEY = Symbol('chart-settings');

export function provideChartSettings(): Writable<ChartSetting[]> {
	return setContext(KEY, writable<ChartSetting[]>([]));
}

export function getChartSettings(): Writable<ChartSetting[]> | undefined {
	return getContext(KEY);
}

/**
 * For components that bundle several charts in one Card (e.g. the legacy "temperature"
 * chart): their <ChartSettings> render in place instead of all landing in the Card's bar.
 */
export function detachChartSettings(): void {
	setContext(KEY, undefined);
}

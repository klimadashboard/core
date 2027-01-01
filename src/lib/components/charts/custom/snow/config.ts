// Snow cover days per winter at the selected weather station.
// The station is picked in the browser (page-wide station selection, see
// $lib/weather/station.ts), so there is nothing to fetch server-side; without data the
// card falls back to its text-only snapshot.
import type { ChartData, ChartFetchParams } from '$lib/components/charts/types';

export const SNOW_COLOR = '#11998E';

export async function fetchChartData(_params: ChartFetchParams): Promise<ChartData | null> {
	return null;
}

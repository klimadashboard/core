// Weather station chart: the station is picked in the browser (page-wide station selection,
// see $lib/weather/station.ts), so there is nothing to fetch server-side. Without data the
// card falls back to its text-only snapshot.
import type { ChartData, ChartFetchParams } from '$lib/components/charts/types';

export async function fetchChartData(_params: ChartFetchParams): Promise<ChartData | null> {
	return null;
}

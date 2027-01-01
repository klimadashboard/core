// Standalone weather station picker. No data of its own: it sets the station for all
// weather charts on the page. Place it in a chart block with "hide wrapper".
import type { ChartData, ChartFetchParams } from '$lib/components/charts/types';

export async function fetchChartData(_params: ChartFetchParams): Promise<ChartData | null> {
	return null;
}

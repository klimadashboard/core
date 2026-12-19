import type { ChartFetchParams, ChartData } from '../../types';
import { PUBLIC_VERSION } from '$env/static/public';
import { loadStorage, buildStorageChartData } from './data';

export async function fetchChartData({ fetch }: ChartFetchParams): Promise<ChartData | null> {
	try {
		const rows = await loadStorage(fetch);
		return buildStorageChartData(rows, PUBLIC_VERSION === 'at' ? 'AT' : 'DE');
	} catch {
		return null;
	}
}

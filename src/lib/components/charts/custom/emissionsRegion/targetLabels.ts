// Reduction labels for climate targets ("−65 %", "−95 % Klimaneutralität").
// Data-driven: a climate-target row opts in by naming its reference year in `scenario`,
// e.g. scenario = 'reduction-vs-1990'. Rows without it keep the plain target bars.

import { isNetZeroTarget, NEUTRALITY_YEAR, type EmissionsRawData } from './config';

const COUNTRY_NAMES: Record<string, string> = { DE: 'Deutschland', AT: 'Österreich' };

const REFERENCE_PATTERN = /^reduction-vs-(\d{4})$/;

export interface TargetLabel {
	year: number;
	// e.g. 65 for −65 %; null for a climate-neutrality target without a reference year,
	// which is then labelled "Klimaneutralität" only
	reductionPercent: number | null;
	baseYear: number | null;
	netZero: boolean;
	/** Caption instead of "Klimaneutralität": the row's `label`, or the national target's name */
	text?: string | null;
	/** A national target shown beside the region's own (e.g. Germany 2045 after a region's 2040) */
	national?: boolean;
}

/** Label with a computed reduction (target declares a reference year that has data). */
export type ReductionLabel = TargetLabel & { reductionPercent: number; baseYear: number };

export function hasReduction(label: TargetLabel): label is ReductionLabel {
	return label.reductionPercent !== null && label.baseYear !== null;
}

function referenceYear(entry: EmissionsRawData & { scenario?: string | null }): number | null {
	const match = entry.scenario?.match(REFERENCE_PATTERN);
	return match ? Number(match[1]) : null;
}

/**
 * Labels for targets that declare a reference year and whose reference year has data,
 * plus climate-neutrality targets without one ("Klimaneutralität", no percentage).
 */
export function getTargetLabels(data: EmissionsRawData[]): TargetLabel[] {
	const totals = new Map<number, number>();
	for (const d of data) {
		if (d.source === 'climate-target' || d.category === 'total') continue;
		totals.set(d.year, (totals.get(d.year) ?? 0) + d.value);
	}

	const targets = data.filter((d) => d.source === 'climate-target' && d.type !== 'base-year');
	const firstNetZero = firstNetZeroYear(targets);
	return targets
		.map((d): TargetLabel | null => {
			const baseYear = referenceYear(d);
			const baseTotal = baseYear !== null ? totals.get(baseYear) : undefined;
			const netZero = isNetZeroTarget(d);
			const national = isNationalTarget(d, firstNetZero);
			const text =
				d.label?.trim() ||
				(national ? `Klimaneutralität ${COUNTRY_NAMES[d.country!]}-Ziel` : null);
			if (baseYear === null || !baseTotal) {
				return netZero
					? { year: d.year, reductionPercent: null, baseYear: null, netZero, text, national }
					: null;
			}
			return {
				year: d.year,
				reductionPercent: Math.round((1 - d.value / baseTotal) * 100),
				baseYear,
				netZero,
				text,
				national
			};
		})
		.filter((l): l is TargetLabel => l !== null)
		.sort((a, b) => a.year - b.year);
}

/** Explains a climate-neutrality target that still allows residual emissions (e.g. −95 %). */
export function getTargetNote(labels: TargetLabel[]): string | null {
	const neutral = labels.filter(hasReduction).find((l) => l.netZero && l.reductionPercent < 100);
	if (!neutral) return null;
	return `Klimaneutralität bedeutet hier ${formatReduction(neutral)}; die verbleibenden Emissionen müssen durch Senken ausgeglichen werden.`;
}

export function formatReduction(label: ReductionLabel): string {
	return `−${label.reductionPercent} % ggü. ${label.baseYear}`;
}

/** Year of the first climate-neutrality target: the region's own, the target path ends there */
export function firstNetZeroYear(targets: EmissionsRawData[]): number | null {
	const years = targets.filter(isNetZeroTarget).map((d) => d.year);
	return years.length ? Math.min(...years) : null;
}

/**
 * A national climate-neutrality target listed after the region's own one (EMN: Klimapakt 2040,
 * Germany 2045): labelled with the country and not part of the region's target path.
 */
export function isNationalTarget(d: EmissionsRawData, firstNetZero: number | null): boolean {
	return (
		isNetZeroTarget(d) &&
		firstNetZero !== null &&
		d.year > firstNetZero &&
		!!d.country &&
		NEUTRALITY_YEAR[d.country] === d.year &&
		!!COUNTRY_NAMES[d.country]
	);
}

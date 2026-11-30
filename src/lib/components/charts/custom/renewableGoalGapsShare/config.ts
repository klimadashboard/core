import type { ChartFetchParams, ChartData, TableColumn } from '$lib/components/charts/types';
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { formatNumber } from '$lib/utils/formatters';
import { PUBLIC_VERSION } from '$env/static/public';

export const SCENARIOS = [
	{ value: 'eag', label: 'EAG' },
	{ value: 'nekp', label: 'NEKP' },
	{ value: 'önip', label: 'ÖNIP' }
] as const;

export const TECHNOLOGIES = [
	{ key: 'windkraft', label: 'Windenergie', color: '#4C8EB3' },
	{ key: 'pv', label: 'Photovoltaik', color: '#E0A906' },
	{ key: 'wasserkraft', label: 'Wasserkraft', color: '#08519C' }
] as const;

export interface StateEntry {
	name: string;
	short: string;
	/** Ausbauziel (TWh), 0 wenn kein Ziel */
	goal: number;
	goalYear: number;
	/** Aktuelle Produktion (TWh); bei Wasserkraft Durchschnitt 2018–2020 */
	currentProduction: number;
	/** Wert, der in die Summe eingeht (goal + currentProduction, wie in renewableGoalGaps) */
	value: number;
	hasGoal: boolean;
}

export interface TechnologyResult {
	key: string;
	label: string;
	color: string;
	/** Nationales Ziel (TWh) für das gewählte Szenario, null wenn nicht vorhanden */
	target: number | null;
	sum: number;
	states: StateEntry[];
	statesWithoutGoal: string[];
}

export interface GoalGapsData {
	/** scenario -> technology results */
	byScenario: Record<string, TechnologyResult[]>;
	scenarios: { value: string; label: string }[];
}

interface EeGoalRow {
	goal_amount: number | string | null;
	goal_year: number | string | null;
	current_production: number | string | null;
	Type: string[] | null;
	region: { name: string; name_short: string } | null;
}

interface ScenarioRow {
	energy_type: string;
	scenario: string;
	value: number | string | null;
}

function buildStates(rows: EeGoalRow[], techKey: string, currentYear: number): StateEntry[] {
	const stateNames = [...new Set(rows.map((r) => r.region?.name).filter(Boolean))] as string[];

	return stateNames
		.map((name) => {
			const stateRows = rows.filter((r) => r.region?.name === name && r.Type?.[0] === techKey);
			const goalRow = stateRows.find((r) => Number(r.goal_year) > currentYear);
			const goal = Number(goalRow?.goal_amount) || 0;
			const currentProduction = Math.max(Number(stateRows[0]?.current_production) || 0, 0);
			const short = rows.find((r) => r.region?.name === name)?.region?.name_short ?? name;
			return {
				name,
				short,
				goal,
				goalYear: Number(goalRow?.goal_year) || 2030,
				currentProduction,
				value: goal + currentProduction,
				hasGoal: goal > 0
			};
		})
		.sort((a, b) => Number(b.hasGoal) - Number(a.hasGoal) || b.value - a.value);
}

export function buildGoalGapsData(rows: EeGoalRow[], scenarioRows: ScenarioRow[]): GoalGapsData {
	const currentYear = new Date().getFullYear();
	const byScenario: Record<string, TechnologyResult[]> = {};

	const scenarios = SCENARIOS.filter((s) => scenarioRows.some((r) => r.scenario === s.value));

	for (const scenario of scenarios) {
		byScenario[scenario.value] = TECHNOLOGIES.map((tech) => {
			const states = buildStates(rows, tech.key, currentYear);
			const targetRow = scenarioRows.find(
				(r) => r.energy_type === tech.key && r.scenario === scenario.value
			);
			const target = Number(targetRow?.value) || null;
			return {
				...tech,
				target,
				sum: states.reduce((a, s) => a + s.value, 0),
				states: states.filter((s) => s.value > 0),
				statesWithoutGoal: states.filter((s) => !s.hasGoal).map((s) => s.name)
			};
		});
	}

	return { byScenario, scenarios: [...scenarios] };
}

export async function fetchGoalGapsData(fetchFn: typeof globalThis.fetch): Promise<GoalGapsData> {
	const directus = getDirectusInstance(fetchFn);
	const country = PUBLIC_VERSION.toUpperCase();

	const [rows, scenarioRows] = await Promise.all([
		directus.request(
			readItems('ee_goals', {
				filter: { _and: [{ Country: { _eq: country } }, { source_category: { _eq: 'Bundesland' } }] },
				limit: -1,
				fields: ['goal_amount', 'goal_year', 'current_production', 'Type', 'region.name', 'region.name_short']
			})
		) as Promise<EeGoalRow[]>,
		directus.request(
			readItems('erneuerbare_2030_scenarios', {
				filter: { Country: { _eq: country } },
				limit: -1
			})
		) as Promise<ScenarioRow[]>
	]);

	return buildGoalGapsData(rows, scenarioRows);
}

const tableColumns: TableColumn[] = [
	{ key: 'scenario', label: 'Szenario', align: 'left' },
	{ key: 'technology', label: 'Technologie', align: 'left' },
	{ key: 'state', label: 'Bundesland', align: 'left' },
	{ key: 'goal', label: 'Ziel (TWh)', align: 'right', format: (v) => (v ? formatNumber(v, 1) : '') },
	{ key: 'goal_year', label: 'Zieljahr', align: 'right' },
	{ key: 'current_production', label: 'Aktuelle Produktion (TWh)', align: 'right', format: (v) => (v ? formatNumber(v, 1) : '') },
	{ key: 'national_target', label: 'Nationales Ziel (TWh)', align: 'right', format: (v) => (v ? formatNumber(v, 1) : '') }
];

export function buildChartData(data: GoalGapsData): ChartData {
	const rows = data.scenarios.flatMap((scenario) =>
		data.byScenario[scenario.value].flatMap((tech) =>
			tech.states.map((s) => ({
				scenario: scenario.label,
				technology: tech.label,
				state: s.name,
				goal: s.hasGoal ? s.goal : null,
				goal_year: s.hasGoal ? s.goalYear : null,
				current_production: s.currentProduction || null,
				national_target: tech.target
			}))
		)
	);

	const placeholders: Record<string, string> = {};
	for (const scenario of data.scenarios) {
		for (const tech of data.byScenario[scenario.value]) {
			if (!tech.target) continue;
			placeholders[`${tech.key}_${scenario.value}_share`] = formatNumber((tech.sum / tech.target) * 100, 0);
		}
	}

	return {
		raw: rows,
		table: { columns: tableColumns, rows, filename: 'renewable_goal_gaps' },
		placeholders,
		meta: {
			source:
				'Ziele der Bundesländer; Ausbauziele: ÖNIP, NEKP, EAG; Aktuelle Stromerzeugung: Energiebilanzen Statistik Austria'
		}
	};
}

export async function fetchChartData({ fetch }: ChartFetchParams): Promise<ChartData | null> {
	const data = await fetchGoalGapsData(fetch);
	if (!data.scenarios.length) return null;
	return buildChartData(data);
}

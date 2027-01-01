import type { ChartFetchParams, ChartData, TableColumn } from '$lib/components/charts/types';
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import { formatNumber } from '$lib/utils/formatters';
import { PUBLIC_VERSION } from '$env/static/public';

const SCENARIOS = [
	{ value: 'eag', label: 'EAG' },
	{ value: 'nekp', label: 'NEKP' },
	{ value: 'önip', label: 'ÖNIP' }
];

const TECHNOLOGIES = [
	{ key: 'windkraft', label: 'Windenergie', color: '#4C8EB3' },
	{ key: 'pv', label: 'Photovoltaik', color: '#E0A906' },
	{ key: 'wasserkraft', label: 'Wasserkraft', color: '#08519C' }
];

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
	/** Summe der Werte aller davor gestapelten Bundesländer (TWh) */
	offset: number;
	hasGoal: boolean;
}

export interface TechnologyResult {
	key: string;
	label: string;
	color: string;
	/** Nationales Ziel (TWh) für das gewählte Szenario, null wenn nicht vorhanden */
	target: number | null;
	sum: number;
	/** Bundesländer mit Wert > 0, in Stapel-Reihenfolge */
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

interface StateGroup {
	name: string;
	short: string;
	rows: EeGoalRow[];
}

function groupByState(rows: EeGoalRow[]): StateGroup[] {
	const groups = new Map<string, StateGroup>();
	for (const row of rows) {
		const name = row.region?.name;
		if (!name) continue;
		const group = groups.get(name) ?? { name, short: row.region?.name_short || name, rows: [] };
		group.rows.push(row);
		groups.set(name, group);
	}
	return [...groups.values()];
}

function buildStates(groups: StateGroup[], techKey: string, currentYear: number): StateEntry[] {
	const states = groups
		.map(({ name, short, rows }) => {
			const techRows = rows.filter((r) => r.Type?.[0] === techKey);
			const goalRow = techRows.find((r) => Number(r.goal_year) > currentYear);
			const goal = Number(goalRow?.goal_amount) || 0;
			const currentProduction = Math.max(Number(techRows[0]?.current_production) || 0, 0);
			return {
				name,
				short,
				goal,
				goalYear: Number(goalRow?.goal_year) || 2030,
				currentProduction,
				value: goal + currentProduction,
				offset: 0,
				hasGoal: goal > 0
			};
		})
		// Bundesländer mit Ziel zuerst, jeweils nach Größe
		.sort((a, b) => Number(b.hasGoal) - Number(a.hasGoal) || b.value - a.value);

	let offset = 0;
	for (const state of states) {
		state.offset = offset;
		offset += state.value;
	}
	return states;
}

function buildGoalGapsData(rows: EeGoalRow[], scenarioRows: ScenarioRow[]): GoalGapsData {
	const groups = groupByState(rows);
	const currentYear = new Date().getFullYear();

	// Die Länderwerte hängen nicht vom Szenario ab – nur einmal pro Technologie berechnen
	const technologies = TECHNOLOGIES.map((tech) => {
		const states = buildStates(groups, tech.key, currentYear);
		return {
			...tech,
			sum: states.reduce((a, s) => a + s.value, 0),
			states: states.filter((s) => s.value > 0),
			statesWithoutGoal: states.filter((s) => !s.hasGoal).map((s) => s.name)
		};
	});

	const scenarios = SCENARIOS.filter((s) => scenarioRows.some((r) => r.scenario === s.value));
	const byScenario: Record<string, TechnologyResult[]> = {};
	for (const scenario of scenarios) {
		byScenario[scenario.value] = technologies.map((tech) => ({
			...tech,
			target:
				Number(
					scenarioRows.find((r) => r.energy_type === tech.key && r.scenario === scenario.value)
						?.value
				) || null
		}));
	}

	return { byScenario, scenarios };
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

const formatTwh = (v: number | null) => (v ? formatNumber(v, 1) : '');

const tableColumns: TableColumn[] = [
	{ key: 'scenario', label: 'Szenario', align: 'left' },
	{ key: 'technology', label: 'Technologie', align: 'left' },
	{ key: 'state', label: 'Bundesland', align: 'left' },
	{ key: 'goal', label: 'Ziel (TWh)', align: 'right', format: formatTwh },
	{ key: 'goal_year', label: 'Zieljahr', align: 'right' },
	{ key: 'current_production', label: 'Aktuelle Produktion (TWh)', align: 'right', format: formatTwh },
	{ key: 'national_target', label: 'Nationales Ziel (TWh)', align: 'right', format: formatTwh }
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
			if (tech.target) {
				placeholders[`${tech.key}_${scenario.value}_share`] = formatNumber((tech.sum / tech.target) * 100, 0);
			}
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

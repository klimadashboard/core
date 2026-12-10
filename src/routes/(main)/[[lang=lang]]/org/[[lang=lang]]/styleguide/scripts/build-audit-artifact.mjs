// Baut die eigenständige Seite „Befunde und Grafik-Audit“ (Claude-Artifact) aus chartAudit.json
// und dem aktuellen Directus-Stand (welche Grafik ist auf einer Seite eingebunden).
// Aufruf: node scripts/build-audit-artifact.mjs  →  schreibt audit-artifact.html daneben
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const audit = JSON.parse(readFileSync(join(dir, 'chartAudit.json'), 'utf8'));
const BASE = 'https://base.klimadashboard.org/items/';
const get = async (q) => {
	const r = await fetch(BASE + q);
	if (!r.ok) throw new Error(`${q}: ${r.status}`);
	return (await r.json()).data;
};

const [rows, blocks, configs] = await Promise.all([
	get('charts?fields=id,custom_sveltestring,translations.title,translations.languages_code&filter[custom_sveltestring][_nnull]=true&filter[status][_eq]=published&limit=-1'),
	get('block_chart?fields=charts.chart&limit=-1'),
	get('regions_config?fields=*,sections.charts.charts_id&limit=-1')
]);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const used = new Set(audit.summary.codeIds);
for (const b of blocks) for (const c of b.charts ?? []) if (c.chart) used.add(c.chart);
for (const id of JSON.stringify(configs).match(UUID) ?? []) used.add(id);
const variants = {};
for (const r of rows) {
	const tr = r.translations?.find((t) => t.languages_code === 'de') ?? r.translations?.[0];
	(variants[r.custom_sveltestring] ??= []).push({ t: tr?.title ?? r.id, u: used.has(r.id) });
}
for (const l of Object.values(variants)) l.sort((a, b) => b.u - a.u || a.t.localeCompare(b.t));

const charts = audit.charts.map((c) => ({
	n: c.name,
	s: c.score,
	g: c.grade,
	l: c.lines,
	f: c.files,
	fi: c.findings,
	co: c.colors,
	ty: c.type,
	ic: c.icons,
	dk: c.dark,
	b: c.build,
	v: variants[c.name] ?? null
}));
const names = new Set(charts.map((c) => c.n));
const s = audit.summary;
const data = {
	generated: s.generated,
	built: new Date().toLocaleDateString('de-DE'),
	total: s.total,
	grades: s.grades,
	cats: s.findingsByCategory,
	off: s.offPaletteTop,
	primitives: s.primitives,
	formatters: s.formatters,
	missingColor: s.missingColorClasses.length,
	tiny: s.tinyText.length,
	style: s.styleBlocks.length,
	noDark: s.noDark.length,
	notInDirectus: charts.filter((c) => !c.v).map((c) => c.n),
	missingFolders: Object.keys(variants).filter((n) => !names.has(n)).sort(),
	charts
};

const tpl = readFileSync(join(dir, 'scripts', 'audit-artifact.template.html'), 'utf8');
const json = JSON.stringify(data).replace(/</g, '\\u003c');
writeFileSync(join(dir, 'audit-artifact.html'), tpl.replace('/*DATA*/null', json));
const hidden = charts.filter((c) => !c.v?.some((v) => v.u)).length;
console.log(`ok: ${charts.length} Grafiken, ${hidden} nicht eingebunden`);

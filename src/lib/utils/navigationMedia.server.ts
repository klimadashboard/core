/**
 * Small visuals for the main navigation's highlights, keyed by normalized path:
 *
 * - `/regions/<slug>`   → the region's outline as an SVG path (from `outline_simple`)
 * - `/companies/<uuid>` → the company logo (Directus asset, first-party)
 * - `/policies/<key>`   → the policy attribute's icon (SVG from Directus), if it has one
 *
 * Everything is optional: on any error the navigation just shows its default icons.
 */
import { readItems } from '@directus/sdk';
import getDirectusInstance from '$lib/utils/directus';
import type { NavMedia } from '$lib/utils/navigation';

type RawCategory = { links?: { link?: string }[] | null };
type Geometry = { type: string; coordinates: any };

const ASSET_BASE = 'https://base.klimadashboard.org/assets';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOX = 40;

/** Outline → SVG path in a 40×40 box (equirectangular, x scaled by cos(latitude)). */
export function outlinePath(geometry: Geometry | null | undefined): string | null {
	if (!geometry?.coordinates) return null;
	const polygons: number[][][][] =
		geometry.type === 'MultiPolygon'
			? geometry.coordinates
			: geometry.type === 'Polygon'
				? [geometry.coordinates]
				: [];
	const rings = polygons.flatMap((p) => p);
	const points = rings.flat();
	if (!points.length) return null;

	const lats = points.map((p) => p[1]);
	const k = Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
	const xs = points.map((p) => p[0] * k);
	const ys = points.map((p) => -p[1]);
	const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const scale = (BOX - 4) / Math.max(maxX - minX, maxY - minY || 1e-9);
	const offX = (BOX - (maxX - minX) * scale) / 2;
	const offY = (BOX - (maxY - minY) * scale) / 2;
	const fmt = (n: number) => Math.round(n * 10) / 10;

	return rings
		.map(
			(ring) =>
				ring
					.map(
						([lon, lat], i) =>
							`${i ? 'L' : 'M'}${fmt((lon * k - minX) * scale + offX)} ${fmt((-lat - minY) * scale + offY)}`
					)
					.join('') + 'Z'
		)
		.join('');
}

export async function loadNavMedia(
	fetch: typeof globalThis.fetch,
	categories: RawCategory[] | null | undefined
): Promise<Record<string, NavMedia>> {
	const slugs = new Set<string>();
	const companyIds = new Set<string>();
	const policyKeys = new Set<string>();

	for (const c of categories ?? []) {
		for (const l of c?.links ?? []) {
			if (!l?.link || /^https?:/.test(l.link)) continue;
			// Keep the original case: policy keys like "governmentProgramAT2529" are case-sensitive.
			let raw = l.link.split(/[?#]/)[0].replace(/^\/en(?=\/|$)/, '');
			try {
				raw = decodeURIComponent(raw);
			} catch {
				/* keep as is */
			}
			const [, section, id] = raw.split('/');
			if (!id) continue;
			if (section === 'regions') slugs.add(id.normalize('NFC'));
			else if (section === 'companies' && UUID_RE.test(id)) companyIds.add(id);
			else if (section === 'policies' && !UUID_RE.test(id)) policyKeys.add(id);
		}
	}

	const directus = getDirectusInstance(fetch);
	const media: Record<string, NavMedia> = {};

	const jobs: Promise<void>[] = [];

	if (slugs.size) {
		jobs.push(
			directus
				.request(
					readItems('regions', {
						filter: { slug: { _in: [...slugs] } },
						fields: ['slug', 'layer', 'outline_simple'],
						limit: 50
					})
				)
				.then((regions: any[]) => {
					// Several regions can share a slug (e.g. municipality and district "Wien"):
					// prefer anything that is not a district.
					const sorted = [...regions].sort(
						(a, b) => Number(a.layer === 'district') - Number(b.layer === 'district')
					);
					for (const r of sorted) {
						const key = `/regions/${String(r.slug).toLowerCase()}`;
						if (media[key]) continue;
						const d = outlinePath(r.outline_simple);
						if (d) media[key] = { kind: 'outline', d };
					}
				})
		);
	}

	if (companyIds.size) {
		jobs.push(
			directus
				.request(
					readItems('companies', {
						filter: { id: { _in: [...companyIds] } },
						fields: ['id', 'logo'],
						limit: 50
					})
				)
				.then((companies: any[]) => {
					for (const c of companies) {
						if (!c.logo) continue;
						media[`/companies/${c.id}`] = {
							kind: 'logo',
							src: `${ASSET_BASE}/${c.logo}?width=96&height=96&fit=inside&format=webp`
						};
					}
				})
		);
	}

	if (policyKeys.size) {
		jobs.push(
			directus
				.request(
					readItems('policies_attributes', {
						filter: { key: { _in: [...policyKeys] } },
						fields: ['key', 'icon'],
						limit: 50
					})
				)
				.then((attributes: any[]) => {
					for (const a of attributes) {
						if (a.icon) media[`/policies/${String(a.key).toLowerCase()}`] = { kind: 'icon', svg: a.icon };
					}
				})
		);
	}

	const results = await Promise.allSettled(jobs);
	for (const r of results) {
		if (r.status === 'rejected') console.warn('[nav media]', r.reason?.message ?? r.reason);
	}
	return media;
}

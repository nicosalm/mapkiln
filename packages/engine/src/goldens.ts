// Scene goldens: fixture worlds → scene fingerprints. Shared by the Node test (which can
// update the files) and the browser test (which proves every browser derives the same map).
import { fantasyPack, inkStyle } from '@map/packs';
import type { Scene } from '@map/scene';
import { Fingerprint } from '@map/shared';
import type { Paths64 } from 'clipper2-ts';
import { createCaches, deriveMap } from './derive';
import {
	archipelago,
	archipelagoRealms,
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from './fixtures';
import { addPaths } from './geometry';
import { FoldCache } from './surface';

/** Shore distances are compared to this fraction of a cell. */
const INLAND_STEPS = 8;
/** Cover amounts are compared to this many steps from none to full. */
const COVER_STEPS = 255;
/** Watercourses are compared to this fraction of a cell. */
const RIVER_STEPS = 64;
/** How far a territory's edge lies is compared to this fraction of a cell. */
const REALM_STEPS = 64;
/** Wetness and warmth are compared to this many steps from none to full. */
const CLIMATE_STEPS = 255;
const COAST_ID = 'coast';
const CLIMATE_ID = 'climate';

export interface SceneGolden {
	fingerprint: string;
	/** Samples per surface tile, cells of climate and vertices of the coast, so a mismatch shows what changed. */
	items: Record<string, number>;
}

/** The scene's tiles, its land's climate, and the coastline they were raised from. */
export function sceneGolden(scene: Scene, coast: Paths64): SceneGolden {
	const fingerprint = new Fingerprint();
	const items: Record<string, number> = {};
	addPaths(fingerprint, coast);
	items[COAST_ID] = coast.reduce((vertices, path) => vertices + path.length, 0);
	for (const item of scene.items) {
		fingerprint.addString(item.id);
		for (const height of item.heights) fingerprint.add(Math.round(height));
		for (const inland of item.inland) fingerprint.add(Math.round(inland * INLAND_STEPS));
		for (const cover of [item.canopy, item.flat]) {
			fingerprint.add(cover ? cover.length : 0);
			for (const amount of cover ?? []) fingerprint.add(Math.round(amount * COVER_STEPS));
		}
		fingerprint.add(item.rivers ? item.rivers.stretches.length : 0);
		for (const value of item.rivers?.stretches ?? [])
			fingerprint.add(Math.round(value * RIVER_STEPS));
		for (const index of item.rivers?.near ?? []) fingerprint.add(index);
		fingerprint.add(item.realms ? item.realms.colors.length : 0);
		if (item.realms) {
			const { holders, colors, edges, overland } = item.realms;
			for (const color of colors) fingerprint.add(color);
			for (const holder of holders) fingerprint.add(holder);
			for (const edge of edges) fingerprint.add(Math.round(edge * REALM_STEPS));
			for (const flag of overland) fingerprint.add(flag);
		}
		items[item.id] = item.heights.length;
	}
	for (const field of [scene.climate?.wetness ?? [], scene.climate?.warmth ?? []]) {
		fingerprint.add(field.length);
		for (const value of field) fingerprint.add(Math.round(value * CLIMATE_STEPS));
	}
	items[CLIMATE_ID] = scene.climate?.wetness.length ?? 0;
	return { fingerprint: fingerprint.digest(), items };
}

export function archipelagoGolden(): SceneGolden {
	const caches = createCaches();
	const { political, polities } = archipelagoRealms();
	const { scene } = deriveMap(
		{
			layers: { ...archipelagoWorld(), political },
			polities,
			frame: FIXTURE_FRAME,
			view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
			style: inkStyle,
			content: fantasyPack,
		},
		caches,
	);
	return sceneGolden(scene, caches.land);
}

/** The raw fold, including provenance. Stored fold snapshots are only valid while this holds. */
export function archipelagoFoldGolden(): string {
	const { land, water } = new FoldCache().fold(archipelago(), FIXTURE_FRAME);
	const fingerprint = new Fingerprint();
	for (const paths of [land, water]) {
		fingerprint.add(paths.length);
		for (const path of paths)
			for (const point of path)
				fingerprint
					.add(point.x)
					.add(point.y)
					.add(point.z ?? 0);
	}
	return fingerprint.digest();
}

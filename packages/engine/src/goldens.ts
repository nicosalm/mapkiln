// Scene goldens: fixture worlds → scene fingerprints. Shared by the Node test (which can
// update the files) and the browser test (which proves every browser derives the same map).
import { fantasyPack, inkStyle } from '@map/packs';
import { GLYPH_STRIDE, type Scene } from '@map/scene';
import { Fingerprint } from '@map/shared';
import type { FaceSet } from '@map/text';
import type { Paths64 } from 'clipper2-ts';
import { createCaches, type DeriveInput, deriveMap } from './derive';
import {
	archipelago,
	archipelagoAreaNames,
	archipelagoAreas,
	archipelagoLineNames,
	archipelagoNamedRoad,
	archipelagoNames,
	archipelagoRealms,
	archipelagoRivers,
	archipelagoRoutes,
	archipelagoSettlements,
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
const MARKS_ID = 'marks';
const LINES_ID = 'lines';
const LABELS_ID = 'labels';
/** The slant of a cut line is compared to a hundredth. */
const SLANT_STEPS = 100;

export interface SceneGolden {
	fingerprint: string;
	/** Samples per surface tile, cells of climate, vertices of the coast, marks and lines, so a mismatch shows what changed. */
	items: Record<string, number>;
}

/**
 * The scene's tiles, its land's climate, the coastline they were raised from, its marks
 * (where each stands, to the meter, and its shapes), its lines (every point each is drawn
 * through, to the meter, with the height of its ground and how it is drawn) and its labels
 * (each glyph and where it stands, to the meter, with the face, size and colors it is set in).
 */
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
			const { holders, colors, edges, toBorder } = item.realms;
			for (const color of colors) fingerprint.add(color);
			for (const holder of holders) fingerprint.add(holder);
			for (const edge of edges) fingerprint.add(Math.round(edge * REALM_STEPS));
			for (const cells of toBorder) fingerprint.add(Math.round(cells * REALM_STEPS));
		}
		items[item.id] = item.heights.length;
	}
	for (const field of [scene.climate?.wetness ?? [], scene.climate?.warmth ?? []]) {
		fingerprint.add(field.length);
		for (const value of field) fingerprint.add(Math.round(value * CLIMATE_STEPS));
	}
	items[CLIMATE_ID] = scene.climate?.wetness.length ?? 0;
	const marks = scene.marks ?? [];
	fingerprint.add(marks.length);
	for (const { id, x, y, heightM, shapes } of marks) {
		fingerprint.addString(id).add(Math.round(x)).add(Math.round(y)).add(Math.round(heightM));
		fingerprint.addString(JSON.stringify(shapes));
	}
	items[MARKS_ID] = marks.length;
	const lines = scene.lines ?? [];
	fingerprint.add(lines.length);
	for (const { id, look, runs } of lines) {
		fingerprint.addString(id).addString(JSON.stringify(look)).add(runs.length);
		for (const { points, heightsM, fromM, hidden } of runs) {
			fingerprint.add(points.length).add(Math.round(fromM));
			for (const slant of [hidden?.start, hidden?.end]) {
				fingerprint.add(slant === undefined ? 0 : 1).add(Math.round((slant ?? 0) * SLANT_STEPS));
			}
			for (const value of points) fingerprint.add(Math.round(value));
			for (const height of heightsM) fingerprint.add(Math.round(height));
		}
	}
	items[LINES_ID] = lines.length;
	const labels = scene.labels ?? [];
	fingerprint.add(labels.length);
	for (const { id, text, x, y, heightM, face, emM, color, halo, glyphs } of labels) {
		fingerprint.addString(id).addString(text).addString(face).addString(color);
		fingerprint.add(Math.round(x)).add(Math.round(y)).add(Math.round(heightM)).add(Math.round(emM));
		fingerprint.addString(JSON.stringify(halo ?? null));
		fingerprint.add(glyphs.length / GLYPH_STRIDE);
		for (let at = 0; at < glyphs.length; at += GLYPH_STRIDE) {
			fingerprint.add(glyphs[at] ?? 0);
			for (let k = 1; k < GLYPH_STRIDE; k++) fingerprint.add(Math.round(glyphs[at + k] ?? 0));
		}
	}
	items[LABELS_ID] = labels.length;
	return { fingerprint: fingerprint.digest(), items };
}

/** The archipelago with its settlements, rivers, road, areas and realms named and set in `faces`. */
export function archipelagoGoldenInput(faces: FaceSet): DeriveInput {
	const { political, polities } = archipelagoRealms();
	return {
		layers: { ...archipelagoWorld(), political },
		polities,
		points: archipelagoSettlements(),
		routes: [...archipelagoRoutes(), archipelagoNamedRoad()],
		entities: [...archipelagoRivers(), ...archipelagoAreas()],
		names: { ...archipelagoNames(), ...archipelagoLineNames(), ...archipelagoAreaNames() },
		faces,
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
	};
}

/** That world's scene. */
export function archipelagoGolden(faces: FaceSet): SceneGolden {
	const caches = createCaches();
	const { scene } = deriveMap(archipelagoGoldenInput(faces), caches);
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

// Regression: small brushes used to paint scattered blobs (about half the stroke kept, with
// more spill than stroke), because every stroke wandered by the same on-screen corridor and
// strokes thinner than the coast field's grid broke up. Every allowed size must now paint
// close to what it shows.
import { createCaches, deriveMap, ringToPath, strokeShape } from '@map/engine';
import { fantasyPack, inkStyle, terrainGenerator } from '@map/packs';
import { groundSource, type HeightSource, type Ring } from '@map/scene';
import {
	area,
	difference,
	EndType,
	FillRule,
	inflatePaths,
	intersect,
	JoinType,
	type Paths64,
} from 'clipper2-ts';
import { describe, expect, it } from 'vitest';
import { brushSizing } from './brush';
import { DEFAULT_ROUGHNESS, METERS_PER_MM, MOUSE_PRESSURE, WORLD, WORLD_FRAME } from './config';
import { centeredView, pixelsPerMeter } from './view';

const VIEWPORT = { widthPx: 1400, heightPx: 900 };
const MAGNIFICATIONS = [1, 2, 8, 16];
const CHOSEN_SIZES_PX = [4, 16, 80];
/**
 * Areas derive relief and cover, so each case costs seconds: they keep the grid's corners, the
 * strokes thinnest and broadest on the ground. The sizes between are the surface grid's to cover.
 */
const AREA_MAGNIFICATIONS = [1, 16];
const AREA_SIZES_PX = [4, 80];
const STROKE_LENGTH_PX = 300;
const STROKE_SAMPLES = 100;
const WAVE_AMPLITUDE_PX = 40;
const WAVE_RADIANS = 6;
/**
 * Measured against a stroke's true area, every size keeps 87–94% and spills 4–25%, the most
 * where the broadest brush's coast wanders furthest. Before the fix, fine brushes kept ~50%
 * and spilled more than they painted.
 */
const MIN_KEPT = 0.75;
const MAX_SPILL = 0.26;
/** A world without rain has no rivers: nothing but the brush shapes what is measured here. */
const DRY = { 'weather.rain': 0 };

function totalArea(paths: Paths64): number {
	return paths.reduce((sum, path) => sum + area(path), 0);
}

function paintedFidelity(chosenPx: number, magnification: number) {
	const ppm = pixelsPerMeter(centeredView(WORLD, magnification), WORLD, VIEWPORT);
	const { paintPx, corridorPx, closePx } = brushSizing(chosenPx, ppm);
	const samples = Array.from({ length: STROKE_SAMPLES + 1 }, (_, i) => {
		const t = i / STROKE_SAMPLES;
		return {
			x: ((t - 0.5) * STROKE_LENGTH_PX) / ppm,
			y: (Math.sin(t * WAVE_RADIANS) * WAVE_AMPLITUDE_PX) / ppm,
			pressure: MOUSE_PRESSURE,
		};
	});
	const shape = strokeShape(samples, {
		diameterM: paintPx / ppm,
		pressureSensitive: false,
		closeDistanceM: closePx / ppm,
	});
	const op = {
		id: `stroke_${chosenPx}_${magnification}`,
		value: 'land' as const,
		shape,
		corridorM: corridorPx / ppm,
		roughness: DEFAULT_ROUGHNESS,
	};
	const caches = createCaches();
	deriveMap(
		{
			layers: { surface: [op], relief: [], cover: [], political: [] },
			frame: WORLD_FRAME,
			view: { extent: WORLD, metersPerMm: METERS_PER_MM },
			style: inkStyle,
			content: fantasyPack,
			settings: DRY,
		},
		caches,
	);
	const { land } = caches;
	const stroke = shape.map((ring) => ringToPath(ring, WORLD_FRAME.quantumM, 0));
	const painted = totalArea(stroke);
	return {
		kept: totalArea(intersect(land, stroke, FillRule.NonZero)) / painted,
		spill: totalArea(difference(land, stroke, FillRule.NonZero)) / painted,
	};
}

describe('brush fidelity', () => {
	for (const magnification of MAGNIFICATIONS) {
		for (const chosenPx of CHOSEN_SIZES_PX) {
			it(`a ${chosenPx}px brush at ${magnification}× paints what it shows`, () => {
				const { kept, spill } = paintedFidelity(chosenPx, magnification);
				expect(kept).toBeGreaterThanOrEqual(MIN_KEPT);
				expect(spill).toBeLessThanOrEqual(MAX_SPILL);
			});
		}
	}
});

// Regression: relief and cover used to show on a fraction of what was painted (a default
// mountain stroke raised a quarter of its area, thin ones nothing; forest kept 9 to 60%),
// because edges were roughened inward and relief needed several millimeters of depth.

/** At least this share of a cover stroke shows as cover. */
const MIN_COVERED = 0.7;
/** At least this share of a relief stroke stands clearly above the plain (the finest strokes raise ~58%, most over 70%). */
const MIN_RAISED = 0.55;
/** "Clearly above": enough to be drawn lifted and shaded, whatever the stroke's size. */
const RAISED_M = 50;
/** A relief stroke raises peaks at least this tall per millimeter of its width on paper... */
const MIN_PEAK_M_PER_MM = 150;
/** ...up to this share of the tallest peaks, which the widest strokes reach. */
const FULL_PEAK_SHARE = 0.6;
/** Samples across the stroke's width, and how far outside it counts as beyond the stroke. */
const SAMPLES_ACROSS = 10;
const BEYOND_CELLS = 2;
const LAND_OF_STROKE = 1.5;
const LAND_SEGMENTS = 48;

function circleRing(radiusM: number): Ring {
	const ring = new Float64Array(LAND_SEGMENTS * 2);
	for (let k = 0; k < LAND_SEGMENTS; k++) {
		const angle = (k / LAND_SEGMENTS) * Math.PI * 2;
		ring[k * 2] = Math.cos(angle) * radiusM;
		ring[k * 2 + 1] = Math.sin(angle) * radiusM;
	}
	return ring;
}

/** Nonzero winding: a stroke's rings are painted together. */
function inside(rings: readonly Ring[], x: number, y: number): boolean {
	let winding = 0;
	for (const ring of rings) {
		const n = ring.length / 2;
		for (let i = 0, j = n - 1; i < n; j = i++) {
			const xi = ring[i * 2] ?? 0;
			const yi = ring[i * 2 + 1] ?? 0;
			const xj = ring[j * 2] ?? 0;
			const yj = ring[j * 2 + 1] ?? 0;
			if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
				winding += yj > yi ? 1 : -1;
			}
		}
	}
	return winding !== 0;
}

function groundOf(layers: Parameters<typeof deriveMap>[0]['layers']): HeightSource {
	const { scene } = deriveMap({
		layers,
		frame: WORLD_FRAME,
		view: { extent: WORLD, metersPerMm: METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
		settings: DRY,
	});
	return groundSource(scene.items, scene.sea);
}
function areaFidelity(
	layer: 'relief' | 'cover',
	value: string,
	chosenPx: number,
	magnification: number,
) {
	const ppm = pixelsPerMeter(centeredView(WORLD, magnification), WORLD, VIEWPORT);
	const { paintPx, corridorPx, closePx } = brushSizing(chosenPx, ppm);
	const samples = Array.from({ length: STROKE_SAMPLES + 1 }, (_, i) => {
		const t = i / STROKE_SAMPLES;
		return {
			x: ((t - 0.5) * STROKE_LENGTH_PX) / ppm,
			y: (Math.sin(t * WAVE_RADIANS) * WAVE_AMPLITUDE_PX) / ppm,
			pressure: MOUSE_PRESSURE,
		};
	});
	const widthM = paintPx / ppm;
	const shape = strokeShape(samples, {
		diameterM: widthM,
		pressureSensitive: false,
		closeDistanceM: closePx / ppm,
	});
	const base = { corridorM: corridorPx / ppm, roughness: DEFAULT_ROUGHNESS };
	const land = {
		...base,
		id: 'land',
		value: 'land' as const,
		shape: [circleRing((STROKE_LENGTH_PX / ppm + widthM) * LAND_OF_STROKE)],
	};
	const stroke = { ...base, id: `area_${layer}_${chosenPx}_${magnification}`, value, shape };
	const plain = groundOf({ surface: [land], relief: [], cover: [], political: [] });
	const painted = groundOf({
		surface: [land],
		relief: layer === 'relief' ? [stroke] : [],
		cover: layer === 'cover' ? [stroke] : [],
		political: [],
	});
	const beyondM = painted.cellM * BEYOND_CELLS;
	const near = inflatePaths(
		shape.map((ring) => ringToPath(ring, WORLD_FRAME.quantumM, 0)),
		beyondM / WORLD_FRAME.quantumM,
		JoinType.Round,
		EndType.Polygon,
	).map((path) =>
		Float64Array.from(
			path.flatMap((p) => [p.x * WORLD_FRAME.quantumM, p.y * WORLD_FRAME.quantumM]),
		),
	);
	const step = widthM / SAMPLES_ACROSS;
	const reach = widthM + beyondM * 2;
	const gains: number[] = [];
	let within = 0;
	let covered = 0;
	let strayed = 0;
	const halfLength = STROKE_LENGTH_PX / 2 / ppm + reach;
	const halfHeight = WAVE_AMPLITUDE_PX / ppm + reach;
	for (let y = -halfHeight; y <= halfHeight; y += step) {
		for (let x = -halfLength; x <= halfLength; x += step) {
			const gain = painted.heightAt(x, y) - plain.heightAt(x, y);
			const cover = painted.canopyAt(x, y);
			if (inside(shape, x, y)) {
				within++;
				gains.push(gain);
				if (cover >= 0.5) covered++;
			} else if (!inside(near, x, y) && (gain > 1 || cover > 0)) {
				strayed++;
			}
		}
	}
	return {
		widthMm: widthM / METERS_PER_MM,
		covered: covered / within,
		raised: gains.filter((gain) => gain >= RAISED_M).length / within,
		tallest: Math.max(...gains),
		strayed,
	};
}

describe('area brush fidelity', () => {
	for (const magnification of AREA_MAGNIFICATIONS) {
		for (const chosenPx of AREA_SIZES_PX) {
			it(`a ${chosenPx}px forest brush at ${magnification}× covers what it shows`, () => {
				const { covered, strayed } = areaFidelity('cover', 'forest', chosenPx, magnification);
				expect(covered).toBeGreaterThanOrEqual(MIN_COVERED);
				expect(strayed).toBe(0);
			});

			it(`a ${chosenPx}px mountain brush at ${magnification}× raises what it shows, its own size`, () => {
				const { raised, tallest, widthMm, strayed } = areaFidelity(
					'relief',
					'mountains',
					chosenPx,
					magnification,
				);
				expect(raised).toBeGreaterThanOrEqual(MIN_RAISED);
				expect(tallest).toBeGreaterThanOrEqual(
					Math.min(terrainGenerator.peakM * FULL_PEAK_SHARE, MIN_PEAK_M_PER_MM * widthMm),
				);
				expect(strayed).toBe(0);
			});
		}
	}
});

// Regression: small brushes used to paint scattered blobs (about half the stroke kept, with
// more spill than stroke), because every stroke wandered by the same on-screen corridor and
// strokes thinner than the coast field's grid broke up. Every allowed size must now paint
// close to what it shows.
import { deriveMap, ringToPath, strokeShape } from '@map/engine';
import { fantasyPack, inkStyle } from '@map/packs';
import { area, difference, FillRule, intersect, type Paths64 } from 'clipper2-ts';
import { describe, expect, it } from 'vitest';
import { brushSizing } from './brush';
import {
	CLOSE_OUTLINE_PX,
	DEFAULT_ROUGHNESS,
	METERS_PER_MM,
	MOUSE_PRESSURE,
	WORLD,
	WORLD_FRAME,
} from './config';
import { centeredView, pixelsPerMeter } from './view';

const VIEWPORT = { widthPx: 1400, heightPx: 900 };
const MAGNIFICATIONS = [1, 2, 8, 16];
const CHOSEN_SIZES_PX = [4, 16, 80];
const STROKE_LENGTH_PX = 300;
const STROKE_SAMPLES = 100;
const WAVE_AMPLITUDE_PX = 40;
const WAVE_RADIANS = 6;
/** Broad brushes keep ~80% by design (rugged coasts); fine ones ~85–90%. Before the fix, fine brushes kept ~50% and spilled more than they painted. */
const MIN_KEPT = 0.75;
const MAX_SPILL = 0.25;

function totalArea(paths: Paths64): number {
	return paths.reduce((sum, path) => sum + area(path), 0);
}

function paintedFidelity(chosenPx: number, magnification: number) {
	const ppm = pixelsPerMeter(centeredView(WORLD, magnification), WORLD, VIEWPORT);
	const { paintPx, corridorPx } = brushSizing(chosenPx, ppm);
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
		closeDistanceM: CLOSE_OUTLINE_PX / ppm,
	});
	const op = {
		id: `stroke_${chosenPx}_${magnification}`,
		value: 'land' as const,
		shape,
		corridorM: corridorPx / ppm,
		roughness: DEFAULT_ROUGHNESS,
	};
	const { scene } = deriveMap({
		layers: { surface: [op], relief: [], cover: [] },
		frame: WORLD_FRAME,
		view: { extent: WORLD, metersPerMm: METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
	});
	const toPaths = (rings: readonly Float64Array[]) =>
		rings.map((ring) => ringToPath(ring, WORLD_FRAME.quantumM, 0));
	const landItem = scene.items.find((item) => item.id === 'land');
	const land = toPaths(landItem?.kind === 'path' ? landItem.rings : []);
	const stroke = toPaths(shape);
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

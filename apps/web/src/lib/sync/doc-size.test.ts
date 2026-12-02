// The world size limit (PLAN D87) holds some 33,000 edits on the measure of about 490 bytes an
// edit. Should an edit come to keep much more, the limit must be set again.
import { createSession, createWorldDoc, paintStroke } from '@map/doc';
import { strokeShape } from '@map/engine';
import { hash2, toUnit } from '@map/shared';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { brushSizing } from '../editor/brush';
import { DEFAULT_ROUGHNESS, MOUSE_PRESSURE, WORLD, WORLD_FRAME } from '../editor/config';
import { centeredView, pixelsPerMeter } from '../editor/view';
import { NEW_WORLD_INIT } from '../worlds/worlds';

const VIEWPORT = { widthPx: 1400, heightPx: 900 };
const MAGNIFICATIONS = [1, 2, 8, 16];
const CHOSEN_SIZES_PX = [4, 16, 80];
const STROKES = 120;
/** A pointer's step between samples: a stroke drawn at about 1,000 px/s, sampled at 120 Hz. */
const SAMPLE_STEP_PX = 8;
const STROKE_LENGTH_PX = { least: 100, most: 800 };
/** How far a stroke turns between two samples, at most, in radians. */
const WANDER = 0.5;
const FULL_TURN = 2 * Math.PI;
const SPREAD = 0.8;
/** About 490 bytes measured, with room for the variance of a short run. */
const MOST_BYTES_PER_EDIT = 600;

const unit = (stroke: number, draw: number) => toUnit(hash2(stroke, draw, WORLD_FRAME.seed));
const pick = <T>(items: readonly T[], at: number) => items[Math.floor(at * items.length)] as T;

/** A stroke as a person draws one: a wandering line of the editor's brush at one of its sizes and magnifications. */
function stroke(index: number) {
	const ppm = pixelsPerMeter(
		centeredView(WORLD, pick(MAGNIFICATIONS, unit(index, 0))),
		WORLD,
		VIEWPORT,
	);
	const { paintPx, closePx, corridorPx } = brushSizing(pick(CHOSEN_SIZES_PX, unit(index, 1)), ppm);
	const lengthPx =
		STROKE_LENGTH_PX.least + unit(index, 2) * (STROKE_LENGTH_PX.most - STROKE_LENGTH_PX.least);
	let x = (unit(index, 3) - 0.5) * (WORLD.maxX - WORLD.minX) * SPREAD;
	let y = (unit(index, 4) - 0.5) * (WORLD.maxY - WORLD.minY) * SPREAD;
	let heading = unit(index, 5) * FULL_TURN;
	const samples = [];
	for (let step = 0; step <= Math.ceil(lengthPx / SAMPLE_STEP_PX); step++) {
		samples.push({ x, y, pressure: MOUSE_PRESSURE });
		heading += (unit(index, step + 6) - 0.5) * WANDER;
		x += (Math.cos(heading) * SAMPLE_STEP_PX) / ppm;
		y += (Math.sin(heading) * SAMPLE_STEP_PX) / ppm;
	}
	const shape = strokeShape(samples, {
		diameterM: paintPx / ppm,
		pressureSensitive: false,
		closeDistanceM: closePx / ppm,
	});
	return { shape, corridorM: corridorPx / ppm };
}

describe('the size an edit keeps', () => {
	it('stays near what the world size limit was set from', () => {
		const doc = createWorldDoc(NEW_WORLD_INIT);
		const session = createSession(doc, 'measure');
		const empty = Y.encodeStateAsUpdate(doc).byteLength;
		for (let index = 0; index < STROKES; index++) {
			const { shape, corridorM } = stroke(index);
			const target = { layer: 'surface', value: 'land' } as const;
			paintStroke(session, {
				id: `stroke-${index}`,
				target,
				shape,
				corridorM,
				roughness: DEFAULT_ROUGHNESS,
				now: index,
			});
		}
		const perEdit = (Y.encodeStateAsUpdate(doc).byteLength - empty) / STROKES;
		expect(perEdit).toBeLessThan(MOST_BYTES_PER_EDIT);
	});
});

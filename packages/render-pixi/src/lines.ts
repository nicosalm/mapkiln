// Lines: what people draw across the map (routes), drawn over the surface and under the marks.
// A line is drawn where the ground it runs on is drawn, in the stretches of it that are in
// sight; its dashes are those the scene cuts, so they fall where the export puts them.
import { type ColorRole, type LineItem, runOnPage, strokesOf, tiesOf } from '@map/scene';
import type { Graphics } from 'pixi.js';
import type { Placed } from './parts';

/** A stroke needs two points, each an x and a y. */
const MIN_STROKE_VALUES = 4;

/**
 * Draws lines given in world meters: their rims into one drawing, their ink into another.
 * `toLocal` gives a stroke in the renderer's own units of `unitM` meters each. Every rim is
 * laid under every line's ink, so the paper under one line never covers the ink of another
 * that it meets.
 */
export function paintLines(
	rims: Graphics,
	inks: Graphics,
	lines: readonly LineItem[],
	liftPerM: number,
	toLocal: (stroke: Float64Array) => number[],
	unitM: number,
	colorOf: (role: ColorRole) => number,
): void {
	for (const { look, runs } of lines) {
		if (!look.rim) continue;
		const stroke = {
			color: colorOf(look.rim.color),
			width: (look.widthM + look.rim.widthM * 2) / unitM,
			cap: 'round',
			join: 'round',
		} as const;
		for (const run of runs) {
			if (run.points.length >= MIN_STROKE_VALUES) {
				rims.poly(toLocal(runOnPage(run, liftPerM)), false).stroke(stroke);
			}
		}
	}
	for (const { look, runs } of lines) {
		const stroke = {
			color: colorOf(look.color),
			width: look.widthM / unitM,
			cap: 'round',
			join: 'round',
		} as const;
		for (const run of runs) {
			for (const inked of strokesOf(run, look, liftPerM)) {
				if (inked.length >= MIN_STROKE_VALUES) inks.poly(toLocal(inked), false).stroke(stroke);
			}
		}
		if (!look.ties) continue;
		const tie = { ...stroke, width: look.ties.widthM / unitM };
		for (const run of runs) {
			for (const across of tiesOf(run, look, liftPerM))
				inks.poly(toLocal(across), false).stroke(tie);
		}
	}
}

/**
 * Where a line is drawn: it belongs to the part of the map it begins in, and may cover the
 * page as far as its stretches run, rim and all.
 */
export function linePlaced({ look, runs }: LineItem, liftPerM: number): Placed {
	const tiesM = look.ties ? (look.ties.lengthM + look.ties.widthM) / 2 : 0;
	const reachM = Math.max(look.widthM / 2 + (look.rim?.widthM ?? 0), tiesM);
	const bounds = {
		minX: Number.POSITIVE_INFINITY,
		minY: Number.POSITIVE_INFINITY,
		maxX: Number.NEGATIVE_INFINITY,
		maxY: Number.NEGATIVE_INFINITY,
	};
	for (const run of runs) {
		const drawn = runOnPage(run, liftPerM);
		for (let k = 0; k + 1 < drawn.length; k += 2) {
			bounds.minX = Math.min(bounds.minX, (drawn[k] ?? 0) - reachM);
			bounds.maxX = Math.max(bounds.maxX, (drawn[k] ?? 0) + reachM);
			bounds.minY = Math.min(bounds.minY, (drawn[k + 1] ?? 0) - reachM);
			bounds.maxY = Math.max(bounds.maxY, (drawn[k + 1] ?? 0) + reachM);
		}
	}
	const [first] = runs;
	return { x: first?.points[0] ?? 0, y: first?.points[1] ?? 0, bounds };
}

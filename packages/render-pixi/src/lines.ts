// Lines: what people draw across the map (routes), drawn over the surface and under the marks.
// A line is drawn where the ground it runs on is drawn, in the stretches of it that are in
// sight; its dashes are those the scene cuts, so they fall where the export puts them.
import {
	type ColorRole,
	inkPastRimM,
	type LineItem,
	partsOf,
	runOnPage,
	type Stroke,
	strokesOf,
	tiesOf,
} from '@map/scene';
import type { Placed } from './parts';
import type { StrokeDrawing } from './strokes';

/** Converts strokes from world meters into the renderer's own units, of `unitM` meters each. */
export interface StrokeSpace {
	toLocal: (stroke: Float64Array) => number[];
	unitM: number;
}

/** How a stroke is drawn: its color as Pixi takes it, and how strongly it is laid, from 0 to 1. */
export interface StrokeLook {
	widthM: number;
	color: number;
	opacity?: number;
}

/** Draws a stroke in the shapes `partsOf` splits it into. */
export function paintStroke(
	into: StrokeDrawing,
	stroke: Stroke,
	{ widthM, color, opacity = 1 }: StrokeLook,
	{ toLocal, unitM }: StrokeSpace,
	pastM = 0,
): void {
	const { line, cap, rounds, wedges } = partsOf(stroke, widthM, pastM);
	const pen = { width: widthM / unitM, color, opacity };
	const end = cap === 'round' ? 'round' : 'cut';
	into.line(toLocal(line), pen, { start: end, end });
	for (let k = 0; k + 1 < rounds.length; k += 2) {
		into.line(toLocal(rounds.subarray(k, k + 2)), pen);
	}
	for (const wedge of wedges) into.polygon(toLocal(wedge), pen);
}

/**
 * Finds where a scene cuts its lines behind high ground. The function it returns takes the page
 * points of one of those stretches and gives them back as a stroke with the same cuts, so a band
 * along a line ends where the line does.
 */
export function cutsOf(
	lines: readonly LineItem[],
	liftPerM: number,
): (points: Float64Array) => Stroke {
	const starts = new Map<string, number>();
	const ends = new Map<string, number>();
	for (const { runs } of lines) {
		for (const run of runs) {
			if (!run.hidden) continue;
			const page = runOnPage(run, liftPerM);
			const { start, end } = run.hidden;
			if (start !== undefined) starts.set(page.subarray(0, 2).join(), start);
			if (end !== undefined) ends.set(page.subarray(-2).join(), end);
		}
	}
	return (points) => {
		const start = starts.get(points.subarray(0, 2).join());
		const end = ends.get(points.subarray(-2).join());
		if (start === undefined && end === undefined) return { points };
		return {
			points,
			hidden: { ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }) },
		};
	};
}

/**
 * Draws lines given in world meters: their rims into one drawing, their ink into another.
 * `toLocal` gives a stroke in the renderer's own units of `unitM` meters each. Every rim is
 * laid under every line's ink, so the paper under one line never covers the ink of another
 * that it meets.
 */
export function paintLines(
	rims: StrokeDrawing,
	inks: StrokeDrawing,
	lines: readonly LineItem[],
	liftPerM: number,
	toLocal: (stroke: Float64Array) => number[],
	unitM: number,
	colorOf: (role: ColorRole) => number,
): void {
	const space = { toLocal, unitM };
	for (const { look, runs } of lines) {
		if (!look.rim) continue;
		const rim = { widthM: look.widthM + look.rim.widthM * 2, color: colorOf(look.rim.color) };
		for (const run of runs) {
			for (const stroke of strokesOf(run, look, liftPerM)) paintStroke(rims, stroke, rim, space);
		}
	}
	for (const { look, runs } of lines) {
		const { widthM, opacity = 1 } = look;
		const ink = { widthM, color: colorOf(look.color), opacity };
		const tie = { ...ink, widthM: look.ties?.widthM ?? widthM };
		for (const run of runs) {
			for (const inked of strokesOf(run, look, liftPerM)) {
				paintStroke(inks, inked, ink, space, inkPastRimM(look));
			}
			for (const points of tiesOf(run, look, liftPerM)) paintStroke(inks, { points }, tie, space);
		}
	}
	rims.finish();
	inks.finish();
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

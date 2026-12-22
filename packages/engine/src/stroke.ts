import type { Ring } from '@map/scene';
import {
	Clipper64,
	ClipType,
	FillRule,
	type Path64,
	type PolyPath64,
	PolyTree64,
} from 'clipper2-ts';
import { getStroke } from 'perfect-freehand';
import { distance, signedArea } from './geometry';

export interface StrokeSample {
	x: number;
	y: number;
	pressure: number;
}

export interface BandOptions {
	diameterM: number;
	/** True when the device reports real pressure (pen); mouse strokes keep a constant width. */
	pressureSensitive: boolean;
}

export interface BrushOptions extends BandOptions {
	/** A stroke that ends within this distance of its start is drawn on to its start: an outline closed. */
	closeDistanceM: number;
}

const PEN_THINNING = 0.35;
const SMOOTHING = 0.55;
const STREAMLINE = 0.45;
/**
 * Samples closer than this fraction of the brush width to the previous kept sample are
 * dropped. A pointer held still emits many duplicates; zero-length segments give the stroke
 * outline undefined normals, which show up as spikes.
 */
const MIN_SPACING_OF_DIAMETER = 0.04;
/**
 * A stroke that ends near its start closes only round more than a few brush-widths of area: a
 * dab or a stroke scrubbed back and forth ends near its start too, round nothing.
 */
const MIN_ENCLOSED_BRUSH_AREAS = 4;
/** A band is resolved in units of this fraction of the brush's width: far finer than a pixel. */
const UNITS_PER_DIAMETER = 1024;

export function spacedSamples(samples: readonly StrokeSample[], diameterM: number): StrokeSample[] {
	const minSpacing = diameterM * MIN_SPACING_OF_DIAMETER;
	const kept: StrokeSample[] = [];
	for (const sample of samples) {
		const last = kept.at(-1);
		if (!last || distance(sample.x - last.x, sample.y - last.y) >= minSpacing) kept.push(sample);
	}
	return kept;
}

/** The ring reversed, so that it winds the other way. */
function reversed(ring: Ring): Ring {
	const out = new Float64Array(ring.length);
	for (let i = 0; i < ring.length; i += 2) {
		out[i] = ring[ring.length - 2 - i] ?? 0;
		out[i + 1] = ring[ring.length - 1 - i] ?? 0;
	}
	return out;
}

/** Samples already spaced, outlined by perfect-freehand and wound counter-clockwise. */
function outlineOfSpaced(spaced: readonly StrokeSample[], options: BandOptions): Ring {
	const outline = getStroke(
		spaced.map((sample) => [sample.x, sample.y, sample.pressure]),
		{
			size: options.diameterM,
			thinning: options.pressureSensitive ? PEN_THINNING : 0,
			smoothing: SMOOTHING,
			streamline: STREAMLINE,
			simulatePressure: false,
			last: true,
		},
	);
	const ring = new Float64Array(outline.length * 2);
	outline.forEach(([x = 0, y = 0], i) => {
		ring[i * 2] = x;
		ring[i * 2 + 1] = y;
	});
	return signedArea(ring) >= 0 ? ring : reversed(ring);
}

/**
 * The brush's outline round the samples as one ring, wound counter-clockwise. It crosses
 * itself wherever the stroke crosses itself or turns tighter than the brush is wide: a fold's
 * union (nonzero) paints it as drawn, but a triangulation, as the screen draws, does not.
 * Draw `strokeBand` or `strokeShape` instead.
 */
export function strokeOutline(samples: readonly StrokeSample[], options: BandOptions): Ring {
	return outlineOfSpaced(spacedSamples(samples, options.diameterM), options);
}

function ringOf(path: Path64, unitM: number): Ring {
	const ring = new Float64Array(path.length * 2);
	path.forEach(({ x, y }, i) => {
		ring[i * 2] = x * unitM;
		ring[i * 2 + 1] = y * unitM;
	});
	return ring;
}

/**
 * The ground an outline covers by the nonzero rule, as rings that never cross by as much as a
 * unit, which their points are rounded to: each ring that bounds ground (counter-clockwise), followed by the holes in it (clockwise), unless the
 * holes are filled.
 */
function resolved(outline: Ring, unitM: number, fillHoles: boolean): Ring[] {
	const path: Path64 = [];
	for (let i = 0; i < outline.length; i += 2) {
		path.push({
			x: Math.round((outline[i] ?? 0) / unitM),
			y: Math.round((outline[i + 1] ?? 0) / unitM),
		});
	}
	const clipper = new Clipper64();
	clipper.addSubject([path]);
	const tree = new PolyTree64();
	clipper.execute(ClipType.Union, FillRule.NonZero, tree);
	const rings: Ring[] = [];
	const visit = (parent: PolyPath64) => {
		for (let i = 0; i < parent.count; i++) {
			const outer = parent.child(i);
			const ring = outer.poly && ringOf(outer.poly, unitM);
			if (fillHoles) {
				// Clipper can list a sliver of a hole beside the ring round it, not within it.
				if (ring && signedArea(ring) > 0) rings.push(ring);
				continue;
			}
			if (ring) rings.push(ring);
			for (let j = 0; j < outer.count; j++) {
				const hole = outer.child(j);
				if (hole.poly) rings.push(ringOf(hole.poly, unitM));
				// Ground can stand in a hole again: a band that spirals inward within its own ring.
				visit(hole);
			}
		}
	};
	visit(tree);
	return rings;
}

function unitOf(options: BandOptions): number {
	return options.diameterM / UNITS_PER_DIAMETER;
}

/**
 * The band a brush draws along the samples, as rings that never cross: each ring that bounds
 * it, then the holes it leaves within that ring. Nothing it encloses is filled: a route's band.
 */
export function strokeBand(samples: readonly StrokeSample[], options: BandOptions): Ring[] {
	return resolved(strokeOutline(samples, options), unitOf(options), false);
}

function centerline(samples: readonly StrokeSample[]): Ring {
	const ring = new Float64Array(samples.length * 2);
	samples.forEach((sample, i) => {
		ring[i * 2] = sample.x;
		ring[i * 2 + 1] = sample.y;
	});
	return ring;
}

/** Whether a stroke ends near enough its start to be an outline drawn round something. */
function closesOnStart(samples: readonly StrokeSample[], options: BrushOptions): boolean {
	const first = samples[0];
	const last = samples.at(-1);
	if (!first || !last || samples.length < 3) return false;
	return (
		distance(last.x - first.x, last.y - first.y) <= options.closeDistanceM &&
		Math.abs(signedArea(centerline(samples))) >
			MIN_ENCLOSED_BRUSH_AREAS * options.diameterM * options.diameterM
	);
}

/**
 * What a brush stroke paints: its band, and all the band encloses, as rings that never cross,
 * each counter-clockwise. A stroke that ends near its start is drawn on to it, closing the
 * outline. A stroke that loops across itself encloses what the loop goes round as well, so
 * an outline drawn past its start fills as one stopped short of it does.
 */
export function strokeShape(samples: readonly StrokeSample[], options: BrushOptions): Ring[] {
	const spaced = spacedSamples(samples, options.diameterM);
	const first = spaced[0];
	const drawn =
		first && closesOnStart(spaced, options)
			? spacedSamples([...spaced, first], options.diameterM)
			: spaced;
	return resolved(outlineOfSpaced(drawn, options), unitOf(options), true);
}

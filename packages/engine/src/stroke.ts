import type { Ring } from '@map/scene';
import { getStroke } from 'perfect-freehand';
import { distance, signedArea } from './geometry';

export interface StrokeSample {
	x: number;
	y: number;
	pressure: number;
}

export interface BrushOptions {
	diameterM: number;
	/** True when the device reports real pressure (pen); mouse strokes keep a constant width. */
	pressureSensitive: boolean;
	/** A stroke that ends within this distance of its start is a drawn outline: its inside is filled. */
	closeDistanceM: number;
}

const PEN_THINNING = 0.35;
const SMOOTHING = 0.55;
const STREAMLINE = 0.45;
/** An outline must enclose more than a few brush-widths of area to count as closed. */
const MIN_ENCLOSED_BRUSH_AREAS = 4;
/**
 * Samples closer than this fraction of the brush width to the previous kept sample are
 * dropped. A pointer held still emits many duplicates; zero-length segments give the stroke
 * outline undefined normals, which show up as spikes.
 */
const MIN_SPACING_OF_DIAMETER = 0.04;

export function spacedSamples(samples: readonly StrokeSample[], diameterM: number): StrokeSample[] {
	const minSpacing = diameterM * MIN_SPACING_OF_DIAMETER;
	const kept: StrokeSample[] = [];
	for (const sample of samples) {
		const last = kept.at(-1);
		if (!last || distance(sample.x - last.x, sample.y - last.y) >= minSpacing) kept.push(sample);
	}
	return kept;
}

/** Outline polygon (meters) of a brush stroke. */
function strokeOutline(samples: readonly StrokeSample[], options: BrushOptions): Ring {
	const outline = getStroke(
		spacedSamples(samples, options.diameterM).map((sample) => [
			sample.x,
			sample.y,
			sample.pressure,
		]),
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
	return ring;
}

function centerline(samples: readonly StrokeSample[]): Ring {
	const ring = new Float64Array(samples.length * 2);
	samples.forEach((sample, i) => {
		ring[i * 2] = sample.x;
		ring[i * 2 + 1] = sample.y;
	});
	return ring;
}

export function isClosedOutline(samples: readonly StrokeSample[], options: BrushOptions): boolean {
	const first = samples[0];
	const last = samples.at(-1);
	if (!first || !last || samples.length < 3) return false;
	const gap = distance(last.x - first.x, last.y - first.y);
	const enclosed = Math.abs(signedArea(centerline(samples)));
	return (
		gap <= options.closeDistanceM &&
		enclosed > MIN_ENCLOSED_BRUSH_AREAS * options.diameterM * options.diameterM
	);
}

/** The ring wound counter-clockwise (positive area), reversed if it was not. */
function woundPositive(ring: Ring): Ring {
	if (signedArea(ring) >= 0) return ring;
	const reversed = new Float64Array(ring.length);
	for (let i = 0; i < ring.length; i += 2) {
		reversed[i] = ring[ring.length - 2 - i] ?? 0;
		reversed[i + 1] = ring[ring.length - 1 - i] ?? 0;
	}
	return reversed;
}

/**
 * The rings a brush stroke paints: its outline, plus its interior when drawn as a closed
 * outline. Rings are painted together by winding, so both wind the same way: otherwise a loop
 * drawn in one direction would cancel itself along the brush's band and leave a gap there.
 */
export function strokeShape(samples: readonly StrokeSample[], options: BrushOptions): Ring[] {
	const spaced = spacedSamples(samples, options.diameterM);
	const outline = woundPositive(strokeOutline(spaced, options));
	return isClosedOutline(spaced, options)
		? [outline, woundPositive(centerline(spaced))]
		: [outline];
}

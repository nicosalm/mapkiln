import type { WorldSetting } from '@map/packs';
import { METERS_PER_MM } from './config';
import { latitudeText } from './details';
import { type DistanceUnits, formatDistance, formatHeight } from './scale';
import { timesOf } from './times';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const FULL_TURN_DEG = 360;

/** The nearest of the eight points of the compass to a bearing. */
function compassPoint(bearingDeg: number): string {
	const at = Math.round((bearingDeg / FULL_TURN_DEG) * COMPASS.length) % COMPASS.length;
	return COMPASS[at] ?? COMPASS[0];
}

type Counts = NonNullable<WorldSetting['counts']>;

const WRITTEN: Record<Counts, (value: number, units: DistanceUnits) => string> = {
	heightM: formatHeight,
	paperMm: (mm, units) => formatDistance(mm * METERS_PER_MM, units),
	bearingDeg: (degrees) => `${degrees}° ${compassPoint(degrees)}`,
	latitudeDeg: latitudeText,
};

/**
 * A slider's value as its readout shows it: 5,000 m, 64 km, 270° W or 45° S. One that counts nothing
 * reads as times what the packs give: 1.0×, 1.5×.
 */
export function settingReadout(
	{ counts }: WorldSetting,
	value: number,
	packs: number,
	units: DistanceUnits,
): string {
	return counts ? WRITTEN[counts](value, units) : timesOf(value / packs);
}

/** Where a setting's slider starts and ends: the whole steps within its range. */
export function sliderEnds({ min, max, step }: WorldSetting): { min: number; max: number } {
	return { min: stepsOf(Math.ceil, min, step), max: stepsOf(Math.floor, max, step) };
}

/** Rounding noise in floating point is far smaller than this share of a step. */
const NOISE = 1e-6;

function stepsOf(round: (steps: number) => number, value: number, step: number): number {
	const steps = value / step;
	const whole = Math.abs(steps - Math.round(steps)) < NOISE ? Math.round(steps) : round(steps);
	return clean(whole * step);
}

const SIGNIFICANT_DIGITS = 12;
/** A number free of floating point's rounding noise. */
export const clean = (value: number): number => Number(value.toPrecision(SIGNIFICANT_DIGITS));

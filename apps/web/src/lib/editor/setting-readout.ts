import type { WorldSetting } from '@map/packs';
import { latitudeText } from './details';

/** A strength without a unit shows this many places, so the panel's readouts line up alike. */
const STRENGTH_PLACES = 2;

/** As many places as the step has, so every value the slider can take reads apart. */
function placesOf(step: number): number {
	return Math.max(0, -Math.floor(Math.log10(step)));
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const FULL_TURN_DEG = 360;

/** The nearest of the eight points of the compass to a bearing. */
function compassPoint(bearingDeg: number): string {
	const at = Math.round((bearingDeg / FULL_TURN_DEG) * COMPASS.length) % COMPASS.length;
	return COMPASS[at] ?? COMPASS[0];
}

/** A slider's value as its readout shows it: 5,000 m, 6.4 mm, 270° W, 45° S, 0.70, 20. */
export function settingReadout({ step, suffix, names }: WorldSetting, value: number): string {
	if (names === 'latitude') return latitudeText(value);
	if (names === 'bearing') return `${value}${suffix ?? ''} ${compassPoint(value)}`;
	const stepPlaces = placesOf(step);
	const places = suffix || stepPlaces === 0 ? stepPlaces : Math.max(STRENGTH_PLACES, stepPlaces);
	const number = value.toLocaleString('en-US', {
		minimumFractionDigits: places,
		maximumFractionDigits: places,
	});
	return `${number}${suffix ?? ''}`;
}

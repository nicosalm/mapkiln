import type { WorldSetting } from '@map/packs';

/** A strength without a unit shows this many places, so the panel's readouts line up alike. */
const STRENGTH_PLACES = 2;

/** As many places as the step has, so every value the slider can take reads apart. */
function placesOf(step: number): number {
	return Math.max(0, -Math.floor(Math.log10(step)));
}

/** A slider's value as its readout shows it: 5,000 m, 6.4 mm, -45°, 0.70, 20. */
export function settingReadout({ step, suffix }: WorldSetting, value: number): string {
	const stepPlaces = placesOf(step);
	const places = suffix || stepPlaces === 0 ? stepPlaces : Math.max(STRENGTH_PLACES, stepPlaces);
	const number = value.toLocaleString('en-US', {
		minimumFractionDigits: places,
		maximumFractionDigits: places,
	});
	return `${number}${suffix ?? ''}`;
}

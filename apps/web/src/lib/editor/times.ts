/** A share is shown to one place past the point, a whole one too, so its width holds. */
const PLACES = 1;

/** A share or a magnification as it is shown: so many times, to a tenth, as 1.0×, 1.2× or 16.0×. */
export function timesOf(scale: number): string {
	return `${scale.toFixed(PLACES)}×`;
}

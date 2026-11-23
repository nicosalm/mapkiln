const NICE_STEPS = [1, 2, 5] as const;
const DECADE = 10;
const METERS_PER_KM = 1000;

export interface ScaleStep {
	meters: number;
	widthPx: number;
	label: string;
}

const formatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

function label(meters: number): string {
	return meters >= METERS_PER_KM
		? `${formatter.format(meters / METERS_PER_KM)} km`
		: `${formatter.format(meters)} m`;
}

/** The largest round distance (1, 2 or 5 × 10ⁿ meters) that fits within `maxWidthPx`. */
export function niceScale(pixelsPerMeter: number, maxWidthPx: number): ScaleStep {
	const maxMeters = maxWidthPx / pixelsPerMeter;
	let decade = 1;
	while (decade * DECADE <= maxMeters) decade *= DECADE;
	while (decade > maxMeters) decade /= DECADE;
	let meters = decade;
	for (const step of NICE_STEPS) {
		if (step * decade <= maxMeters) meters = step * decade;
	}
	return { meters, widthPx: meters * pixelsPerMeter, label: label(meters) };
}

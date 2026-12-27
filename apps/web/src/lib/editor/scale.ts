// Round distances shared by the grid, the scale bar, the measure tool and every distance the
// editor writes, so all agree, in the world's units (PLAN D134). Distances are meters throughout;
// the units choose only how they are written and which lengths count as round. Levels are 1 and
// 5 × 10ⁿ of the unit's base (…, 10 km, 50 km, 100 km, …; …, 1 mi, 5 mi, 10 mi, …). Each level
// divides the next, so finer grid lines always fall between coarser ones and nothing jumps on zoom.

export type DistanceUnits = 'km' | 'mi';

/** What each is called where it is chosen, and in the history of that choice. */
export const UNIT_LABELS: Record<DistanceUnits, string> = { km: 'Kilometers', mi: 'Miles' };

const DECADE = 10;
const METERS_PER_KM = 1000;
const METERS_PER_MILE = 1609.344;
const FEET_PER_MILE = 5280;
/** What each unit's levels count in: meters, or miles. */
const BASE_M: Record<DistanceUnits, number> = { km: 1, mi: METERS_PER_MILE };
/** Below this, a distance gets one decimal so short measurements stay meaningful. */
const ONE_DECIMAL_BELOW = 10;
/** Under this many miles, a distance is written in feet. */
const FEET_BELOW_MI = 0.1;

interface Level {
	mantissa: 1 | 5;
	exponent: number;
}

function metersOf({ mantissa, exponent }: Level, units: DistanceUnits): number {
	return mantissa * DECADE ** exponent * BASE_M[units];
}

function coarser({ mantissa, exponent }: Level): Level {
	return mantissa === 1 ? { mantissa: 5, exponent } : { mantissa: 1, exponent: exponent + 1 };
}

function finer({ mantissa, exponent }: Level): Level {
	return mantissa === 5 ? { mantissa: 1, exponent } : { mantissa: 5, exponent: exponent - 1 };
}

/** The finest level at least `minMeters` long. */
function levelAtLeast(minMeters: number, units: DistanceUnits): Level {
	let level: Level = { mantissa: 1, exponent: 0 };
	while (metersOf(level, units) < minMeters) level = coarser(level);
	while (metersOf(finer(level), units) >= minMeters) level = finer(level);
	return level;
}

export interface GridLevel {
	meters: number;
	/** 0 (invisible) to 1 (full strength), by how far apart the lines are on screen. */
	strength: number;
}

/**
 * The grid levels visible at this zoom, finest first. A level fades in from `fadeStartPx`
 * apart and reaches full strength at `fullPx`; the last level returned is the finest at full
 * strength (every coarser line is drawn by it too).
 */
export function gridLevels(
	pixelsPerMeter: number,
	fadeStartPx: number,
	fullPx: number,
	units: DistanceUnits,
): GridLevel[] {
	const levels: GridLevel[] = [];
	let level = levelAtLeast(fadeStartPx / pixelsPerMeter, units);
	for (;;) {
		const meters = metersOf(level, units);
		const px = meters * pixelsPerMeter;
		const strength = Math.min(1, Math.max(0, (px - fadeStartPx) / (fullPx - fadeStartPx)));
		levels.push({ meters, strength });
		if (strength >= 1) return levels;
		level = coarser(level);
	}
}

export interface ScaleBar {
	meters: number;
	widthPx: number;
	/** Alternating segments, each one finer grid level long. */
	segments: number;
	label: string;
}

/** The bar spans the finest full-strength grid level, so a solid grid square is one bar. */
export function scaleBar(pixelsPerMeter: number, fullPx: number, units: DistanceUnits): ScaleBar {
	const level = levelAtLeast(fullPx / pixelsPerMeter, units);
	const meters = metersOf(level, units);
	return {
		meters,
		widthPx: meters * pixelsPerMeter,
		segments: Math.round(meters / metersOf(finer(level), units)),
		label: formatDistance(meters, units),
	};
}

const whole = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

const writtenIn = (value: number, unit: string) =>
	`${(value < ONE_DECIMAL_BELOW ? oneDecimal : whole).format(value)} ${unit}`;

/** "250 m", "7.4 km", "1,250 km"; "800 ft", "4.6 mi", "780 mi": the one way distances are written in the editor. */
export function formatDistance(meters: number, units: DistanceUnits): string {
	if (units === 'mi') {
		const miles = meters / METERS_PER_MILE;
		return miles < FEET_BELOW_MI
			? `${whole.format(miles * FEET_PER_MILE)} ft`
			: writtenIn(miles, 'mi');
	}
	if (meters < METERS_PER_KM) return `${whole.format(meters)} m`;
	return writtenIn(meters / METERS_PER_KM, 'km');
}

/** Feet are written to the nearest ten: a height in the settings is a round number of meters. */
const FEET_TO = 10;

/** "5,000 m", or "16,400 ft" where the world is written in miles: a height. */
export function formatHeight(meters: number, units: DistanceUnits): string {
	if (units !== 'mi') return `${whole.format(meters)} m`;
	const feet = (meters / METERS_PER_MILE) * FEET_PER_MILE;
	return `${whole.format(Math.round(feet / FEET_TO) * FEET_TO)} ft`;
}

const MILLION = 1_000_000;
const threeFigures = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3 });

/** "850 km²", "12,400 km²", "5.16 million km²"; "1.99 million sq mi": an area to three figures. */
export function formatArea(squareMeters: number, units: DistanceUnits): string {
	const [side, unit] = units === 'mi' ? [METERS_PER_MILE, 'sq mi'] : [METERS_PER_KM, 'km²'];
	const area = squareMeters / (side * side);
	return area < MILLION
		? `${threeFigures.format(area)} ${unit}`
		: `${threeFigures.format(area / MILLION)} million ${unit}`;
}

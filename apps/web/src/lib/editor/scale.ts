// Round distances shared by the grid, the scale bar and the measure tool, so all three agree.
// Levels are 1 and 5 × 10ⁿ meters (…, 10 km, 50 km, 100 km, 500 km, …). Each level divides
// the next, so finer grid lines always fall between coarser ones and nothing jumps on zoom.

const DECADE = 10;
const METERS_PER_KM = 1000;
/** Below this, a distance gets one decimal so short measurements stay meaningful. */
const ONE_DECIMAL_BELOW = 10;

interface Level {
	mantissa: 1 | 5;
	exponent: number;
}

function metersOf({ mantissa, exponent }: Level): number {
	return mantissa * DECADE ** exponent;
}

function coarser({ mantissa, exponent }: Level): Level {
	return mantissa === 1 ? { mantissa: 5, exponent } : { mantissa: 1, exponent: exponent + 1 };
}

function finer({ mantissa, exponent }: Level): Level {
	return mantissa === 5 ? { mantissa: 1, exponent } : { mantissa: 5, exponent: exponent - 1 };
}

/** The finest level at least `minMeters` long. */
function levelAtLeast(minMeters: number): Level {
	let level: Level = { mantissa: 1, exponent: 0 };
	while (metersOf(level) < minMeters) level = coarser(level);
	while (metersOf(finer(level)) >= minMeters) level = finer(level);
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
): GridLevel[] {
	const levels: GridLevel[] = [];
	let level = levelAtLeast(fadeStartPx / pixelsPerMeter);
	for (;;) {
		const meters = metersOf(level);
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
export function scaleBar(pixelsPerMeter: number, fullPx: number): ScaleBar {
	const level = levelAtLeast(fullPx / pixelsPerMeter);
	const meters = metersOf(level);
	return {
		meters,
		widthPx: meters * pixelsPerMeter,
		segments: Math.round(meters / metersOf(finer(level))),
		label: formatDistance(meters),
	};
}

const whole = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

/** "250 m", "7.4 km", "1,250 km": the one way distances are written in the editor. */
export function formatDistance(meters: number): string {
	if (meters < METERS_PER_KM) return `${whole.format(meters)} m`;
	const km = meters / METERS_PER_KM;
	return `${(km < ONE_DECIMAL_BELOW ? oneDecimal : whole).format(km)} km`;
}

// How the flame in the brand's mark answers the pointer: it catches the air the pointer moves,
// bending the way the pointer goes, and swings back upright once the pointer is still. A press
// pushes it down. It never moves on its own, and its tip stays clear of the kiln's arch.

/** How far the tip may move sideways, in flame heights. */
export const LEAN_MAX = 0.14;
/** Lean per pixel a millisecond of the pointer's speed across the mark. */
const WIND_PER_PX_MS = 0.1;
const WIND_RISE_MS = 40;
const WIND_FALL_MS = 150;
/** The swing back: a spring a little under critical damping, so the flame sways once. */
const LEAN_STIFFNESS_PER_S2 = 150;
const LEAN_DAMPING_PER_S = 11;
/** How much shorter a bent flame stands: more to the right, where the arch comes lower. */
const DIP_PER_LEAN = 0.5;
const RIGHT_DIP_PER_LEAN = 0.6;
/** How much of its height the flame gives up while pressed. */
export const PRESSED = 0.12;
const PRESS_STIFFNESS_PER_S2 = 420;
const PRESS_DAMPING_PER_S = 32;
/** The most a press's rebound may stretch the flame: its tip stands close under the arch. */
export const STRETCH_MAX = 0.01;
const WIDEN_PER_PRESS = 0.5;
/** What a focus by the keyboard gives the tip: a small puff, in flame heights a second. */
export const FOCUS_PUSH_PER_S = -0.9;
/** A step longer than this, after a stall, is taken as this, so the spring never overshoots wildly. */
export const FRAME_MAX_S = 1 / 30;
const MS_PER_S = 1000;
const REST = 1e-4;
const SHAPE_DECIMALS = 2;

interface Segment {
	command: string;
	numbers: number[];
}

/** A flame's outline, read once, with its base line, height and the middle of its base. */
export interface FlameGeometry {
	segments: Segment[];
	baseY: number;
	height: number;
	centerX: number;
}

/** Reads a flame drawn in absolute moves, lines and cubic curves, standing on its lowest line. */
export function parseFlame(d: string): FlameGeometry {
	const segments: Segment[] = [];
	for (const [, command, rest] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
		const text = rest.trim();
		segments.push({ command, numbers: text ? text.split(/[\s,]+/).map(Number) : [] });
	}
	const points = segments.flatMap(({ numbers }) =>
		numbers.flatMap((value, i) => (i % 2 === 0 ? [[value, numbers[i + 1]] as const] : [])),
	);
	const baseY = Math.max(...points.map(([, y]) => y));
	const height = baseY - Math.min(...points.map(([, y]) => y));
	const base = points.filter(([, y]) => y === baseY).map(([x]) => x);
	return { segments, baseY, height, centerX: (Math.min(...base) + Math.max(...base)) / 2 };
}

/**
 * The flame bent by `lean`, its tip's shift in flame heights, and pushed down by `press`, a
 * share of its height. The base stays where it stands; the higher a point, the further it bends.
 */
export function flameShape(flame: FlameGeometry, lean: number, press: number): string {
	const dip = DIP_PER_LEAN * Math.abs(lean) + RIGHT_DIP_PER_LEAN * Math.max(lean, 0);
	const scaleY = (1 - dip) * (1 - press);
	const scaleX = 1 + Math.max(press, 0) * WIDEN_PER_PRESS;
	const { baseY, height, centerX } = flame;
	return flame.segments
		.map(({ command, numbers }) => {
			const moved: string[] = [];
			for (let i = 0; i < numbers.length; i += 2) {
				const rise = (baseY - numbers[i + 1]) / height;
				const x = centerX + (numbers[i] - centerX) * scaleX + lean * height * rise * rise;
				const y = baseY - (baseY - numbers[i + 1]) * scaleY;
				moved.push(x.toFixed(SHAPE_DECIMALS), y.toFixed(SHAPE_DECIMALS));
			}
			return command + moved.join(' ');
		})
		.join('');
}

/** Where the flame is in its motion, and what moves it. */
export interface FlameMotion {
	lean: number;
	leanPerS: number;
	/** The air the pointer has moved, as the lean it would hold the flame at. */
	wind: number;
	press: number;
	pressPerS: number;
	pressTarget: number;
}

export function restingFlame(): FlameMotion {
	return { lean: 0, leanPerS: 0, wind: 0, press: 0, pressPerS: 0, pressTarget: 0 };
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The pointer moved across the mark at `pxPerMs`, `ms` after it last did. */
export function blow(motion: FlameMotion, pxPerMs: number, ms: number): void {
	motion.wind += (pxPerMs * WIND_PER_PX_MS - motion.wind) * (1 - Math.exp(-ms / WIND_RISE_MS));
}

/** Moves the flame on by `seconds`. */
export function stepFlame(motion: FlameMotion, seconds: number): void {
	const s = Math.min(seconds, FRAME_MAX_S);
	motion.wind *= Math.exp((-s * MS_PER_S) / WIND_FALL_MS);
	const target = clamp(motion.wind, -LEAN_MAX, LEAN_MAX);
	motion.leanPerS +=
		(LEAN_STIFFNESS_PER_S2 * (target - motion.lean) - LEAN_DAMPING_PER_S * motion.leanPerS) * s;
	motion.lean = clamp(motion.lean + motion.leanPerS * s, -LEAN_MAX, LEAN_MAX);
	motion.pressPerS +=
		(PRESS_STIFFNESS_PER_S2 * (motion.pressTarget - motion.press) -
			PRESS_DAMPING_PER_S * motion.pressPerS) *
		s;
	motion.press = clamp(motion.press + motion.pressPerS * s, -STRETCH_MAX, PRESSED);
}

/** The flame has come to where it is held: upright and still, or held down by a press. */
export function isSettled(motion: FlameMotion): boolean {
	return (
		Math.abs(motion.lean) < REST &&
		Math.abs(motion.leanPerS) < REST &&
		Math.abs(motion.wind) < REST &&
		Math.abs(motion.press - motion.pressTarget) < REST &&
		Math.abs(motion.pressPerS) < REST
	);
}

/** The flame stands as drawn: settled, and not held down. */
export function isUpright(motion: FlameMotion): boolean {
	return isSettled(motion) && Math.abs(motion.press) < REST;
}

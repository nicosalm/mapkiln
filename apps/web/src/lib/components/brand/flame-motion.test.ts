import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	blow,
	FRAME_MAX_S,
	flameShape,
	isSettled,
	isUpright,
	LEAN_MAX,
	PRESSED,
	parseFlame,
	restingFlame,
	STRETCH_MAX,
	stepFlame,
} from './flame-motion';

/** The flame of the kiln alone (`kiln-fire.svelte`), and the opening it burns in. */
const FLAME =
	'M71.09 102.65C74.54 99.22 76.37 94.25 76.37 88.41C76.37 79.93 73.96 73.47 71.47 66.77C68.29 58.23 64.96 49.3 66.32 35.32C57.47 44.98 51.03 57.85 51.84 72.33C49.42 69.11 47.01 65.89 45.4 61.06C40.58 71.52 38.57 79.57 38.57 88.41C38.57 94.25 40.4 99.22 43.84 102.65L71.09 102.65Z';
/** The flame drawn with the brick joints, 12% smaller (`kiln.svelte`). */
const FLAME_WITH_JOINTS =
	'M69.63 102.65C72.71 99.58 74.35 95.15 74.35 89.94C74.35 82.36 72.2 76.59 69.97 70.61C67.13 62.99 64.16 55.02 65.37 42.54C57.47 51.16 51.72 62.65 52.44 75.58C50.29 72.7 48.13 69.83 46.7 65.52C42.39 74.86 40.59 82.04 40.59 89.94C40.59 95.15 42.23 99.58 45.3 102.65L69.63 102.65Z';
const OPENING = { left: 31.06, right: 83.87, archX: 57.47, archY: 57.47, archRadius: 26.405 };
/** The least room, in the mark's units, kept between the flame and the brick at any moment. */
const CLEARANCE = 1.5;
const FRAME_S = 1 / 60;
/** Long enough for any motion of the flame to die away. */
const SETTLE_S = 3;
const SETTLE_FRAMES = Math.round(SETTLE_S / FRAME_S);
/** A pointer's pass across the mark, in pixels a millisecond, and the time between its moves. */
const PASS_PX_MS = 1;
const MOVE_MS = 16;
const PASS_MOVES = 6;

const flame = parseFlame(FLAME);

/** The corners and handles of a drawn flame: its curves lie within them. */
function pointsOf(d: string): [number, number][] {
	const numbers = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
	return numbers.flatMap((value, i) =>
		i % 2 === 0 ? [[value, numbers[i + 1] ?? 0] as [number, number]] : [],
	);
}

/** How far a point lies inside the kiln's opening, short of the brick. */
function roomAt([x, y]: [number, number]): number {
	const { left, right, archX, archY, archRadius } = OPENING;
	const sides = Math.min(x - left, right - x);
	return y < archY ? Math.min(sides, archRadius - Math.hypot(x - archX, y - archY)) : sides;
}

function settle(motion = restingFlame()) {
	for (let frame = 0; frame < SETTLE_FRAMES; frame++) stepFlame(motion, FRAME_S);
	return motion;
}

function pass(pxPerMs: number) {
	const motion = restingFlame();
	for (let move = 0; move < PASS_MOVES; move++) {
		blow(motion, pxPerMs, MOVE_MS);
		stepFlame(motion, MOVE_MS / 1000);
	}
	return motion;
}

describe('the flame', () => {
	it('stands on its base line, as tall as it is drawn, about the middle of its base', () => {
		expect(flame.baseY).toBe(102.65);
		expect(flame.height).toBeCloseTo(102.65 - 35.32);
		expect(flame.centerX).toBeCloseTo((43.84 + 71.09) / 2);
	});

	it('is drawn as it stands when nothing moves it', () => {
		expect(pointsOf(flameShape(flame, 0, 0))).toEqual(pointsOf(FLAME));
	});

	it.each([
		['without', FLAME],
		['with', FLAME_WITH_JOINTS],
	])(
		'keeps clear of the brick however far it bends and however it is pressed, %s joints',
		(_, d) => {
			const drawn = parseFlame(d);
			fc.assert(
				fc.property(
					fc.double({ min: -LEAN_MAX, max: LEAN_MAX, noNaN: true }),
					fc.double({ min: -STRETCH_MAX, max: PRESSED, noNaN: true }),
					(lean, press) => {
						for (const point of pointsOf(flameShape(drawn, lean, press))) {
							expect(roomAt(point)).toBeGreaterThanOrEqual(CLEARANCE);
						}
					},
				),
			);
		},
	);

	it('stays standing on its base, which neither bends nor lifts', () => {
		fc.assert(
			fc.property(
				fc.double({ min: -LEAN_MAX, max: LEAN_MAX, noNaN: true }),
				fc.double({ min: -STRETCH_MAX, max: PRESSED, noNaN: true }),
				(lean, press) => {
					const bent = pointsOf(flameShape(flame, lean, press));
					pointsOf(FLAME).forEach(([, y], k) => {
						if (y === flame.baseY) expect(bent[k]?.[1]).toBe(flame.baseY);
					});
				},
			),
		);
	});
});

describe('the flame’s motion', () => {
	it('bends the way the pointer passes, further for a quicker pass', () => {
		const right = pass(PASS_PX_MS);
		const left = pass(-PASS_PX_MS);
		const quick = pass(PASS_PX_MS * 2);
		expect(right.lean).toBeGreaterThan(0);
		expect(left.lean).toBeLessThan(0);
		expect(quick.lean).toBeGreaterThan(right.lean);
	});

	it('never bends further than its limit, and stands upright again once the pointer is still', () => {
		fc.assert(
			fc.property(
				fc.array(
					fc.tuple(fc.double({ min: -20, max: 20, noNaN: true }), fc.integer({ min: 1, max: 200 })),
					{
						minLength: 1,
						maxLength: 30,
					},
				),
				(moves) => {
					const motion = restingFlame();
					for (const [pxPerMs, ms] of moves) {
						blow(motion, pxPerMs, ms);
						stepFlame(motion, ms / 1000);
						expect(Math.abs(motion.lean)).toBeLessThanOrEqual(LEAN_MAX);
					}
					expect(isUpright(settle(motion))).toBe(true);
				},
			),
		);
	});

	it('sways once on its way back upright', () => {
		const motion = pass(PASS_PX_MS);
		let crossed = false;
		for (let frame = 0; frame < SETTLE_FRAMES; frame++) {
			stepFlame(motion, FRAME_S);
			crossed ||= motion.lean < 0;
		}
		expect(crossed).toBe(true);
	});

	it('is held down while pressed, and stands up again on release without stretching past its limit', () => {
		const motion = restingFlame();
		motion.pressTarget = PRESSED;
		settle(motion);
		expect(isSettled(motion)).toBe(true);
		expect(isUpright(motion)).toBe(false);
		expect(motion.press).toBeCloseTo(PRESSED);
		motion.pressTarget = 0;
		for (let frame = 0; frame < SETTLE_FRAMES; frame++) {
			stepFlame(motion, FRAME_S);
			expect(motion.press).toBeGreaterThanOrEqual(-STRETCH_MAX);
		}
		expect(isUpright(motion)).toBe(true);
	});

	it('takes a long stall as one ordinary frame', () => {
		const stalled = pass(PASS_PX_MS);
		const framed = pass(PASS_PX_MS);
		stepFlame(stalled, SETTLE_S);
		stepFlame(framed, FRAME_MAX_S);
		expect(stalled).toEqual(framed);
	});
});

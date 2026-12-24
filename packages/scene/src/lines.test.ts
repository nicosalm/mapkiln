import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	type HiddenEnds,
	inkPastRimM,
	type LineLook,
	type LineRun,
	partsOf,
	runOnPage,
	strokesOf,
	tiesOf,
	wholeOf,
} from './index';

const LIFT = 10;
const solid: LineLook = { widthM: 100, color: 'symbol' };
const DASH_M = 300;
const GAP_M = 200;
const dashed: LineLook = { ...solid, dashM: [DASH_M, GAP_M] };

function run(points: number[], heights?: number[], fromM = 0): LineRun {
	return {
		points: Float64Array.from(points),
		heightsM: Float32Array.from(heights ?? points.filter((_, k) => k % 2 === 0).map(() => 0)),
		fromM,
	};
}

/** The points of each stroke of a stretch. */
const drawnAs = (stretch: LineRun, look: LineLook) =>
	strokesOf(stretch, look, LIFT).map(({ points }) => points);

function lengthOf(line: Float64Array): number {
	let length = 0;
	for (let k = 0; k + 3 < line.length; k += 2) {
		length += Math.hypot(
			(line[k + 2] ?? 0) - (line[k] ?? 0),
			(line[k + 3] ?? 0) - (line[k + 1] ?? 0),
		);
	}
	return length;
}

describe('a stretch of a line on the page', () => {
	it('is drawn where its ground is: each point up the page by its height', () => {
		const drawn = runOnPage(run([0, 0, 1_000, 500, 2_000, 0], [0, 40, 100]), LIFT);
		expect([...drawn]).toEqual([0, 0, 1_000, 500 - 40 * LIFT, 2_000, -100 * LIFT]);
	});

	it('is one stroke for a solid line: the stretch itself', () => {
		const stretch = run([0, 0, 1_000, 0, 1_000, 1_000]);
		expect(strokesOf(stretch, solid, LIFT)).toEqual([{ points: runOnPage(stretch, LIFT) }]);
	});
});

describe('the dashes of a stretch', () => {
	it('are as long as the look says, with its gap between, from the stretch’s start', () => {
		const strokes = drawnAs(run([0, 0, 1_300, 0]), dashed);
		expect(strokes.map((stroke) => [stroke[0], stroke.at(-2)])).toEqual([
			[0, DASH_M],
			[DASH_M + GAP_M, DASH_M * 2 + GAP_M],
			[(DASH_M + GAP_M) * 2, 1_300],
		]);
	});

	it('run on round a corner: a dash that meets one bends there, and is still one dash', () => {
		const strokes = drawnAs(run([0, 0, 200, 0, 200, 1_000]), dashed);
		expect([...(strokes[0] ?? [])]).toEqual([0, 0, 200, 0, 200, 100]);
		expect(lengthOf(strokes[0] ?? new Float64Array())).toBeCloseTo(DASH_M, 9);
	});

	it('keep the step of the line before the stretch: one that begins in a gap begins with the rest of the gap', () => {
		const inGap = DASH_M + GAP_M / 2;
		const strokes = drawnAs(run([0, 0, 1_000, 0], undefined, inGap), dashed);
		expect(strokes[0]?.[0]).toBeCloseTo(GAP_M / 2, 9);
		// One that begins in a dash begins with the rest of the dash.
		const inDash = (DASH_M + GAP_M) * 3 + DASH_M / 3;
		const rest = drawnAs(run([0, 0, 1_000, 0], undefined, inDash), dashed);
		expect(rest[0]?.[0]).toBe(0);
		expect(lengthOf(rest[0] ?? new Float64Array())).toBeCloseTo((DASH_M * 2) / 3, 6);
	});

	it('are measured on the page: a dash over rising ground is as long as one on the level', () => {
		// Ground that rises to the north-east is drawn up the page: its dashes are measured there.
		const rising = run([0, 0, 3_000, 0], [0, 150]);
		const [first] = drawnAs(rising, dashed);
		expect(lengthOf(first ?? new Float64Array())).toBeCloseTo(DASH_M, 6);
	});

	it('draws a look with no dash to it whole, however the dash is given', () => {
		const stretch = run([0, 0, 1_000, 0]);
		expect(strokesOf(stretch, { ...solid, dashM: [0, GAP_M] }, LIFT)).toHaveLength(1);
	});

	it('ink the share of any line that the look’s dash is of its step, to within one dash', () => {
		const coordinate = fc.integer({ min: -5_000, max: 5_000 });
		const points = fc.array(fc.tuple(coordinate, coordinate), { minLength: 2, maxLength: 12 });
		fc.assert(
			fc.property(points, fc.integer({ min: 0, max: 3_000 }), (line, fromM) => {
				const stretch = run(line.flat(), undefined, fromM);
				const strokes = drawnAs(stretch, dashed);
				const whole = lengthOf(runOnPage(stretch, LIFT));
				const inked = strokes.reduce((sum, stroke) => sum + lengthOf(stroke), 0);
				expect(Math.abs(inked - (whole * DASH_M) / (DASH_M + GAP_M))).toBeLessThanOrEqual(
					DASH_M + 1e-6,
				);
				for (const stroke of strokes) expect(lengthOf(stroke)).toBeLessThanOrEqual(DASH_M + 1e-6);
			}),
		);
	});
});

describe('a stretch that continues behind nearer ground', () => {
	const WIDTH_M = 100;
	const LENGTH_M = 1_000;
	const hidden = (ends: HiddenEnds): LineRun => ({
		...run([0, 0, LENGTH_M, 0]),
		hidden: ends,
	});
	const cornersOf = (polygon: Float64Array | undefined) =>
		Array.from({ length: (polygon?.length ?? 0) / 2 }, (_, k) => [
			polygon?.[k * 2] ?? 0,
			polygon?.[k * 2 + 1] ?? 0,
		]);

	it('has two round ends when neither is hidden', () => {
		const parts = partsOf(wholeOf(run([0, 0, LENGTH_M, 0]), LIFT), WIDTH_M);
		expect(parts).toMatchObject({ cap: 'round', wedges: [] });
		expect(parts.rounds).toHaveLength(0);
	});

	it('is cut at its hidden end and round at the other', () => {
		const { line, cap, rounds } = partsOf(wholeOf(hidden({ end: 0 }), LIFT), WIDTH_M);
		expect(cap).toBe('butt');
		expect([...line]).toEqual([0, 0, LENGTH_M, 0]);
		expect([...rounds]).toEqual([0, 0]);
	});

	it('is cut at the slant it is given', () => {
		// The line runs east, so its right side is the south one.
		const SLANT = 0.5;
		const { line, wedges } = partsOf(wholeOf(hidden({ end: SLANT }), LIFT), WIDTH_M);
		const [north, south] = [
			[LENGTH_M - (SLANT * WIDTH_M) / 2, -WIDTH_M / 2],
			[LENGTH_M + (SLANT * WIDTH_M) / 2, WIDTH_M / 2],
		];
		expect(wedges).toHaveLength(1);
		expect(cornersOf(wedges[0])).toContainEqual(north);
		expect(cornersOf(wedges[0])).toContainEqual(south);
		// The line stops before the cut, and the wedge overlaps it.
		expect(line.at(-2)).toBeCloseTo(north?.[0] ?? 0, 9);
		expect(Math.min(...cornersOf(wedges[0]).map(([x = 0]) => x))).toBeLessThan(north?.[0] ?? 0);
	});

	it('gives the same wedges when the line is reversed', () => {
		const turned: LineRun = { ...run([LENGTH_M, 0, 0, 0]), hidden: { start: 0.7, end: -0.2 } };
		const one = partsOf(wholeOf(hidden({ start: -0.2, end: 0.7 }), LIFT), WIDTH_M);
		const other = partsOf(wholeOf(turned, LIFT), WIDTH_M);
		const sorted = (wedges: Float64Array[]) => wedges.map((wedge) => [...wedge].join()).sort();
		expect(sorted(other.wedges)).toEqual(sorted(one.wedges));
	});

	it('cuts the ink farther on than the rim', () => {
		const rimmed: LineLook = { ...solid, rim: { widthM: 40, color: 'symbol-halo' } };
		const farthest = (widthM: number, pastM = 0) =>
			Math.max(
				...partsOf(wholeOf(hidden({ end: 0 }), LIFT), widthM, pastM).wedges.flatMap((wedge) =>
					cornersOf(wedge).map(([x = 0]) => x),
				),
			);
		expect(inkPastRimM(solid)).toBe(0);
		expect(farthest(WIDTH_M, inkPastRimM(rimmed))).toBeGreaterThan(farthest(WIDTH_M + 80));
	});

	it('gives finite shapes for any line, however short', () => {
		const coordinate = fc.integer({ min: -300, max: 300 });
		const slant = fc.option(fc.double({ min: -2, max: 2, noNaN: true }), { nil: undefined });
		fc.assert(
			fc.property(
				fc.array(fc.tuple(coordinate, coordinate), { minLength: 1, maxLength: 6 }),
				slant,
				slant,
				(points, start, end) => {
					const ends = {
						...(start === undefined ? {} : { start }),
						...(end === undefined ? {} : { end }),
					};
					const parts = partsOf(wholeOf({ ...run(points.flat()), hidden: ends }, LIFT), WIDTH_M);
					for (const values of [parts.line, parts.rounds, ...parts.wedges]) {
						expect(values.every(Number.isFinite)).toBe(true);
					}
					const whole = lengthOf(Float64Array.from(points.flat()));
					expect(lengthOf(parts.line)).toBeLessThanOrEqual(whole + 1e-6);
				},
			),
		);
	});

	it('cuts only the dashes that touch a hidden end', () => {
		// The dashes are 0 to 300, 500 to 800 and 1,000 to 1,100.
		const stretch: LineRun = { ...run([0, 0, 1_100, 0]), hidden: { start: 0.1, end: 0.3 } };
		expect(strokesOf(stretch, dashed, LIFT).map(({ hidden: ends }) => ends)).toEqual([
			{ start: 0.1 },
			undefined,
			{ end: 0.3 },
		]);
		// This stretch ends in a gap.
		const inGap: LineRun = { ...run([0, 0, 900, 0]), hidden: { end: 0.3 } };
		expect(strokesOf(inGap, dashed, LIFT).every(({ hidden: ends }) => ends === undefined)).toBe(
			true,
		);
	});
});

describe('the ties of a stretch', () => {
	const EVERY_M = 400;
	const TIE_M = 120;
	const tied: LineLook = { ...solid, ties: { everyM: EVERY_M, lengthM: TIE_M, widthM: 30 } };
	/** Each tie as the point it crosses the line at and the way it runs. */
	const laid = (stretch: LineRun) =>
		tiesOf(stretch, tied, LIFT).map(([ax = 0, ay = 0, bx = 0, by = 0]) => ({
			x: (ax + bx) / 2,
			y: (ay + by) / 2,
			alongX: bx - ax,
			alongY: by - ay,
		}));

	it('lie square across the line, each as long as the look says, one every so far from its start', () => {
		const ties = laid(run([0, 0, 1_000, 0]));
		expect(ties.map(({ x }) => x)).toEqual([0, EVERY_M, EVERY_M * 2]);
		for (const { y, alongX, alongY } of ties) {
			expect(y).toBeCloseTo(0, 9);
			expect(alongX).toBeCloseTo(0, 9);
			expect(Math.abs(alongY)).toBeCloseTo(TIE_M, 9);
		}
	});

	it('keep their step round a corner, and across whatever hides the line before the stretch', () => {
		const [, second] = laid(run([0, 0, 300, 0, 300, 1_000]));
		// 400 m along: 100 m down the second leg, and square to it.
		expect([second?.x, second?.y]).toEqual([300, EVERY_M - 300]);
		expect(Math.abs(second?.alongX ?? 0)).toBeCloseTo(TIE_M, 9);
		const [first] = laid(run([0, 0, 1_000, 0], undefined, EVERY_M * 3 + 150));
		expect(first?.x).toBeCloseTo(EVERY_M - 150, 9);
	});

	it('are lifted with the ground the line runs on, and are none for a line without them', () => {
		const HEIGHT_M = 50;
		const [first] = laid(run([0, 0, 1_000, 0], [HEIGHT_M, HEIGHT_M]));
		expect(first?.y).toBeCloseTo(-HEIGHT_M * LIFT, 9);
		expect(tiesOf(run([0, 0, 1_000, 0]), solid, LIFT)).toEqual([]);
	});
});

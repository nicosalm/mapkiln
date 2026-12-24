import { type WatercourseGenerator, watercourseGenerator } from '@map/packs';
import type { CoarseGrid } from '@map/scene';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FRAME, METERS_PER_MM } from '../test-fixtures';
import { moistureField, moisturePatches, PatchCache } from './moisture';

const CELL_M = 16_000;
/** As heavy as rain is tried: well past soaking. */
const MOST_RAIN = 3;
const NO_BLEND: WatercourseGenerator = { ...watercourseGenerator, moistureBlendMm: 0 };

function grid(width: number, height: number, originI = 0, originJ = 0): CoarseGrid {
	return { cellM: CELL_M, originI, originJ, width, height, key: '' };
}

/** A grid and the rain at each of its cells. */
const rained = fc
	.record({ width: fc.integer({ min: 1, max: 12 }), height: fc.integer({ min: 1, max: 12 }) })
	.chain(({ width, height }) =>
		fc.record({
			width: fc.constant(width),
			height: fc.constant(height),
			rain: fc.array(fc.double({ min: 0, max: MOST_RAIN, noNaN: true }), {
				minLength: width * height,
				maxLength: width * height,
			}),
		}),
	);

function fieldOf(
	{ width, height, rain }: { width: number; height: number; rain: number[] },
	generator = watercourseGenerator,
) {
	return moistureField(grid(width, height), Float64Array.from(rain), generator, METERS_PER_MM);
}

describe('moistureField', () => {
	it('reads rain as wetness between parched and soaked', () => {
		const { parchedRain, soakingRain } = watercourseGenerator;
		const midway = (parchedRain + soakingRain) / 2;
		const { wetness } = fieldOf(
			{ width: 4, height: 1, rain: [0, parchedRain, midway, soakingRain * 2] },
			NO_BLEND,
		);
		expect(wetness[0]).toBe(0);
		expect(wetness[1]).toBe(0);
		expect(wetness[2]).toBeCloseTo(0.5);
		expect(wetness[3]).toBe(1);
	});

	it('lies on the grid it was given', () => {
		const field = moistureField(
			grid(3, 2, -7, 11),
			new Float64Array(6),
			watercourseGenerator,
			METERS_PER_MM,
		);
		expect(field).toMatchObject({ cellM: CELL_M, originI: -7, originJ: 11, width: 3, height: 2 });
		expect(field.wetness).toHaveLength(6);
	});

	it('is never wetter than the wettest rain or drier than the driest, however it is evened out', () => {
		fc.assert(
			fc.property(rained, (input) => {
				const unblended = fieldOf(input, NO_BLEND).wetness;
				const least = Math.min(...unblended);
				const most = Math.max(...unblended);
				for (const wet of fieldOf(input).wetness) {
					expect(wet).toBeGreaterThanOrEqual(least - 1e-6);
					expect(wet).toBeLessThanOrEqual(most + 1e-6);
				}
			}),
		);
	});

	it('evens out a step in the rain: the wetness between falls from one side to the other', () => {
		const WIDTH = 24;
		const rain = Array.from({ length: WIDTH }, (_, i) => (i < WIDTH / 2 ? MOST_RAIN : 0));
		const { wetness } = fieldOf({ width: WIDTH, height: 1, rain });
		for (let i = 1; i < WIDTH; i++) {
			expect(wetness[i] ?? 0).toBeLessThanOrEqual((wetness[i - 1] ?? 0) + 1e-6);
		}
		expect(wetness[0]).toBeCloseTo(1, 2);
		expect(wetness[WIDTH - 1]).toBeCloseTo(0, 2);
		const middle = wetness[WIDTH / 2] ?? 0;
		expect(middle).toBeGreaterThan(0.1);
		expect(middle).toBeLessThan(0.9);
	});

	it('gives the same field and key for the same rain, and another key for other rain', () => {
		fc.assert(
			fc.property(rained, (input) => {
				const field = fieldOf(input);
				expect(fieldOf(input)).toEqual(field);
				const wetter = { ...input, rain: input.rain.map((fallen) => fallen + 0.2) };
				const other = fieldOf(wetter);
				const same = other.wetness.every((wet, k) => wet === field.wetness[k]);
				expect(other.key === field.key).toBe(same);
			}),
		);
	});

	it('is soaked in a marsh under any rain, and unchanged outside it', () => {
		fc.assert(
			fc.property(
				rained,
				fc.infiniteStream(fc.double({ min: 0, max: 1, noNaN: true })),
				(land, shares) => {
					const marsh = Float64Array.from(land.rain, (_, k) =>
						k % 3 === 0 ? 0 : k % 3 === 1 ? 1 : shares.next().value,
					);
					const rain = Float64Array.from(land.rain);
					const dry = fieldOf(land);
					const wet = moistureField(
						grid(land.width, land.height),
						rain,
						watercourseGenerator,
						METERS_PER_MM,
						{ marsh },
					);
					wet.wetness.forEach((wetness, k) => {
						const share = marsh[k] ?? 0;
						if (share === 0) expect(wetness).toBe(dry.wetness[k]);
						else if (share === 1) expect(wetness).toBe(1);
						else expect(wetness).toBeGreaterThanOrEqual((dry.wetness[k] ?? 0) - 1e-6);
					});
					const soaks = marsh.some((share, k) => share > 0 && (dry.wetness[k] ?? 0) < 1);
					if (soaks) expect(wet.key).not.toBe(dry.key);
				},
			),
		);
	});

	it('tells grids apart by their place, even under the same rain', () => {
		const rain = new Float64Array(4).fill(1);
		const here = moistureField(grid(2, 2), rain, watercourseGenerator, METERS_PER_MM);
		const there = moistureField(grid(2, 2, 5, 0), rain, watercourseGenerator, METERS_PER_MM);
		expect(there.key).not.toBe(here.key);
	});
});

describe('patches of wetter and drier ground', () => {
	const WIDE = 60;
	const HIGH = 40;
	const land = grid(WIDE, HIGH, -11, 4);
	const patchesOf = (onGrid = land, frame = FRAME, cache = new PatchCache()) =>
		moisturePatches(onGrid, watercourseGenerator, frame, METERS_PER_MM, cache);
	const evenRain = (fallen: number) => new Float64Array(WIDE * HIGH).fill(fallen);
	const wetnessUnder = (fallen: number, generator = watercourseGenerator) =>
		moistureField(land, evenRain(fallen), generator, METERS_PER_MM, { patches: patchesOf() })
			.wetness;
	const { parchedRain, soakingRain, moisturePatchiness } = watercourseGenerator;
	const HALF_WET_RAIN = (parchedRain + soakingRain) / 2;

	it('lie between drier and wetter, both ways, and are the same every time', () => {
		const patches = patchesOf();
		expect(patches).toHaveLength(WIDE * HIGH);
		expect(Math.max(...patches)).toBeGreaterThan(0.2);
		expect(Math.min(...patches)).toBeLessThan(-0.2);
		for (const patch of patches) expect(Math.abs(patch)).toBeLessThanOrEqual(1);
		expect(patchesOf()).toEqual(patches);
	});

	it('belong to the place: a grid laid elsewhere over the same ground finds the same patches', () => {
		const SHIFT = 5;
		const shifted = patchesOf(grid(WIDE, HIGH, land.originI + SHIFT, land.originJ));
		const patches = patchesOf();
		for (let j = 0; j < HIGH; j++) {
			for (let i = SHIFT; i < WIDE; i++) {
				expect(shifted[j * WIDE + i - SHIFT]).toBe(patches[j * WIDE + i]);
			}
		}
	});

	it('differ from world to world', () => {
		expect(patchesOf(land, { ...FRAME, seed: FRAME.seed + 1 })).not.toEqual(patchesOf());
	});

	it('are kept while the grid stays where it is, and worked out again when it moves', () => {
		const cache = new PatchCache();
		const first = patchesOf(land, FRAME, cache);
		expect(patchesOf(land, FRAME, cache)).toBe(first);
		const moved = patchesOf(grid(WIDE, HIGH, 0, 0), FRAME, cache);
		expect(moved).not.toBe(first);
		expect(moved).toEqual(patchesOf(grid(WIDE, HIGH, 0, 0)));
	});

	it('make evenly rained-on land wetter here and drier there, by no more than its share', () => {
		const wetness = wetnessUnder(HALF_WET_RAIN);
		const HALF_WET = 0.5;
		expect(Math.max(...wetness)).toBeGreaterThan(HALF_WET * (1 + moisturePatchiness / 4));
		expect(Math.min(...wetness)).toBeLessThan(HALF_WET * (1 - moisturePatchiness / 4));
		for (const wet of wetness) {
			expect(wet).toBeGreaterThanOrEqual(HALF_WET * (1 - moisturePatchiness) - 1e-6);
			expect(wet).toBeLessThanOrEqual(HALF_WET * (1 + moisturePatchiness) + 1e-6);
		}
	});

	it('leave parched land parched, and never make land wetter than soaked', () => {
		expect(wetnessUnder(0).every((wet) => wet === 0)).toBe(true);
		const soaked = wetnessUnder(soakingRain * 2);
		expect(Math.max(...soaked)).toBe(1);
		expect(Math.min(...soaked)).toBeLessThan(1);
	});

	it('leave the land as its rain made it where a generator asks for none', () => {
		const even = wetnessUnder(HALF_WET_RAIN, { ...watercourseGenerator, moisturePatchiness: 0 });
		expect(new Set(even).size).toBe(1);
	});
});

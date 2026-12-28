import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	cropShares,
	FIELDS,
	type FieldsLayout,
	type FieldTones,
	fieldTonesAt,
	type GroundClimate,
} from './worked-ground';

const DISTRICT_M = 42_000;
const LAYOUT: FieldsLayout = {
	districtM: DISTRICT_M,
	largestM: 14_300,
	lineM: 220,
	rowM: 1_000,
};
/** Close enough for rows to be ten pixels apart. */
const NEAR_M = LAYOUT.rowM / 10;
const MILD: GroundClimate = { cold: 0, hot: 0, wetness: 0.5 };
/** Larger than any world. */
const WORLD_M = 2e7;
/** Samples are taken on a grid of this many each way, over this many districts each way. */
const SAMPLES = 240;
const SAMPLE_DISTRICTS = 12;

/** Any uniform hash of two whole numbers and a salt works here. */
function hashed(i: number, j: number, salt: number): number {
	let h = Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca77) ^ salt;
	h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
	h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
	return ((h ^ (h >>> 15)) >>> 8) / 2 ** 24;
}

interface Read {
	tones: FieldTones;
	/** The middle of the field, which tells one field from another. */
	middle: string;
	middleX: number;
	middleY: number;
}

/** Reads the farmland at a point, and the middle of its field. All of it is worked by default. */
function read(
	x: number,
	y: number,
	pixelM = NEAR_M,
	climate: (x: number, y: number) => GroundClimate = () => MILD,
	worked: (x: number, y: number) => number = () => 1,
): Read {
	let [middleX, middleY] = [Number.NaN, Number.NaN];
	const tones = fieldTonesAt(
		x,
		y,
		LAYOUT,
		pixelM,
		1,
		(mx, my) => {
			[middleX, middleY] = [mx, my];
			return worked(mx, my);
		},
		climate,
		hashed,
	);
	return { tones, middle: `${middleX},${middleY}`, middleX, middleY };
}

/** Reads farmland on a grid over many districts. */
function over(
	pixelM = NEAR_M,
	climate?: (x: number, y: number) => GroundClimate,
	worked?: (x: number, y: number) => number,
): Read[] {
	const stepM = (DISTRICT_M * SAMPLE_DISTRICTS) / SAMPLES;
	return Array.from({ length: SAMPLES * SAMPLES }, (_, k) =>
		read((k % SAMPLES) * stepM, Math.floor(k / SAMPLES) * stepM, pixelM, climate, worked),
	);
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const growing = ({ leaf, grain, plowed }: FieldTones) => leaf + grain + plowed;

describe('fields', () => {
	// Regression: the screen checks whether a field is worked at its middle, using the samples of one
	// tile. When the middle was too far away, two tiles could disagree and the field was cut.
	it('are never far from their middle', () => {
		const farthestM = LAYOUT.largestM * (0.5 + FIELDS.stray * Math.SQRT2);
		const place = fc.double({ min: -WORLD_M, max: WORLD_M, noNaN: true });
		fc.assert(
			fc.property(place, place, (x, y) => {
				const { middleX, middleY } = read(x, y);
				expect(Math.hypot(middleX - x, middleY - y)).toBeLessThanOrEqual(farthestM);
			}),
		);
	});

	// Regression: all fields in a row had the same size, which looked like a brick wall.
	it('come in many sizes', () => {
		const sizes = new Map<string, number>();
		for (const { middle } of over()) sizes.set(middle, (sizes.get(middle) ?? 0) + 1);
		const sorted = [...sizes.values()].sort((a, b) => a - b);
		const at = (share: number) => sorted[Math.floor(sorted.length * share)] ?? 0;
		expect(sorted.length).toBeGreaterThan(1_000);
		expect(at(0.9)).toBeGreaterThan(at(0.2) * 2);
	});

	it('are worked whole or not at all', () => {
		const half = (x: number) => (x < (DISTRICT_M * SAMPLE_DISTRICTS) / 2 ? 1 : 0);
		const worked = new Map<string, boolean>();
		for (const { tones, middle, middleX } of over(NEAR_M, undefined, half)) {
			const isWorked = growing(tones) + tones.line > 0;
			if (isWorked) expect(half(middleX)).toBe(1);
			worked.set(middle, isWorked || (worked.get(middle) ?? false));
		}
		expect(new Set(worked.values()).size).toBe(2);
	});

	it('grow one crop each, even if the climate changes across them', () => {
		// The climate jumps from cold to hot along a line that crosses many fields.
		const jumpAt = (DISTRICT_M * SAMPLE_DISTRICTS) / 2;
		const jump = (x: number) => ({ cold: x < jumpAt ? 1 : 0, hot: x < jumpAt ? 0 : 1, wetness: 1 });
		const crops = new Map<string, string>();
		for (const { tones, middle } of over(1e-3, jump)) {
			if (growing(tones) < 1 - 1e-6) continue;
			const crop = [tones.leaf, tones.grain, tones.plowed].map((v) => v.toFixed(5)).join(' ');
			expect(crops.get(middle) ?? crop).toBe(crop);
			crops.set(middle, crop);
		}
		expect(new Set(crops.values()).size).toBeGreaterThan(100);
	});

	it('grow crops that suit the climate, up close and from afar', () => {
		const climates: GroundClimate[] = [
			MILD,
			{ cold: 1, hot: 0, wetness: 0.5 },
			{ cold: 0, hot: 1, wetness: 0 },
			{ cold: 0, hot: 1, wetness: 1 },
		];
		for (const climate of climates) {
			const shares = cropShares(climate);
			for (const pixelM of [NEAR_M, LAYOUT.largestM]) {
				const tones = over(pixelM, () => climate).map((each) => each.tones);
				const all = mean(tones.map(growing));
				expect(mean(tones.map(({ leaf }) => leaf)) / all).toBeCloseTo(shares.leaf, 1);
				expect(mean(tones.map(({ grain }) => grain)) / all).toBeCloseTo(shares.grain, 1);
			}
		}
	});

	it('cover all of the ground except narrow strips and corners', () => {
		const grown = mean(over().map(({ tones }) => growing(tones)));
		expect(grown).toBeGreaterThan(0.93);
		expect(grown).toBeLessThan(1);
	});

	it('differ in tone by a small amount', () => {
		const tones = over(1e-3).map(({ tones: { tone } }) => tone);
		expect(Math.max(...tones.map(Math.abs))).toBeLessThanOrEqual(FIELDS.toneSpread);
		expect(new Set(tones.map((tone) => tone.toFixed(6))).size).toBeGreaterThan(500);
	});

	it('fade to one even color when they are smaller than a pixel', () => {
		const shares = cropShares(MILD);
		for (const { tones } of over(LAYOUT.largestM).slice(0, 50)) {
			expect(tones.leaf).toBeCloseTo(shares.leaf);
			expect(tones.grain).toBeCloseTo(shares.grain);
			expect([tones.line, tones.tone, tones.rowEast, tones.rowSouth]).toEqual([0, 0, 0, 0]);
		}
	});
});

describe('rows', () => {
	it('do not make a field lighter or darker, and disappear when they are too fine to draw', () => {
		const near = over().map((each) => each.tones);
		expect(near.filter(({ rowEast }) => Math.abs(rowEast) > 0.1).length).toBeGreaterThan(1_000);
		expect(Math.abs(mean(near.map(({ rowEast }) => rowEast)))).toBeLessThan(0.01);
		const tooFine = LAYOUT.rowM / FIELDS.rowsFromPx;
		for (const { tones } of over(tooFine).slice(0, 500)) {
			expect(Math.abs(tones.rowEast) + Math.abs(tones.rowSouth)).toBe(0);
		}
	});

	it('fade out at the edge of a field', () => {
		for (const { tones } of over()) {
			if (tones.line === 1) expect(Math.hypot(tones.rowEast, tones.rowSouth)).toBeLessThan(0.15);
		}
	});
});

import { type ClimateGenerator, climateGenerator } from '@map/packs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FRAME, METERS_PER_MM } from '../test-fixtures';
import {
	ClimateCache,
	type ClimateInput,
	climateField,
	latitudeAt,
	rainBeltAt,
	warmthAtLatitude,
} from './climate';
import type { Moisture } from './moisture';

const HALF_HEIGHT_M = 2_000_000;
const EXTENT = { minX: -4_000_000, minY: -HALF_HEIGHT_M, maxX: 4_000_000, maxY: HALF_HEIGHT_M };
const CELL_M = 100_000;
const WIDE = 20;
const HIGH = 40;
/** A grid over the whole height of the world, its rows running from the north edge to the south. */
const moisture: Moisture = {
	cellM: CELL_M,
	originI: -WIDE / 2,
	originJ: -HIGH / 2,
	width: WIDE,
	height: HIGH,
	wetness: Float32Array.from({ length: WIDE * HIGH }, (_, k) => (k % 7) / 7),
	key: 'test moisture',
};
/** No swells: warmth is its latitude's alone. */
const RULED: ClimateGenerator = { ...climateGenerator, variation: 0 };

function climateOf(generator: ClimateGenerator = RULED, cache = new ClimateCache()) {
	const input: ClimateInput = {
		moisture,
		generator,
		extent: EXTENT,
		frame: FRAME,
		metersPerMm: METERS_PER_MM,
	};
	return climateField(input, cache);
}

/** The warmth of a row of the grid, counted from the north. */
const rowWarmth = (generator: ClimateGenerator, row: number) =>
	climateOf(generator).warmth[row * WIDE] ?? 0;
const latitude = fc.double({ min: -90, max: 90, noNaN: true });

describe('warmthAtLatitude', () => {
	it('is full at the equator, none at either pole, and the same north and south', () => {
		expect(warmthAtLatitude(0)).toBeCloseTo(1, 12);
		expect(warmthAtLatitude(90)).toBeCloseTo(0, 12);
		expect(warmthAtLatitude(-90)).toBeCloseTo(0, 12);
		fc.assert(
			fc.property(latitude, (degrees) => {
				expect(warmthAtLatitude(-degrees)).toBeCloseTo(warmthAtLatitude(degrees), 12);
				expect(warmthAtLatitude(degrees)).toBeGreaterThanOrEqual(0);
				expect(warmthAtLatitude(degrees)).toBeLessThanOrEqual(1);
			}),
		);
	});

	it('falls all the way from the equator to a pole', () => {
		let last = 1;
		for (let degrees = 5; degrees <= 90; degrees += 5) {
			const warmth = warmthAtLatitude(degrees);
			expect(warmth).toBeLessThan(last);
			last = warmth;
		}
	});

	it('is as warm either side of a pole: a map may run over the top of its planet', () => {
		expect(warmthAtLatitude(100)).toBeCloseTo(warmthAtLatitude(80), 12);
	});
});

describe('latitudeAt', () => {
	const generator = { ...RULED, latitudeDeg: 40, spanDeg: 30 };

	it('puts the map’s middle at its latitude, the north edge half a span above, the south half below', () => {
		expect(latitudeAt(0, generator, EXTENT)).toBe(40);
		expect(latitudeAt(-HALF_HEIGHT_M, generator, EXTENT)).toBe(55);
		expect(latitudeAt(HALF_HEIGHT_M, generator, EXTENT)).toBe(25);
	});

	it('is one latitude everywhere on a map of no span', () => {
		const flat = { ...generator, spanDeg: 0 };
		expect(latitudeAt(-HALF_HEIGHT_M, flat, EXTENT)).toBe(40);
		expect(latitudeAt(HALF_HEIGHT_M, flat, EXTENT)).toBe(40);
	});
});

describe('rainBeltAt', () => {
	const STRENGTH = 0.4;

	it('is wettest at the equator and around 60 degrees, driest around 30 and at the poles', () => {
		for (const wet of [0, 60, -60]) expect(rainBeltAt(wet, STRENGTH)).toBeCloseTo(1 + STRENGTH, 9);
		for (const dry of [30, -30, 90, -90]) {
			expect(rainBeltAt(dry, STRENGTH)).toBeCloseTo(1 - STRENGTH, 9);
		}
		expect(rainBeltAt(45, STRENGTH)).toBeCloseTo(1, 9);
	});

	it('never takes away all the rain or more than doubles it, and is even with no strength', () => {
		fc.assert(
			fc.property(latitude, fc.double({ min: 0, max: 1, noNaN: true }), (degrees, strength) => {
				const belt = rainBeltAt(degrees, strength);
				expect(belt).toBeGreaterThanOrEqual(1 - strength - 1e-9);
				expect(belt).toBeLessThanOrEqual(1 + strength + 1e-9);
				expect(rainBeltAt(degrees, 0)).toBe(1);
			}),
		);
	});
});

describe('climateField', () => {
	it('lies on the moisture’s grid and carries its wetness as it is', () => {
		const climate = climateOf();
		expect(climate).toMatchObject({
			cellM: CELL_M,
			originI: moisture.originI,
			originJ: moisture.originJ,
			width: WIDE,
			height: HIGH,
		});
		expect(climate.wetness).toBe(moisture.wetness);
		expect(climate.warmth).toHaveLength(WIDE * HIGH);
	});

	it('is colder to the north in the north of its planet, and colder to the south in the south', () => {
		const north = { ...RULED, latitudeDeg: 50, spanDeg: 40 };
		const south = { ...RULED, latitudeDeg: -50, spanDeg: 40 };
		expect(rowWarmth(north, 0)).toBeLessThan(rowWarmth(north, HIGH - 1) - 0.3);
		expect(rowWarmth(south, HIGH - 1)).toBeLessThan(rowWarmth(south, 0) - 0.3);
	});

	it('is warmest in its middle when it lies across the equator', () => {
		const across = { ...RULED, latitudeDeg: 0, spanDeg: 120 };
		const middle = rowWarmth(across, HIGH / 2);
		expect(middle).toBeGreaterThan(rowWarmth(across, 0) + 0.3);
		expect(middle).toBeGreaterThan(rowWarmth(across, HIGH - 1) + 0.3);
	});

	it('has one warmth everywhere on a map of no span, give or take its swells', () => {
		const even = climateOf({ ...RULED, spanDeg: 0 }).warmth;
		expect(new Set(even).size).toBe(1);
		const swelling = climateOf({ ...climateGenerator, spanDeg: 0 }).warmth;
		const mean = even[0] ?? 0;
		expect(new Set(swelling).size).toBeGreaterThan(1);
		for (const warmth of swelling) {
			expect(Math.abs(warmth - mean)).toBeLessThanOrEqual(climateGenerator.variation + 1e-6);
		}
	});

	it('stays between a pole’s cold and the equator’s warmth wherever the map lies', () => {
		fc.assert(
			fc.property(latitude, fc.double({ min: 0, max: 180, noNaN: true }), (degrees, span) => {
				const { warmth } = climateOf({ ...climateGenerator, latitudeDeg: degrees, spanDeg: span });
				for (const value of warmth) {
					expect(value).toBeGreaterThanOrEqual(0);
					expect(value).toBeLessThanOrEqual(1);
				}
			}),
			{ numRuns: 30 },
		);
	});

	it('says how fast high ground cools, per meter', () => {
		expect(climateOf().coolingPerM).toBeCloseTo(climateGenerator.coolingPerKm / 1000, 12);
	});

	it('is the very same field while the wetness and the climate stand, as a fresh one would be', () => {
		const cache = new ClimateCache();
		const first = climateOf(RULED, cache);
		expect(climateOf(RULED, cache)).toBe(first);
		expect(first).toEqual(climateOf(RULED));
		const moved = climateOf({ ...RULED, latitudeDeg: 10 }, cache);
		expect(moved).not.toBe(first);
		expect(moved.key).not.toBe(first.key);
		expect(moved).toEqual(climateOf({ ...RULED, latitudeDeg: 10 }));
		// Back again: the same climate as at first, under the same key.
		expect(climateOf(RULED, cache).key).toBe(first.key);
	});
});

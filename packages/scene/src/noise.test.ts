import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { layeredNoise, layerSlope, layerWeights, NOISE, noiseLattice } from './noise';

/** A pixel far smaller than any layer: every layer shows in full. */
const FINE = 1e-3;
const point = fc.double({ min: -5_000, max: 5_000, noNaN: true });
const layers = fc.integer({ min: 1, max: NOISE.grainLayers });

describe('the noise lattice', () => {
	const values = noiseLattice();

	it('holds a byte for every point, and is the same every time', () => {
		expect(values).toHaveLength(NOISE.period * NOISE.period);
		expect(noiseLattice()).toBe(values);
	});

	it('spreads its values evenly: as many low as high, and none favored', () => {
		const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
		expect(mean).toBeGreaterThan(125);
		expect(mean).toBeLessThan(130);
		const counts = new Uint32Array(256);
		for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
		const expected = values.length / counts.length;
		expect(Math.max(...counts)).toBeLessThan(expected * 1.4);
		expect(Math.min(...counts)).toBeGreaterThan(expected * 0.6);
	});
});

describe('layeredNoise', () => {
	it('is the lattice’s own value at a lattice point, from -1 to 1', () => {
		const values = noiseLattice();
		for (const [i, j] of [
			[0, 0],
			[3, 7],
			[200, 91],
		] as const) {
			const byte = values[j * NOISE.period + i] ?? 0;
			expect(layeredNoise(i, j, FINE, 1)).toBeCloseTo((2 * byte) / 255 - 1, 12);
		}
	});

	it('stays within what one layer can reach, however many show', () => {
		fc.assert(
			fc.property(point, point, layers, (x, y, count) => {
				const value = layeredNoise(x, y, FINE, count);
				// Layers add as the root of their squares; at worst all of them peak together.
				expect(Math.abs(value)).toBeLessThanOrEqual(Math.sqrt(count) + 1e-9);
			}),
		);
	});

	it('has no seam: a small step changes it by little, across lattice lines too', () => {
		const STEP = 1e-4;
		fc.assert(
			fc.property(point, point, layers, (x, y, count) => {
				const here = layeredNoise(x, y, FINE, count);
				expect(Math.abs(layeredNoise(x + STEP, y, FINE, count) - here)).toBeLessThan(0.05);
				expect(Math.abs(layeredNoise(x, y + STEP, FINE, count) - here)).toBeLessThan(0.05);
			}),
		);
	});

	it('repeats after the lattice’s period, and not before', () => {
		const at = (x: number) => layeredNoise(x, 4.3, FINE, 1);
		expect(at(12.6 + NOISE.period)).toBeCloseTo(at(12.6), 9);
		expect(at(12.6 - NOISE.period)).toBeCloseTo(at(12.6), 9);
		expect(at(12.6 + NOISE.period / 2)).not.toBeCloseTo(at(12.6), 3);
	});

	it('fades a layer out as it grows finer than the pixels, and is gone past that', () => {
		const at = (pixel: number) => Math.abs(layeredNoise(41.37, 8.82, pixel, 1));
		const full = at(NOISE.fadeFrom - NOISE.fadeRange);
		expect(full).toBeGreaterThan(0);
		expect(at(FINE)).toBe(full);
		expect(at(NOISE.fadeFrom - NOISE.fadeRange / 2)).toBeCloseTo(full / 2, 9);
		expect(at(NOISE.fadeFrom)).toBe(0);
		expect(at(NOISE.fadeFrom * 4)).toBe(0);
	});

	it('varies as much with every layer showing as with one: the texture is as strong at any size', () => {
		const SAMPLES = 4_000;
		const spread = (pixel: number) => {
			let sum = 0;
			for (let k = 0; k < SAMPLES; k++) {
				const value = layeredNoise(k * 0.731 + 0.2, k * 0.417 + 0.9, pixel, NOISE.grainLayers);
				sum += value * value;
			}
			return Math.sqrt(sum / SAMPLES);
		};
		const allLayers = spread(FINE);
		// At this size only the coarsest layer is fine enough to show.
		const oneLayer = spread((NOISE.fadeFrom - NOISE.fadeRange) * 0.99);
		expect(allLayers).toBeGreaterThan(oneLayer * 0.8);
		expect(allLayers).toBeLessThan(oneLayer * 1.25);
	});
});

describe('layerWeights', () => {
	it('shows every layer in full while the pixels are fine, and together as strongly as one', () => {
		const weights = layerWeights(FINE, NOISE.grainLayers);
		expect(weights).toHaveLength(NOISE.grainLayers);
		expect(new Set(weights).size).toBe(1);
		expect(weights.reduce((sum, weight) => sum + weight * weight, 0)).toBeCloseTo(1, 12);
	});

	it('drops the finest layers first as pixels grow, and all of them in the end', () => {
		fc.assert(
			fc.property(fc.double({ min: FINE, max: 4, noNaN: true }), layers, (pixel, count) => {
				const weights = layerWeights(pixel, count);
				for (let layer = 1; layer < count; layer++) {
					expect(weights[layer] ?? 0).toBeLessThanOrEqual((weights[layer - 1] ?? 0) + 1e-12);
				}
				for (const weight of weights) {
					expect(weight).toBeGreaterThanOrEqual(0);
					expect(weight).toBeLessThanOrEqual(1);
				}
			}),
		);
		expect(layerWeights(NOISE.fadeFrom, NOISE.grainLayers).every((weight) => weight === 0)).toBe(
			true,
		);
	});

	it('is what layered noise is made of: the layers, each by its weight', () => {
		const pixel = (NOISE.fadeFrom - NOISE.fadeRange / 2) / NOISE.finer;
		const [coarse = 0, fine = 0] = layerWeights(pixel, 2);
		expect(fine).toBeGreaterThan(0);
		expect(fine).toBeLessThan(coarse);
		const x = 17.31;
		const y = 4.62;
		const apart = NOISE.layerApart;
		const whole =
			coarse * layeredNoise(x, y, FINE, 1) +
			fine * layeredNoise(x * NOISE.finer + apart, y * NOISE.finer + apart, FINE, 1);
		expect(layeredNoise(x, y, pixel, 2)).toBeCloseTo(whole, 12);
	});
});

describe('layerSlope', () => {
	it('is steeper the more fine layers show, and nothing where none does', () => {
		const all = layerSlope(FINE, NOISE.patchLayers);
		const coarsestOnly = layerSlope(NOISE.fadeFrom - NOISE.fadeRange, NOISE.patchLayers);
		expect(coarsestOnly).toBeCloseTo(NOISE.slope, 12);
		expect(all).toBeGreaterThan(coarsestOnly);
		expect(layerSlope(NOISE.fadeFrom, NOISE.patchLayers)).toBe(0);
	});

	it('says how fast the noise really changes, within a small multiple', () => {
		const STEP = 1e-3;
		let steepest = 0;
		let total = 0;
		const SAMPLES = 2_000;
		for (let k = 0; k < SAMPLES; k++) {
			const x = k * 0.613 + 0.1;
			const y = k * 0.277 + 0.4;
			const here = layeredNoise(x, y, FINE, NOISE.patchLayers);
			const rate = Math.abs(layeredNoise(x + STEP, y, FINE, NOISE.patchLayers) - here) / STEP;
			steepest = Math.max(steepest, rate);
			total += rate;
		}
		const typical = layerSlope(FINE, NOISE.patchLayers);
		expect(total / SAMPLES).toBeLessThan(typical);
		expect(total / SAMPLES).toBeGreaterThan(typical / 4);
		expect(steepest).toBeLessThan(typical * 4);
	});
});

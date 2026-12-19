import fc from 'fast-check';
import * as encoding from 'lib0/encoding';
import { describe, expect, it, vi } from 'vitest';
import {
	decodeRings,
	encodeRings,
	GEOMETRY_FORMAT_VERSION,
	GeometryFormatError,
	GeometryKind,
} from './geometry';

const QUANTUM_M = 10;
const WORLD_HALF_UNITS = 2_000_000;
const unit = fc.integer({ min: -WORLD_HALF_UNITS, max: WORLD_HALF_UNITS });
const ring = fc
	.array(fc.tuple(unit, unit), { minLength: 1, maxLength: 64 })
	.map((points) => Float64Array.from(points.flat().map((u) => u * QUANTUM_M)));

describe('geometry encoding', () => {
	it('round-trips rings that sit on the unit grid exactly', () => {
		fc.assert(
			fc.property(fc.array(ring, { maxLength: 6 }), (rings) => {
				const decoded = decodeRings(encodeRings(rings, GeometryKind.polygon, QUANTUM_M), QUANTUM_M);
				expect(decoded.kind).toBe(GeometryKind.polygon);
				expect(decoded.rings).toEqual(rings);
			}),
		);
	});

	it('snaps arbitrary coordinates to the nearest unit', () => {
		const input = [Float64Array.from([12.4, -7.6, 1000.04, 99.99])];
		const { rings } = decodeRings(encodeRings(input, GeometryKind.path, QUANTUM_M), QUANTUM_M);
		expect(Array.from(rings[0] ?? [])).toEqual([10, -10, 1000, 100]);
	});

	it('is compact: a smooth 200-point stroke stays under 1 KB', () => {
		const STROKE_POINTS = 200;
		const STEP_M = 500;
		const stroke = Float64Array.from(
			Array.from({ length: STROKE_POINTS }, (_, i) => [
				i * STEP_M,
				Math.round(Math.sin(i / 10) * 20_000),
			]).flat(),
		);
		expect(encodeRings([stroke], GeometryKind.path, QUANTUM_M).length).toBeLessThan(1024);
	});

	it('rejects unknown format versions instead of misreading them', () => {
		const bytes = encodeRings([], GeometryKind.point, QUANTUM_M);
		bytes[0] = GEOMETRY_FORMAT_VERSION + 1;
		expect(() => decodeRings(bytes, QUANTUM_M)).toThrow(GeometryFormatError);
	});

	it('rejects truncated input', () => {
		const bytes = encodeRings([Float64Array.from([0, 0, 100, 100])], GeometryKind.path, QUANTUM_M);
		expect(() => decodeRings(bytes.slice(0, bytes.length - 1), QUANTUM_M)).toThrow();
	});

	it('refuses a point count the bytes left cannot hold, before making room for it', () => {
		const claimedPoints = 2 ** 20;
		const encoder = encoding.createEncoder();
		encoding.writeUint8(encoder, GEOMETRY_FORMAT_VERSION);
		encoding.writeUint8(encoder, GeometryKind.polygon);
		encoding.writeVarUint(encoder, 1);
		encoding.writeVarUint(encoder, claimedPoints);
		const allocate = vi.spyOn(globalThis, 'Float64Array');
		try {
			expect(() => decodeRings(encoding.toUint8Array(encoder), QUANTUM_M)).toThrow(
				GeometryFormatError,
			);
			expect(allocate).not.toHaveBeenCalled();
		} finally {
			allocate.mockRestore();
		}
	});
});

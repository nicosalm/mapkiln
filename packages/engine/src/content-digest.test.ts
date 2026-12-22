import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ContentDigest } from './content-digest';

const digestOf = (...fields: (Float32Array | Int16Array | Uint8Array | undefined)[]) =>
	fields.reduce((digest, field) => digest.addField(field), new ContentDigest()).digest();

describe('a digest of what a tile holds', () => {
	it('is the same for the same values, whichever arrays hold them', () => {
		const field = Float32Array.of(0, 1.5, -2.25, 1e6);
		expect(digestOf(field)).toBe(digestOf(Float32Array.from(field)));
		expect(digestOf(field, Uint8Array.of(1, 2, 3))).toBe(
			digestOf(Float32Array.from(field), Uint8Array.of(1, 2, 3)),
		);
	});

	it('tells a field that differs in any one bit of any one value', () => {
		fc.assert(
			fc.property(
				fc.array(fc.float({ noNaN: true }), { minLength: 1, maxLength: 40 }),
				fc.nat(),
				fc.integer({ min: 0, max: 31 }),
				(values, at, bit) => {
					const field = Float32Array.from(values);
					const other = Float32Array.from(values);
					const words = new Int32Array(other.buffer);
					const word = at % words.length;
					words[word] = (words[word] ?? 0) ^ (1 << bit);
					expect(digestOf(other)).not.toBe(digestOf(field));
				},
			),
		);
	});

	it('reads every byte of a field that is not whole words long, wherever in its buffer it lies', () => {
		const bytes = Uint8Array.of(9, 8, 7, 6, 5, 4, 3);
		const last = Uint8Array.from(bytes);
		last[6] = 2;
		expect(digestOf(last)).not.toBe(digestOf(bytes));
		// The same bytes one into a buffer: no word of the buffer starts where they do.
		const shifted = new Uint8Array(8);
		shifted.set(bytes, 1);
		expect(digestOf(shifted.subarray(1))).toBe(digestOf(bytes));
		const samples = Int16Array.of(1, -1, 300);
		expect(digestOf(samples)).not.toBe(digestOf(Int16Array.of(1, -1, 301)));
	});

	it('tells a field a tile does not have from an empty one, and one order of fields from another', () => {
		const field = Float32Array.of(1, 2);
		expect(digestOf(undefined)).not.toBe(digestOf(new Float32Array(0)));
		expect(digestOf(field, undefined)).not.toBe(digestOf(undefined, field));
		expect(digestOf(Float32Array.of(1), Float32Array.of(2))).not.toBe(digestOf(field));
	});

	it('tells numbers and names apart to the last bit', () => {
		const of = (value: number, name: string) =>
			new ContentDigest().addNumber(value).addString(name).digest();
		expect(of(0.1 + 0.2, 'peak')).not.toBe(of(0.3, 'peak'));
		expect(of(0.3, 'peak')).not.toBe(of(0.3, 'peal'));
		expect(of(0.3, 'peak')).toBe(of(0.3, 'peak'));
	});
});

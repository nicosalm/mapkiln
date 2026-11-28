import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { shape } from './shape';
import { testFaces } from './testing';

const faces = await testFaces();
const regular = faces.get('kiln-sans-regular');
if (!regular) throw new Error('the regular face is missing');
const ALPHABET = [...'AVTaoWyHolt Wick-ÆæŁłΩωЖж.’'];

describe('shape', () => {
	it('sets each glyph after the last by its advance, its kerning and the letter spacing', () => {
		fc.assert(
			fc.property(
				fc.array(fc.constantFrom(...ALPHABET), { minLength: 1, maxLength: 24 }),
				fc.double({ min: 0, max: 1, noNaN: true }),
				(chars, trackingEm) => {
					const text = chars.join('');
					const { glyphs, offsets, advance } = shape(regular, text, trackingEm);
					expect(glyphs).toHaveLength(chars.length);
					expect(offsets[0]).toBe(0);
					let pen = 0;
					for (let i = 0; i < glyphs.length; i++) {
						const glyph = glyphs[i] ?? 0;
						if (i > 0)
							pen += regular.kerning(glyphs[i - 1] ?? 0, glyph) + trackingEm * regular.unitsPerEm;
						expect(offsets[i]).toBe(pen);
						pen += regular.advance(glyph);
					}
					expect(advance).toBe(pen);
				},
			),
		);
	});

	it('draws a kerned pair closer than the sum of its advances', () => {
		const av = shape(regular, 'AV');
		const a = shape(regular, 'A');
		const v = shape(regular, 'V');
		expect(av.advance).toBeLessThan(a.advance + v.advance);
	});

	it('spaces letters between characters, never after the last', () => {
		const tight = shape(regular, 'Holt');
		const spaced = shape(regular, 'Holt', 0.5);
		expect(spaced.advance - tight.advance).toBe(3 * 0.5 * regular.unitsPerEm);
	});

	it('sets a character the same however it is composed', () => {
		const composed = shape(regular, 'Åsa');
		const decomposed = shape(regular, 'Åsa');
		expect(decomposed).toEqual(composed);
	});

	it('sets a character the face lacks as its missing glyph, in its place', () => {
		const { glyphs } = shape(regular, 'a漢b');
		expect(glyphs[1]).toBe(0);
		expect(glyphs).toHaveLength(3);
	});
});

import { faceIdOf } from '@map/text';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import { faceMark } from './typeface-mark';

const faces = await testFaces();

describe('a face’s mark', () => {
	it('draws the letters from the face’s outlines, in a box just round their ink', () => {
		const face = faces.get(faceIdOf('serif', 'regular'));
		if (!face) throw new Error('the faces hold a serif');
		const { d, viewBox } = faceMark(face, 'Aa');
		// Two letters, each a closed outline at least; the A's counter makes a third.
		expect(d.match(/M/g)?.length).toBeGreaterThanOrEqual(3);
		expect(d.match(/Z/g)?.length).toBe(d.match(/M/g)?.length);
		const [minX, top, width, height] = viewBox.split(' ').map(Number);
		// The capital stands from the baseline to the cap height, up the page as SVG draws it; a
		// pointed apex reaches a little past it.
		const OVERSHOOT = 0.02;
		expect(Math.abs((top ?? 0) + face.capHeight)).toBeLessThanOrEqual(face.unitsPerEm * OVERSHOOT);
		expect((top ?? 0) + (height ?? 0)).toBeGreaterThanOrEqual(0);
		expect(width).toBeGreaterThan(0);
		expect(minX).toBeLessThan(face.unitsPerEm / 10);
	});

	it('tells the typefaces apart: the same letters draw differently in each', () => {
		const marks = (['sans', 'serif', 'hand'] as const).map((typeface) => {
			const face = faces.get(faceIdOf(typeface, 'regular'));
			if (!face) throw new Error(typeface);
			return faceMark(face, 'Aa').d;
		});
		expect(new Set(marks).size).toBe(3);
	});

	it('is an empty box for text with no ink', () => {
		const face = faces.get(faceIdOf('sans', 'regular'));
		if (!face) throw new Error('the faces hold a sans');
		expect(faceMark(face, ' ').viewBox).toBe('0 0 0 0');
	});
});

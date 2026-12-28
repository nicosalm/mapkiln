import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { Face } from './face';
import { FACE_IDS, FACE_STYLES, type FaceId, faceIdOf, TYPEFACE_FILES, TYPEFACES } from './faces';
import { testFaces } from './testing';

const faces = await testFaces();
const regular = faces.get('kiln-sans-regular');
if (!regular) throw new Error('the regular face is missing');
const glyph = (char: string) => regular.glyphOf(char.codePointAt(0) ?? 0);

describe('faces', () => {
	it('reads every face of every typeface, each with the metrics labels are set by', () => {
		expect([...faces.keys()]).toEqual(FACE_IDS);
		const UNITS: Record<string, number> = { sans: 1000, serif: 1000, hand: 1024, geometric: 1000 };
		for (const typeface of TYPEFACES) {
			for (const style of FACE_STYLES) {
				const face = faces.get(faceIdOf(typeface, style));
				expect(face?.unitsPerEm).toBe(UNITS[typeface]);
				expect(face?.xHeight).toBeGreaterThan((face?.unitsPerEm ?? 0) * 0.4);
				expect(face?.xHeight).toBeLessThan(face?.capHeight ?? 0);
			}
		}
	});

	it('reads a file every style of a typeface is set in once: the hand-lettered face is one face', () => {
		const hand = FACE_STYLES.map((style) => faces.get(faceIdOf('hand', style)));
		for (const face of hand) expect(face).toBe(hand[0]);
		expect(faces.get('kiln-serif-italic')).not.toBe(faces.get('kiln-serif-regular'));
	});

	it('has the glyphs of Latin, Greek and Cyrillic in every face, and none of other scripts', () => {
		for (const face of faces.values()) {
			for (const char of 'AzÆøŁłŠžČΩωЖжё–“”…') {
				expect(face.glyphOf(char.codePointAt(0) ?? 0), `${face.id} ${char}`).toBeGreaterThan(0);
				expect(face.contours(face.glyphOf(char.codePointAt(0) ?? 0)).length).toBeGreaterThan(0);
			}
			for (const char of '漢あא') expect(face.glyphOf(char.codePointAt(0) ?? 0)).toBe(0);
		}
	});

	it('kerns the pairs the font kerns, in every face', () => {
		for (const face of faces.values()) {
			const at = (char: string) => face.glyphOf(char.codePointAt(0) ?? 0);
			expect(face.kerning(at('A'), at('V'))).toBeLessThan(0);
			expect(face.kerning(at('T'), at('o'))).toBeLessThan(0);
			expect(face.kerning(at('H'), at('H'))).toBe(0);
		}
	});

	it('weights its styles: a heavier face sets a word wider, in each typeface that has weights', () => {
		const width = (id: FaceId) => {
			const face = faces.get(id);
			if (!face) throw new Error(id);
			return [...'Gullhaven'].reduce(
				(sum, char) => sum + face.advance(face.glyphOf(char.codePointAt(0) ?? 0)),
				0,
			);
		};
		for (const typeface of ['sans', 'serif'] as const) {
			expect(width(faceIdOf(typeface, 'medium'))).toBeGreaterThan(
				width(faceIdOf(typeface, 'regular')),
			);
			expect(width(faceIdOf(typeface, 'semibold'))).toBeGreaterThan(
				width(faceIdOf(typeface, 'medium')),
			);
		}
	});

	it('outlines a glyph as closed contours whose ink stands where the metrics say', () => {
		const h = regular.box(glyph('H'));
		expect(h.minY).toBe(0);
		expect(Math.abs(h.maxY - regular.capHeight)).toBeLessThanOrEqual(regular.capHeight / 100);
		const g = regular.box(glyph('g'));
		expect(g.minY).toBeLessThan(0);
		// An o has two contours: its outside and its counter.
		expect(regular.contours(glyph('o'))).toHaveLength(2);
		expect(regular.box(glyph(' '))).toEqual({ minX: 0, minY: 0, maxX: 0, maxY: 0 });
	});

	// Regression: the pieces a curve is cut into were counted from `Math.hypot`, which engines
	// may round differently, so two browsers could cut a glyph differently and box its ink
	// differently. `Math.sqrt` is rounded alike everywhere.
	it('cuts curves into pieces without Math.hypot, so every browser cuts them alike', async () => {
		const file = new URL(`../fonts/${TYPEFACE_FILES.sans.regular}`, import.meta.url);
		const bytes = await readFile(file);
		const fresh = new Face(
			'kiln-sans-regular',
			bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
		);
		const hypot = vi.spyOn(Math, 'hypot').mockImplementation(() => {
			throw new Error('Math.hypot was called');
		});
		try {
			for (const char of 'OSga&') {
				const g = fresh.glyphOf(char.codePointAt(0) ?? 0);
				expect(fresh.contours(g)).toEqual(regular.contours(g));
			}
		} finally {
			hypot.mockRestore();
		}
	});

	it('flattens every curve to within a quarter of a font unit of the curve', () => {
		const SAMPLES = 32;
		const nearest = (contours: readonly Float64Array[], x: number, y: number) => {
			let best = Number.POSITIVE_INFINITY;
			for (const contour of contours) {
				const n = contour.length / 2;
				for (let k = 0; k < n; k++) {
					const ax = contour[k * 2] ?? 0;
					const ay = contour[k * 2 + 1] ?? 0;
					const dx = (contour[((k + 1) % n) * 2] ?? 0) - ax;
					const dy = (contour[((k + 1) % n) * 2 + 1] ?? 0) - ay;
					const t = Math.min(
						1,
						Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)),
					);
					best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
				}
			}
			return best;
		};
		for (const char of 'OSga&') {
			const g = glyph(char);
			const contours = regular.contours(g);
			let x = 0;
			let y = 0;
			for (const s of regular.steps(g)) {
				if (s.type === 'Q') {
					for (let k = 0; k <= SAMPLES; k++) {
						const t = k / SAMPLES;
						const u = 1 - t;
						const px = u * u * x + 2 * u * t * s.x1 + t * t * s.x;
						const py = u * u * y + 2 * u * t * s.y1 + t * t * s.y;
						expect(nearest(contours, px, py)).toBeLessThanOrEqual(0.25 + 1e-9);
					}
				}
				if (s.type !== 'Z') {
					x = s.x;
					y = s.y;
				}
			}
		}
	});
});

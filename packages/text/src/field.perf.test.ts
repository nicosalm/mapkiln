// How long glyph fields take to make. Run on demand with `pnpm perf`; results are reported, not
// asserted, because machines vary. The page makes a field the first time a glyph is drawn, on
// its own thread, so this is what a first draw of many glyphs holds the page up by.
import { describe, expect, it } from 'vitest';
import type { FaceId } from './faces';
import { glyphField } from './field';
import { testFaces } from './testing';

/** As the renderer makes them: pixels to the em, and how far the field reaches past the ink. */
const FIELD_EM_PX = 64;
const FIELD_SPREAD_PX = 12;
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const FACES: readonly FaceId[] = ['kiln-sans-regular', 'kiln-serif-regular', 'kiln-hand-regular'];
const REPEATS = 7;

function median(values: number[]): number {
	return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
}

describe.runIf(process.env.PERF)('glyph field timings', () => {
	it('reports the fields of the Latin letters, a face at a time', async () => {
		const faces = await testFaces();
		const rows = FACES.map((id) => {
			const face = faces.get(id);
			if (!face) throw new Error(`the face ${id} is missing`);
			const outlines = [...LETTERS].map((char) =>
				face.contours(face.glyphOf(char.codePointAt(0) ?? 0)),
			);
			const times = Array.from({ length: REPEATS }, () => {
				const started = performance.now();
				for (const contours of outlines) {
					glyphField(contours, FIELD_EM_PX / face.unitsPerEm, FIELD_SPREAD_PX);
				}
				return performance.now() - started;
			});
			return { face: id, glyphs: outlines.length, ms: median(times) };
		});
		process.stdout.write(`${JSON.stringify(rows)}\n`);
		expect(rows).toHaveLength(FACES.length);
	});
});

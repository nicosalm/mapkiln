import type { LabelItem } from '@map/scene';
import { type Face, type FaceSet, faceIdOf, shape } from '@map/text';
import { testFaces } from '@map/text/testing';
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import {
	asSet,
	type NamesView,
	nameStep,
	type PlaceMark,
	READABLE_LETTERS_PX,
	readable,
	readableNames,
} from './readable-names';

const SANS = faceIdOf('sans', 'regular');
/** A village's name on paper, in world meters. */
const EM_M = 23_000;
const MARK_M = 4_000;
/** Zoomed out until the letters of a village's name are a third of what can be read. */
const FAR = READABLE_LETTERS_PX / 3 / (EM_M * 0.486);
const NEAR = FAR * 10;

let faces: FaceSet;
let face: Face;
beforeAll(async () => {
	faces = await testFaces();
	face = faces.get(SANS) as Face;
});

/** A place's name set to the right of its mark, as the engine sets one. */
function nameOf(id: string, text: string, x: number, y: number): LabelItem {
	const scale = EM_M / face.unitsPerEm;
	const setting = shape(face, text, 0);
	const glyphs = new Float64Array(
		setting.glyphs.flatMap((glyph, k) => [
			glyph,
			MARK_M * 2 + (setting.offsets[k] ?? 0) * scale,
			0,
			1,
			0,
		]),
	);
	return {
		id: `label/${id}`,
		provenance: [id],
		key: `${id}@${x},${y}`,
		text,
		x,
		y,
		heightM: 0,
		face: SANS,
		emM: EM_M,
		color: 'symbol',
		glyphs,
		bounds: {
			minX: MARK_M * 2,
			minY: -face.capHeight * scale,
			maxX: MARK_M * 2 + setting.advance * scale,
			maxY: 0,
		},
	};
}

const markOf = (id: string, x: number, y: number): PlaceMark => ({ id, x, y, reachM: MARK_M });
const viewAt = (pixelsPerMeter: number, marks: readonly PlaceMark[]): NamesView => ({
	faces,
	pixelsPerMeter,
	liftPerM: 0,
	marks,
});
const idsOf = (labels: readonly LabelItem[]) => labels.map(({ provenance }) => provenance[0]);
const covers = ({ x, y, bounds }: LabelItem) => ({
	minX: x + bounds.minX,
	minY: y + bounds.minY,
	maxX: x + bounds.maxX,
	maxY: y + bounds.maxY,
});
const meet = (a: ReturnType<typeof covers>, b: ReturnType<typeof covers>) =>
	a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;

describe('names that can be read', () => {
	it('gives back the same list where every name can be read as it is set', () => {
		const labels = [nameOf('holt', 'Holt', 0, 0), nameOf('wick', 'Wick', 0, 60_000)];
		const marks = [markOf('holt', 0, 0), markOf('wick', 0, 60_000)];
		expect(readableNames(labels, viewAt(NEAR, marks))).toBe(labels);
	});

	it('draws a place’s name larger about its mark once it is too small to read', () => {
		const holt = nameOf('holt', 'Holt', 0, 0);
		const [larger] = readableNames([holt], viewAt(FAR, [markOf('holt', 0, 0)]));
		if (!larger) throw new Error('no name is drawn');
		const lettersPx = (larger.emM * face.xHeight * FAR) / face.unitsPerEm;
		expect(lettersPx).toBeCloseTo(READABLE_LETTERS_PX);
		expect(asSet(larger)).toBe(holt);
		expect([larger.x, larger.y]).toEqual([holt.x, holt.y]);
		expect(larger.bounds.maxX / holt.bounds.maxX).toBeCloseTo(larger.emM / holt.emM);
	});

	it('leaves the name of an area as it is set, whatever its size on screen', () => {
		const wood = { ...nameOf('wood', 'Greywood', 0, 0) };
		expect(readableNames([wood], viewAt(FAR, []))).toEqual([wood]);
	});

	it('measures a name in capitals by its capitals, and any other by its small letters', () => {
		const scaleOf = (text: string) =>
			readable(nameOf('a', text, 0, 0), faces, FAR).emM / nameOf('a', text, 0, 0).emM;
		expect(scaleOf('Holt') / scaleOf('HOLT')).toBeCloseTo(face.capHeight / face.xHeight);
	});

	it('gives way to the more important name, and never to a place’s own mark', () => {
		const apart = EM_M * 1.5;
		const labels = [nameOf('city', 'Aldermoor', 0, 0), nameOf('hamlet', 'Holt', 0, apart)];
		const marks = [markOf('city', 0, 0), markOf('hamlet', 0, apart)];
		expect(idsOf(readableNames(labels, viewAt(NEAR, marks)))).toEqual(['city', 'hamlet']);
		expect(idsOf(readableNames(labels, viewAt(FAR, marks)))).toEqual(['city']);
	});

	it('never draws one enlarged name over another, or over another place’s mark', () => {
		const place = fc.record({
			x: fc.integer({ min: -40, max: 40 }),
			y: fc.integer({ min: -20, max: 20 }),
			text: fc.constantFrom('Holt', 'Wick', 'Aldermoor', 'Stonebridge'),
		});
		const zoom = fc.double({ min: 1, max: 12, noNaN: true });
		fc.assert(
			fc.property(
				fc.uniqueArray(place, { maxLength: 30, selector: ({ x, y }) => `${x},${y}` }),
				zoom,
				(places, closer) => {
					const at = places.map(({ x, y, text }, k) => ({
						id: `p${k}`,
						text,
						x: x * 20_000,
						y: y * 20_000,
					}));
					const labels = at.map(({ id, text, x, y }) => nameOf(id, text, x, y));
					const marks = at.map(({ id, x, y }) => markOf(id, x, y));
					const drawn = readableNames(labels, viewAt(FAR * closer, marks));
					// Names already at their set size are the engine's to keep apart.
					const larger = drawn.filter((label) => asSet(label) !== label);
					for (const label of larger) {
						const own = label.provenance[0];
						for (const other of drawn) {
							if (other !== label) expect(meet(covers(label), covers(other))).toBe(false);
						}
						for (const { id, x, y, reachM } of marks) {
							const box = {
								minX: x - reachM,
								minY: y - reachM,
								maxX: x + reachM,
								maxY: y + reachM,
							};
							if (id !== own) expect(meet(covers(label), box)).toBe(false);
						}
					}
					// The most important name is always drawn, unless it would hide another place.
					const [first] = readableNames(labels.slice(0, 1), viewAt(FAR * closer, marks));
					if (first) expect(idsOf(drawn)[0]).toBe('p0');
				},
			),
		);
	});

	it('works names out at steps of the zoom, never at a closer scale than the view’s', () => {
		fc.assert(
			fc.property(fc.double({ min: 1e-6, max: 1e-2, noNaN: true }), (ppm) => {
				const step = nameStep(ppm);
				expect(step).toBeLessThanOrEqual(ppm * (1 + 1e-9));
				expect(step * 1.1).toBeGreaterThan(ppm);
			}),
		);
	});
});

import type { LabelItem } from '@map/scene';
import { type Face, type FaceSet, faceIdOf, shape } from '@map/text';
import { testFaces } from '@map/text/testing';
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import {
	HOME_MAGNIFICATION,
	LAST_NAMES_MAGNIFICATION,
	METERS_PER_MM,
	OVERVIEW_BELOW_MAGNIFICATION,
} from './config';
import {
	asSet,
	LEAST_CAPS_SCREEN_PX,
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
/** The map draws a name at full strength from this size. */
const WHOLE_CAP_PX = 5;
/** How tall a capital is, as a share of the em. */
const CAP_OF_EM = 0.66;
/** The scale at which a village's name has capitals this tall. */
const scaleOfCaps = (px: number) => px / (EM_M * CAP_OF_EM);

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
const viewAt = (
	pixelsPerMeter: number,
	marks: readonly PlaceMark[],
	pixelRatio = 1,
): NamesView => ({
	faces,
	pixelsPerMeter,
	pixelRatio,
	wholeCapPx: WHOLE_CAP_PX,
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
		expect(lettersPx).toBeCloseTo(READABLE_LETTERS_PX, 1);
		expect(asSet(larger)).toBe(holt);
		expect([larger.x, larger.y]).toEqual([holt.x, holt.y]);
		expect(larger.bounds.maxX / holt.bounds.maxX).toBeCloseTo(larger.emM / holt.emM);
		// Drawn at the least of it, it is as large as the map sets it.
		expect(larger.held?.pixelsPerMeter).toBe(FAR);
		expect(larger.emM * (larger.held?.least ?? 0)).toBeCloseTo(holt.emM);
	});

	// Regression: zoomed out, a capital's name was no larger than a village's, and a size set by hand was lost.
	it('keeps a more important name larger where it enlarges both, though less so than on paper', () => {
		const VILLAGE_PT = 6.5;
		const CAPITAL_PT = 9.5;
		const enlargedEm = (sizePt: number) =>
			readable(
				{ ...nameOf('a', 'Holt', 0, 0), emM: (sizePt * METERS_PER_MM * 25.4) / 72 },
				faces,
				FAR,
			).emM;
		const ratio = enlargedEm(CAPITAL_PT) / enlargedEm(VILLAGE_PT);
		expect(ratio).toBeGreaterThan(1.2);
		expect(ratio).toBeLessThan(CAPITAL_PT / VILLAGE_PT);
	});

	// Regression: on a standard display the names of roads and small forests showed as smudges.
	it('leaves out the name of an area until it is large enough to read', () => {
		const wood = nameOf('wood', 'Greywood', 0, 0);
		const readFrom = scaleOfCaps(LEAST_CAPS_SCREEN_PX);
		expect(readableNames([wood], viewAt(readFrom * 0.98, []))).toEqual([]);
		const labels = [wood];
		expect(readableNames(labels, viewAt(readFrom * 1.02, []))).toBe(labels);
	});

	it('shows the name of an area sooner on a sharp display, and only at full strength', () => {
		const wood = nameOf('wood', 'Greywood', 0, 0);
		const wholeFrom = scaleOfCaps(WHOLE_CAP_PX);
		expect(readableNames([wood], viewAt(wholeFrom * 1.02, [], 1))).toEqual([]);
		for (const pixelRatio of [1.25, 2, 3]) {
			expect(readableNames([wood], viewAt(wholeFrom * 1.02, [], pixelRatio))).toEqual([wood]);
			expect(readableNames([wood], viewAt(wholeFrom * 0.98, [], pixelRatio))).toEqual([]);
		}
	});

	// Regression: a name too small to be drawn could still push out the name of a town.
	it('does not let a name that is too small to read push out a place’s name', () => {
		const marks = [markOf('holt', 0, 0)];
		const holt = nameOf('holt', 'Holt', 0, 0);
		const fen = nameOf('fen', 'Greyfen', EM_M * 2, 0);
		expect(idsOf(readableNames([fen, holt], viewAt(NEAR, marks)))).toEqual(['fen', 'holt']);
		expect(idsOf(readableNames([fen, holt], viewAt(FAR, marks)))).toEqual(['holt']);
	});

	it('returns every name unchanged until the fonts have loaded', () => {
		const labels = [nameOf('wood', 'Greywood', 0, 0), nameOf('holt', 'Holt', 0, 60_000)];
		const unread = { ...viewAt(FAR, [markOf('holt', 0, 60_000)]), faces: undefined };
		expect(readableNames(labels, unread)).toBe(labels);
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

	describe('zooming in', () => {
		const METERS_PER_PT = (METERS_PER_MM * 25.4) / 72;
		/** Every size here can be read at this scale, and none is large on screen. */
		const READ_AT = 8.5 / (6 * METERS_PER_PT * CAP_OF_EM);
		const RANGE_PT = 9;
		const RIVER_PT = 7.5;
		const FOREST_PT = 6.5;
		const ROAD_PT = 5.5;
		const sizedNames = (...sizes: number[]) =>
			sizes.map((sizePt, k) => ({
				...nameOf(`${sizePt}`, 'Greywood', 0, k * 400_000),
				emM: sizePt * METERS_PER_PT,
			}));
		const shownAt = (magnification: number, ...sizes: number[]) =>
			idsOf(readableNames(sizedNames(...sizes), { ...viewAt(READ_AT, []), magnification })).map(
				Number,
			);

		// Regression: in a small world every name appeared at once where the overview ended.
		it('shows names in turn, the largest first', () => {
			const all = [RANGE_PT, RIVER_PT, FOREST_PT, ROAD_PT];
			expect(shownAt(OVERVIEW_BELOW_MAGNIFICATION, ...all)).toEqual([RANGE_PT]);
			expect(shownAt(1.9, ...all)).toEqual([RANGE_PT, RIVER_PT]);
			expect(shownAt(2.2, ...all)).toEqual([RANGE_PT, RIVER_PT, FOREST_PT]);
			expect(shownAt(LAST_NAMES_MAGNIFICATION, ...all)).toEqual(all);
		});

		it('never takes a name away again', () => {
			const size = fc.double({ min: 5, max: 16, noNaN: true });
			const zoom = fc.double({ min: 1, max: 16, noNaN: true });
			fc.assert(
				fc.property(size, zoom, zoom, (sizePt, a, b) => {
					const [far, near] = [Math.min(a, b), Math.max(a, b)];
					if (shownAt(far, sizePt).length > 0) expect(shownAt(near, sizePt)).toHaveLength(1);
				}),
			);
		});

		it('shows every name from where a blank world opens, at any step of the zoom', () => {
			const step = nameStep(HOME_MAGNIFICATION);
			expect(shownAt(step, 5, ROAD_PT, FOREST_PT)).toEqual([5, ROAD_PT, FOREST_PT]);
		});

		it('shows a name that is large on screen at once, as in a small world', () => {
			const view = { ...viewAt(READ_AT * 2, []), magnification: 1 };
			expect(readableNames(sizedNames(ROAD_PT), view)).toHaveLength(1);
		});

		it('shows every name at once on a map with no overview', () => {
			expect(readableNames(sizedNames(RANGE_PT, ROAD_PT), viewAt(READ_AT, []))).toHaveLength(2);
		});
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

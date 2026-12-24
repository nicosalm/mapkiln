import { type AreaLabelStyle, inkStyle, type LabelStyle } from '@map/packs';
import {
	type Bounds,
	GLYPH_STRIDE,
	type LabelItem,
	type LineItem,
	type MarkItem,
	markReachM,
} from '@map/scene';
import { faceIdOf } from '@map/text';
import { testFaces } from '@map/text/testing';
import type { Path64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	type AreaGround,
	AreaLabelCache,
	type AreaName,
	type AreaSetting,
	areaLabels,
	areaSizePt,
	overviewRules,
} from './area-labels';
import { type AreaShape, depthAt, roomOf } from './area-room';
import {
	boxRound,
	type Crossings,
	type LabelView,
	MM_PER_PT,
	meetsBox,
	type PlacesRound,
} from './label-room';
import { gatherCrossings, LabelCache } from './labels';
import { markShapes, PointCache, type PointStanding, pointMarks } from './points';
import { FRAME, METERS_PER_MM } from './test-fixtures';
import { boxesMeet, inkBoxes } from './test-labels';

const faces = await testFaces();
const MM = METERS_PER_MM;
const EXTENT: Bounds = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };
const VIEW: LabelView = { metersPerMm: MM, liftPerM: 0, extent: EXTENT };
const { labels: style } = inkStyle;
const shapesOf = markShapes(inkStyle.symbols, MM);
/** Two glyphs' places may differ by this much where arithmetic rounds. */
const ROUNDING_M = 1e-6;
const LEVEL_GROUND: AreaGround = { heightAt: () => 0, tiles: new Map(), readFor: () => EXTENT };

/** A class of area every test sets, by its rule: spaced capitals, as land's names are. */
const LAND_CLASS = 'area';
const land = style.areas[LAND_CLASS] as AreaLabelStyle;

/** A polygon's ring in world units, from points given in millimeters on paper. */
function ringOf(points: readonly (readonly [number, number])[]): Path64 {
	return points.map(([x, y]) => ({ x: (x * MM) / FRAME.quantumM, y: (y * MM) / FRAME.quantumM }));
}

function shapeOf(rings: readonly Path64[], key = JSON.stringify(rings)): AreaShape {
	const xs = rings.flatMap((ring) => ring.map(({ x }) => x * FRAME.quantumM));
	const ys = rings.flatMap((ring) => ring.map(({ y }) => y * FRAME.quantumM));
	return {
		key,
		rings,
		bounds: {
			minX: Math.min(...xs),
			minY: Math.min(...ys),
			maxX: Math.max(...xs),
			maxY: Math.max(...ys),
		},
	};
}

/** An area of a class, its name holding on at a point given in millimeters. */
function area(
	id: string,
	text: string,
	points: readonly (readonly [number, number])[],
	at: readonly [number, number],
	classId = LAND_CLASS,
): AreaName {
	return {
		id,
		text,
		classId,
		shape: shapeOf([ringOf(points)]),
		x: at[0] * MM,
		y: at[1] * MM,
		water: false,
	};
}

/** A rectangle given in millimeters. */
function box(minX: number, minY: number, maxX: number, maxY: number): [number, number][] {
	return [
		[minX, minY],
		[maxX, minY],
		[maxX, maxY],
		[minX, maxY],
	];
}

function set(
	names: readonly AreaName[],
	{
		marks = [],
		labels = [],
		rules = style,
		ground = LEVEL_GROUND,
		view = VIEW,
		cache = new AreaLabelCache(),
		crossings,
		beside,
		setting,
	}: {
		marks?: readonly MarkItem[];
		labels?: readonly LabelItem[];
		rules?: LabelStyle;
		ground?: AreaGround;
		view?: LabelView;
		cache?: AreaLabelCache;
		crossings?: Crossings;
		beside?: readonly PlacesRound[];
		setting?: AreaSetting;
	} = {},
): LabelItem[] {
	return areaLabels(
		names,
		{ marks, labels, ...(beside ? { beside } : {}) },
		rules,
		faces,
		view,
		ground,
		FRAME.quantumM,
		cache,
		crossings,
		undefined,
		setting,
	).items;
}

/** A road on level ground through points given in millimeters. */
function road(id: string, points: readonly (readonly [number, number])[]): LineItem {
	return {
		id,
		provenance: [id],
		key: JSON.stringify(points),
		look: { widthM: 0.17 * MM, color: 'symbol' },
		runs: [
			{
				points: Float64Array.from(points.flatMap(([x, y]) => [x * MM, y * MM])),
				heightsM: new Float32Array(points.length),
				fromM: 0,
			},
		],
	};
}

/** The roads names keep off, gathered as a derive gathers them, into a cache kept across calls. */
function roadsOf(lines: readonly LineItem[], cache = new LabelCache()): Crossings {
	return gatherCrossings({ lines, courses: [] }, VIEW, cache);
}

/** How far a label's ink reaches up and down the page from a level line at `y` millimeters: whether the line passes through it. */
function inkStraddles(label: LabelItem, y: number): boolean {
	const ys = inkCorners(label).map((corner) => corner.y);
	return Math.min(...ys) < y * MM && Math.max(...ys) > y * MM;
}

/** A village at a point given in millimeters. */
function village(id: string, x: number, y: number): PointStanding {
	return { id, kind: 'settlement', classId: 'village', x: x * MM, y: y * MM };
}

/** A name taken before: a box of the page about a point given in millimeters. */
function takenName(id: string, x: number, y: number): LabelItem {
	const halfM = 3 * MM;
	return {
		id: `label/${id}`,
		provenance: [id],
		key: `${x},${y}`,
		text: 'Holt',
		x: x * MM,
		y: y * MM,
		heightM: 0,
		face: 'kiln-sans-regular',
		emM: MM,
		color: 'symbol',
		glyphs: new Float64Array(),
		bounds: { minX: -halfM, minY: -halfM / 2, maxX: halfM, maxY: halfM / 2 },
	};
}

/** Each glyph of a label: its origin on the page and the way its baseline runs. */
function glyphsOf({ x, y, heightM, glyphs }: LabelItem, liftPerM = 0) {
	const out: { glyph: number; x: number; y: number; ux: number; uy: number }[] = [];
	for (let at = 0; at < glyphs.length; at += GLYPH_STRIDE) {
		out.push({
			glyph: glyphs[at] ?? 0,
			x: x + (glyphs[at + 1] ?? 0),
			y: y - heightM * liftPerM + (glyphs[at + 2] ?? 0),
			ux: glyphs[at + 3] ?? 0,
			uy: glyphs[at + 4] ?? 0,
		});
	}
	return out;
}

/** The corners of each glyph's ink, turned the way it runs, on the page. */
function inkCorners(label: LabelItem): { x: number; y: number }[] {
	const face = faces.get(label.face as ReturnType<typeof faceIdOf>);
	if (!face) throw new Error('no face');
	const scale = label.emM / face.unitsPerEm;
	return glyphsOf(label).flatMap(({ glyph, x, y, ux, uy }) => {
		const ink = face.box(glyph);
		if (ink.maxX <= ink.minX) return [];
		return [
			[ink.minX, ink.minY],
			[ink.maxX, ink.minY],
			[ink.maxX, ink.maxY],
			[ink.minX, ink.maxY],
		].map(([along = 0, up = 0]) => ({
			x: x + along * scale * ux + up * scale * uy,
			y: y + along * scale * uy - up * scale * ux,
		}));
	});
}

/** How steeply a label runs from its first glyph's origin to its last's, as climb for each step across. */
function climb(label: LabelItem): number {
	const glyphs = glyphsOf(label);
	const first = glyphs[0];
	const last = glyphs[glyphs.length - 1];
	if (!first || !last) return 0;
	return Math.abs((last.y - first.y) / (last.x - first.x));
}

function sizePt(label: LabelItem): number {
	return label.emM / MM_PER_PT / MM;
}

describe('names across areas', () => {
	const LONG = box(-40, -6, 40, 6);

	it('run level along the middle of a long area, spaced out in capitals, read left to right', () => {
		const [label] = set([area('a', 'Hyrule Field', LONG, [0, 0])]);
		if (!label) throw new Error('no label');
		expect(label.text).toBe('HYRULE FIELD');
		const glyphs = glyphsOf(label);
		for (const { ux, uy } of glyphs) {
			expect(ux).toBeGreaterThan(0);
			expect(Math.abs(uy)).toBeLessThan(ROUNDING_M);
		}
		// About the middle, across and along.
		expect(Math.abs(label.y)).toBeLessThan(MM);
		expect(Math.abs(label.x)).toBeLessThan(MM);
		// Spaced out: wider apart than the face sets its letters.
		const face = faces.get(label.face as ReturnType<typeof faceIdOf>);
		const scale = label.emM / (face?.unitsPerEm ?? 1);
		const first = glyphs[0];
		const second = glyphs[1];
		const advance = (face?.advance(first?.glyph ?? 0) ?? 0) * scale;
		expect((second?.x ?? 0) - (first?.x ?? 0)).toBeGreaterThan(
			advance + land.trackingEm.least * label.emM * 0.99,
		);
	});

	it('keep their ink inside their area, by its inset', () => {
		const name = area('a', 'Hyrule Field', LONG, [0, 0]);
		const [label] = set([name]);
		if (!label) throw new Error('no label');
		const room = roomOf(name.shape, FRAME.quantumM, MM / 10);
		for (const corner of inkCorners(label)) {
			expect(depthAt(room, corner.x, corner.y)).toBeGreaterThan(0);
		}
	});

	it('follow the way an area lies, no steeper than their style allows', () => {
		const slanted = [
			[-40, -26],
			[40, 14],
			[40, 26],
			[-40, -14],
		] as const;
		const steep = { ...land, steepest: 0.8 };
		const [following] = set([area('a', 'Hyrule Field', slanted, [0, 0])], {
			rules: { ...style, areas: { ...style.areas, [LAND_CLASS]: steep } },
		});
		if (!following) throw new Error('no label');
		expect(Math.abs(climb(following) - 0.5)).toBeLessThan(0.1);
		const level = { ...land, steepest: 0.15 };
		const [held] = set([area('a', 'Hyrule Field', slanted, [0, 0])], {
			rules: { ...style, areas: { ...style.areas, [LAND_CLASS]: level } },
		});
		if (held) expect(climb(held)).toBeLessThanOrEqual(0.15 + ROUNDING_M);
	});

	it('bend along one gentle arc through a bowed area, turning one way only', () => {
		// A bow of an area, its middle 8 mm above its ends.
		const bow: [number, number][] = [];
		const STEPS = 24;
		for (let k = 0; k <= STEPS; k++) {
			const x = -40 + (80 * k) / STEPS;
			bow.push([x, -6 - 8 * (1 - (x / 40) ** 2)]);
		}
		for (let k = STEPS; k >= 0; k--) {
			const x = -40 + (80 * k) / STEPS;
			bow.push([x, 6 - 8 * (1 - (x / 40) ** 2)]);
		}
		const arched = { ...land, bend: 0.1 };
		const [label] = set([area('a', 'Hyrule Field', bow, [0, -8])], {
			rules: { ...style, areas: { ...style.areas, [LAND_CLASS]: arched } },
		});
		if (!label) throw new Error('no label');
		const turns = glyphsOf(label).map(({ uy }) => uy);
		// Climbing at its west end, falling at its east: it arches as its area does.
		expect(turns[0]).toBeLessThan(0);
		expect(turns[turns.length - 1]).toBeGreaterThan(0);
		for (let k = 1; k < turns.length; k++) {
			expect(turns[k] ?? 0).toBeGreaterThanOrEqual((turns[k - 1] ?? 0) - ROUNDING_M);
		}
	});

	it('are sized by how large their area is, between their style’s least and most, in half points', () => {
		const sizes = [6, 20, 60].map((half) => {
			const [label] = set([area('a', 'Mere', box(-half, -half, half, half), [0, 0])]);
			return label ? sizePt(label) : 0;
		});
		expect(sizes[0]).toBeCloseTo(land.sizePt.least, 6);
		expect(sizes[2]).toBeCloseTo(land.sizePt.most, 6);
		expect(sizes[1] ?? 0).toBeGreaterThan(sizes[0] ?? 0);
		expect(sizes[1] ?? 0).toBeLessThan(sizes[2] ?? 0);
		for (const size of sizes) expect(size * 2).toBeCloseTo(Math.round(size * 2), 6);
		expect(areaSizePt(land, 0, MM)).toBe(land.sizePt.least);
	});

	it('run on past a small area’s ends by their style’s share, and are not set where even that is too short', () => {
		const WIDE_MM = 17;
		const small = box(-WIDE_MM / 2, -4, WIDE_MM / 2, 4);
		const [label] = set([area('a', 'Hyrule Field', small, [0, 0])]);
		if (!label) throw new Error('no label');
		const xs = inkCorners(label).map(({ x }) => x);
		const spanM = Math.max(...xs) - Math.min(...xs);
		expect(spanM).toBeGreaterThan(WIDE_MM * MM);
		expect(spanM).toBeLessThanOrEqual(WIDE_MM * MM * (1 + (land.overflow ?? 0)));
		expect(set([area('a', 'Hyrule Field', box(-3, -4, 3, 4), [0, 0])])).toEqual([]);
		const none = { ...land, overflow: 0 };
		expect(
			set([area('a', 'Hyrule Field', small, [0, 0])], {
				rules: { ...style, areas: { ...style.areas, [LAND_CLASS]: none } },
			}),
		).toEqual([]);
	});

	describe('of a class that shrinks', () => {
		const FOREST = 'forest';
		const forest = style.areas[FOREST] as AreaLabelStyle;
		const smallest = forest.smallest?.sizePt ?? 0;
		const HALF_HIGH_MM = 4;
		const greywood = (wideMm: number, classId = FOREST) =>
			set([
				area(
					'a',
					'Greywood',
					box(-wideMm / 2, -HALF_HIGH_MM, wideMm / 2, HALF_HIGH_MM),
					[0, 0],
					classId,
				),
			])[0];

		it('keep their own size where their area holds them', () => {
			const label = greywood(20);
			expect(label && sizePt(label)).toBeCloseTo(forest.sizePt.least, 6);
		});

		it('are set smaller a step at a time where their area has no room, inside it, in half points', () => {
			const WIDE_MM = 14;
			const label = greywood(WIDE_MM);
			if (!label) throw new Error('no label');
			expect(sizePt(label)).toBeLessThan(forest.sizePt.least);
			expect(sizePt(label)).toBeGreaterThanOrEqual(smallest);
			expect(sizePt(label) * 2).toBeCloseTo(Math.round(sizePt(label) * 2), 6);
			for (const { x } of inkCorners(label)) {
				expect(Math.abs(x)).toBeLessThanOrEqual((WIDE_MM / 2 - forest.insetMm) * MM);
			}
			// Hills step from 6 pt to 5.1, which is set at 5.
			const hills = greywood(12, 'hills');
			expect(hills && sizePt(hills)).toBeCloseTo(5, 6);
		});

		it('run on past a small area’s ends at their smallest, straight, where even that has no room', () => {
			const WIDE_MM = 6;
			const label = greywood(WIDE_MM);
			if (!label) throw new Error('no label');
			expect(sizePt(label)).toBeGreaterThanOrEqual(smallest);
			const xs = inkCorners(label).map(({ x }) => x);
			expect(Math.min(...xs)).toBeLessThan((-WIDE_MM / 2) * MM);
			expect(Math.max(...xs)).toBeGreaterThan((WIDE_MM / 2) * MM);
			const [first, ...rest] = glyphsOf(label);
			for (const { ux, uy } of rest) {
				expect(ux).toBeCloseTo(first?.ux ?? 0, 9);
				expect(uy).toBeCloseTo(first?.uy ?? 0, 9);
			}
		});

		// Regression: the steps went from 6.5 pt to 5.5 and then past 5, so 5 pt was never tried.
		it('are tried at their style’s smallest, inside their area, before they run on', () => {
			const WIDE_MM = 10;
			const label = greywood(WIDE_MM);
			if (!label) throw new Error('no label');
			expect(sizePt(label)).toBeCloseTo(smallest, 6);
			for (const { x } of inkCorners(label)) {
				expect(Math.abs(x)).toBeLessThanOrEqual((WIDE_MM / 2 - forest.insetMm) * MM);
			}
		});

		/** A band this thick bent into a V this wide, its point down the page. */
		const chevron = (wideMm: number, thickMm = 3, dropMm = 4): [number, number][] => [
			[-wideMm / 2, 0],
			[0, dropMm],
			[wideMm / 2, 0],
			[wideMm / 2, thickMm],
			[0, dropMm + thickMm],
			[-wideMm / 2, thickMm],
		];
		const straight = (label: LabelItem) => {
			const [first, ...rest] = glyphsOf(label);
			return rest.every(
				({ ux, uy }) =>
					Math.abs(ux - (first?.ux ?? 0)) < ROUNDING_M &&
					Math.abs(uy - (first?.uy ?? 0)) < ROUNDING_M,
			);
		};

		// Regression: a name too long for its area ran on only along a line that stayed in the
		// area's room end to end, which no straight line does through a bent area, so it was not set.
		it('run on past a small area’s ends at their smallest whatever its shape', () => {
			const WIDE_MM = 8;
			const [label] = set([area('a', 'Greywood', chevron(WIDE_MM), [0, 4], FOREST)]);
			if (!label) throw new Error('no label');
			expect(sizePt(label)).toBeCloseTo(smallest, 6);
			expect(straight(label)).toBe(true);
			const xs = inkCorners(label).map(({ x }) => x);
			expect(Math.min(...xs)).toBeLessThan((-WIDE_MM / 2) * MM);
			expect(Math.max(...xs)).toBeGreaterThan((WIDE_MM / 2) * MM);
		});

		// Regression: a name as long as its area allows, in an area no line through which holds it,
		// was not set, though its area was long enough for it.
		it('hang past their area’s edge at their smallest where no line through it holds them', () => {
			const WIDE_MM = 16;
			const shape = area('a', 'Greywood', chevron(WIDE_MM), [0, 4], FOREST);
			const [label] = set([shape]);
			if (!label) throw new Error('no label');
			expect(sizePt(label)).toBeCloseTo(smallest, 6);
			expect(straight(label)).toBe(true);
			const room = roomOf(shape.shape, FRAME.quantumM, MM / 10);
			expect(inkCorners(label).some(({ x, y }) => depthAt(room, x, y) === 0)).toBe(true);
		});

		it('are never smaller than their style’s smallest', () => {
			for (const wideMm of [3, 5, 8, 11, 14, 17, 25, 40]) {
				const label = greywood(wideMm);
				if (label) expect(sizePt(label)).toBeGreaterThanOrEqual(smallest);
			}
		});
	});

	it('stand as near where they hold on as their area lets them', () => {
		const west = set([area('a', 'Mere', LONG, [-25, 0])]);
		const east = set([area('a', 'Mere', LONG, [25, 0])]);
		expect(west[0]?.x ?? 0).toBeLessThan(-15 * MM);
		expect(east[0]?.x ?? 0).toBeGreaterThan(15 * MM);
	});

	it('lift a name over land by its ground’s height, and leave one over water at the water’s level', () => {
		const ground: AreaGround = { ...LEVEL_GROUND, heightAt: () => 1_000 };
		const view = { ...VIEW, liftPerM: 2 };
		const [lifted] = set([area('a', 'Mere', LONG, [0, 0])], { ground, view });
		expect(lifted?.heightM).toBe(1_000);
		const [afloat] = set([{ ...area('a', 'Mere', LONG, [0, 0]), water: true }], { ground, view });
		expect(afloat?.heightM).toBe(0);
	});

	it('keep off a road that would run along them, where their area has room elsewhere', () => {
		const WIDE = box(-40, -14, 40, 14);
		const name = area('a', 'Long Heath', WIDE, [0, 0]);
		const [alone] = set([name]);
		expect(alone && inkStraddles(alone, 0)).toBe(true);
		const along = roadsOf([
			road('r', [
				[-45, 0],
				[45, 0],
			]),
		]);
		const [kept] = set([name], { crossings: along });
		expect(kept).toBeDefined();
		expect(kept && inkStraddles(kept, 0)).toBe(false);
	});

	it('still cross a road that runs across them', () => {
		const WIDE = box(-40, -14, 40, 14);
		const name = area('a', 'Long Heath', WIDE, [0, 0]);
		const [alone] = set([name]);
		const across = roadsOf([
			road('r', [
				[2, -20],
				[2, 20],
			]),
		]);
		expect(set([name], { crossings: across })).toEqual([alone]);
	});

	it('run along a road where nothing else holds them, rather than not at all', () => {
		const name = area('a', 'Heath', box(-40, -3, 40, 3), [0, 0]);
		const along = roadsOf([
			road('r', [
				[-45, 0],
				[45, 0],
			]),
		]);
		const [kept] = set([name], { crossings: along });
		expect(kept).toBeDefined();
		expect(kept && inkStraddles(kept, 0)).toBe(true);
	});

	it('are set again as roads come and go near them, as they would be afresh', () => {
		const WIDE = box(-40, -14, 40, 14);
		const names = [area('a', 'Long Heath', WIDE, [0, 0])];
		const cache = new AreaLabelCache();
		const roads = new LabelCache();
		const steps: LineItem[][] = [
			[],
			[
				road('r', [
					[-45, 0],
					[45, 0],
				]),
			],
			[
				road('r', [
					[-45, 0],
					[45, 0],
				]),
				road('s', [
					[-45, 6],
					[45, 6],
				]),
			],
			[
				road('s', [
					[-45, 6],
					[45, 6],
				]),
			],
			[],
			[
				road('t', [
					[30, -20],
					[30, 20],
				]),
			],
		];
		for (const lines of steps) {
			const kept = set(names, { cache, crossings: roadsOf(lines, roads) });
			const fresh = set(names, { crossings: roadsOf(lines) });
			expect(kept).toEqual(fresh);
		}
	});

	it('keep clear of every mark and every name set before them, and of one another', () => {
		const at = fc.tuple(fc.integer({ min: -30, max: 30 }), fc.integer({ min: -15, max: 15 }));
		fc.assert(
			fc.property(
				fc.array(at, { maxLength: 6 }),
				fc.array(at, { maxLength: 3 }),
				fc.array(fc.tuple(at, fc.integer({ min: 8, max: 25 }), fc.integer({ min: 5, max: 12 })), {
					minLength: 1,
					maxLength: 4,
				}),
				(villages, names, areas) => {
					const marks = pointMarks(
						villages.map(([x, y], k) => village(`v${k}`, x, y)),
						shapesOf,
						() => 0,
						new PointCache(),
					);
					const taken = names.map(([x, y], k) => takenName(`n${k}`, x, y));
					const labels = set(
						areas.map(([[x, y], w, h], k) =>
							area(
								`a${k}`,
								k % 2 ? 'Greywood' : 'The Long Heath',
								box(x - w, y - h, x + w, y + h),
								[x, y],
							),
						),
						{ marks, labels: taken },
					);
					const spacing = style.spacingMm * MM;
					for (const label of labels) {
						for (const corner of inkCorners(label)) {
							for (const mark of marks) {
								const reach = markReachM(mark);
								expect(Math.hypot(corner.x - mark.x, corner.y - mark.y)).toBeGreaterThanOrEqual(
									reach,
								);
							}
							for (const name of taken) {
								const inside =
									corner.x > name.x + name.bounds.minX - spacing &&
									corner.x < name.x + name.bounds.maxX + spacing &&
									corner.y > name.y + name.bounds.minY - spacing &&
									corner.y < name.y + name.bounds.maxY + spacing;
								expect(inside).toBe(false);
							}
						}
					}
				},
			),
			{ numRuns: 60 },
		);
	});

	describe('set before names beside marks', () => {
		const WIDE = box(-40, -6, 40, 6);
		const name = area('a', 'Hyrule Field', WIDE, [0, 0]);
		const spacing = style.spacingMm * MM;
		/** A name beside a mark that stands nowhere near, its places boxes of the page. */
		const placesFor = (id: string, places: readonly Bounds[]): PlacesRound => ({
			id,
			markId: `point/${id}`,
			places: places.map((box) => ({ box, outside: false })),
			covers: boxRound(places),
		});
		const glyphsOf = (beside: readonly PlacesRound[] = []) => {
			const { items, boxes } = areaLabels(
				[name],
				{ marks: [], labels: [], beside },
				style,
				faces,
				VIEW,
				LEVEL_GROUND,
				FRAME.quantumM,
				new AreaLabelCache(),
			);
			return { label: items[0], boxes: (items[0] && boxes.get(items[0].id)) ?? [] };
		};

		it('leave each a place where their area has room for them elsewhere', () => {
			const alone = glyphsOf();
			const first = alone.boxes[0];
			const last = alone.boxes[alone.boxes.length - 1];
			if (!first || !last) throw new Error('no label');
			// Two places, under the name's first glyph and its last as it stands alone.
			const places = [first, last];
			const { label, boxes } = glyphsOf([placesFor('v', places)]);
			expect(label).toBeDefined();
			expect(label?.key).not.toBe(alone.label?.key);
			const left = places.filter((place) => !boxes.some((box) => meetsBox(place, box, spacing)));
			expect(left.length).toBeGreaterThan(0);
		});

		it('are set where they would be where every place they could take leaves none', () => {
			const alone = glyphsOf();
			const everywhere = placesFor('w', [
				{ minX: -50 * MM, minY: -10 * MM, maxX: 50 * MM, maxY: 10 * MM },
			]);
			expect(glyphsOf([everywhere]).label).toEqual(alone.label);
		});

		it('leave be a name whose places past the world’s edge or under another mark it never takes', () => {
			const alone = glyphsOf();
			const [first] = alone.boxes;
			if (!first) throw new Error('no label');
			const past: PlacesRound = {
				...placesFor('v', [first]),
				places: [{ box: first, outside: true }],
			};
			expect(glyphsOf([past]).label).toEqual(alone.label);
		});
	});

	it('are set alike whatever order their areas come in', () => {
		const names = [
			area('a', 'Hyrule Field', box(-40, -10, 0, 10), [-20, 0]),
			area('b', 'Greywood', box(-10, -8, 30, 8), [10, 0]),
			area('c', 'The Long Heath', box(-30, -12, 30, 12), [0, 0]),
		];
		const forward = set(names).map(({ id, key }) => `${id} ${key}`);
		const backward = set([...names].reverse()).map(({ id, key }) => `${id} ${key}`);
		expect(new Set(backward)).toEqual(new Set(forward));
	});

	it('keep each name as it was while nothing it read has changed, and set it afresh where something has', () => {
		const cache = new AreaLabelCache();
		const names = [
			area('a', 'Hyrule Field', box(-60, -10, -20, 10), [-40, 0]),
			area('b', 'Greywood', box(20, -10, 60, 10), [40, 0]),
		];
		const first = set(names, { cache });
		expect(cache.worked).toBe(2);
		const again = set(names, { cache });
		expect(again).toEqual(first);
		expect(again[0]).toBe(first[0]);
		expect(cache.worked).toBe(0);
		// A village put by the second name sets that one afresh, and leaves the first as it was.
		const marks = pointMarks([village('v', 40, 0)], shapesOf, () => 0, new PointCache());
		const after = set(names, { cache, marks });
		expect(cache.worked).toBe(1);
		expect(after.find(({ id }) => id === 'label/a')).toBe(first[0]);
	});

	const at = fc.tuple(fc.integer({ min: -60, max: 60 }), fc.integer({ min: -30, max: 30 }));
	const change = fc.oneof(
		fc.record({ kind: fc.constant('mark' as const), k: fc.nat(3), at }),
		fc.record({ kind: fc.constant('name' as const), k: fc.nat(2), at }),
		fc.record({
			kind: fc.constant('area' as const),
			k: fc.nat(3),
			at,
			w: fc.integer({ min: 2, max: 30 }),
		}),
		fc.record({
			kind: fc.constant('class' as const),
			k: fc.nat(3),
			classId: fc.constantFrom(LAND_CLASS, 'forest', 'hills'),
		}),
		fc.record({
			kind: fc.constant('beside' as const),
			k: fc.nat(2),
			at,
			w: fc.integer({ min: 1, max: 6 }),
		}),
		fc.record({ kind: fc.constant('unbeside' as const), k: fc.nat(2) }),
		fc.record({
			kind: fc.constant('rename' as const),
			k: fc.nat(3),
			text: fc.constantFrom('Mere', 'Greywood', 'The Long Heath'),
		}),
		fc.record({
			kind: fc.constant('ground' as const),
			k: fc.nat(3),
			heightM: fc.integer({ min: 0, max: 2_000 }),
		}),
	);
	type Change = typeof change extends fc.Arbitrary<infer Step> ? Step : never;

	/** Sets the names after each change in turn, kept and fresh, and holds that both come out alike. */
	function keptAsFresh(changes: readonly Change[]): void {
		const view = { ...VIEW, liftPerM: 0.5 };
		const cache = new AreaLabelCache();
		const villages = new Map<number, [number, number]>();
		const takenAt = new Map<number, [number, number]>();
		// Each the very same object until it changes, as a derive keeps a name's places.
		const besides = new Map<number, PlacesRound>();
		const areas = new Map<
			number,
			{ text: string; at: [number, number]; w: number; classId: string }
		>(
			[0, 1, 2, 3].map((k) => [
				k,
				{ text: 'Hyrule Field', at: [-45 + k * 30, 0], w: 12, classId: LAND_CLASS },
			]),
		);
		// The ground in four tiles across the map's width, each its own height.
		const heights = [0, 0, 0, 0];
		let tiles = new Map(heights.map((h, k) => [String(k), { h }]));
		const tileOf = (x: number) => Math.min(3, Math.max(0, Math.floor((x / MM + 80) / 40)));
		// The first and last tiles hold the ground beyond them too, as the reader reads it.
		const readFor = (key: string): Bounds => ({
			minX: key === '0' ? EXTENT.minX : (Number(key) * 40 - 80) * MM,
			minY: EXTENT.minY,
			maxX: key === '3' ? EXTENT.maxX : (Number(key) * 40 - 40) * MM,
			maxY: EXTENT.maxY,
		});
		for (const step of changes) {
			if (step.kind === 'mark') villages.set(step.k, step.at);
			if (step.kind === 'name') takenAt.set(step.k, step.at);
			if (step.kind === 'area') {
				const now = areas.get(step.k);
				if (now) areas.set(step.k, { ...now, at: step.at, w: step.w });
			}
			if (step.kind === 'rename') {
				const now = areas.get(step.k);
				if (now) areas.set(step.k, { ...now, text: step.text });
			}
			if (step.kind === 'class') {
				const now = areas.get(step.k);
				if (now) areas.set(step.k, { ...now, classId: step.classId });
			}
			if (step.kind === 'beside') {
				const [x, y] = step.at;
				const places = [
					{ minX: (x - step.w) * MM, minY: (y - 1) * MM, maxX: x * MM, maxY: (y + 1) * MM },
					{ minX: x * MM, minY: (y - 1) * MM, maxX: (x + step.w) * MM, maxY: (y + 1) * MM },
				];
				besides.set(step.k, {
					id: `b${step.k}`,
					markId: `point/b${step.k}`,
					places: places.map((box) => ({ box, outside: false })),
					covers: boxRound(places),
				});
			}
			if (step.kind === 'unbeside') besides.delete(step.k);
			if (step.kind === 'ground') {
				heights[step.k] = step.heightM;
				tiles = new Map(tiles);
				tiles.set(String(step.k), { h: step.heightM });
			}
			const ground: AreaGround = {
				heightAt: (x) => heights[tileOf(x)] ?? 0,
				tiles,
				readFor,
			};
			const marks = pointMarks(
				[...villages].map(([k, [x, y]]) => village(`v${k}`, x, y)),
				shapesOf,
				() => 0,
				new PointCache(),
			);
			const labels = [...takenAt].map(([k, [x, y]]) => takenName(`n${k}`, x, y));
			const names = [...areas].map(
				([
					k,
					{
						text,
						at: [x, y],
						w,
						classId,
					},
				]) => area(`a${k}`, text, box(x - w, y - 8, x + w, y + 8), [x, y], classId),
			);
			const beside = [...besides.values()];
			const kept = set(names, { marks, labels, ground, view, cache, beside });
			const fresh = set(names, { marks, labels, ground, view, beside });
			expect(kept.map(({ id, key }) => `${id} ${key}`)).toEqual(
				fresh.map(({ id, key }) => `${id} ${key}`),
			);
		}
	}

	it('come out kept as they do fresh, over random changes to marks, names, areas and ground', () => {
		fc.assert(fc.property(fc.array(change, { minLength: 1, maxLength: 12 }), keptAsFresh), {
			numRuns: 150,
		});
	});

	// Regression (2026-12-02, seed -1910206499): a name kept when a name beside a mark came near
	// it, as it took none of that name's places, did not read those places after; when another
	// name grew over one of them, it kept a spot that took the last.
	it('come out kept as they do fresh when a name beside a mark comes near, and another takes one of its places', () => {
		keptAsFresh([
			// Set once before the mark's name comes, so the names after are kept through it.
			{ kind: 'class', k: 0, classId: LAND_CLASS },
			{ kind: 'beside', k: 0, at: [31, 0], w: 3 },
			{ kind: 'rename', k: 2, text: 'The Long Heath' },
		]);
	});
});

describe('names in the overview', () => {
	const rules = overviewRules(style);
	const afar = (names: readonly AreaName[]) => set(names, { rules, setting: { centered: true } });
	const SIDE_MM = 60;
	const SQUARE = box(-SIDE_MM / 2, -SIDE_MM / 2, SIDE_MM / 2, SIDE_MM / 2);
	const ISLET = box(-4, -4, 4, 4);

	it('are of the classes the style lists for it alone', () => {
		const names = Object.keys(style.areas).map((classId, k) =>
			area(classId, 'Holt', box(k * 70, 0, k * 70 + SIDE_MM, SIDE_MM), [k * 70, 0], classId),
		);
		const view = { ...VIEW, extent: { ...EXTENT, maxX: names.length * 70 * MM } };
		const shown = set(names, { rules, view, setting: { centered: true } });
		expect(shown.map(({ provenance }) => provenance[0]).sort()).toEqual(
			Object.keys(style.overview.areas).sort(),
		);
	});

	it('stand round the middle of their areas, wherever they were named', () => {
		const at = (x: number, y: number) => afar([area('a', 'Kestria', SQUARE, [x, y], 'realm')]);
		const [label] = at(25, -25);
		const xs = inkCorners(label as LabelItem).map(({ x }) => x);
		expect(Math.abs(Math.min(...xs) + Math.max(...xs)) / 2).toBeLessThan(MM);
		expect(at(-20, 20)).toEqual([label]);
	});

	it('are round the middle of a realm’s largest part, a flag over the name counted in', () => {
		const middleOf = (name: AreaName) => {
			const [label] = afar([name]);
			if (!label) throw new Error('The realm has no name');
			const corners = inkCorners(label);
			const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
			return {
				x: (Math.min(...xs) + Math.max(...xs)) / 2,
				y: (Math.min(...ys) + Math.max(...ys)) / 2,
			};
		};
		const realm = area('a', 'Westmark', SQUARE, [20, -20], 'realm');
		const alone = middleOf(realm);
		expect(Math.abs(alone.x)).toBeLessThan(1.5 * MM);
		expect(Math.abs(alone.y)).toBeLessThan(1.5 * MM);
		// An island off its coast pulls the name nowhere.
		const island = ringOf(box(90, -10, 110, 10));
		const shape = shapeOf([ringOf(SQUARE), island]);
		expect(middleOf({ ...realm, shape }).x).toBeCloseTo(alone.x, -4);
		const crown = { widthM: 11 * MM, heightM: 8 * MM, gapM: 2 * MM };
		const under = middleOf({ ...realm, crown });
		expect(under.x).toBeCloseTo(alone.x, -4);
		expect((under.y - alone.y) / MM).toBeCloseTo(5, 0);
	});

	it('leave every realm on a named island room for its flag, over its name and clear of every other', () => {
		const crown = { widthM: 11 * MM, heightM: 7.5 * MM, gapM: 1.6 * MM };
		const wide = fc.integer({ min: 60, max: 110 });
		fc.assert(
			fc.property(
				fc.array(wide, { minLength: 2, maxLength: 4 }),
				fc.integer({ min: 70, max: 150 }),
				fc.constantFrom('Ish', 'Aldmark', 'Upper Vellard'),
				(cut, high, island) => {
					let from = 0;
					const realms = cut.map((across, k) => {
						const shape = box(from, 0, from + across, high);
						from += across;
						const at = [from - across / 2, high / 2] as const;
						return { ...area(`r${k}`, 'Corrin', shape, at, 'realm'), crown };
					});
					const land = area('land', island, box(0, 0, from, high), [1, 1], 'landmass');
					const labels = afar([...realms, land]);
					expect(labels).toHaveLength(realms.length + 1);
					const held = labels.map(({ x, y, bounds }) => ({
						minX: x + bounds.minX,
						minY: y + bounds.minY,
						maxX: x + bounds.maxX,
						maxY: y + bounds.maxY,
					}));
					const flags = held.flatMap(({ minX, maxX, minY }, k) => {
						if (labels[k]?.provenance[0] === 'land') return [];
						const middle = (minX + maxX) / 2;
						const maxY = minY - crown.gapM;
						const half = crown.widthM / 2;
						return [{ minX: middle - half, maxX: middle + half, minY: maxY - crown.heightM, maxY }];
					});
					flags.forEach((flag, k) => {
						for (const other of [...held, ...flags.slice(k + 1)]) {
							const apart =
								flag.minX >= other.maxX ||
								flag.maxX <= other.minX ||
								flag.minY >= other.maxY ||
								flag.maxY <= other.minY;
							expect(apart).toBe(true);
						}
					});
				},
			),
			// Two narrow realms under a name as long as the island: each has to step well aside.
			{ numRuns: 40, examples: [[[60, 60], 125, 'Upper Vellard']] },
		);
	});

	it('set every realm’s level and in one size, however its land slants, where a land’s may lean', () => {
		const millimeters = fc.integer({ min: -60, max: 60 });
		fc.assert(
			fc.property(millimeters, fc.integer({ min: 20, max: 70 }), (lean, high) => {
				const slanted: [number, number][] = [
					[-70, -lean],
					[70, lean],
					[70, lean + high],
					[-70, high - lean],
				];
				const [label] = afar([area('a', 'Westmark', slanted, [0, high / 2], 'realm')]);
				if (!label) throw new Error('The realm has no name');
				const { glyphs } = label;
				for (let at = 0; at < glyphs.length; at += GLYPH_STRIDE) {
					expect(glyphs[at + 4]).toBeCloseTo(0);
					expect(glyphs[at + 2]).toBeCloseTo(glyphs[2] ?? 0, 0);
				}
			}),
		);
		const wide = afar([area('a', 'Ish', box(0, 0, 200, 150), [100, 75], 'realm')]);
		const small = afar([area('a', 'Ish', box(0, 0, 60, 40), [30, 20], 'realm')]);
		expect(wide[0]?.emM).toBe(small[0]?.emM);
	});

	it('leave out a land too small to hold its name, where a realm’s runs on past it', () => {
		expect(afar([area('a', 'Mootland', ISLET, [0, 0], 'landmass')])).toEqual([]);
		expect(afar([area('a', 'Mootland', ISLET, [0, 0], 'realm')])).toHaveLength(1);
	});

	it('set a land’s name before and larger than the names of the realms on it, none meeting another', () => {
		const mm = fc.integer({ min: 12, max: 90 });
		const word = fc.constantFrom('Ish', 'Kestria', 'Monserrat', 'Upper Vellard');
		fc.assert(
			fc.property(fc.array(fc.tuple(mm, word), { minLength: 1, maxLength: 5 }), mm, (cut, high) => {
				let from = 0;
				const realms = cut.map(([wide, text], k) => {
					const shape = box(from, 0, from + wide, high);
					from += wide;
					return area(`r${k}`, text, shape, [from - wide / 2, high / 2], 'realm');
				});
				const land = area('land', 'Aldmark', box(0, 0, from, high), [1, 1], 'landmass');
				const labels = afar([...realms, land]);
				const boxes = labels.map((label) => inkBoxes(label, faces, 0));
				boxes.forEach((own, i) => {
					for (const other of boxes.slice(i + 1)) {
						expect(own.some((a) => other.some((b) => boxesMeet(a, b)))).toBe(false);
					}
				});
				const alone = afar([land]);
				expect(labels.filter(({ provenance }) => provenance[0] === 'land')).toEqual(alone);
			}),
			{ numRuns: 60 },
		);
		const [land, realm] = ['landmass', 'realm'].map((classId) => {
			const [label] = afar([area('a', 'Aldmark', box(-90, -60, 90, 60), [0, 0], classId)]);
			return sizePt(label as LabelItem);
		});
		expect(land).toBeGreaterThan(realm ?? 0);
	});
});

describe('the styles’ names of areas', () => {
	it('are set in a face there is, each at a size that grows with its area', () => {
		for (const [classId, rule] of Object.entries(style.areas)) {
			expect(faces.get(faceIdOf('sans', rule.face)), classId).toBeDefined();
			expect(rule.sizePt.least).toBeLessThanOrEqual(rule.sizePt.most);
			expect(rule.extentMm.least).toBeLessThan(rule.extentMm.most);
			expect(rule.trackingEm.least).toBeLessThanOrEqual(rule.trackingEm.most);
		}
	});
});

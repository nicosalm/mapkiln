import { inkStyle, type LabelStyle, type LineLabelStyle } from '@map/packs';
import { type Bounds, GLYPH_STRIDE, type LabelItem, type MarkItem, markReachM } from '@map/scene';
import { faceIdOf } from '@map/text';
import { testFaces } from '@map/text/testing';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Crossings, type LabelView, MM_PER_PT, type Segment } from './label-room';
import { courseLine, heldAlong, LineLabelCache, lineLabels, type NamedLine } from './line-labels';
import { markShapes, PointCache, type PointStanding, pointMarks } from './points';
import type { Watercourse } from './terrain/watercourses';
import { FRAME, METERS_PER_MM } from './test-fixtures';

const faces = await testFaces();
const EXTENT: Bounds = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };
const VIEW: LabelView = { metersPerMm: METERS_PER_MM, liftPerM: 0, extent: EXTENT };
const { labels: style } = inkStyle;
const river = style.lines.watercourse as LineLabelStyle;
const shapesOf = markShapes(inkStyle.symbols, METERS_PER_MM);
/** How wide a line's water or ink is, either side of its middle. */
const HALF_M = 1_000;
/** Two glyphs' places may differ by this much where arithmetic rounds. */
const ROUNDING_M = 1e-6;
/** How far from a straight line a stretch of a test line may lie: none. */
const LEVEL = 0;
const MM = METERS_PER_MM;

/** A line through points given in millimeters on paper, on level ground. */
function line(id: string, text: string, points: readonly [number, number][]): NamedLine {
	return {
		id,
		text,
		classId: 'watercourse',
		stretches: [
			{
				points: Float64Array.from(points.flatMap(([x, y]) => [x * MM, y * MM])),
				heightsM: new Float64Array(points.length),
				halvesM: new Float64Array(points.length).fill(HALF_M),
			},
		],
	};
}

function set(
	lines: readonly NamedLine[],
	{
		marks = [],
		labels = [],
		boxes,
		rules = style,
		crossings,
		cache = new LineLabelCache(),
		held,
	}: {
		marks?: readonly MarkItem[];
		labels?: readonly LabelItem[];
		boxes?: ReadonlyMap<string, readonly Bounds[]>;
		rules?: LabelStyle;
		crossings?: Crossings;
		cache?: LineLabelCache;
		held?: ReturnType<typeof heldAlong>['laid'];
	} = {},
): LabelItem[] {
	return lineLabels(
		lines,
		{ marks, labels, ...(boxes ? { boxes } : {}) },
		rules,
		faces,
		VIEW,
		cache,
		crossings,
		undefined,
		held,
	);
}

/** Random runs of changes kept against fresh, and how many changes each run makes at most. */
const KEPT_RUNS = 200;
const KEPT_STEPS = 16;

/** A settlement's name set beside its mark, as names along lines find it: a box of the page. */
function besideName(x: number, y: number): LabelItem {
	const halfM = 2 * MM;
	return {
		id: 'label/p',
		provenance: ['p'],
		key: `${x},${y}`,
		text: 'Holt',
		x,
		y,
		heightM: 0,
		face: 'kiln-sans-regular',
		emM: MM,
		color: 'symbol',
		glyphs: new Float64Array(),
		bounds: { minX: -halfM, minY: -halfM / 2, maxX: halfM, maxY: halfM / 2 },
	};
}

/** A test line's segments, as the roads and water names keep off gather them. */
function segmentsOf(named: NamedLine): Segment[] {
	const segments: Segment[] = [];
	for (const { points } of named.stretches) {
		for (let k = 0; k + 3 < points.length; k += 2) {
			segments.push([points[k] ?? 0, points[k + 1] ?? 0, points[k + 2] ?? 0, points[k + 3] ?? 0]);
		}
	}
	return segments;
}

/** Each glyph of a label: where its origin stands on the page and the way its baseline runs. */
function glyphsOf({ x, y, glyphs }: LabelItem): { x: number; y: number; ux: number; uy: number }[] {
	const out: { x: number; y: number; ux: number; uy: number }[] = [];
	for (let at = 0; at < glyphs.length; at += GLYPH_STRIDE) {
		out.push({
			x: x + (glyphs[at + 1] ?? 0),
			y: y + (glyphs[at + 2] ?? 0),
			ux: glyphs[at + 3] ?? 0,
			uy: glyphs[at + 4] ?? 0,
		});
	}
	return out;
}

/** What of the page a label covers, its halo included. */
function onPage({ x, y, bounds }: LabelItem): Bounds {
	return {
		minX: x + bounds.minX,
		minY: y + bounds.minY,
		maxX: x + bounds.maxX,
		maxY: y + bounds.maxY,
	};
}

/** How far apart a label's first and last glyphs stand. */
function spread(label: LabelItem): number {
	const glyphs = glyphsOf(label);
	const first = glyphs[0];
	const last = glyphs[glyphs.length - 1];
	return first && last ? Math.hypot(last.x - first.x, last.y - first.y) : 0;
}

function standing(id: string, classId: string, x: number, y: number): PointStanding {
	return { id, kind: 'settlement', classId, x, y };
}

describe('the names of lines', () => {
	it('keep clear of the glyphs of a name set before them across an area, not of its bounds', () => {
		const straight = line('w', 'Esk', [
			[-20, 0],
			[20, 0],
		]);
		const [alone] = set([straight]);
		if (!alone) throw new Error('no label');
		// A name across an area whose bounds reach over the river, its glyphs well below it.
		const across: LabelItem = {
			...besideName(0, 8 * MM),
			id: 'label/r',
			provenance: ['r'],
			bounds: { minX: -30 * MM, minY: -20 * MM, maxX: 30 * MM, maxY: 20 * MM },
		};
		const glyphs = [{ minX: -30 * MM, minY: 7 * MM, maxX: 30 * MM, maxY: 9 * MM }];
		const [beside] = set([straight], { labels: [across], boxes: new Map([[across.id, glyphs]]) });
		expect(beside?.key).toBe(alone.key);
		// Without its glyphs' boxes its bounds bar the river's whole stretch.
		expect(set([straight], { labels: [across] })).toEqual([]);
	});

	it('run along a straight river, above its water, in the face, size and spacing of its class', () => {
		const [label, ...more] = set([
			line('esk', 'Esk', [
				[-25, 0],
				[25, 0],
			]),
		]);
		expect(more).toEqual([]);
		expect(label?.id).toBe('label/esk');
		expect(label?.provenance).toEqual(['esk']);
		expect(label?.face).toBe(faceIdOf('sans', river.face));
		expect(label?.color).toBe(river.color);
		expect(label?.emM).toBeCloseTo(river.sizePt * MM_PER_PT * MM, 6);
		const glyphs = label ? glyphsOf(label) : [];
		expect(glyphs).toHaveLength(3);
		for (const glyph of glyphs) {
			expect(glyph.ux).toBeCloseTo(1, 9);
			expect(glyph.uy).toBeCloseTo(0, 9);
			// Above the water: its baseline clears the water and the gap, its descenders too.
			expect(glyph.y).toBeLessThan(-(HALF_M + river.gapMm * MM));
		}
		const face = faces.get(faceIdOf('sans', river.face));
		const glyph = face?.glyphOf('E'.codePointAt(0) ?? 0) ?? 0;
		const advanceM = (face?.advance(glyph) ?? 0) * ((label?.emM ?? 0) / (face?.unitsPerEm ?? 1));
		const second = glyphs[1];
		const first = glyphs[0];
		if (first && second) {
			expect(second.x - first.x).toBeGreaterThan(
				advanceM + river.trackingEm * (label?.emM ?? 0) * 0.9,
			);
		}
	});

	it('read left to right on a line drawn right to left', () => {
		const forward = set([
			line('esk', 'Esk', [
				[-25, 0],
				[25, 0],
			]),
		]);
		const backward = set([
			line('esk', 'Esk', [
				[25, 0],
				[-25, 0],
			]),
		]);
		expect(backward).toEqual(forward);
	});

	it('turn with a slanting line, never upside down: up a line that climbs to the right', () => {
		const [label] = set([
			line('esk', 'Ashwater', [
				[-40, 20],
				[40, -20],
			]),
		]);
		expect(label).toBeDefined();
		for (const { ux, uy } of label ? glyphsOf(label) : []) {
			expect(ux).toBeCloseTo(2 / Math.sqrt(5), 6);
			expect(uy).toBeCloseTo(-1 / Math.sqrt(5), 6);
		}
	});

	it('close their spacing up where a spaced name has no room, and give up only where even that has none', () => {
		// Spaced a whole em apart, closing up to a tenth of one.
		const rules: LabelStyle = {
			...style,
			lines: { watercourse: { ...river, trackingEm: 1, leastTrackingEm: 0.1 } },
		};
		const roomy = set(
			[
				line('w', 'Wenning', [
					[-40, 0],
					[40, 0],
				]),
			],
			{ rules },
		)[0];
		const tight = set(
			[
				line('w', 'Wenning', [
					[-11, 0],
					[11, 0],
				]),
			],
			{ rules },
		)[0];
		expect(roomy).toBeDefined();
		expect(tight).toBeDefined();
		if (roomy && tight) {
			const em = roomy.emM;
			const letters = 'Wenning'.length - 1;
			// Each of the six gaps between letters wide by most of an em, then by a little.
			expect(spread(roomy) - spread(tight)).toBeGreaterThan(letters * em * 0.8);
		}
		expect(
			set(
				[
					line('w', 'Wenning', [
						[-4, 0],
						[4, 0],
					]),
				],
				{ rules },
			),
		).toEqual([]);
	});

	// Regression: from 5.5 pt the steps went past 5, so a road too short for its name lost it.
	it('are set smaller where their line has no room for them at their size, down to their style’s smallest', () => {
		const road = style.lines.road as LineLabelStyle;
		const rules: LabelStyle = { ...style, lines: { road: { ...road, runOnMm: 0 } } };
		const ridge = (lengthMm: number) =>
			set(
				[
					{
						...line('r', 'Ridge Way', [
							[-lengthMm / 2, 0],
							[lengthMm / 2, 0],
						]),
						classId: 'road',
					},
				],
				{ rules },
			)[0];
		expect(ridge(30)?.emM).toBeCloseTo(road.sizePt * MM_PER_PT * MM, 6);
		const SHORT_MM = 11;
		const short = ridge(SHORT_MM);
		if (!short) throw new Error('no label');
		expect(short.emM).toBeLessThan(road.sizePt * MM_PER_PT * MM);
		expect(short.emM).toBeGreaterThanOrEqual((road.smallestPt ?? 0) * MM_PER_PT * MM);
		const { minX, maxX } = onPage(short);
		expect(minX).toBeGreaterThanOrEqual((-SHORT_MM / 2) * MM);
		expect(maxX).toBeLessThanOrEqual((SHORT_MM / 2) * MM);
		expect(ridge(8)).toBeUndefined();
	});

	it('run on past their line’s ends where their style lets them, by no more than it says', () => {
		const road = style.lines.road as LineLabelStyle;
		const runOnMm = road.runOnMm ?? 0;
		const rules: LabelStyle = { ...style, lines: { road: { ...road, smallestPt: undefined } } };
		const HALF_MM = 1.5;
		const [label] = set(
			[
				{
					...line('r', 'Ridge Way', [
						[-HALF_MM, 0],
						[HALF_MM, 0],
					]),
					classId: 'road',
				},
			],
			{ rules },
		);
		if (!label) throw new Error('no label');
		expect(label.emM).toBeCloseTo(road.sizePt * MM_PER_PT * MM, 6);
		const { minX, maxX } = onPage(label);
		expect(minX).toBeLessThan(-HALF_MM * MM);
		expect(maxX).toBeGreaterThan(HALF_MM * MM);
		expect(minX).toBeGreaterThanOrEqual(-(HALF_MM + runOnMm) * MM);
		expect(maxX).toBeLessThanOrEqual((HALF_MM + runOnMm) * MM);
		const asRiver = set([
			line('r', 'Ridge Way', [
				[-HALF_MM, 0],
				[HALF_MM, 0],
			]),
		]);
		expect(asRiver).toEqual([]);
	});

	it('are none on a line steeper than the style lets a name run, nor for a line with no name or no rule', () => {
		// Eighty millimeters down the page for each one across: steeper than any name runs.
		expect(
			set([
				line('w', 'Wenning', [
					[0, -40],
					[1, 40],
				]),
			]),
		).toEqual([]);
		expect(river.steepest).toBeLessThan(80);
		expect(
			set([
				line('w', '', [
					[-40, 0],
					[40, 0],
				]),
			]),
		).toEqual([]);
		expect(
			set([
				{
					...line('w', 'Wenning', [
						[-40, 0],
						[40, 0],
					]),
					classId: 'canal',
				},
			]),
		).toEqual([]);
	});

	it('follow a gentle bend, but not round a corner: a name keeps to one leg of a sharp one', () => {
		const corner = set([
			line('w', 'Wenning', [
				[-45, 0],
				[0, 0],
				[0, 45],
			]),
		])[0];
		expect(corner).toBeDefined();
		const glyphs = corner ? glyphsOf(corner) : [];
		const first = glyphs[0];
		for (const glyph of glyphs) {
			expect(glyph.ux).toBeCloseTo(first?.ux ?? 0, 3);
			expect(glyph.uy).toBeCloseTo(first?.uy ?? 0, 3);
		}
	});

	it('set a long line’s name again further along, each far enough from the others', () => {
		const lengthMm = river.repeatMm * 3.5;
		const items = set([
			line('w', 'Wenning', [
				[-lengthMm / 2, 0],
				[lengthMm / 2, 0],
			]),
		]);
		expect(items.map(({ id }) => id)).toEqual(['label/w', 'label/w#2', 'label/w#3']);
		const middles = items.map((label) => {
			const box = onPage(label);
			return (box.minX + box.maxX) / 2;
		});
		for (let a = 0; a < middles.length; a++) {
			for (let b = a + 1; b < middles.length; b++) {
				expect(Math.abs((middles[a] ?? 0) - (middles[b] ?? 0))).toBeGreaterThanOrEqual(
					(river.repeatMm * MM) / 2 - ROUNDING_M,
				);
			}
		}
	});

	it('set a name put on its line by hand where it was put, though a name stands there, and its repeats apart from it at its size', () => {
		const lengthMm = river.repeatMm * 3.5;
		const putMm = -lengthMm / 2 + 30;
		const wenning: NamedLine = {
			...line('w', 'Wenning', [
				[-lengthMm / 2, 0],
				[lengthMm / 2, 0],
			]),
			heldAt: { x: putMm * MM, y: 0 },
			sizeScale: 1.2,
		};
		const cache = new LineLabelCache();
		// A name set before it stands right where it was put: one put by hand stands there anyway.
		const before = besideName(putMm * MM, -3 * MM);
		const put = heldAlong([wenning], style, faces, VIEW, cache);
		const [first] = put.items;
		if (!first) throw new Error('the name put by hand was not set');
		const firstBox = onPage(first);
		expect((firstBox.minX + firstBox.maxX) / 2 / MM).toBeCloseTo(putMm, 0);
		expect(first.emM).toBeCloseTo(river.sizePt * 1.2 * MM_PER_PT * MM);
		const repeats = set([wenning], {
			labels: [first, before],
			boxes: put.boxes,
			cache,
			held: put.laid,
		});
		expect(repeats.map(({ id }) => id)).toEqual(['label/w#2', 'label/w#3']);
		const middles = [first, ...repeats].map((label) => {
			const box = onPage(label);
			return (box.minX + box.maxX) / 2;
		});
		for (let a = 0; a < middles.length; a++) {
			for (let b = a + 1; b < middles.length; b++) {
				expect(Math.abs((middles[a] ?? 0) - (middles[b] ?? 0))).toBeGreaterThanOrEqual(
					(river.repeatMm * MM) / 2 - ROUNDING_M,
				);
			}
		}
		for (const repeat of repeats) expect(repeat.emM).toBe(first.emM);
	});

	it('set a name put by hand on the stretch nearest where it was put that runs no steeper than its style allows', () => {
		// Level, then straight down the page, then level again, under a style that keeps a name
		// within a climb of one in one: put on the drop, it runs beside the level stretch nearest.
		const STEEPEST = 1;
		const rules: LabelStyle = {
			...style,
			lines: { ...style.lines, watercourse: { ...river, steepest: STEEPEST } },
		};
		const stepped: NamedLine = {
			...line('w', 'Wenning', [
				[-80, 0],
				[0, 0],
				[0.5, 60],
				[80, 60],
			]),
			heldAt: { x: 0.25 * MM, y: 40 * MM },
		};
		const [laid] = heldAlong([stepped], rules, faces, VIEW, new LineLabelCache()).items;
		if (!laid) throw new Error('the name put by hand was not set');
		const box = onPage(laid);
		// The level stretch below lies nearer the point it was put at than the one above.
		expect((box.minY + box.maxY) / 2 / MM).toBeGreaterThan(30);
		expect(box.maxX - box.minX).toBeGreaterThan(box.maxY - box.minY);
	});

	it('keep off a mark on the side they want, taking the other side', () => {
		const lone = set([
			line('w', 'Esk', [
				[-12, 0],
				[12, 0],
			]),
		])[0];
		expect(lone && onPage(lone).maxY).toBeLessThan(LEVEL);
		// Marks all along the line just above it leave only the side below.
		const above = Array.from({ length: 13 }, (_, k) =>
			standing(`p${k}`, 'village', (k - 6) * 2 * MM, -2.2 * MM),
		);
		const marks = pointMarks(above, shapesOf, () => 0, new PointCache());
		const below = set(
			[
				line('w', 'Esk', [
					[-12, 0],
					[12, 0],
				]),
			],
			{ marks },
		)[0];
		expect(below && onPage(below).minY).toBeGreaterThan(LEVEL);
	});

	it('keep clear of the names set before them, by the spacing names keep', () => {
		const first = set([
			line('a', 'Ashwater', [
				[-30, 0],
				[30, 0],
			]),
		]);
		const second = set(
			[
				line('b', 'Brackwater', [
					[-30, -1],
					[30, -1],
				]),
			],
			{ labels: first },
		);
		const spacing = style.spacingMm * MM;
		for (const label of second) {
			const box = onPage(label);
			for (const other of first) {
				const them = onPage(other);
				const apart =
					box.maxX + spacing <= them.minX + ROUNDING_M ||
					them.maxX + spacing <= box.minX + ROUNDING_M ||
					box.maxY + spacing <= them.minY + ROUNDING_M ||
					them.maxY + spacing <= box.minY + ROUNDING_M;
				expect(apart).toBe(true);
			}
		}
	});

	it('steer clear of a road across their line where another stretch is clear, but run beside their own line', () => {
		const crossings = new Crossings(MM, EXTENT, 0);
		const named = {
			...line('w', 'Esk', [
				[-30, 0],
				[30, 0],
			]),
			own: 'own',
		};
		crossings.update(
			new Map<string, () => Segment[]>([
				['own', () => [[-30 * MM, 0, 30 * MM, 0]]],
				['road', () => [[0, -20 * MM, 0, 20 * MM]]],
			]),
		);
		const plain = set([named])[0];
		const steered = set([named], { crossings })[0];
		// Without the road the name stands at the middle of its line, where the road crosses.
		expect(plain && onPage(plain).minX).toBeLessThan(0);
		expect(plain && onPage(plain).maxX).toBeGreaterThan(0);
		const box = steered ? onPage(steered) : undefined;
		expect(box && (box.maxX < 0 || box.minX > 0)).toBe(true);
	});

	it('are set alike whatever order the lines come in', () => {
		const lines = [
			line('a', 'Ashwater', [
				[-30, 0],
				[30, 0],
			]),
			line('b', 'Brackwater', [
				[-30, 2],
				[30, 2],
			]),
			line('c', 'Calder', [
				[-30, -2],
				[30, 4],
			]),
		];
		expect(set([...lines].reverse())).toEqual(set(lines));
	});

	it('are the same from a kept cache as worked out afresh, as lines, names, marks, roads, names beside marks and rules change', () => {
		const shapes = [
			[
				[-30, 0],
				[30, 0],
			],
			[
				[-40, 10],
				[0, 0],
				[40, 12],
			],
			[
				[-35, -20],
				[35, 15],
			],
			[
				[-5, 4],
				[5, 4],
			],
		] as const;
		const change = fc.oneof(
			fc.record({
				kind: fc.constant('line' as const),
				which: fc.nat(2),
				shape: fc.nat(3),
				dy: fc.integer({ min: -20, max: 20 }),
			}),
			fc.record({
				kind: fc.constant('class' as const),
				which: fc.nat(2),
				classId: fc.constantFrom('watercourse', 'road'),
			}),
			fc.record({
				kind: fc.constant('small' as const),
				smallestPt: fc.constantFrom(undefined, 4, 5),
				runOnMm: fc.constantFrom(undefined, 4, 8),
			}),
			fc.record({
				kind: fc.constant('rename' as const),
				which: fc.nat(2),
				name: fc.constantFrom('Esk', 'Ashwater', 'River Brack'),
			}),
			fc.record({
				kind: fc.constant('mark' as const),
				x: fc.integer({ min: -40, max: 40 }),
				y: fc.integer({ min: -30, max: 30 }),
			}),
			fc.record({
				kind: fc.constant('beside' as const),
				x: fc.integer({ min: -40, max: 40 }),
				y: fc.integer({ min: -30, max: 30 }),
			}),
			fc.record({ kind: fc.constant('road' as const), x: fc.integer({ min: -40, max: 40 }) }),
			fc.record({
				kind: fc.constant('spacing' as const),
				trackingEm: fc.constantFrom(0.1, 0.3, 1),
			}),
			fc.record({ kind: fc.constant('rank' as const), rank: fc.integer({ min: -1, max: 2 }) }),
		);
		fc.assert(
			fc.property(fc.array(change, { minLength: 1, maxLength: KEPT_STEPS }), (changes) => {
				const cache = new LineLabelCache();
				const crossings = new Crossings(MM, EXTENT, 0);
				let lines = [0, 1, 2].map((k) => ({
					...line(`l${k}`, 'Esk', shapes[k] as unknown as [number, number][]),
					own: `own${k}`,
				}));
				let marks: MarkItem[] = [];
				let labels: LabelItem[] = [];
				let road: Segment | undefined;
				let rules = style;
				for (const step of changes) {
					if (step.kind === 'line') {
						const points = (shapes[step.shape] as unknown as [number, number][]).map(
							([x, y]): [number, number] => [x, y + step.dy],
						);
						lines = lines.map((each, k) =>
							k === step.which
								? { ...line(each.id, each.text, points), classId: each.classId, own: each.own }
								: each,
						);
					} else if (step.kind === 'class') {
						lines = lines.map((each, k) =>
							k === step.which ? { ...each, classId: step.classId } : each,
						);
					} else if (step.kind === 'small') {
						const road = rules.lines.road ?? (style.lines.road as LineLabelStyle);
						const { smallestPt: _, runOnMm: __, ...rest } = road;
						rules = {
							...rules,
							lines: {
								...rules.lines,
								road: {
									...rest,
									...(step.smallestPt ? { smallestPt: step.smallestPt } : {}),
									...(step.runOnMm ? { runOnMm: step.runOnMm } : {}),
								},
							},
						};
					} else if (step.kind === 'rename') {
						lines = lines.map((each, k) =>
							k === step.which ? { ...each, text: step.name } : each,
						);
					} else if (step.kind === 'mark') {
						marks = pointMarks(
							[standing('p', 'town', step.x * MM, step.y * MM)],
							shapesOf,
							() => 0,
							new PointCache(),
						);
					} else if (step.kind === 'beside') {
						labels = [besideName(step.x * MM, step.y * MM)];
					} else if (step.kind === 'road') {
						road = [step.x * MM, -40 * MM, step.x * MM, 40 * MM];
					} else if (step.kind === 'spacing') {
						rules = {
							...rules,
							lines: { ...rules.lines, watercourse: { ...river, trackingEm: step.trackingEm } },
						};
					} else {
						rules = {
							...rules,
							lines: {
								...rules.lines,
								watercourse: { ...(rules.lines.watercourse ?? river), rank: step.rank },
							},
						};
					}
					// As a derive does: the roads and water gathered afresh once, then names set.
					const gathered = road;
					crossings.update(
						new Map<string, () => Segment[]>([
							...lines.map((each): [string, () => Segment[]] => [each.own, () => segmentsOf(each)]),
							...(gathered
								? [[`road ${gathered[0]}`, () => [gathered]] as [string, () => Segment[]]]
								: []),
						]),
					);
					expect(set(lines, { marks, labels, rules, cache, crossings })).toEqual(
						set(lines, { marks, labels, rules, crossings }),
					);
				}
			}),
			{ numRuns: KEPT_RUNS },
		);
	});

	it('are the same from a kept cache as afresh, as marks and names come and go past a short road’s ends', () => {
		// Names beside marks crowd the road, so its own name runs on far past its ends.
		const HALF_MM = 2;
		const NEAR_MM = 14;
		const CLOSE_MM = 3;
		const at = fc.tuple(
			fc.integer({ min: -NEAR_MM, max: NEAR_MM }),
			fc.integer({ min: -CLOSE_MM, max: CLOSE_MM }),
		);
		const change = fc.oneof(
			fc.record({ kind: fc.constant('mark' as const), k: fc.nat(2), at }),
			fc.record({ kind: fc.constant('beside' as const), k: fc.nat(3), at }),
			fc.record({ kind: fc.constant('gone' as const), k: fc.nat(3) }),
		);
		const road = {
			...line('r', 'Ridge Way', [
				[-HALF_MM, 0],
				[HALF_MM, 0],
			]),
			classId: 'road',
		};
		fc.assert(
			fc.property(fc.array(change, { minLength: 1, maxLength: KEPT_STEPS }), (changes) => {
				const cache = new LineLabelCache();
				const towns = new Map<number, readonly [number, number]>();
				const besides = new Map<number, readonly [number, number]>();
				for (const step of changes) {
					if (step.kind === 'mark') towns.set(step.k, step.at);
					else if (step.kind === 'beside') besides.set(step.k, step.at);
					else {
						towns.delete(step.k);
						besides.delete(step.k);
					}
					const marks = pointMarks(
						[...towns].map(([k, [x, y]]) => standing(`p${k}`, 'town', x * MM, y * MM)),
						shapesOf,
						() => 0,
						new PointCache(),
					);
					const labels = [...besides].map(([k, [x, y]]) => ({
						...besideName(x * MM, y * MM),
						id: `label/b${k}`,
					}));
					expect(set([road], { marks, labels, cache })).toEqual(set([road], { marks, labels }));
				}
			}),
			{ numRuns: KEPT_RUNS },
		);
	});

	it('never stand over a mark, a name set before them, one another, or their own line', () => {
		const wave = fc.record({
			x: fc.integer({ min: -60, max: 60 }),
			y: fc.integer({ min: -30, max: 30 }),
			amplitude: fc.integer({ min: 0, max: 8 }),
			slope: fc.integer({ min: -3, max: 3 }),
		});
		const mark = fc.record({
			x: fc.integer({ min: -80, max: 80 }),
			y: fc.integer({ min: -40, max: 40 }),
		});
		fc.assert(
			fc.property(
				fc.array(wave, { minLength: 1, maxLength: 5 }),
				fc.array(mark, { maxLength: 12 }),
				(waves, at) => {
					const lines = waves.map(({ x, y, amplitude, slope }, k) =>
						line(
							`l${k}`,
							['Ashwater', 'Esk', 'River Brack', 'Tarrow', 'Wenning'][k % 5] ?? 'Esk',
							Array.from({ length: 41 }, (_, i): [number, number] => {
								const t = i / 40 - 0.5;
								// A gentle wave: a parabola up and down, no trigonometry.
								const bend = amplitude * (1 - 4 * t * t);
								return [x + t * 80, y + slope * t * 10 + bend];
							}),
						),
					);
					const points = at.map(({ x, y }, k) => standing(`p${k}`, 'town', x * MM, y * MM));
					const marks = pointMarks(points, shapesOf, () => 0, new PointCache());
					const items = set(lines, { marks });
					const spacing = style.spacingMm * MM;
					items.forEach((label, a) => {
						const box = onPage(label);
						for (const other of items.slice(a + 1)) {
							const them = onPage(other);
							// Two names may overlap as boxes when they run aslant; their glyphs never do.
							if (
								box.maxX + spacing <= them.minX ||
								them.maxX + spacing <= box.minX ||
								box.maxY + spacing <= them.minY ||
								them.maxY + spacing <= box.minY
							) {
								continue;
							}
							expect(glyphsMeet(label, other, spacing)).toBe(false);
						}
						for (const markItem of marks) {
							expect(glyphsMeetMark(label, markItem)).toBe(false);
						}
						const own = lines.find(({ id }) => label.provenance[0] === id);
						expect(own && glyphsMeetLine(label, own)).toBe(false);
					});
				},
			),
		);
	});
});

describe('a river’s course', () => {
	it('gives the stretches of its water on land, each lifted by the water’s level', () => {
		const count = 9;
		const course: Watercourse = {
			course: Float64Array.from({ length: count * 2 }, (_, k) =>
				k % 2 === 0 ? (k / 2 - 4) * 100_000 : 0,
			),
			halves: new Float64Array(count).fill(HALF_M),
			levels: Float64Array.from({ length: count }, (_, k) => (count - 1 - k) * 10),
			beds: new Float64Array(count),
			drops: new Float64Array(count),
		};
		// Land from x -450 km to x 150 km: the last three points lie at sea.
		const q = FRAME.quantumM;
		const land = [
			[
				{ x: -450_000 / q, y: -100_000 / q },
				{ x: 150_000 / q, y: -100_000 / q },
				{ x: 150_000 / q, y: 100_000 / q },
				{ x: -450_000 / q, y: 100_000 / q },
			],
		];
		const liftPerM = 2;
		const named = courseLine(
			'esk',
			'Esk',
			course,
			{ land, quantumM: q, liftPerM },
			{ x: -400_000, y: 0 },
			'own',
		);
		expect(named.stretches).toHaveLength(1);
		const [stretch] = named.stretches;
		expect(stretch?.points.length).toBe(6 * 2);
		expect(stretch?.points[1]).toBe(-80 * liftPerM);
		expect(named.near).toEqual({ x: -400_000, y: -80 * liftPerM });
		expect(named.own).toBe('own');
	});
});

/** Each inked glyph of a label as a box turned the way it runs: its corners on the page. */
function glyphCorners(label: LabelItem): [number, number][][] {
	const face = faces.get(label.face as never);
	if (!face) return [];
	const scale = label.emM / face.unitsPerEm;
	const halo = label.halo?.widthM ?? 0;
	const out: [number, number][][] = [];
	for (let at = 0; at < label.glyphs.length; at += GLYPH_STRIDE) {
		const ink = face.box(label.glyphs[at] ?? 0);
		if (ink.maxX <= ink.minX) continue;
		const ox = label.x + (label.glyphs[at + 1] ?? 0);
		const oy = label.y + (label.glyphs[at + 2] ?? 0);
		const ux = label.glyphs[at + 3] ?? 1;
		const uy = label.glyphs[at + 4] ?? 0;
		const corner = (along: number, down: number): [number, number] => [
			ox + along * ux - down * uy,
			oy + along * uy + down * ux,
		];
		const left = ink.minX * scale - halo;
		const right = ink.maxX * scale + halo;
		const top = -ink.maxY * scale - halo;
		const bottom = -ink.minY * scale + halo;
		out.push([corner(left, top), corner(right, top), corner(right, bottom), corner(left, bottom)]);
	}
	return out;
}

/** Whether two convex shapes, given by their corners, come within `apart` of each other: by separating axes. */
function shapesMeet(a: [number, number][], b: [number, number][], apart: number): boolean {
	for (const shape of [a, b]) {
		for (let k = 0; k < shape.length; k++) {
			const [x0, y0] = shape[k] ?? [0, 0];
			const [x1, y1] = shape[(k + 1) % shape.length] ?? [0, 0];
			const length = Math.hypot(x1 - x0, y1 - y0);
			if (length === 0) continue;
			const nx = (y0 - y1) / length;
			const ny = (x1 - x0) / length;
			const project = (points: [number, number][]) => points.map(([x, y]) => x * nx + y * ny);
			const pa = project(a);
			const pb = project(b);
			if (
				Math.max(...pa) + apart <= Math.min(...pb) ||
				Math.max(...pb) + apart <= Math.min(...pa)
			) {
				return false;
			}
		}
	}
	return true;
}

function glyphsMeet(a: LabelItem, b: LabelItem, apart: number): boolean {
	const others = glyphCorners(b);
	return glyphCorners(a).some((glyph) =>
		others.some((other) => shapesMeet(glyph, other, apart - ROUNDING_M)),
	);
}

/** Whether any glyph of a label, as the page's box round it, meets a mark: as names keep off marks. */
function glyphsMeetMark(label: LabelItem, mark: MarkItem): boolean {
	const reach = markReachM(mark);
	return glyphCorners(label).some((corners) => {
		const xs = corners.map(([x]) => x);
		const ys = corners.map(([, y]) => y);
		const dx = Math.max(Math.min(...xs) - mark.x, 0, mark.x - Math.max(...xs));
		const dy = Math.max(Math.min(...ys) - mark.y, 0, mark.y - Math.max(...ys));
		return dx * dx + dy * dy < reach * reach - ROUNDING_M;
	});
}

function glyphsMeetLine(label: LabelItem, own: NamedLine): boolean {
	const corners = glyphCorners(label);
	return own.stretches.some(({ points, halvesM }) => {
		for (let k = 0; k + 3 < points.length; k += 2) {
			const half = Math.max(halvesM[k / 2] ?? 0, halvesM[k / 2 + 1] ?? 0);
			const segment: [number, number][] = [
				[points[k] ?? 0, points[k + 1] ?? 0],
				[points[k + 2] ?? 0, points[k + 3] ?? 0],
			];
			if (corners.some((glyph) => shapesMeet(glyph, segment, half - ROUNDING_M))) return true;
		}
		return false;
	});
}

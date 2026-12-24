import { inkStyle, type LabelStyle } from '@map/packs';
import { type Bounds, GLYPH_STRIDE, type LabelItem, type LineItem, markReachM } from '@map/scene';
import { type FaceSet, faceIdOf } from '@map/text';
import { testFaces } from '@map/text/testing';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PLACES_ROUND_A_MARK } from './label-overrides';
import { grown, type NamesBefore, NO_NAMES_BEFORE } from './label-room';
import { gatherCrossings, LabelCache, type LabelView, namesBeside, pointLabels } from './labels';
import { markShapes, PointCache, type PointStanding, pointMarks } from './points';
import type { Watercourse } from './terrain/watercourses';
import { METERS_PER_MM } from './test-fixtures';

const faces = await testFaces();
const MM_PER_PT = 25.4 / 72;
const EXTENT: Bounds = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };
const VIEW: LabelView = { metersPerMm: METERS_PER_MM, liftPerM: 0, extent: EXTENT };
const shapesOf = markShapes(inkStyle.symbols, METERS_PER_MM);
const { labels: style } = inkStyle;
const CLASSES = ['capital', 'city', 'town', 'village', 'landmark'] as const;
const NAMES = ['Holt', 'Wick', 'Ashbury', 'Caldmoor', 'Fenby', 'Gullhaven', 'Oldstones', 'Tamsin'];
/** Two boxes may touch by this much where arithmetic rounds. */
const TOUCH_M = 1e-6;

type Over = { lines: readonly LineItem[]; courses: readonly Watercourse[] };
const NOTHING_OVER: Over = { lines: [], courses: [] };

function standing(id: string, classId: string, x: number, y: number): PointStanding {
	return { id, kind: classId === 'landmark' ? 'site' : 'settlement', classId, x, y };
}

function labels(
	points: readonly PointStanding[],
	names: Readonly<Record<string, string>>,
	{
		over = NOTHING_OVER,
		cache = new LabelCache(),
		heightAt = () => 0,
		liftPerM = 0,
		rules = style,
		setIn = faces,
		earlier = NO_NAMES_BEFORE,
	}: {
		over?: Over;
		cache?: LabelCache;
		heightAt?: (x: number, y: number) => number;
		liftPerM?: number;
		rules?: LabelStyle;
		setIn?: FaceSet;
		earlier?: NamesBefore;
	} = {},
): LabelItem[] {
	const marks = pointMarks(points, shapesOf, heightAt, new PointCache());
	const view = { ...VIEW, liftPerM };
	return pointLabels(
		points,
		names,
		marks,
		gatherCrossings(over, view, cache),
		rules,
		setIn,
		view,
		cache,
		undefined,
		earlier,
	);
}

/**
 * A name set before these across an area: a label whose bounds reach far, and the boxes its
 * glyphs take, a run of them along a line from a point given in millimeters, eastward.
 */
function nameBefore(
	id: string,
	x: number,
	y: number,
	glyphs: number,
): { label: LabelItem; boxes: Bounds[] } {
	const MM = METERS_PER_MM;
	const GLYPH_MM = 3;
	const boxes = Array.from({ length: glyphs }, (_, k) => ({
		minX: (x + k * GLYPH_MM) * MM,
		minY: (y - 1) * MM,
		maxX: (x + (k + 1) * GLYPH_MM) * MM,
		maxY: (y + 1) * MM,
	}));
	const label: LabelItem = {
		id: `label/${id}`,
		provenance: [id],
		key: `${id} ${x} ${y} ${glyphs}`,
		text: 'KESTRIA',
		x: x * MM,
		y: y * MM,
		heightM: 0,
		face: 'kiln-sans-medium',
		emM: MM,
		color: 'area-ink',
		glyphs: new Float64Array(),
		// Bounds as an arched name's would be: far taller than the run of its glyphs.
		bounds: { minX: 0, minY: -20 * MM, maxX: glyphs * GLYPH_MM * MM, maxY: 20 * MM },
	};
	return { label, boxes };
}

/** What of the page a label covers, its halo included. */
function onPage({ x, y, heightM, bounds }: LabelItem, liftPerM = 0): Bounds {
	const drawnY = y - heightM * liftPerM;
	return {
		minX: x + bounds.minX,
		minY: drawnY + bounds.minY,
		maxX: x + bounds.maxX,
		maxY: drawnY + bounds.maxY,
	};
}

/** The part of the page a label keeps for its letters, which a large name's halo reaches a little past. */
function roomOf(label: LabelItem): Bounds {
	const clearM = (style.points.capital?.clearMm ?? 0) * METERS_PER_MM;
	return grown(onPage(label), -Math.max(0, (label.halo?.widthM ?? 0) - clearM));
}

function emOf(classId: string): number {
	return (style.points[classId]?.sizePt ?? 0) * MM_PER_PT * METERS_PER_MM;
}

/** A road drawn straight from one point to another, on level ground. */
function road(ax: number, ay: number, bx: number, by: number): LineItem {
	return {
		id: 'road',
		provenance: ['road'],
		key: `${ax},${ay},${bx},${by}`,
		look: { widthM: 0.17 * METERS_PER_MM, color: 'symbol' },
		runs: [
			{ points: Float64Array.from([ax, ay, bx, by]), heightsM: new Float32Array(2), fromM: 0 },
		],
	};
}

/** A watercourse straight from one point to another, wet all along unless said dry. */
function river(ax: number, ay: number, bx: number, by: number, wet = true): Watercourse {
	const points = 17;
	const course = new Float64Array(points * 2);
	for (let i = 0; i < points; i++) {
		course[i * 2] = ax + ((bx - ax) * i) / (points - 1);
		course[i * 2 + 1] = ay + ((by - ay) * i) / (points - 1);
	}
	const level = new Float64Array(points);
	const halves = new Float64Array(points).fill(wet ? 1_500 : 0);
	return { course, halves, levels: level, beds: level, drops: level };
}

const reachOf = (classId: string) => markReachM({ shapes: shapesOf(classId) ?? [] });

/** How far apart points are put to test a kept cache, and how far one is moved: on paper, 40 mm across and 3 mm. */
const SPREAD_M = 200_000;
const STEP_M = 30_000;
/** Random changes kept against fresh: more than the default, since what they look for is rare. */
const KEPT_RUNS = 300;
const KEPT_STEPS = 24;
/** Of those changes, so many more are a point put than any other, so points gather. */
const PUT_WEIGHT = 4;
/** A road drawn again so many times over, each time a little further east. */
const ROADS_REDRAWN = 60;

describe('the names of settlements and sites', () => {
	it('are tried in as many places round their marks as a name may be put in by hand', () => {
		const points = [standing('holt', 'town', 0, 0)];
		const marks = pointMarks(points, shapesOf, () => 0, new PointCache());
		const { named } = namesBeside(
			points,
			{ holt: 'Holt' },
			marks,
			style,
			faces,
			VIEW,
			new LabelCache(),
		);
		expect(named[0]?.places).toHaveLength(PLACES_ROUND_A_MARK);
	});

	it('stand to the right of a lone mark, level with its middle, in the face and size of their class', () => {
		const [label] = labels([standing('holt', 'town', 0, 0)], { holt: 'Holt' });
		if (!label) throw new Error('no label');
		const em = emOf('town');
		const regular = faces.get('kiln-sans-regular');
		if (!regular) throw new Error('no face');
		expect(label.id).toBe('label/holt');
		expect(label.provenance).toEqual(['holt']);
		expect(label.text).toBe('Holt');
		expect(label.face).toBe('kiln-sans-regular');
		expect(label.emM).toBeCloseTo(em, 9);
		expect(label.color).toBe('symbol');
		expect(label.halo?.color).toBe('symbol-halo');
		expect(label.glyphs.length).toBe(4 * GLYPH_STRIDE);
		// The first glyph begins the gap past the mark's edge; the baseline lies half a capital below its middle.
		expect(label.glyphs[1]).toBeCloseTo(reachOf('town') + style.gapMm * METERS_PER_MM, 6);
		expect(label.glyphs[2]).toBeCloseTo(((regular.capHeight / regular.unitsPerEm) * em) / 2, 6);
		for (let g = 0; g < 4; g++) {
			expect(label.glyphs[g * GLYPH_STRIDE + 3]).toBe(1);
			expect(label.glyphs[g * GLYPH_STRIDE + 4]).toBe(0);
			if (g > 0) {
				expect(label.glyphs[g * GLYPH_STRIDE + 1] ?? 0).toBeGreaterThan(
					label.glyphs[(g - 1) * GLYPH_STRIDE + 1] ?? 0,
				);
			}
		}
	});

	it('set each class in its own face and size: a capital’s heavier and larger, a landmark’s in italic', () => {
		const points = CLASSES.map((classId, k) => standing(classId, classId, k * 200_000, 0));
		const set = labels(points, Object.fromEntries(CLASSES.map((id) => [id, 'Ashbury'])));
		for (const classId of CLASSES) {
			const label = set.find(({ id }) => id === `label/${classId}`);
			expect(label?.face).toBe(faceIdOf('sans', style.points[classId]?.face ?? 'regular'));
			expect(label?.emM).toBeCloseTo(emOf(classId), 9);
		}
		expect(set.find(({ id }) => id === 'label/landmark')?.face).toBe('kiln-sans-italic');
	});

	it('cover all of their ink and its halo', () => {
		const [label] = labels([standing('wick', 'village', 0, 0)], { wick: 'Wick, by the Ford' });
		if (!label) throw new Error('no label');
		const face = faces.get(label.face as 'kiln-sans-regular');
		if (!face) throw new Error('no face');
		const scale = label.emM / face.unitsPerEm;
		const halo = label.halo?.widthM ?? 0;
		for (let g = 0; g < label.glyphs.length / GLYPH_STRIDE; g++) {
			const box = face.box(label.glyphs[g * GLYPH_STRIDE] ?? 0);
			if (box.maxX <= box.minX) continue;
			const x = label.glyphs[g * GLYPH_STRIDE + 1] ?? 0;
			const y = label.glyphs[g * GLYPH_STRIDE + 2] ?? 0;
			expect(x + box.minX * scale - halo).toBeGreaterThanOrEqual(label.bounds.minX - TOUCH_M);
			expect(x + box.maxX * scale + halo).toBeLessThanOrEqual(label.bounds.maxX + TOUCH_M);
			expect(y - box.maxY * scale - halo).toBeGreaterThanOrEqual(label.bounds.minY - TOUCH_M);
			expect(y - box.minY * scale + halo).toBeLessThanOrEqual(label.bounds.maxY + TOUCH_M);
		}
	});

	it('stand where they stood however wide their halo is drawn', () => {
		const points = [standing('a', 'capital', 0, 0), standing('b', 'town', 14_000, 2_000)];
		const names = { a: 'Caldmoor', b: 'Holt' };
		const where = (halo: LabelStyle['halo']) =>
			labels(points, names, { rules: { ...style, halo } }).map(({ id, x, y, glyphs }) => ({
				id,
				x,
				y,
				glyphs,
			}));
		const wide = { ofEm: 0.15, leastMm: 0.4, mostMm: 0.6 };
		expect(where(wide)).toEqual(where(style.halo));
		const [capital] = labels(points, names, { rules: { ...style, halo: wide } });
		expect(capital?.halo?.widthM).toBeCloseTo(0.15 * emOf('capital'));
	});

	it('never stand over another name, nor over a mark but their own', () => {
		const point = fc.record({
			classId: fc.constantFrom(...CLASSES),
			x: fc.integer({ min: -60_000, max: 60_000 }),
			y: fc.integer({ min: -40_000, max: 40_000 }),
			name: fc.constantFrom(...NAMES),
		});
		fc.assert(
			fc.property(fc.array(point, { minLength: 1, maxLength: 30 }), (drawn) => {
				const points = drawn.map(({ classId, x, y }, k) => standing(`p${k}`, classId, x, y));
				const names = Object.fromEntries(drawn.map(({ name }, k) => [`p${k}`, name]));
				const set = labels(points, names);
				const spacing = style.spacingMm * METERS_PER_MM;
				set.forEach((label, a) => {
					const box = roomOf(label);
					for (const other of set.slice(a + 1)) {
						const them = roomOf(other);
						const apart =
							box.maxX + spacing <= them.minX + TOUCH_M ||
							them.maxX + spacing <= box.minX + TOUCH_M ||
							box.maxY + spacing <= them.minY + TOUCH_M ||
							them.maxY + spacing <= box.minY + TOUCH_M;
						expect(apart).toBe(true);
					}
					for (const point of points) {
						if (`label/${point.id}` === label.id) continue;
						const r = reachOf(point.classId);
						const dx = Math.max(box.minX - point.x, 0, point.x - box.maxX);
						const dy = Math.max(box.minY - point.y, 0, point.y - box.maxY);
						expect(dx * dx + dy * dy).toBeGreaterThanOrEqual(r * r - TOUCH_M);
					}
				});
			}),
		);
	});

	it('give contested room to the higher rank, whatever the ids', () => {
		// The village's id comes first, but the capital's name is set first and takes its first place.
		const points = [
			standing('a-village', 'village', 0, 0),
			standing('z-capital', 'capital', 0, 100),
		];
		const set = labels(points, { 'a-village': 'Wick', 'z-capital': 'Caldmoor' });
		const capital = set.find(({ id }) => id === 'label/z-capital');
		expect(capital?.glyphs[1]).toBeGreaterThan(0);
		expect(capital?.glyphs[2]).toBeGreaterThan(0);
		const village = set.find(({ id }) => id === 'label/a-village');
		if (village) expect(village.glyphs[1]).toBeLessThan(0);
	});

	it('are set alike whatever order the points come in', () => {
		const points = Array.from({ length: 24 }, (_, k) =>
			standing(
				`p${k}`,
				CLASSES[k % CLASSES.length] ?? 'town',
				(k % 6) * 12_000,
				Math.floor(k / 6) * 9_000,
			),
		);
		const names = Object.fromEntries(
			points.map(({ id }, k) => [id, NAMES[k % NAMES.length] ?? '']),
		);
		const a = labels(points, names);
		const b = labels([...points].reverse(), names);
		expect(b).toEqual(a);
	});

	it('keep off a road beside the mark where another place is clear', () => {
		const out = reachOf('town') + style.gapMm * METERS_PER_MM;
		// A road down the right of the mark, through every place on its right.
		const through = road(out + 3_000, -100_000, out + 3_000, 100_000);
		const [label] = labels(
			[standing('holt', 'town', 0, 0)],
			{ holt: 'Holt' },
			{
				over: { lines: [through], courses: [] },
			},
		);
		expect(label?.glyphs[1]).toBeLessThan(0);
	});

	it('keep off water beside the mark where another place is clear, and pay a dry valley no mind', () => {
		const out = reachOf('town') + style.gapMm * METERS_PER_MM;
		const wet = river(out + 3_000, -100_000, out + 3_000, 100_000);
		const [kept] = labels(
			[standing('holt', 'town', 0, 0)],
			{ holt: 'Holt' },
			{
				over: { lines: [], courses: [wet] },
			},
		);
		expect(kept?.glyphs[1]).toBeLessThan(0);
		const dry = river(out + 3_000, -100_000, out + 3_000, 100_000, false);
		const [beside] = labels(
			[standing('holt', 'town', 0, 0)],
			{ holt: 'Holt' },
			{
				over: { lines: [], courses: [dry] },
			},
		);
		expect(beside?.glyphs[1]).toBeGreaterThan(0);
	});

	it('stay inside the world: a name at its east edge stands to the left of its mark', () => {
		const [label] = labels([standing('holt', 'town', EXTENT.maxX - 5_000, 0)], { holt: 'Holt' });
		expect(label?.glyphs[1]).toBeLessThan(0);
		if (label) expect(onPage(label).maxX).toBeLessThanOrEqual(EXTENT.maxX);
	});

	it('stand where their mark is drawn: lifted by the ground it stands on', () => {
		const liftPerM = 0.0014 * METERS_PER_MM * 1e-3;
		const [label] = labels(
			[standing('holt', 'town', 0, 0)],
			{ holt: 'Holt' },
			{
				heightAt: () => 1_000,
				liftPerM,
			},
		);
		expect(label?.heightM).toBe(1_000);
		expect(label?.glyphs[2]).toBeGreaterThan(0);
	});

	it('are none for a point with no name, of a class the style sets none for, or with no face', () => {
		expect(labels([standing('holt', 'town', 0, 0)], {})).toEqual([]);
		expect(labels([standing('holt', 'hamlet', 0, 0)], { holt: 'Holt' })).toEqual([]);
		const marks = pointMarks([standing('holt', 'town', 0, 0)], shapesOf, () => 0, new PointCache());
		const cache = new LabelCache();
		expect(
			pointLabels(
				[standing('holt', 'town', 0, 0)],
				{ holt: 'Holt' },
				marks,
				gatherCrossings(NOTHING_OVER, VIEW, cache),
				style,
				new Map(),
				VIEW,
				cache,
			),
		).toEqual([]);
	});

	it('are the same from a kept cache as afresh when a new name comes within spacing of one in the next cell', () => {
		// The capital put last sets its name 0.67 mm below the village's, within the 0.8 mm names
		// keep apart, but in the next row of the cells they are looked up in: kept, the village's
		// name stood where a fresh derive finds no room for it.
		const puts = [
			standing('p4', 'capital', -63_148, 62_197),
			standing('p6', 'town', -114_526, -49_236),
			standing('p10', 'village', -87_517, -28_714),
			standing('p11', 'capital', -128_264, 41_231),
		];
		const names = { p4: 'Ashbury', p6: 'Ashbury', p10: 'Gullhaven', p11: 'Holt' };
		const cache = new LabelCache();
		puts.forEach((_, k) => {
			const points = puts.slice(0, k + 1);
			expect(labels(points, names, { cache })).toEqual(labels(points, names));
		});
	});

	it('are the same from a kept cache as afresh when a capital becomes a town: the city it crowded is set first', () => {
		const names = { p0: 'Wick', p1: 'Ashbury' };
		const city = standing('p0', 'city', 4_543, 0);
		const steps = [
			[city, standing('p1', 'capital', -91_751, -6_676)],
			[city, standing('p1', 'town', -91_751, -6_676)],
		];
		const cache = new LabelCache();
		for (const points of steps)
			expect(labels(points, names, { cache })).toEqual(labels(points, names));
	});

	it('are set again under other rules: villages ranked first take the room a capital took', () => {
		// The village 3 mm below the capital: whichever is set first stands to the right of its mark.
		const points = [
			standing('a-village', 'village', 0, 30_000),
			standing('z-capital', 'capital', 0, 0),
		];
		const names = { 'a-village': 'Wick', 'z-capital': 'Caldmoor' };
		const villagesFirst: LabelStyle = {
			...style,
			points: Object.fromEntries(
				Object.entries(style.points).map(([id, rule]) => [
					id,
					{ ...rule, rank: id === 'village' ? -1 : rule.rank },
				]),
			),
		};
		const cache = new LabelCache();
		labels(points, names, { cache });
		const fresh = labels(points, names, { rules: villagesFirst });
		expect(fresh).not.toEqual(labels(points, names));
		expect(labels(points, names, { cache, rules: villagesFirst })).toEqual(fresh);
	});

	it('are set again in other faces', () => {
		const semibold = faces.get('kiln-sans-semibold');
		if (!semibold) throw new Error('the faces hold a semibold');
		const heavier: FaceSet = new Map([...faces.keys()].map((id) => [id, semibold]));
		const points = [standing('holt', 'town', 0, 0)];
		const cache = new LabelCache();
		labels(points, { holt: 'Holt' }, { cache });
		expect(labels(points, { holt: 'Holt' }, { cache, setIn: heavier })).toEqual(
			labels(points, { holt: 'Holt' }, { setIn: heavier }),
		);
	});

	it('number the roads and water they keep off afresh as they come and go, never more than twice what there is', () => {
		const cache = new LabelCache();
		const points = [standing('holt', 'town', 0, 0)];
		const courses = [river(-60_000, 20_000, 60_000, 20_000)];
		for (let k = 0; k < ROADS_REDRAWN; k++) {
			labels(
				points,
				{ holt: 'Holt' },
				{ cache, over: { lines: [road(k * 100, -60_000, k * 100, 60_000)], courses } },
			);
			const held = cache.crossings?.held ?? 0;
			expect(cache.crossings?.numbered).toBeLessThanOrEqual(2 * held);
		}
	});

	it('keep clear of the glyphs of names set before them, and not of their bounds', () => {
		const holt = standing('p', 'town', 0, 0);
		const alone = labels([holt], { p: 'Holt' });
		const [free] = alone;
		if (!free) throw new Error('no label');
		// A run of glyphs from just east of the mark, across where the name stood: it takes another place.
		const across = nameBefore('r', 2, 0, 20);
		const [moved] = labels(
			[holt],
			{ p: 'Holt' },
			{
				earlier: { labels: [across.label], boxes: new Map([[across.label.id, across.boxes]]) },
			},
		);
		if (!moved) throw new Error('no label');
		for (const box of across.boxes) {
			const page = onPage(moved);
			const meet =
				page.minX < box.maxX &&
				box.minX < page.maxX &&
				page.minY < box.maxY &&
				box.minY < page.maxY;
			expect(meet).toBe(false);
		}
		expect(moved.key).not.toBe(free.key);
		// Glyphs far below, under bounds that reach over it: the name stands where it stood alone.
		const below = nameBefore('r', -5, 12, 20);
		const [kept] = labels(
			[holt],
			{ p: 'Holt' },
			{
				earlier: { labels: [below.label], boxes: new Map([[below.label.id, below.boxes]]) },
			},
		);
		expect(kept?.key).toBe(free.key);
		// Without its glyphs' boxes, a name set before bars all of its bounds.
		const [barred] = labels([holt], { p: 'Holt' }, { earlier: { labels: [below.label] } });
		expect(barred?.key).not.toBe(free.key);
		expect(moved.bounds.maxX).toBeLessThan(0);
	});

	it('are set again as names set before them come, go and move near them, as they would be afresh', () => {
		const cache = new LabelCache();
		const points = [standing('p', 'town', 0, 0), standing('q', 'village', 40 * METERS_PER_MM, 0)];
		const names = { p: 'Holt', q: 'Wick' };
		const at = (x: number, y: number) => {
			const { label, boxes } = nameBefore('r', x, y, 12);
			return { labels: [label], boxes: new Map([[label.id, boxes]]) };
		};
		for (const earlier of [
			NO_NAMES_BEFORE,
			at(-5, 0),
			at(-5, 6),
			at(35, 0),
			NO_NAMES_BEFORE,
			at(-5, 0),
		]) {
			const kept = labels(points, names, { cache, earlier });
			const fresh = labels(points, names, { earlier });
			expect(kept.map(({ id, key }) => `${id} ${key}`)).toEqual(
				fresh.map(({ id, key }) => `${id} ${key}`),
			);
		}
	});

	// Regression: what a name set before these covers was kept by the name's key, though it is
	// drawn where the view's tilt lifts it. Under another tilt a kept cache went on barring the
	// place the name had been drawn at, and left free the place it is drawn at now.
	it('keep clear of a name set before them where the tilt at hand draws it, kept as afresh', () => {
		const LIFT_PER_M = 2;
		/** Lifted, the name is drawn this far up the page from where it lies. */
		const LIFTED_M = 30 * METERS_PER_MM;
		const points = [standing('p', 'town', 0, 0)];
		const names = { p: 'Holt' };
		const [alone] = labels(points, names);
		if (!alone) throw new Error('a town with nothing near it has its name');
		const wanted = onPage(alone);
		// A name that covers the town's first place while the view is tilted, and lies far south.
		const before: LabelItem = {
			...nameBefore('r', 0, 0, 1).label,
			x: wanted.minX,
			y: wanted.minY + LIFTED_M,
			heightM: LIFTED_M / LIFT_PER_M,
			bounds: {
				minX: 0,
				minY: 0,
				maxX: wanted.maxX - wanted.minX,
				maxY: wanted.maxY - wanted.minY,
			},
		};
		const earlier = { labels: [before] };
		const cache = new LabelCache();
		const [tilted] = labels(points, names, { cache, earlier, liftPerM: LIFT_PER_M });
		expect(tilted && onPage(tilted)).not.toEqual(wanted);
		const [kept] = labels(points, names, { cache, earlier });
		const [fresh] = labels(points, names, { earlier });
		expect(fresh && onPage(fresh)).toEqual(wanted);
		expect(kept?.key).toBe(fresh?.key);
	});

	it('are the same from a kept cache as worked out afresh, whatever changes between', () => {
		// Spread over several of the cells marks and names are looked up in, so a name may stand
		// near another across the line between two cells.
		const change = fc.oneof(
			{
				arbitrary: fc.record({
					kind: fc.constant('put' as const),
					x: fc.integer({ min: -SPREAD_M, max: SPREAD_M }),
					y: fc.integer({ min: -SPREAD_M / 2, max: SPREAD_M / 2 }),
					classId: fc.constantFrom(...CLASSES),
				}),
				weight: PUT_WEIGHT,
			},
			fc.record({
				kind: fc.constant('move' as const),
				which: fc.nat(),
				dx: fc.integer({ min: -STEP_M, max: STEP_M }),
				dy: fc.integer({ min: -STEP_M, max: STEP_M }),
			}),
			fc.record({
				kind: fc.constant('reclass' as const),
				which: fc.nat(),
				classId: fc.constantFrom(...CLASSES),
			}),
			fc.record({
				kind: fc.constant('rename' as const),
				which: fc.nat(),
				name: fc.constantFrom(...NAMES),
			}),
			fc.record({ kind: fc.constant('remove' as const), which: fc.nat() }),
			fc.record({
				kind: fc.constant('road' as const),
				x: fc.integer({ min: -SPREAD_M, max: SPREAD_M }),
			}),
			fc.record({
				kind: fc.constant('river' as const),
				y: fc.integer({ min: -SPREAD_M / 2, max: SPREAD_M / 2 }),
			}),
		);
		fc.assert(
			fc.property(fc.array(change, { minLength: 1, maxLength: KEPT_STEPS }), (changes) => {
				const cache = new LabelCache();
				let points: PointStanding[] = [];
				let names: Record<string, string> = {};
				let lines: LineItem[] = [];
				let courses: Watercourse[] = [];
				let next = 0;
				const at = (which: number) => which % points.length;
				for (const step of changes) {
					if (step.kind === 'put') {
						const id = `p${next++}`;
						points = [...points, standing(id, step.classId, step.x, step.y)];
						names = { ...names, [id]: NAMES[next % NAMES.length] ?? '' };
					} else if (step.kind === 'move' && points.length > 0) {
						points = points.map((point, k) =>
							k === at(step.which)
								? { ...point, x: point.x + step.dx, y: point.y + step.dy }
								: point,
						);
					} else if (step.kind === 'reclass' && points.length > 0) {
						points = points.map((point, k) =>
							k === at(step.which) ? standing(point.id, step.classId, point.x, point.y) : point,
						);
					} else if (step.kind === 'rename' && points.length > 0) {
						const id = points[at(step.which)]?.id ?? '';
						names = { ...names, [id]: step.name };
					} else if (step.kind === 'remove' && points.length > 0) {
						points = points.filter((_, k) => k !== at(step.which));
					} else if (step.kind === 'road') {
						lines = [road(step.x, -SPREAD_M, step.x, SPREAD_M)];
					} else if (step.kind === 'river') {
						courses = [river(-SPREAD_M, step.y, SPREAD_M, step.y)];
					}
					const over = { lines, courses };
					const kept = labels(points, names, { over, cache });
					const fresh = labels(points, names, { over });
					expect(kept).toEqual(fresh);
				}
			}),
			{ numRuns: KEPT_RUNS },
		);
	});
});

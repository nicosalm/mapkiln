import { inkStyle } from '@map/packs';
import { type Bounds, groundSource, type LabelItem, SURFACE_TILE_CELLS } from '@map/scene';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import { createCaches, deriveMap } from './derive';
import { archipelagoWorld, FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from './fixtures';
import { boxesBefore } from './label-room';
import { layOutSheet, roundLength, type SheetInput, type SheetPart } from './sheet';
import { areaOp, input } from './test-derive';
import { circle, op } from './test-fixtures';

const KM = 1_000;
const MILE = 1_609.344;

async function sheetOf(parts: readonly SheetPart[], title = 'Kestria') {
	const faces = await testFaces();
	const { scene } = deriveMap({
		...input(archipelagoWorld()),
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		frame: FIXTURE_FRAME,
		faces,
		sheet: { parts, title, units: 'km' },
	});
	return scene;
}

const grown = (b: Bounds, byM: number): Bounds => ({
	minX: b.minX - byM,
	minY: b.minY - byM,
	maxX: b.maxX + byM,
	maxY: b.maxY + byM,
});
const area = (b: Bounds) => (b.maxX - b.minX) * (b.maxY - b.minY);

describe('roundLength', () => {
	it('gives the longest length of one, two or five times a power of ten no longer than the most', () => {
		expect(roundLength(1_033 * KM, KM).length).toBe(1_000);
		expect(roundLength(480 * KM, KM).length).toBe(200);
		expect(roundLength(52 * KM, KM).length).toBe(50);
		expect(roundLength(700 * MILE, MILE).length).toBe(500);
		expect(roundLength(0.4 * KM, KM).length).toBe(1);
	});

	// A logarithm lands a hair under a whole power of ten in some browsers: the length is found
	// by multiplying, so every browser draws the same scale.
	it('takes a most that is itself a power of ten whole', () => {
		for (const most of [1, 10, 100, 1_000, 10_000, 100_000]) {
			expect(roundLength(most * KM, KM)).toEqual({ length: most, segments: 4 });
		}
	});

	it('cuts it into segments that each end at a round figure', () => {
		const ends = ({ length, segments }: { length: number; segments: number }) =>
			Array.from({ length: segments + 1 }, (_, k) => (length * k) / segments);
		expect(ends(roundLength(1_033 * KM, KM))).toEqual([0, 250, 500, 750, 1_000]);
		expect(ends(roundLength(480 * KM, KM))).toEqual([0, 50, 100, 150, 200]);
		expect(ends(roundLength(700 * MILE, MILE))).toEqual([0, 100, 200, 300, 400, 500]);
	});
});

describe('the sheet', () => {
	it('is laid out only where something of it is shown', async () => {
		expect((await sheetOf([])).sheet).toBeUndefined();
	});

	it('runs its line along the world’s edge, where the grid stops, with the paper outside it', async () => {
		const scene = await sheetOf(['frame']);
		const sheet = scene.sheet;
		if (!sheet) throw new Error('no sheet');
		const { marginMm, lineMm, paper, ink } = inkStyle.sheet;
		const halfLineM = (lineMm * FIXTURE_METERS_PER_MM) / 2;
		expect(sheet.bounds).toEqual(grown(FIXTURE_EXTENT, marginMm * FIXTURE_METERS_PER_MM));
		const [frame] = sheet.marks;
		const covered = (color: string) => {
			const bands = (frame?.shapes ?? []).filter((shape) => shape.color === color);
			expect(bands).toHaveLength(4);
			return bands.reduce((sum, shape) => {
				if (shape.kind !== 'polygon') return sum;
				const [x0 = 0, y0 = 0, x1 = 0, , , y2 = 0] = shape.points;
				return sum + Math.abs((x1 - x0) * (y2 - y0));
			}, 0);
		};
		const ROUNDING = -3;
		expect(covered(paper)).toBeCloseTo(
			area(sheet.bounds) - area(grown(FIXTURE_EXTENT, halfLineM)),
			ROUNDING,
		);
		expect(covered(ink)).toBeCloseTo(
			area(grown(FIXTURE_EXTENT, halfLineM)) - area(grown(FIXTURE_EXTENT, -halfLineM)),
			ROUNDING,
		);
		expect(sheet.labels).toEqual([]);
	});

	it('stands its title, arrow and scale inside the line, each as far in from it', async () => {
		const sheet = (await sheetOf(['title', 'north', 'scale'])).sheet;
		if (!sheet) throw new Error('no sheet');
		const insetM = inkStyle.sheet.insetMm * FIXTURE_METERS_PER_MM;
		const NEAR_M = 1;
		const [title] = sheet.labels;
		expect(Math.abs((title?.x ?? 0) - (FIXTURE_EXTENT.minX + insetM))).toBeLessThan(NEAR_M);
		const extentOf = (id: string) => {
			const item = sheet.marks.find((mark) => mark.id === id);
			const points = (item?.shapes ?? []).flatMap((shape) =>
				shape.kind === 'polygon' ? shape.points : [],
			);
			const xs = points.filter((_, k) => k % 2 === 0).map((x) => x + (item?.x ?? 0));
			const ys = points.filter((_, k) => k % 2 === 1).map((y) => y + (item?.y ?? 0));
			return { minX: Math.min(...xs), maxX: Math.max(...xs), maxY: Math.max(...ys) };
		};
		// The arrow's east half is ringed with ink, which reaches a little past its box.
		const ringM = inkStyle.sheet.north.lineMm * FIXTURE_METERS_PER_MM;
		expect(extentOf('sheet/north').maxX).toBeCloseTo(FIXTURE_EXTENT.maxX - insetM + ringM, 3);
		const lineM = inkStyle.sheet.scale.lineMm * FIXTURE_METERS_PER_MM;
		expect(extentOf('sheet/scale').minX).toBeCloseTo(FIXTURE_EXTENT.minX + insetM - lineM, 3);
		const lowest = Math.max(...sheet.labels.map(({ y, bounds }) => y + bounds.maxY));
		expect(lowest).toBeLessThan(FIXTURE_EXTENT.maxY - insetM / 2);
	});

	it('titles the sheet with the world’s name in capitals, and draws the arrow and the scale it shows', async () => {
		const scene = await sheetOf(['title', 'north', 'scale'], 'Isles of Kestria');
		const sheet = scene.sheet;
		if (!sheet) throw new Error('no sheet');
		expect(sheet.labels.map(({ text }) => text)).toEqual([
			'ISLES OF KESTRIA',
			'N',
			'0',
			'250',
			'500',
			'750',
			'1000',
			' km',
		]);
		expect(sheet.marks.map(({ id }) => id)).toEqual(['sheet/north', 'sheet/scale']);
		for (const item of [...sheet.marks, ...sheet.labels]) expect(item.heightM).toBe(0);
		// Every word reads over the map as a name does, by the halo names have.
		for (const { halo } of sheet.labels) expect(halo?.color).toBe(inkStyle.sheet.halo.color);
		// Laid out alike every time.
		expect((await sheetOf(['title', 'north', 'scale'], 'Isles of Kestria')).sheet).toEqual(sheet);
	});

	it('puts each figure under the end of its segment, the units after the last', async () => {
		const sheet = (await sheetOf(['scale'])).sheet;
		if (!sheet) throw new Error('no sheet');
		const [bar] = sheet.marks;
		const figures = sheet.labels.filter(({ text }) => text !== ' km');
		const middle = ({ x, bounds }: (typeof figures)[number]) => x + (bounds.minX + bounds.maxX) / 2;
		const xs = (bar?.shapes[0]?.kind === 'polygon' ? bar.shapes[0].points : []).filter(
			(_, k) => k % 2 === 0,
		);
		const lineM = inkStyle.sheet.scale.lineMm * FIXTURE_METERS_PER_MM;
		const start = (bar?.x ?? 0) + Math.min(...xs) + lineM;
		const end = (bar?.x ?? 0) + Math.max(...xs) - lineM;
		const stepM = (end - start) / (figures.length - 1);
		const NEAR_M = 1;
		figures.forEach((figure, k) => {
			expect(Math.abs(middle(figure) - (start + k * stepM))).toBeLessThan(NEAR_M);
		});
		const units = sheet.labels.at(-1);
		const last = figures.at(-1);
		expect(units?.x).toBeGreaterThan((last?.x ?? 0) + (last?.bounds.minX ?? 0));
	});

	it('is the world itself with no frame, and with one cuts the map along the world’s edge', async () => {
		const plain = (await sheetOf(['title'])).sheet;
		expect(plain?.bounds).toEqual(FIXTURE_EXTENT);
		expect(plain?.cut).toBeUndefined();
		expect((await sheetOf(['frame'])).sheet?.cut).toEqual(FIXTURE_EXTENT);
	});

	it('runs land painted across the world’s edge on past it under its frame, with no shore along the edge', () => {
		const across = op(circle(0, FIXTURE_EXTENT.maxY, 600_000));
		const NEAR_M = 1_000;
		const DEEP_M = 150_000;
		const atEdge = (parts: SheetPart[]) => {
			const { scene } = deriveMap({
				...input({ surface: [across] }),
				sheet: { parts, title: 'Kestria', units: 'km' },
			});
			const ground = groundSource(scene.items, scene.sea, scene.climate);
			return {
				near: ground.inlandAt(0, FIXTURE_EXTENT.maxY - NEAR_M),
				deep: ground.inlandAt(0, FIXTURE_EXTENT.maxY - DEEP_M),
				past: scene.items.some(
					({ tj, cellM }) => tj * SURFACE_TILE_CELLS * cellM >= FIXTURE_EXTENT.maxY,
				),
			};
		};
		// With no frame the world ends at its edge, where the land meets the sea.
		const open = atEdge([]);
		expect(open.near).toBeLessThan(open.deep);
		expect(open.past).toBe(false);
		const framed = atEdge(['frame']);
		expect(framed.near).toBeGreaterThanOrEqual(framed.deep);
		expect(framed.past).toBe(true);
	});

	it('gives with kept caches what a fresh derive gives, as its parts are turned on and off and its title changes', async () => {
		const faces = await testFaces();
		// Land, a range, a forest and a town's name, each reaching the world's edge or its corner.
		const world = {
			...input({
				surface: [
					op(circle(0, FIXTURE_EXTENT.maxY, 600_000)),
					op(circle(-3_700_000, -1_750_000, 300_000)),
				],
				relief: [areaOp(-200_000, FIXTURE_EXTENT.maxY - 80_000, 150_000, 'mountains')],
				cover: [areaOp(250_000, FIXTURE_EXTENT.maxY - 60_000, 120_000, 'forest')],
			}),
			points: [
				{
					id: 'e_holt',
					kind: 'settlement' as const,
					classId: 'town',
					x: -3_800_000,
					y: -1_792_000,
				},
			],
			names: { e_holt: 'Holtwick Harbour' },
			faces,
		};
		const sheets: (SheetInput | undefined)[] = [
			undefined,
			{ parts: ['frame'], title: 'Kestria', units: 'km' },
			{ parts: ['frame', 'title', 'north', 'scale'], title: 'Kestria', units: 'km' },
			{ parts: ['title', 'scale'], title: 'Isles of Kestria', units: 'mi' },
			undefined,
			{ parts: ['frame', 'title'], title: 'Isles of Kestria', units: 'km' },
		];
		const caches = createCaches();
		for (const sheet of sheets) {
			const step = sheet ? { ...world, sheet } : world;
			expect(deriveMap(step, caches).scene).toEqual(deriveMap(step).scene);
		}
	});

	it('keeps the map’s names clear of its title', async () => {
		const faces = await testFaces();
		const town = {
			id: 'e_holt',
			kind: 'settlement' as const,
			classId: 'town',
			x: -3_800_000,
			y: -1_792_000,
		};
		const derive = (parts: SheetPart[]) =>
			deriveMap({
				...input({ surface: [op(circle(-3_700_000, -1_750_000, 300_000))] }),
				points: [town],
				names: { e_holt: 'Holtwick Harbour' },
				faces,
				sheet: { parts, title: 'Isles of Kestria', units: 'km' },
			}).scene;
		const box = (label: LabelItem | undefined, liftPerM: number) =>
			label ? boxesBefore(label, liftPerM)[0] : undefined;
		const overlap = (a?: Bounds, b?: Bounds) =>
			a !== undefined &&
			b !== undefined &&
			a.minX < b.maxX &&
			b.minX < a.maxX &&
			a.minY < b.maxY &&
			b.minY < a.maxY;
		const titled = derive(['title']);
		const title = box(titled.sheet?.labels[0], 0);
		const nameIn = (scene: typeof titled) =>
			box(
				scene.labels?.find(({ id }) => id.endsWith('e_holt')),
				scene.terrain.liftPerM,
			);
		// Where the title stands, the name would stand without it.
		expect(overlap(nameIn(derive([])), title)).toBe(true);
		expect(nameIn(titled)).toBeDefined();
		expect(overlap(nameIn(titled), title)).toBe(false);
	});
});

describe('the sheet’s size', () => {
	const sheet = inkStyle.sheet;
	/** A world whose sheet's shorter side is `sideMm` on paper, twice as wide as tall. */
	const world = (sideMm: number): Bounds => {
		const half = (sideMm * FIXTURE_METERS_PER_MM) / 2;
		return { minX: -2 * half, minY: -half, maxX: 2 * half, maxY: half };
	};
	async function laid(sideMm: number, input: Partial<SheetInput> = {}) {
		const faces = await testFaces();
		return layOutSheet(
			{ extent: world(sideMm), metersPerMm: FIXTURE_METERS_PER_MM },
			{
				parts: ['frame', 'title', 'subtitle', 'north', 'scale'],
				title: 'Aldria',
				units: 'km',
				...input,
			},
			sheet,
			faces,
			'sans',
		);
	}
	const label = (items: Awaited<ReturnType<typeof laid>>, id: string) =>
		items?.labels.find((item) => item.id === `sheet/${id}`);

	it('sets the title, its subtitle and the rest in proportion to a sheet resized smaller or larger', async () => {
		const reference = await laid(sheet.referenceSideMm, { subtitle: 'The Western Kingdoms' });
		const half = await laid(sheet.referenceSideMm / 2, { subtitle: 'The Western Kingdoms' });
		for (const id of ['title', 'subtitle']) {
			expect((label(half, id)?.emM ?? 0) / (label(reference, id)?.emM ?? 1)).toBeCloseTo(0.5);
		}
	});

	it('keeps what it shows readable on the smallest world and in its place on the largest', async () => {
		const reference = label(await laid(sheet.referenceSideMm), 'title')?.emM ?? 1;
		const tiny = label(await laid(sheet.referenceSideMm / 100), 'title')?.emM ?? 0;
		const huge = label(await laid(sheet.referenceSideMm * 100), 'title')?.emM ?? 0;
		expect(tiny / reference).toBeCloseTo(sheet.scaled.least);
		expect(huge / reference).toBeCloseTo(sheet.scaled.most);
	});

	it('sets the subtitle under the title, and leaves it out where the world gives none', async () => {
		const items = await laid(sheet.referenceSideMm, { subtitle: '  The Western Kingdoms  ' });
		const title = label(items, 'title');
		const subtitle = label(items, 'subtitle');
		expect(subtitle?.text).toBe('The Western Kingdoms');
		expect(subtitle?.x).toBe(title?.x);
		expect(subtitle?.y ?? 0).toBeGreaterThan(title?.y ?? 0);
		expect(label(await laid(sheet.referenceSideMm), 'subtitle')).toBeUndefined();
		expect(
			label(await laid(sheet.referenceSideMm, { subtitle: '   ' }), 'subtitle'),
		).toBeUndefined();
	});
});

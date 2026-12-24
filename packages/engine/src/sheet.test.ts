import { DEFAULT_CONTENT_PACK, inkStyle } from '@map/packs';
import { type Bounds, groundSource, type LabelItem, SURFACE_TILE_CELLS } from '@map/scene';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import { createCaches, deriveMap } from './derive';
import { archipelagoWorld, FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from './fixtures';
import { boxesBefore } from './label-room';
import {
	layOutSheet,
	legendEntries,
	roundLength,
	type SheetInput,
	type SheetPart,
	sheetKeptClear,
} from './sheet';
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
		// The side bands lie over the ends of the top and bottom ones, so each corner is covered twice.
		const CORNERS = 4;
		const marginM = marginMm * FIXTURE_METERS_PER_MM - halfLineM;
		const lineM = 2 * halfLineM;
		expect(covered(paper)).toBeCloseTo(
			area(sheet.bounds) - area(grown(FIXTURE_EXTENT, halfLineM)) + CORNERS * marginM ** 2,
			ROUNDING,
		);
		expect(covered(ink)).toBeCloseTo(
			area(grown(FIXTURE_EXTENT, halfLineM)) -
				area(grown(FIXTURE_EXTENT, -halfLineM)) +
				CORNERS * lineM ** 2,
			ROUNDING,
		);
		expect(sheet.labels).toEqual([]);
	});

	// The four bands of the paper met edge to edge at the corners, and a hairline of the map
	// showed between them in an export.
	it('leaves no seam at the frame’s corners: its side bands run the sheet’s whole height', async () => {
		const sheet = (await sheetOf(['frame'])).sheet;
		const [frame] = sheet?.marks ?? [];
		if (!sheet || !frame) throw new Error('no frame');
		const tall = sheet.bounds.maxY - sheet.bounds.minY;
		const wide = sheet.bounds.maxX - sheet.bounds.minX;
		const sizes = frame.shapes
			.filter((shape) => shape.color === inkStyle.sheet.paper)
			.map((shape) => {
				if (shape.kind !== 'polygon') return { width: 0, height: 0 };
				const [x0 = 0, y0 = 0, x1 = 0, , , y2 = 0] = shape.points;
				return { width: Math.abs(x1 - x0), height: Math.abs(y2 - y0) };
			});
		expect(sizes.filter(({ height }) => Math.abs(height - tall) < 1)).toHaveLength(2);
		expect(sizes.filter(({ width }) => Math.abs(width - wide) < 1)).toHaveLength(2);
	});

	it('stands its title and scale inside the line, each as far in from it, and the rose clear of it', async () => {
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
		expect(extentOf('sheet/north').maxX).toBeLessThan(FIXTURE_EXTENT.maxX - insetM);
		const lineM = inkStyle.sheet.scale.lineMm * FIXTURE_METERS_PER_MM;
		expect(extentOf('sheet/scale').minX).toBeCloseTo(FIXTURE_EXTENT.minX + insetM - lineM, 3);
		const lowest = Math.max(...sheet.labels.map(({ y, bounds }) => y + bounds.maxY));
		expect(lowest).toBeLessThan(FIXTURE_EXTENT.maxY - insetM / 2);
	});

	// Set by its right edge, a tall narrow needle stood nearer the line beside it than the one
	// above it, and read as pushed into the corner.
	it('stands the rose and its letter in the corner by their middle, as far from the line beside them as from the line above', async () => {
		const sheet = (await sheetOf(['north'])).sheet;
		const rose = sheet?.marks.find(({ id }) => id === 'sheet/north');
		const letter = sheet?.labels.find(({ id }) => id === 'sheet/north/letter');
		if (!rose || !letter) throw new Error('no rose');
		const { insetMm, north } = inkStyle.sheet;
		const m = FIXTURE_METERS_PER_MM;
		const tallM = (north.letterCapMm + north.gapMm + north.northMm + north.mainMm) * m;
		const fromLine = insetMm * m + tallM / 2;
		expect(FIXTURE_EXTENT.maxX - rose.x).toBeCloseTo(fromLine, 3);
		expect(letter.x).toBeCloseTo(rose.x, 3);
		const capTop = letter.y - north.letterCapMm * m;
		const foot = rose.y + north.mainMm * m;
		expect(capTop - FIXTURE_EXTENT.minY).toBeCloseTo(insetMm * m, 3);
		expect((capTop + foot) / 2 - FIXTURE_EXTENT.minY).toBeCloseTo(fromLine, 3);
	});

	it('draws the rose as a ring under eight points, the north point the longest, in the sheet’s ink and paper', async () => {
		const sheet = (await sheetOf(['north'])).sheet;
		const rose = sheet?.marks.find(({ id }) => id === 'sheet/north');
		if (!rose) throw new Error('no rose');
		const { north, ink, paper } = inkStyle.sheet;
		const m = FIXTURE_METERS_PER_MM;
		const [ring, ...stars] = rose.shapes;
		expect(ring).toEqual({
			kind: 'ring',
			radiusM: north.ringMm * m,
			widthM: north.lineMm * m,
			color: ink,
		});
		expect(new Set(rose.shapes.map(({ color }) => color))).toEqual(new Set([ink, paper]));
		// Two stars, each an outline in ink and four halves in paper; the main one is drawn last.
		const outlines = stars.flatMap((shape) =>
			shape.kind === 'polygon' && shape.color === ink ? [shape.points] : [],
		);
		expect(outlines).toHaveLength(2);
		expect(stars.filter(({ color }) => color === paper)).toHaveLength(8);
		const reach = (points: readonly number[]) => {
			const xs = points.filter((_, k) => k % 2 === 0);
			const ys = points.filter((_, k) => k % 2 === 1);
			return {
				north: -Math.min(...ys),
				south: Math.max(...ys),
				east: Math.max(...xs),
				west: -Math.min(...xs),
			};
		};
		const main = reach(outlines[1] ?? []);
		expect(main.north).toBeCloseTo(north.northMm * m, 3);
		expect(main.south).toBeCloseTo(north.mainMm * m, 3);
		expect(main.east).toBeCloseTo(north.mainMm * m, 3);
		expect(main.west).toBeCloseTo(main.east, 3);
		const minor = reach(outlines[0] ?? []);
		expect(minor.north).toBeLessThan(main.south);
		expect(minor.east).toBeCloseTo(north.minorMm * m * Math.SQRT1_2, 3);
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
			'1,000',
			' km',
		]);
		expect(sheet.marks.map(({ id }) => id)).toEqual(['sheet/north', 'sheet/scale']);
		for (const item of [...sheet.marks, ...sheet.labels]) expect(item.heightM).toBe(0);
		// Regression: the last figure read 1000, where the app writes 1,000 everywhere else.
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
		const shrunk = (id: string) => (label(half, id)?.emM ?? 0) / (label(reference, id)?.emM ?? 1);
		expect(shrunk('title')).toBeCloseTo(0.5);
		// The subtitle's capitals would be 1.5 mm at half size: they keep the least a word may have.
		expect(shrunk('subtitle')).toBeCloseTo(sheet.leastCapMm / sheet.subtitle.capMm);
	});

	/** How tall a label's capitals are on paper, in millimeters. */
	const capMm = (item: ReturnType<typeof label>) =>
		item ? (-item.bounds.minY - (item.halo?.widthM ?? 0)) / FIXTURE_METERS_PER_MM : 0;

	// On a world resized to half the reference the scale's figures had 1 mm capitals, about 4 pt.
	it('keeps every word at the least size a word may have, on a sheet resized small', async () => {
		const half = await laid(sheet.referenceSideMm / 2, { subtitle: 'The Western Kingdoms' });
		const NEAR_DIGITS = 6;
		expect(capMm(label(half, 'scale/0'))).toBeCloseTo(sheet.leastCapMm, NEAR_DIGITS);
		expect(capMm(label(half, 'north/letter'))).toBeCloseTo(sheet.leastCapMm, NEAR_DIGITS);
		expect(capMm(label(half, 'title'))).toBeCloseTo(sheet.title.capMm / 2, NEAR_DIGITS);
		const reference = await laid(sheet.referenceSideMm);
		expect(capMm(label(reference, 'scale/0'))).toBeCloseTo(sheet.scale.labelCapMm, NEAR_DIGITS);
	});

	describe('on a world of any width', () => {
		const LEAST_WIDTH_KM = 200;
		const WIDEST_KM = 16_000;
		const GROWTH = 1.05;
		const widthsKm: number[] = [];
		for (let km = LEAST_WIDTH_KM; km <= WIDEST_KM; km *= GROWTH) widthsKm.push(km);
		const sideMm = (widthKm: number) => (widthKm * KM) / 2 / FIXTURE_METERS_PER_MM;
		const scaleOf = async (widthKm: number, units: SheetInput['units']) =>
			((await laid(sideMm(widthKm), { parts: ['scale'], units }))?.labels ?? [])
				.filter(({ id }) => id !== 'sheet/scale/units')
				.map((item) => ({ item, value: Number(item.text.replace(',', '')) }));

		// A bar 10 miles long ends its segments at 2.5 and 7.5, which were written 3 and 8.
		it('writes the figure at each segment’s end as it is', async () => {
			for (const units of ['km', 'mi'] as const) {
				for (const widthKm of widthsKm) {
					const figures = await scaleOf(widthKm, units);
					const last = figures.at(-1);
					if (!last) throw new Error('no figures');
					const barStart = -widthKm * (KM / 2);
					const unitM = units === 'km' ? KM : MILE;
					const zeroX = last.item.x - last.value * unitM;
					expect(zeroX).toBeGreaterThan(barStart);
					for (const { item, value } of figures) {
						expect(item.x).toBeCloseTo(zeroX + value * unitM, 3);
					}
				}
			}
		});

		// Up to about 1,200 km wide, a bar's figures were written over one another.
		it('writes only the figures with room between them, the last always among them', async () => {
			for (const units of ['km', 'mi'] as const) {
				for (const widthKm of widthsKm) {
					const figures = await scaleOf(widthKm, units);
					const mostM = widthKm * KM * sheet.scale.mostShare;
					expect(figures.at(-1)?.value).toBe(roundLength(mostM, units === 'km' ? KM : MILE).length);
					figures.slice(1).forEach(({ item }, k) => {
						const before = figures[k]?.item;
						if (!before) return;
						const gapM = item.x + item.bounds.minX - (before.x + before.bounds.maxX);
						expect(gapM + 2 * (item.halo?.widthM ?? 0)).toBeGreaterThan(0);
					});
				}
			}
			expect((await scaleOf(500, 'km')).map(({ value }) => value)).toEqual([0, 50]);
			expect((await scaleOf(1_000, 'km')).map(({ value }) => value)).toEqual([0, 50, 100]);
			expect((await scaleOf(4_000, 'km')).map(({ value }) => value)).toEqual([
				0, 100, 200, 300, 400, 500,
			]);
		});
	});

	it('sets a title too wide for the sheet smaller, clear of the rose, and no smaller than a word may be', async () => {
		const title = 'The Sundered Kingdoms of Aldria';
		const wide = await laid(sheet.referenceSideMm, { title });
		expect(capMm(label(wide, 'title'))).toBeCloseTo(sheet.title.capMm);
		const small = await laid(sheet.referenceSideMm / 8, { title });
		const set = label(small, 'title');
		const rose = small?.marks.find(({ id }) => id === 'sheet/north');
		if (!set || !rose) throw new Error('no title or rose');
		const reachM = sheet.north.mainMm * sheet.scaled.least * FIXTURE_METERS_PER_MM;
		expect(capMm(set)).toBeLessThan(sheet.title.capMm * sheet.scaled.least);
		expect(set.x + set.bounds.maxX).toBeLessThan(rose.x - reachM);
		const tiny = await laid(sheet.referenceSideMm / 20, { title });
		expect(capMm(label(tiny, 'title'))).toBeCloseTo(sheet.leastCapMm);
	});

	// The sheet's halo is as wide as the italic's strokes, and smudged the line over dark water.
	it('gives the subtitle a thinner halo than the sheet’s other words', async () => {
		const items = await laid(sheet.referenceSideMm, { subtitle: 'The Western Kingdoms' });
		const halo = (id: string) => (label(items, id)?.halo?.widthM ?? 0) / FIXTURE_METERS_PER_MM;
		expect(halo('subtitle')).toBeCloseTo(sheet.subtitle.haloMm);
		expect(halo('subtitle')).toBeLessThan(halo('scale/0'));
	});

	it('keeps what it shows readable on a small world and in its place on the largest', async () => {
		const reference = label(await laid(sheet.referenceSideMm), 'title')?.emM ?? 1;
		const tiny = label(await laid(sheet.referenceSideMm / 10), 'title')?.emM ?? 0;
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

describe('the sheet’s legend', () => {
	const sheet = inkStyle.sheet;
	const point = (classId: string) => ({ classId });
	const entriesOf = (points: string[], routes: string[]) =>
		legendEntries(
			inkStyle,
			DEFAULT_CONTENT_PACK,
			points.map(point),
			routes.map(point),
			FIXTURE_METERS_PER_MM,
		);
	async function laid(points: string[], routes: string[], parts: SheetPart[] = ['legend']) {
		return layOutSheet(
			{ extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
			{ parts, title: 'Kestria', units: 'km' },
			sheet,
			await testFaces(),
			'sans',
			entriesOf(points, routes),
		);
	}
	const boxOf = (items: Awaited<ReturnType<typeof laid>>): Bounds => {
		const box = items?.marks.find(({ id }) => id === 'sheet/legend/box');
		const paper = box?.shapes.find((shape) => shape.color === sheet.paper);
		if (!box || paper?.kind !== 'polygon') throw new Error('no legend');
		const xs = paper.points.filter((_, k) => k % 2 === 0).map((x) => x + box.x);
		const ys = paper.points.filter((_, k) => k % 2 === 1).map((y) => y + box.y);
		return {
			minX: Math.min(...xs),
			minY: Math.min(...ys),
			maxX: Math.max(...xs),
			maxY: Math.max(...ys),
		};
	};

	it('lists the classes the map uses and the style draws: points by rank, a capital first, then routes in the pack’s order', () => {
		const entries = entriesOf(['village', 'capital', 'village'], ['trail', 'road']);
		expect(entries.map(({ id, label }) => `${id}: ${label}`)).toEqual([
			'point/capital: Capital',
			'point/village: Village',
			'route/road: Road',
			'route/trail: Trail',
		]);
		expect(entriesOf([], [])).toEqual([]);
		expect(entriesOf(['no-such-class'], ['no-such-class'])).toEqual([]);
	});

	it('stands at the bottom right, as far in from both lines as the title is, under a heading', async () => {
		const items = await laid(['town'], ['road']);
		const box = boxOf(items);
		const insetM = sheet.insetMm * FIXTURE_METERS_PER_MM;
		expect(FIXTURE_EXTENT.maxX - box.maxX).toBeCloseTo(insetM, 3);
		expect(FIXTURE_EXTENT.maxY - box.maxY).toBeCloseTo(insetM, 3);
		expect(items?.labels.map(({ text }) => text)).toEqual(['LEGEND', 'Town', 'Road']);
		expect(items?.marks.map(({ id }) => id)).toEqual([
			'sheet/legend/box',
			'sheet/legend/point/town',
			'sheet/legend/route/road',
		]);
	});

	it('holds every sample and word inside its panel, however many classes it lists', async () => {
		const points = DEFAULT_CONTENT_PACK.points.classes.map(({ id }) => id);
		const routes = DEFAULT_CONTENT_PACK.routes.classes.map(({ id }) => id);
		for (const [somePoints, someRoutes] of [
			[points, routes],
			[points.slice(0, 1), []],
			[[], routes.slice(-1)],
		] as const) {
			const items = await laid([...somePoints], [...someRoutes]);
			const box = boxOf(items);
			for (const label of items?.labels ?? []) {
				expect(label.x + label.bounds.minX).toBeGreaterThanOrEqual(box.minX);
				expect(label.x + label.bounds.maxX).toBeLessThanOrEqual(box.maxX);
				expect(label.y + label.bounds.minY).toBeGreaterThanOrEqual(box.minY);
				expect(label.y + label.bounds.maxY).toBeLessThanOrEqual(box.maxY);
			}
			for (const mark of (items?.marks ?? []).slice(1)) {
				expect(mark.x).toBeGreaterThan(box.minX);
				expect(mark.x).toBeLessThan(box.maxX);
				expect(mark.y).toBeGreaterThan(box.minY);
				expect(mark.y).toBeLessThan(box.maxY);
			}
		}
	});

	it('draws a point class by its mark at the map’s size, and a route class by a sample of its line', async () => {
		const items = await laid(['town'], ['railroad']);
		const town = items?.marks.find(({ id }) => id === 'sheet/legend/point/town');
		const symbol = inkStyle.symbols.town ?? [];
		expect(town?.shapes.map(({ kind, color }) => `${kind} ${color}`)).toEqual(
			symbol.map(({ kind, color }) => `${kind} ${color}`),
		);
		const rail = items?.marks.find(({ id }) => id === 'sheet/legend/route/railroad');
		const style = inkStyle.routes.railroad;
		if (!rail || !style?.ties) throw new Error('no railroad');
		const ties = Math.round(sheet.legend.sampleMm / style.ties.everyMm);
		// A rim, the line, and a tie every so far along the sample.
		expect(rail.shapes).toHaveLength(2 + ties);
		// A solid line's rim stops where the line does: a road's edges do not close its ends.
		const ends = (shape: (typeof rail.shapes)[number]) =>
			shape.kind === 'polygon' ? [shape.points[0], shape.points[2]] : [];
		expect(ends(rail.shapes[0] as (typeof rail.shapes)[number])).toEqual(
			ends(rail.shapes[1] as (typeof rail.shapes)[number]),
		);
	});

	it('lists the kinds of pieces on the map after its routes, each as the map draws one of no realm', async () => {
		const entries = (look: 'carved' | 'token') =>
			legendEntries(
				inkStyle,
				DEFAULT_CONTENT_PACK,
				[point('town')],
				[point('road')],
				FIXTURE_METERS_PER_MM,
				{ pieces: [point('fleet'), point('army'), point('army'), point('no-such-class')], look },
			);
		for (const look of ['carved', 'token'] as const) {
			const legend = entries(look);
			expect(legend.map(({ label }) => label)).toEqual(['Town', 'Road', 'Army', 'Fleet']);
			const items = layOutSheet(
				{ extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
				{ parts: ['legend'], title: 'Kestria', units: 'km' },
				sheet,
				await testFaces(),
				'sans',
				legend,
			);
			const box = boxOf(items);
			expect(items?.pieces?.map((piece) => [piece.shape, piece.look, piece.color])).toEqual([
				['knight', look, 'piece-light'],
				['ship', look, 'piece-light'],
			]);
			const [army, fleet] = items?.pieces ?? [];
			for (const piece of [army, fleet]) {
				expect(piece?.x).toBeGreaterThan(box.minX);
				expect(piece?.y).toBeGreaterThan(box.minY);
				expect(piece?.y).toBeLessThan(box.maxY);
			}
			// Each stands on its own row, beside its label.
			const rowM = sheet.legend.pieceRowMm * FIXTURE_METERS_PER_MM;
			expect((fleet?.y ?? 0) - (army?.y ?? 0)).toBeCloseTo(rowM, 3);
			for (const label of items?.labels ?? []) {
				expect(label.y + label.bounds.maxY).toBeLessThanOrEqual(box.maxY);
			}
		}
	});

	it('draws a sample as see-through as its line', async () => {
		const items = await laid([], ['road', 'sea-lane']);
		const opacities = (id: string) =>
			items?.marks
				.find((mark) => mark.id === `sheet/legend/route/${id}`)
				?.shapes.map((shape) => (shape.kind === 'polygon' ? shape.opacity : undefined)) ?? [];
		const lane = opacities('sea-lane');
		expect(lane.length).toBeGreaterThan(1);
		expect(new Set(lane)).toEqual(new Set([inkStyle.routes['sea-lane']?.opacity]));
		expect(new Set(opacities('road'))).toEqual(new Set([undefined]));
	});

	it('is left out with nothing to list, and when it is not shown', async () => {
		expect((await laid([], []))?.marks).toEqual([]);
		expect((await laid(['town'], ['road'], ['title']))?.marks).toEqual([]);
	});

	it('keeps the map’s names clear of its whole panel', async () => {
		const items = await laid(['town'], ['road']);
		const box = boxOf(items);
		const lineM = sheet.legend.lineMm * FIXTURE_METERS_PER_MM;
		const kept = sheetKeptClear(items).labels.flatMap((each) => boxesBefore(each, 0));
		expect(
			kept.some(
				(clear) =>
					clear.minX <= box.minX &&
					clear.maxX >= box.maxX &&
					clear.minY <= box.minY &&
					clear.maxY >= box.maxY + lineM - 1,
			),
		).toBe(true);
	});

	// Regression: a word's key was taken before the word was put in its place, so a legend that grew
	// told no name near it, and a name stayed set under it.
	it('gives its words new keys when it grows, since they move', async () => {
		const small = await laid(['town'], []);
		const large = await laid(['town', 'village'], ['road']);
		for (const text of ['LEGEND', 'Town']) {
			const before = small?.labels.find((label) => label.text === text);
			const after = large?.labels.find((label) => label.text === text);
			expect(after?.y).not.toBe(before?.y);
			expect(after?.key).not.toBe(before?.key);
		}
	});

	it('lists what the derived map holds, and gives with kept caches what a fresh derive gives', async () => {
		const faces = await testFaces();
		const world = {
			...input({ surface: [op(circle(0, 0, 600_000))] }),
			points: [
				{ id: 'e_holt', kind: 'settlement' as const, classId: 'town', x: 0, y: 0 },
				{ id: 'e_varn', kind: 'settlement' as const, classId: 'village', x: 200_000, y: 0 },
			],
			names: { e_holt: 'Holt', e_varn: 'Varn' },
			faces,
		};
		const caches = createCaches();
		const shown: SheetInput = { parts: ['frame', 'legend'], title: 'Kestria', units: 'km' };
		const fresh = deriveMap({ ...world, sheet: shown }).scene;
		expect(deriveMap({ ...world, sheet: shown }, caches).scene).toEqual(fresh);
		expect(fresh.sheet?.labels.map(({ text }) => text)).toEqual(['LEGEND', 'Town', 'Village']);
		const fewer = { ...world, points: world.points.slice(0, 1), sheet: shown };
		expect(deriveMap(fewer, caches).scene).toEqual(deriveMap(fewer).scene);
		expect(deriveMap(fewer, caches).scene.sheet?.labels.map(({ text }) => text)).toEqual([
			'LEGEND',
			'Town',
		]);
	});
});

// Deterministic reference worlds for tests and benchmarks (PLAN D39). Each is built from
// simulated brush strokes, the same way users paint, using only cross-engine-exact math so
// the same fixture comes out in every browser.
import { cosSin, hash2, toUnit } from '@map/shared';
import type { AreaOp } from './areas';
import type { WorldLayers } from './derive';
import { type EntitySeed, NAMED_TYPES } from './places';
import { strokeShape } from './stroke';
import type { SurfaceOp, SurfaceValue } from './surface';

export const FIXTURE_FRAME = { quantumM: 10, seed: 7 };
/** 1 : 10,000,000. */
export const FIXTURE_METERS_PER_MM = 10_000;
export const FIXTURE_EXTENT = {
	minX: -4_000_000,
	minY: -2_000_000,
	maxX: 4_000_000,
	maxY: 2_000_000,
};

const STEPS_PER_SEGMENT = 12;
const HALF = 0.5;
const PRESSURE = 0.5;
const CORRIDOR_OF_DIAMETER = 0.4;

class Random {
	private counter = 0;
	constructor(private readonly seed: number) {}

	next(): number {
		this.counter += 1;
		return toUnit(hash2(this.counter, 0, this.seed));
	}

	between(min: number, max: number): number {
		return min + (max - min) * this.next();
	}
}

let fixtureId = 0;

type Polyline = readonly (readonly [number, number])[];

function stroke(points: Polyline, diameterM: number) {
	const samples = [];
	for (let i = 0; i + 1 < points.length; i++) {
		const [ax, ay] = points[i] ?? [0, 0];
		const [bx, by] = points[i + 1] ?? [0, 0];
		for (let s = 0; s < STEPS_PER_SEGMENT; s++) {
			const t = s / STEPS_PER_SEGMENT;
			samples.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, pressure: PRESSURE });
		}
	}
	const [lx, ly] = points.at(-1) ?? [0, 0];
	samples.push({ x: lx, y: ly, pressure: PRESSURE });
	fixtureId += 1;
	return {
		id: `fixture_${fixtureId}`,
		shape: strokeShape(samples, { diameterM, pressureSensitive: false, closeDistanceM: diameterM }),
		corridorM: diameterM * CORRIDOR_OF_DIAMETER,
		roughness: 1,
	};
}

function brush(points: Polyline, diameterM: number, value: SurfaceValue): SurfaceOp {
	return { ...stroke(points, diameterM), value };
}

function areaBrush(points: Polyline, diameterM: number, value: string | null): AreaOp {
	return { ...stroke(points, diameterM), value };
}

function wanderingStroke(random: Random, cx: number, cy: number, length: number, segments: number) {
	const points: [number, number][] = [[cx, cy]];
	let angle = random.between(0, Math.PI * 2);
	for (let i = 0; i < segments; i++) {
		angle += random.between(-1, 1);
		const [x, y] = points.at(-1) ?? [cx, cy];
		const [dx, dy] = cosSin(angle);
		points.push([x + dx * (length / segments), y + dy * (length / segments)]);
	}
	return points;
}

/** A continent, a peninsula, a lake and a scatter of islands: about thirty strokes. */
export function archipelago(): SurfaceOp[] {
	const random = new Random(1);
	const ops: SurfaceOp[] = [];
	const loop = Array.from({ length: 25 }, (_, i) => {
		const [cos, sin] = cosSin((i / 24) * Math.PI * 2);
		return [cos * 1_200_000 - 600_000, sin * 700_000] as const;
	});
	ops.push(brush(loop, 300_000, 'land'));
	ops.push(
		brush(
			[
				[300_000, -200_000],
				[900_000, -500_000],
				[1_400_000, -400_000],
			],
			220_000,
			'land',
		),
	);
	ops.push(
		brush(
			[
				[-700_000, -100_000],
				[-500_000, 100_000],
			],
			160_000,
			'water',
		),
	);
	for (let i = 0; i < 26; i++) {
		const cx = random.between(-3_000_000, 3_000_000);
		const cy = random.between(-1_500_000, 1_500_000);
		ops.push(
			brush(
				wanderingStroke(random, cx, cy, random.between(50_000, 400_000), 3),
				random.between(60_000, 180_000),
				'land',
			),
		);
	}
	return ops;
}

/**
 * The archipelago with mountains, hills, lowland by the lake, forest and woodland painted
 * on its continent, including a forest stroke that clears a glade.
 */
export function archipelagoWorld(): WorldLayers {
	return {
		surface: archipelago(),
		relief: [
			areaBrush(
				[
					[-1_500_000, -350_000],
					[-1_000_000, -250_000],
					[-600_000, -450_000],
				],
				220_000,
				'mountains',
			),
			areaBrush(
				[
					[200_000, 150_000],
					[500_000, 330_000],
				],
				160_000,
				'mountains',
			),
			areaBrush(
				[
					[-1_300_000, 150_000],
					[-900_000, 350_000],
				],
				200_000,
				'hills',
			),
			areaBrush(
				[
					[-450_000, 150_000],
					[-250_000, 50_000],
				],
				140_000,
				'lowland',
			),
		],
		cover: [
			areaBrush(
				[
					[-1_100_000, 50_000],
					[-700_000, 300_000],
					[-300_000, 250_000],
				],
				260_000,
				'forest',
			),
			areaBrush(
				[
					[-900_000, -200_000],
					[-600_000, -250_000],
				],
				180_000,
				'forest',
			),
			areaBrush(
				[
					[0, -300_000],
					[400_000, -150_000],
				],
				180_000,
				'woodland',
			),
			areaBrush(
				[
					[-860_000, 190_000],
					[-820_000, 210_000],
				],
				90_000,
				null,
			),
		],
	};
}

/** Many strokes over a large continent: the performance reference (PLAN D39). */
export function heavyContinent(strokes: number): SurfaceOp[] {
	const random = new Random(2);
	const ops: SurfaceOp[] = [];
	for (let i = 0; i < strokes; i++) {
		const angle = random.between(0, Math.PI * 2);
		const reach = Math.sqrt(random.next());
		const [cos, sin] = cosSin(angle);
		const cx = cos * reach * 2_600_000;
		const cy = sin * reach * 1_300_000;
		const value: SurfaceValue = random.next() < 0.15 ? 'water' : 'land';
		ops.push(
			brush(
				wanderingStroke(random, cx, cy, random.between(40_000, 300_000), 4),
				random.between(40_000, 160_000),
				value,
			),
		);
	}
	return ops;
}

const HEAVY_AREA_STROKES = 24;
const HEAVY_RANGE_M = { length: 380_000, width: 160_000 };
const HEAVY_FOREST_M = { length: 420_000, width: 200_000 };

/**
 * The heavy continent with mountain ranges, hills, forest and woodland painted across it: the
 * reference for a big world with terrain (PLAN D39).
 */
export function heavyWorld(strokes: number): WorldLayers {
	const random = new Random(3);
	const along = (length: number): Polyline => {
		const cx = random.between(-1_900_000, 1_900_000);
		const cy = random.between(-900_000, 900_000);
		return wanderingStroke(random, cx, cy, length, 4);
	};
	const relief: AreaOp[] = [];
	const cover: AreaOp[] = [];
	for (let i = 0; i < HEAVY_AREA_STROKES; i++) {
		relief.push(
			areaBrush(
				along(HEAVY_RANGE_M.length),
				HEAVY_RANGE_M.width,
				i % 3 === 2 ? 'hills' : 'mountains',
			),
		);
		cover.push(
			areaBrush(
				along(HEAVY_FOREST_M.length),
				HEAVY_FOREST_M.width,
				i % 4 === 3 ? 'woodland' : 'forest',
			),
		);
	}
	return { surface: heavyContinent(strokes), relief, cover };
}

/**
 * Seeds of names spread evenly over the fixtures' extent, of every kind in turn. On a painted
 * world some find their kind where they lie and the rest look for the nearest of it, which is
 * the costlier lookup: the mix a much-named world would have after its land was reshaped.
 */
export function scatteredNames(count: number): EntitySeed[] {
	const width = FIXTURE_EXTENT.maxX - FIXTURE_EXTENT.minX;
	const height = FIXTURE_EXTENT.maxY - FIXTURE_EXTENT.minY;
	const columns = Math.ceil(Math.sqrt((count * width) / height));
	const rows = Math.ceil(count / columns);
	const onGrid = (meters: number) =>
		Math.round(meters / FIXTURE_FRAME.quantumM) * FIXTURE_FRAME.quantumM;
	return Array.from({ length: count }, (_, k) => ({
		id: `e_${k}`,
		type: NAMED_TYPES[k % NAMED_TYPES.length] ?? 'landmass',
		x: onGrid(FIXTURE_EXTENT.minX + (((k % columns) + HALF) / columns) * width),
		y: onGrid(FIXTURE_EXTENT.minY + ((Math.floor(k / columns) + HALF) / rows) * height),
	}));
}

// Deterministic reference worlds for tests and benchmarks (PLAN D39). Each is built from
// simulated brush strokes, the same way users paint, using only cross-engine-exact math so
// the same fixture comes out in every browser.
import { cosSin } from '@map/shared';
import type { AreaOp } from './areas';
import type { WorldLayers } from './derive';
import type { PieceFeature } from './pieces';
import { type EntitySeed, SEEDED_TYPES } from './places';
import { POINT_ANCHORS, type PointAnchor, type PointFeature } from './points';
import { SeededRandom as Random } from './random';
import type { RouteEnd, RouteFeature } from './route-items';
import { strokeShape } from './stroke';
import type { SurfaceOp, SurfaceValue } from './surface';
import type { Polity } from './territories';
import type { Zone } from './zones';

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
 * on its continent, including a forest stroke that clears a glade. No one holds its land:
 * `archipelagoRealms` paints who does.
 */
export function archipelagoWorld(): WorldLayers {
	return {
		surface: archipelago(),
		political: [],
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
	return { surface: heavyContinent(strokes), relief, cover, political: [] };
}

const METERS_PER_KM = 1_000;

/** A stroke that paints exactly the ground inside a ring through points given in kilometers. */
function territory(id: string, value: string | null, points: Polyline): AreaOp {
	return {
		id,
		value,
		shape: [Float64Array.from(points.flatMap(([x, y]) => [x * METERS_PER_KM, y * METERS_PER_KM]))],
		corridorM: 0,
		roughness: 0,
	};
}

/** Who holds a fixture world's land: the strokes of its political layer, and the polities they are for. */
export interface FixtureRealms {
	political: AreaOp[];
	polities: Polity[];
}

/** The colors a style has for realms: the fixtures' realms take them in turn. */
const REALM_COLORS = 8;

function realmOf(index: number): Polity {
	return { id: `realm_${index}`, classId: 'realm', color: (index % REALM_COLORS) + 1 };
}

/**
 * Three realms across the archipelago's continent. Each border is painted from the mouth of
 * a river on the north coast to the mouth of one on the south, so it runs along both rivers
 * where they keep near the stroke and overland between them. Then a march no one holds is
 * cleared out of two of them, and the west takes a salient of the middle's land.
 */
export function archipelagoRealms(): FixtureRealms {
	const [west, middle, east] = [0, 1, 2].map(realmOf) as [Polity, Polity, Polity];
	const northWest = [-856, -799] as const;
	const southWest = [-1_256, 714] as const;
	const northEast = [231, -641] as const;
	const southEast = [25, 717] as const;
	const [north, south, farWest, farEast] = [-1_100, 1_100, -2_200, 1_900];
	return {
		polities: [west, middle, east],
		political: [
			territory('realm_stroke_0', west.id, [
				[farWest, north],
				[northWest[0], north],
				northWest,
				southWest,
				[southWest[0], south],
				[farWest, south],
			]),
			territory('realm_stroke_1', middle.id, [
				[northWest[0], north],
				[northEast[0], north],
				northEast,
				southEast,
				[southEast[0], south],
				[southWest[0], south],
				southWest,
				northWest,
			]),
			territory('realm_stroke_2', east.id, [
				[northEast[0], north],
				[farEast, north],
				[farEast, south],
				[southEast[0], south],
				southEast,
				northEast,
			]),
			territory('realm_stroke_3', null, [
				[-80, 330],
				[120, 300],
				[180, 480],
				[-20, 520],
			]),
			territory('realm_stroke_4', west.id, [
				[-1_120, -120],
				[-900, -160],
				[-860, 60],
				[-1_090, 90],
			]),
		],
	};
}

/**
 * Realms in a grid over the fixtures' extent, each painted as the box of its cell: every
 * border between two of them crosses whatever rivers run there.
 */
export function gridRealms(columns: number, rows: number): FixtureRealms {
	const width = (FIXTURE_EXTENT.maxX - FIXTURE_EXTENT.minX) / METERS_PER_KM / columns;
	const height = (FIXTURE_EXTENT.maxY - FIXTURE_EXTENT.minY) / METERS_PER_KM / rows;
	const polities = Array.from({ length: columns * rows }, (_, index) => realmOf(index));
	return {
		polities,
		political: polities.map(({ id }, index) => {
			const left = FIXTURE_EXTENT.minX / METERS_PER_KM + (index % columns) * width;
			const top = FIXTURE_EXTENT.minY / METERS_PER_KM + Math.floor(index / columns) * height;
			return territory(`${id}_stroke`, id, [
				[left, top],
				[left + width, top],
				[left + width, top + height],
				[left, top + height],
			]);
		}),
	};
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
		type: SEEDED_TYPES[k % SEEDED_TYPES.length] ?? 'landmass',
		x: onGrid(FIXTURE_EXTENT.minX + (((k % columns) + HALF) / columns) * width),
		y: onGrid(FIXTURE_EXTENT.minY + ((Math.floor(k / columns) + HALF) / rows) * height),
	}));
}

/**
 * Settlements and a site on the archipelago's continent, in kilometers: one of every class,
 * each put a little off the river or the shore it holds on to, or on open ground, which holds
 * on to nothing. A derive carries the first two kinds to where they stand.
 */
export function archipelagoSettlements(): PointFeature[] {
	const put: readonly (readonly [string, PointFeature['kind'], number, number, PointAnchor?])[] = [
		['capital', 'settlement', -439, 67, 'coast'],
		['city', 'settlement', -838, -120, 'course'],
		['town', 'settlement', -300, 43, 'course'],
		['town', 'settlement', -656, 18, 'coast'],
		['village', 'settlement', -205, 32, 'course'],
		['village', 'settlement', -250, 170],
		['landmark', 'site', -560, 210],
	];
	return put.map(([classId, kind, xKm, yKm, anchor], index) => ({
		id: `settled_${index}`,
		kind,
		classId,
		x: xKm * METERS_PER_KM,
		y: yKm * METERS_PER_KM,
		...(anchor ? { anchor } : {}),
	}));
}

/** What the archipelago's settlements and its site are called, by their ids. */
export function archipelagoNames(): Record<string, string> {
	const names = ['Caldmoor', 'Ashbury', 'Holt', 'Wick', 'Fenby', 'Morrow', 'Oldstones'];
	return Object.fromEntries(archipelagoSettlements().map(({ id }, k) => [id, names[k] ?? id]));
}

/** Two of the archipelago's rivers, named where they run: the Esk west of its range, the Tarrow by Holt. */
export function archipelagoRivers(): EntitySeed[] {
	return [
		{ id: 'n_esk', type: 'watercourse', x: -1_050 * METERS_PER_KM, y: -123 * METERS_PER_KM },
		{ id: 'n_tarrow', type: 'watercourse', x: -203 * METERS_PER_KM, y: 31 * METERS_PER_KM },
	];
}

/** A road across the open country north-east of the archipelago's lake, named by an entity of its own. */
export function archipelagoNamedRoad(): RouteFeature {
	return {
		id: 'r_open',
		classId: 'road',
		path: Float64Array.from([-300, -400, 0, -400].map((km) => km * METERS_PER_KM)),
		corridorM: ROUTE_CORRIDOR_KM * METERS_PER_KM,
		entityId: 'e_long',
	};
}

/** What the archipelago's named rivers and its named road are called, by their entities' ids. */
export function archipelagoLineNames(): Record<string, string> {
	return { n_esk: 'River Esk', n_tarrow: 'Tarrow', e_long: 'The Long Road' };
}

/**
 * Areas of the archipelago named where they lie: the sea off its north coast, the lake by the
 * capital, the range across its west and the forest north of the lake.
 */
export function archipelagoAreas(): EntitySeed[] {
	return [
		{ id: 'n_wends', type: 'water-body', x: -700 * METERS_PER_KM, y: -990 * METERS_PER_KM },
		{ id: 'n_calder', type: 'water-body', x: -600 * METERS_PER_KM, y: -120 * METERS_PER_KM },
		{ id: 'n_fells', type: 'relief', x: -1_300 * METERS_PER_KM, y: -380 * METERS_PER_KM },
		{ id: 'n_thornwood', type: 'cover-area', x: -800 * METERS_PER_KM, y: -250 * METERS_PER_KM },
	];
}

/** What the archipelago's named areas and its realms are called, by their entities' ids. */
export function archipelagoAreaNames(): Record<string, string> {
	return {
		n_wends: 'Sea of Wends',
		n_calder: 'Lake Calder',
		n_fells: 'Ashen Fells',
		n_thornwood: 'Thornwood',
		realm_0: 'Vellard',
		realm_1: 'Kestria',
		realm_2: 'Ormondy',
	};
}

/** How far from its stroke a fixture's route may run. */
const ROUTE_CORRIDOR_KM = 60;

/** The fixture's road from the capital to the town: a trail is drawn to it. */
const TOWN_ROAD_ID = 'routed_1';

/**
 * Routes on the archipelago's continent, each drawn as a straight stroke between two of its
 * settlements, out to open country or to another route: roads from the capital to the city
 * and to a town, a road from the city north over the range to the far coast, a trail up to
 * the landmark, and a trail from a village to the road to the town, which it joins.
 */
export function archipelagoRoutes(): RouteFeature[] {
	const settled = archipelagoSettlements();
	const at = (index: number): [number, number] => {
		const feature = settled[index];
		if (!feature) throw new Error(`the archipelago has no settlement ${index}`);
		return [feature.x / METERS_PER_KM, feature.y / METERS_PER_KM];
	};
	const held = (index: number): RouteEnd => ({ point: settled[index]?.id ?? '' });
	const drawn: readonly (readonly [
		string,
		[number, number],
		[number, number],
		RouteEnd?,
		RouteEnd?,
	])[] = [
		['road', at(0), at(1), held(0), held(1)],
		['road', at(0), at(2), held(0), held(2)],
		['road', at(1), [-850, -700], held(1)],
		['trail', at(3), at(6), held(3), held(6)],
		['trail', at(5), [-370, 62], held(5), { route: TOWN_ROAD_ID }],
	];
	return drawn.map(([classId, [fromX, fromY], [toX, toY], from, to], index) => ({
		id: `routed_${index}`,
		classId,
		path: Float64Array.from([
			fromX * METERS_PER_KM,
			fromY * METERS_PER_KM,
			toX * METERS_PER_KM,
			toY * METERS_PER_KM,
		]),
		corridorM: ROUTE_CORRIDOR_KM * METERS_PER_KM,
		...(from === undefined ? {} : { from }),
		...(to === undefined ? {} : { to }),
	}));
}

/** The classes of route the fixtures draw, in turn. */
const ROUTE_CLASSES = ['road', 'trail'] as const;
/** How long a scattered route's stroke is, and how far from it its way may run. */
const SCATTERED_ROUTE_KM = { length: 160, corridor: 40 };
/** Each scattered route heads this much of a turn on from the one before: no two run alike. */
const ROUTE_TURN = 0.381966;

/** Of the scattered routes, one in this many is a spur off one of the others, which it joins. */
const SPUR_EVERY = 4;

/**
 * Routes spread evenly over the fixtures' extent, each a straight stroke as long as the way
 * between two neighboring towns, at a heading of its own; and for every three of them a spur
 * half as long, drawn from beside one of the three to its middle, which it joins: a network
 * has its junctions. Over land a way is searched for; over the sea it runs straight.
 */
export function scatteredRoutes(count: number): RouteFeature[] {
	const spurs = Math.floor(count / SPUR_EVERY);
	const apart = count - spurs;
	const width = FIXTURE_EXTENT.maxX - FIXTURE_EXTENT.minX;
	const height = FIXTURE_EXTENT.maxY - FIXTURE_EXTENT.minY;
	const columns = Math.ceil(Math.sqrt((apart * width) / height));
	const rows = Math.ceil(apart / columns);
	const half = (SCATTERED_ROUTE_KM.length * METERS_PER_KM) / 2;
	const corridorM = SCATTERED_ROUTE_KM.corridor * METERS_PER_KM;
	const classOf = (k: number) => ROUTE_CLASSES[k % ROUTE_CLASSES.length] ?? 'road';
	/** Where a route's stroke has its middle, and the heading it runs at. */
	const laid = (k: number) => {
		const [cos, sin] = cosSin(k * ROUTE_TURN * Math.PI * 2);
		return {
			x: FIXTURE_EXTENT.minX + (((k % columns) + HALF) / columns) * width,
			y: FIXTURE_EXTENT.minY + ((Math.floor(k / columns) + HALF) / rows) * height,
			cos,
			sin,
		};
	};
	const routes: RouteFeature[] = Array.from({ length: apart }, (_, k) => {
		const { x, y, cos, sin } = laid(k);
		return {
			id: `r_${k}`,
			classId: classOf(k),
			path: Float64Array.from([x - cos * half, y - sin * half, x + cos * half, y + sin * half]),
			corridorM,
		};
	});
	for (let spur = 0; spur < spurs; spur++) {
		// Off the middle of every third route, at a right angle to it.
		const joined = spur * (SPUR_EVERY - 1);
		const { x, y, cos, sin } = laid(joined);
		routes.push({
			id: `r_${apart + spur}`,
			classId: classOf(apart + spur),
			path: Float64Array.from([x - sin * half, y + cos * half, x, y]),
			corridorM,
			to: { route: `r_${joined}` },
		});
	}
	return routes;
}

/** The classes of settlement the fixtures put on the map, in turn. */
const SETTLEMENT_CLASSES = ['village', 'town', 'city', 'capital'] as const;

/**
 * Settlements spread evenly over the fixtures' extent, of every class in turn. One in three
 * was put on a river, one on a shore and one on nothing: each of the first two looks for the
 * nearest of what it holds on to, on every derive that moved it.
 */
export function scatteredPoints(count: number): PointFeature[] {
	const width = FIXTURE_EXTENT.maxX - FIXTURE_EXTENT.minX;
	const height = FIXTURE_EXTENT.maxY - FIXTURE_EXTENT.minY;
	const columns = Math.ceil(Math.sqrt((count * width) / height));
	const rows = Math.ceil(count / columns);
	const onGrid = (meters: number) =>
		Math.round(meters / FIXTURE_FRAME.quantumM) * FIXTURE_FRAME.quantumM;
	return Array.from({ length: count }, (_, k) => {
		const anchor = POINT_ANCHORS[k % (POINT_ANCHORS.length + 1)];
		return {
			id: `p_${k}`,
			kind: 'settlement',
			classId: SETTLEMENT_CLASSES[k % SETTLEMENT_CLASSES.length] ?? 'village',
			x: onGrid(FIXTURE_EXTENT.minX + (((k % columns) + HALF) / columns) * width),
			y: onGrid(FIXTURE_EXTENT.minY + ((Math.floor(k / columns) + HALF) / rows) * height),
			...(anchor ? { anchor } : {}),
		};
	});
}

/** A zone's loop is drawn through this many points, and with a brush this share of its width. */
const ZONE_LOOP_POINTS = 24;
const ZONE_BRUSH_OF_WIDTH = 0.15;
/** How much of the room it has a zone takes up, across. */
const ZONE_OF_SPACING = 0.7;

/**
 * Zones spread evenly over the fixtures' extent, each a loop drawn round its ground with a
 * brush, as an area is painted: over land and sea alike, since a zone lies over anything.
 */
export function scatteredZones(count: number): Zone[] {
	const width = FIXTURE_EXTENT.maxX - FIXTURE_EXTENT.minX;
	const height = FIXTURE_EXTENT.maxY - FIXTURE_EXTENT.minY;
	const columns = Math.ceil(Math.sqrt((count * width) / height));
	const rows = Math.ceil(count / columns);
	const radius = (Math.min(width / columns, height / rows) * ZONE_OF_SPACING) / 2;
	return Array.from({ length: count }, (_, k) => {
		const cx = FIXTURE_EXTENT.minX + (((k % columns) + HALF) / columns) * width;
		const cy = FIXTURE_EXTENT.minY + ((Math.floor(k / columns) + HALF) / rows) * height;
		const loop = Array.from({ length: ZONE_LOOP_POINTS + 1 }, (_, i) => {
			const [cos, sin] = cosSin((i / ZONE_LOOP_POINTS) * Math.PI * 2);
			return [cx + cos * radius, cy + sin * radius] as const;
		});
		const { id, shape } = stroke(loop, radius * 2 * ZONE_BRUSH_OF_WIDTH);
		return { id: `z_${k}`, classId: 'area', ops: [{ id, shape, adds: true }] };
	});
}

/** The classes of piece the fixtures stand on the map, in turn. */
const PIECE_CLASSES = ['traveler', 'party', 'leader', 'army', 'fleet', 'enemy', 'dragon'] as const;
/** Pieces are put down in groups of this many, nearer to each other than they can be drawn. */
const PIECES_IN_GROUP = 5;
const PIECES_APART_M = 30_000;
/** Of every so many pieces one belongs to no realm. */
const REALMLESS_EVERY = 4;

/**
 * Pieces of every class in turn, in groups spread evenly over the fixtures' extent. The pieces of a
 * group cover each other where they are put, as armies met for a battle do, so each derive has to
 * stand them apart.
 */
export function scatteredPieces(count: number, polities: readonly Polity[]): PieceFeature[] {
	const width = FIXTURE_EXTENT.maxX - FIXTURE_EXTENT.minX;
	const height = FIXTURE_EXTENT.maxY - FIXTURE_EXTENT.minY;
	const groups = Math.ceil(count / PIECES_IN_GROUP);
	const columns = Math.ceil(Math.sqrt((groups * width) / height));
	const rows = Math.ceil(groups / columns);
	const onGrid = (meters: number) =>
		Math.round(meters / FIXTURE_FRAME.quantumM) * FIXTURE_FRAME.quantumM;
	return Array.from({ length: count }, (_, k) => {
		const group = Math.floor(k / PIECES_IN_GROUP);
		const [east, south] = cosSin(((k % PIECES_IN_GROUP) / PIECES_IN_GROUP) * Math.PI * 2);
		const cx = FIXTURE_EXTENT.minX + (((group % columns) + HALF) / columns) * width;
		const cy = FIXTURE_EXTENT.minY + ((Math.floor(group / columns) + HALF) / rows) * height;
		const color = k % REALMLESS_EVERY === 0 ? undefined : polities[group % polities.length]?.color;
		return {
			id: `piece_${k}`,
			classId: PIECE_CLASSES[k % PIECE_CLASSES.length] ?? 'traveler',
			x: onGrid(cx + east * PIECES_APART_M),
			y: onGrid(cy + south * PIECES_APART_M),
			...(color === undefined ? {} : { color }),
		};
	});
}

/** Where the timings make their edits on a world. */
export interface TimedSpots {
	/** Where a stroke reaches out to sea from the south coast. */
	coast: readonly [number, number];
	/** Open land with no relief or cover painted yet. */
	inland: readonly [number, number];
}

/**
 * A world timings are taken on (PLAN D39). The engine's (`heavy.perf.test.ts`) and the
 * browser's (`edit.perf.e2e.ts` in the app) are taken on the same two, so that they can be
 * read together.
 */
export interface TimedWorld {
	world: string;
	layers: WorldLayers;
	polities: Polity[];
	entities: EntitySeed[];
	zones: Zone[];
	points: PointFeature[];
	/** One in every `NAMED_ROAD_EVERY` is named by an entity of its own. */
	routes: RouteFeature[];
	pieces: PieceFeature[];
	/** The realms with a flag, by their ids: all of them. */
	flagged: string[];
	/** What each named thing is called, by its id. */
	names: Record<string, string>;
	spots: TimedSpots;
}

/** What a typical world holds, and as much as the heavy reference world is to hold (PLAN D39). */
const TYPICAL_HOLDS = { names: 40, zones: 8, settlements: 40, routes: 12, pieces: 20 };
const HEAVY_HOLDS = { names: 600, zones: 60, settlements: 1_500, routes: 1_000, pieces: 200 };
const HEAVY_STROKES = 1_000;
/** Realms on the heavy world: a grid of them, so borders cross the whole continent. */
const HEAVY_REALMS = { columns: 4, rows: 3 };
const NAMED_ROAD_EVERY = 4;
/** What the timed worlds' things are called: names of the lengths real ones have. */
const TIMED_NAMES = [
	'Holt',
	'Wick',
	'Ashbury',
	'Caldmoor',
	'Fenby',
	'Gullhaven',
	'Oldstones',
	'Brackwater',
];
/** What their pieces are called: longer, as people name those, so that many are set in two lines. */
const TIMED_PIECE_NAMES = [
	'The Third Legion',
	'Captain Ysolde Marsh',
	'Ashfang',
	'Goblins of the Underpass',
	'The Gilded Fleet',
	'Wandering Monks',
	'Old Aldric',
];
/** The settlements a timing puts on a world already open, named alongside the rest. */
export const TIMED_PUT_IDS = ['perf_point_0', 'perf_point_1'];

function timedWorld(
	world: string,
	terrain: WorldLayers,
	{ political, polities }: FixtureRealms,
	holds: typeof TYPICAL_HOLDS,
	spots: TimedSpots,
): TimedWorld {
	const points = scatteredPoints(holds.settlements);
	const entities = scatteredNames(holds.names);
	const routes = scatteredRoutes(holds.routes).map((route, k) =>
		k % NAMED_ROAD_EVERY === 0 ? { ...route, entityId: `road_${route.id}` } : route,
	);
	const zones = scatteredZones(holds.zones);
	const pieces = scatteredPieces(holds.pieces, polities);
	const named = [
		...points.map(({ id }) => id),
		...TIMED_PUT_IDS,
		...entities.map(({ id }) => id),
		...routes.flatMap(({ entityId }) => (entityId ? [entityId] : [])),
		...zones.map(({ id }) => id),
		...polities.map(({ id }) => id),
	];
	return {
		world,
		layers: { ...terrain, political },
		polities,
		entities,
		zones,
		points,
		routes,
		pieces,
		flagged: polities.map(({ id }) => id),
		names: Object.fromEntries([
			...named.map((id, k) => [id, TIMED_NAMES[k % TIMED_NAMES.length] ?? id]),
			...pieces.map(({ id }, k) => [id, TIMED_PIECE_NAMES[k % TIMED_PIECE_NAMES.length] ?? id]),
		]),
		spots,
	};
}

/** A typical world: the archipelago, with as much named on it as a person would put there. */
export function typicalWorld(): TimedWorld {
	return timedWorld('archipelago', archipelagoWorld(), archipelagoRealms(), TYPICAL_HOLDS, {
		coast: [-600_000, 750_000],
		inland: [-200_000, -350_000],
	});
}

/** The heavy reference world, with everything it is to hold on it. */
export function heavyReferenceWorld(): TimedWorld {
	return timedWorld(
		'heavy with terrain',
		heavyWorld(HEAVY_STROKES),
		gridRealms(HEAVY_REALMS.columns, HEAVY_REALMS.rows),
		HEAVY_HOLDS,
		{ coast: [0, 1_200_000], inland: [300_000, 0] },
	);
}

/** A brush stroke the timings paint, running south from one of a world's spots. */
export interface TimedStroke {
	edit: string;
	layer: 'surface' | 'relief' | 'cover';
	value: string;
	at: keyof TimedSpots;
	lengthM: number;
	widthM: number;
}

export const TIMED_STROKES: readonly TimedStroke[] = [
	{
		edit: 'land stroke',
		layer: 'surface',
		value: 'land',
		at: 'coast',
		lengthM: 250_000,
		widthM: 100_000,
	},
	{
		edit: 'mountain stroke',
		layer: 'relief',
		value: 'mountains',
		at: 'inland',
		lengthM: 150_000,
		widthM: 70_000,
	},
	{
		edit: 'forest stroke',
		layer: 'cover',
		value: 'forest',
		at: 'inland',
		lengthM: 120_000,
		widthM: 60_000,
	},
];

/** A road the timings draw east from a world's inland spot: this long, with this far to either side to find its way in. */
export const TIMED_ROAD = { lengthM: 300_000, corridorM: 50_000 };
/** Each edit is made twice, this far apart: the first warms up, the second is timed. */
export const TIMED_APART_M = 200_000;

// Timings on the heavy reference worlds (PLAN D39). Run on demand with `pnpm perf`; results
// are reported, not asserted, because machines and CI runners vary.
import { fantasyPack, inkStyle } from '@map/packs';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import {
	createCaches,
	DERIVE_STAGES,
	type DeriveInput,
	type DeriveStage,
	deriveMap,
	type EngineCaches,
	type WorldLayers,
} from './derive';
import {
	archipelagoRealms,
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
	type FixtureRealms,
	gridRealms,
	heavyContinent,
	heavyWorld,
	scatteredNames,
	scatteredPoints,
	scatteredRoutes,
	scatteredZones,
} from './fixtures';
import { restoreFold, snapshotFold } from './fold-snapshot';
import type { RouteFeature } from './route-items';
import { strokeOutline, strokeShape } from './stroke';
import { FoldCache, WHOLE_CLIPPING } from './surface';
import type { Summit } from './terrain';
import { unsigned } from './test-fixtures';

const SIZES = [400, 1_000];
/** Names on a typical world, and as many as the heavy reference world is to hold (PLAN D39). */
const TYPICAL_NAMES = 40;
const HEAVY_NAMES = 600;
/** Zones on a typical world, and on a much-zoned one. */
const TYPICAL_ZONES = 8;
const HEAVY_ZONES = 60;
/** Settlements on a typical world, and as many as the heavy reference world is to hold (PLAN D39). */
const TYPICAL_SETTLEMENTS = 40;
const HEAVY_SETTLEMENTS = 1_500;
/** Routes on a typical world, and as many as the heavy reference world is to hold (PLAN D39). */
const TYPICAL_ROUTES = 12;
const HEAVY_ROUTES = 1_000;
/** Realms on the heavy world: a grid of them, so borders cross the whole continent. */
const HEAVY_REALM_COLUMNS = 4;
const HEAVY_REALM_ROWS = 3;
const view = { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM };

function time(run: () => void): number {
	const started = performance.now();
	run();
	return Math.round(performance.now() - started);
}

const clock = () => performance.now();
const PRESSURE = 0.5;
const STROKE_STEPS = 24;
/** Each kind of stroke is painted twice, this far apart: the first warms up, the second is timed. */
const STROKE_APART_M = 200_000;

/** A straight brush stroke running south from a point. */
function stroke(id: string, x: number, y: number, lengthM: number, diameterM: number) {
	const samples = Array.from({ length: STROKE_STEPS + 1 }, (_, i) => ({
		x,
		y: y + (lengthM * i) / STROKE_STEPS,
		pressure: PRESSURE,
	}));
	return {
		id,
		shape: strokeShape(samples, { diameterM, pressureSensitive: false, closeDistanceM: diameterM }),
		corridorM: diameterM * 0.4,
		roughness: 1,
	};
}

interface EditSpot {
	/** Where a stroke reaches out to sea from the south coast. */
	coast: [number, number];
	/** Open land with no relief or cover painted yet. */
	inland: [number, number];
}

interface Edit {
	edit: string;
	layer: keyof WorldLayers;
	value: string;
	at: keyof EditSpot;
	lengthM: number;
	widthM: number;
	/** Painted exactly as drawn, as a territory is: its edge has no corridor to wander in. */
	exact?: boolean;
}

const EDITS: readonly Edit[] = [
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

/** More land for a realm there is, painted over open land as its tool paints it. */
function realmEdit({ polities }: FixtureRealms): Edit {
	const [first] = polities;
	if (!first) throw new Error('the world has realms');
	return {
		edit: 'realm stroke',
		layer: 'political',
		value: first.id,
		at: 'inland',
		lengthM: 150_000,
		widthM: 70_000,
		exact: true,
	};
}

/** A road drawn for the timings: this long, with this far to either side to find its way in. */
const ROUTE_M = 300_000;
const ROUTE_CORRIDOR_M = 50_000;

/** Timings vary from run to run (the collector, mostly): each edit is timed this many times. */
const REPEATS = 5;

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	return Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0);
}

/** A step too short to tell in whole milliseconds: how long it takes, unrounded. */
function fine(run: () => void): number {
	const started = performance.now();
	run();
	return performance.now() - started;
}

const TENTHS = 10;

/** The median of such timings, to a tenth of a millisecond. */
function tenths(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	return Math.round((sorted[Math.floor(sorted.length / 2)] ?? 0) * TENTHS) / TENTHS;
}

function medians(runs: (Record<DeriveStage, number> | undefined)[]) {
	return Object.fromEntries(
		DERIVE_STAGES.map((stage) => [stage, median(runs.map((stageMs) => stageMs?.[stage] ?? 0))]),
	);
}

/** What is named on a world, beside its layers. */
type Named = Pick<
	DeriveInput,
	'entities' | 'zones' | 'polities' | 'points' | 'routes' | 'names' | 'faces'
>;

/** What the timed worlds' settlements are called: names of the lengths real ones have. */
const PERF_NAMES = [
	'Holt',
	'Wick',
	'Ashbury',
	'Caldmoor',
	'Fenby',
	'Gullhaven',
	'Oldstones',
	'Brackwater',
];
/** The settlements a row puts on a world already open, named alongside the rest. */
const PUT_IDS = ['perf_point_0', 'perf_point_1'];

/**
 * Every name on a timed world: its settlements', those a seed holds (rivers' among them) and
 * its named roads', each one of names of the lengths real ones have.
 */
function worldNames(
	points: readonly { id: string }[],
	entities: readonly { id: string }[],
	routes: readonly RouteFeature[],
	painted: readonly { id: string }[] = [],
): Record<string, string> {
	const roads = routes.flatMap(({ entityId }) => (entityId ? [entityId] : []));
	return Object.fromEntries(
		[
			...points.map(({ id }) => id),
			...PUT_IDS,
			...entities.map(({ id }) => id),
			...roads,
			...painted.map(({ id }) => id),
		].map((id, k) => [id, PERF_NAMES[k % PERF_NAMES.length] ?? id]),
	);
}

/** Of the timed worlds' routes, one in this many is named by an entity of its own. */
const NAMED_ROAD_EVERY = 4;

/** A world's routes, one in every `NAMED_ROAD_EVERY` named. */
function namedRoads(routes: readonly RouteFeature[]): RouteFeature[] {
	return routes.map((route, k) =>
		k % NAMED_ROAD_EVERY === 0 ? { ...route, entityId: `road_${route.id}` } : route,
	);
}

/** One settlement renamed on a world already open: only its name changes. */
function renameRow(world: string, layers: WorldLayers, caches: EngineCaches, named: Named) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, layers };
	const [first] = named.points ?? [];
	if (!first) throw new Error('the world has settlements');
	const renamed = (name: string) => ({ ...named.names, [first.id]: name });
	const totals: number[] = [];
	const stages: (Record<DeriveStage, number> | undefined)[] = [];
	for (let repeat = 0; repeat < REPEATS; repeat++) {
		deriveMap({ ...input, ...named, names: renamed(`Renamed ${repeat}`) }, caches);
		const started = clock();
		const derived = deriveMap(
			{ ...input, ...named, names: renamed(`Again ${repeat}`) },
			caches,
			clock,
		);
		totals.push(clock() - started);
		stages.push(derived.stats.stageMs);
	}
	deriveMap({ ...input, ...named }, caches);
	return { world, edit: 'settlement renamed', ms: median(totals), stages: medians(stages) };
}

/** One more route drawn on a world already open: nothing of the land changes. */
function routeRow(
	world: string,
	layers: WorldLayers,
	spot: EditSpot,
	caches: EngineCaches,
	named: Named,
) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, layers };
	const [x, y] = spot.inland;
	const drawn = (count: number) => [
		...(named.routes ?? []),
		...Array.from({ length: count }, (_, i) => ({
			id: `perf_route_${i}`,
			classId: 'road',
			path: Float64Array.from([x, y + i * STROKE_APART_M, x + ROUTE_M, y + i * STROKE_APART_M]),
			corridorM: ROUTE_CORRIDOR_M,
		})),
	];
	const totals: number[] = [];
	const stages: (Record<DeriveStage, number> | undefined)[] = [];
	for (let repeat = 0; repeat < REPEATS; repeat++) {
		deriveMap({ ...input, ...named, routes: drawn(1) }, caches);
		const started = clock();
		const derived = deriveMap({ ...input, ...named, routes: drawn(2) }, caches, clock);
		totals.push(clock() - started);
		stages.push(derived.stats.stageMs);
	}
	deriveMap({ ...input, ...named }, caches);
	return { world, edit: 'road drawn', ms: median(totals), stages: medians(stages) };
}

/** One more settlement put on a world already open: nothing of the land changes. */
function settlementRow(
	world: string,
	layers: WorldLayers,
	spot: EditSpot,
	caches: EngineCaches,
	named: Named,
) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, layers };
	const [x, y] = spot.inland;
	const settled = (count: number) => [
		...(named.points ?? []),
		...Array.from({ length: count }, (_, i) => ({
			id: `perf_point_${i}`,
			kind: 'settlement' as const,
			classId: 'town',
			x: x + i * STROKE_APART_M,
			y,
			anchor: 'course' as const,
		})),
	];
	const totals: number[] = [];
	const stages: (Record<DeriveStage, number> | undefined)[] = [];
	for (let repeat = 0; repeat < REPEATS; repeat++) {
		deriveMap({ ...input, ...named, points: settled(1) }, caches);
		const started = clock();
		const derived = deriveMap({ ...input, ...named, points: settled(2) }, caches, clock);
		totals.push(clock() - started);
		stages.push(derived.stats.stageMs);
	}
	deriveMap({ ...input, ...named }, caches);
	return { world, edit: 'settlement put', ms: median(totals), stages: medians(stages) };
}

/** How far a peak is moved for the timings, as a share of how far its foot reaches. */
const PEAK_MOVED_OF_FOOT = 0.5;

/**
 * A peak moved on a world already open, its tallest the ranges show: its heights change, and
 * with them the rivers and the surface about it.
 */
function peakRow(world: string, layers: WorldLayers, caches: EngineCaches, named: Named) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, layers };
	deriveMap({ ...input, ...named }, caches);
	let tallest: Summit | undefined;
	for (const tile of caches.heights.last?.heights.tiles.values() ?? []) {
		for (const summit of tile.summits ?? []) {
			if (!tallest || summit.share > tallest.share) tallest = summit;
		}
	}
	if (!tallest) throw new Error('the world has peaks');
	const { id, footM } = tallest;
	const moved = (share: number) => ({ [id]: { offsetM: { x: footM * share, y: 0 } } });
	const totals: number[] = [];
	const stages: (Record<DeriveStage, number> | undefined)[] = [];
	for (let repeat = 0; repeat < REPEATS; repeat++) {
		deriveMap({ ...input, ...named, peaks: moved(PEAK_MOVED_OF_FOOT) }, caches);
		const started = clock();
		const derived = deriveMap(
			{ ...input, ...named, peaks: moved(-PEAK_MOVED_OF_FOOT) },
			caches,
			clock,
		);
		totals.push(clock() - started);
		stages.push(derived.stats.stageMs);
	}
	deriveMap({ ...input, ...named }, caches);
	return { world, edit: 'peak moved', ms: median(totals), stages: medians(stages) };
}

/** One more stroke of a zone on a world already open: ground added to one of its zones. */
function zoneRow(
	world: string,
	layers: WorldLayers,
	spot: EditSpot,
	caches: EngineCaches,
	named: Named,
) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, layers };
	const [first, ...rest] = named.zones ?? [];
	if (!first) throw new Error('the world has zones');
	const [x, y] = spot.inland;
	const grown = (count: number) => [
		{
			...first,
			ops: [
				...first.ops,
				...Array.from({ length: count }, (_, i) => ({
					...stroke(`perf_zone_${i}`, x + i * STROKE_APART_M, y, 150_000, 70_000),
					adds: true,
				})),
			],
		},
		...rest,
	];
	const totals: number[] = [];
	const stages: (Record<DeriveStage, number> | undefined)[] = [];
	for (let repeat = 0; repeat < REPEATS; repeat++) {
		deriveMap({ ...input, ...named, zones: grown(1) }, caches);
		const started = clock();
		const derived = deriveMap({ ...input, ...named, zones: grown(2) }, caches, clock);
		totals.push(clock() - started);
		stages.push(derived.stats.stageMs);
	}
	deriveMap({ ...input, ...named }, caches);
	return { world, edit: 'area stroke', ms: median(totals), stages: medians(stages) };
}

/** One more stroke of each kind on a world already open, timed stage by stage. */
function editRows(
	world: string,
	layers: WorldLayers,
	spot: EditSpot,
	caches: EngineCaches,
	named: Named,
	edits: readonly Edit[],
) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, ...named };
	return edits.map(({ edit, layer, value, at, lengthM, widthM, exact }) => {
		const [x, y] = spot[at];
		const painted = (count: number): WorldLayers => ({
			...layers,
			[layer]: [
				...layers[layer],
				...Array.from({ length: count }, (_, i) => ({
					...stroke(`perf_${layer}_${i}`, x + i * STROKE_APART_M, y, lengthM, widthM),
					...(exact ? { corridorM: 0, roughness: 0 } : {}),
					value,
				})),
			],
		});
		const totals: number[] = [];
		const stages: (Record<DeriveStage, number> | undefined)[] = [];
		let tilesChanged = 0;
		let heightsComputed = 0;
		for (let repeat = 0; repeat < REPEATS; repeat++) {
			const before = deriveMap({ ...input, layers: painted(1) }, caches).scene;
			const keys = new Map(before.items.map((item) => [item.id, item.key]));
			const computedBefore = caches.heights.computed;
			const started = clock();
			const derived = deriveMap({ ...input, layers: painted(2) }, caches, clock);
			totals.push(clock() - started);
			stages.push(derived.stats.stageMs);
			tilesChanged = derived.scene.items.filter((item) => keys.get(item.id) !== item.key).length;
			heightsComputed = caches.heights.computed - computedBefore;
		}
		// Leave the world as it was for the next edit.
		deriveMap({ ...input, layers }, caches);
		return {
			world,
			edit,
			ms: median(totals),
			tilesChanged,
			heightsComputed,
			stages: medians(stages),
		};
	});
}

describe.runIf(process.env.PERF)('heavy continent timings', () => {
	it('reports cold open, reopen, appended stroke and undo', { timeout: 600_000 }, () => {
		const rows = SIZES.map((strokes) => {
			const ops = heavyContinent(strokes + 1);
			const before = ops.slice(0, strokes);
			const caches = createCaches();
			const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack };
			const world = (surface: WorldLayers['surface']) => ({
				surface,
				relief: [],
				cover: [],
				political: [],
			});
			const coldMs = time(() => deriveMap({ ...input, layers: world(before) }, caches));
			const stored = structuredClone(snapshotFold(caches.fold, before, FIXTURE_FRAME));
			const reopened = createCaches();
			const reopenMs = time(() => {
				restoreFold(reopened.fold, stored, FIXTURE_FRAME);
				deriveMap({ ...input, layers: world(before) }, reopened);
			});
			const appendMs = time(() => deriveMap({ ...input, layers: world(ops) }, caches));
			const undoMs = time(() => deriveMap({ ...input, layers: world(before) }, caches));
			return { strokes, coldMs, reopenMs, appendMs, undoMs };
		});
		process.stdout.write(`${JSON.stringify(rows)}\n`);
		expect(rows).toHaveLength(SIZES.length);
	});

	it('reports the fold with each stroke clipped near it and against the whole layer, and holds the two equal', {
		timeout: 600_000,
	}, () => {
		const rows = SIZES.map((strokes) => {
			const ops = heavyContinent(strokes);
			const near = new FoldCache();
			const whole = new FoldCache(WHOLE_CLIPPING);
			const nearMs = time(() => near.fold(ops, FIXTURE_FRAME));
			const wholeMs = time(() => whole.fold(ops, FIXTURE_FRAME));
			const made = near.fold(ops, FIXTURE_FRAME);
			const held = whole.fold(ops, FIXTURE_FRAME);
			expect(unsigned(made.land)).toEqual(unsigned(held.land));
			expect(unsigned(made.water)).toEqual(unsigned(held.water));
			return { strokes, nearMs, wholeMs };
		});
		process.stdout.write(`${JSON.stringify(rows)}\n`);
	});

	it('reports terrain: cold open, an unchanged re-derive, a relief edit, and handing over the scene', {
		timeout: 600_000,
	}, () => {
		const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack };
		const world = archipelagoWorld();
		const [range] = world.relief;
		if (!range) throw new Error('the fixture paints relief');
		const caches = createCaches();
		const coldMs = time(() => deriveMap({ ...input, layers: world }, caches));
		const unchangedMs = time(() => deriveMap({ ...input, layers: world }, caches));
		const edited = {
			...world,
			relief: [
				...world.relief,
				{
					...range,
					id: 'perf_range',
					shape: range.shape.map((ring) => ring.map((v) => v + 60_000)),
				},
			],
		};
		let scene = deriveMap({ ...input, layers: world }, caches).scene;
		const reliefEditMs = time(() => {
			scene = deriveMap({ ...input, layers: edited }, caches).scene;
		});
		// The worker hands the scene to the page by structured clone.
		const handOverMs = time(() => structuredClone(scene));
		const surfaceMb =
			scene.items.reduce(
				(bytes, item) =>
					bytes + (item.kind === 'surface' ? item.heights.byteLength + item.inland.byteLength : 0),
				0,
			) /
			2 ** 20;
		const row = { coldMs, unchangedMs, reliefEditMs, handOverMs, surfaceMb: Math.round(surfaceMb) };
		process.stdout.write(`${JSON.stringify(row)}\n`);
		expect(coldMs).toBeGreaterThan(0);
	});

	it('reports where a first open and a single stroke go, stage by stage', {
		timeout: 600_000,
	}, async () => {
		const faces = await testFaces();
		const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack };
		const worlds = [
			{
				world: 'archipelago',
				terrain: archipelagoWorld(),
				realms: archipelagoRealms(),
				spot: { coast: [-600_000, 750_000], inland: [-200_000, -350_000] },
				names: TYPICAL_NAMES,
				zoned: TYPICAL_ZONES,
				settled: TYPICAL_SETTLEMENTS,
				routed: TYPICAL_ROUTES,
			},
			{
				world: 'heavy with terrain',
				terrain: heavyWorld(1_000),
				realms: gridRealms(HEAVY_REALM_COLUMNS, HEAVY_REALM_ROWS),
				spot: { coast: [0, 1_200_000], inland: [300_000, 0] },
				names: HEAVY_NAMES,
				zoned: HEAVY_ZONES,
				settled: HEAVY_SETTLEMENTS,
				routed: HEAVY_ROUTES,
			},
		] satisfies {
			world: string;
			terrain: WorldLayers;
			realms: FixtureRealms;
			spot: EditSpot;
			names: number;
			zoned: number;
			settled: number;
			routed: number;
		}[];
		for (const { world, terrain, realms, spot, names, zoned, settled, routed } of worlds) {
			const caches = createCaches();
			const layers = { ...terrain, political: realms.political };
			const points = scatteredPoints(settled);
			const seeds = scatteredNames(names);
			const roads = namedRoads(scatteredRoutes(routed));
			const zones = scatteredZones(zoned);
			const named = {
				entities: seeds,
				zones,
				polities: realms.polities,
				points,
				routes: roads,
				names: worldNames(points, seeds, roads, [...zones, ...realms.polities]),
				faces,
			};
			let derived = deriveMap({
				...input,
				layers: { surface: [], relief: [], cover: [], political: [] },
			});
			const openMs = time(() => {
				derived = deriveMap({ ...input, layers, ...named }, caches, clock);
			});
			const unchangedMs = time(() => deriveMap({ ...input, layers, ...named }, caches, clock));
			// Lines and marks cross to the page whole once, and by name while they stand; where
			// names stand and how long routes are crosses whole on every derive.
			const { lines = [], marks = [] } = derived.scene;
			const { places, routes: lengths } = derived;
			const alongIds = new Set([
				...seeds.filter(({ type }) => type === 'watercourse').map(({ id }) => id),
				...roads.flatMap(({ entityId }) => (entityId ? [entityId] : [])),
			]);
			const acrossIds = new Set([
				...seeds.filter(({ type }) => type !== 'watercourse').map(({ id }) => id),
				...zones.map(({ id }) => id),
				...realms.polities.map(({ id }) => id),
			]);
			const copied = (what: unknown) =>
				tenths(Array.from({ length: REPEATS }, () => fine(() => structuredClone(what))));
			const overMs = copied({ lines, marks });
			const wholeMs = copied({ places, routes: lengths });
			const open = {
				world,
				edit: 'first open',
				ms: openMs,
				unchangedMs,
				tiles: derived.scene.items.length,
				names,
				zones: zoned,
				realms: realms.polities.length,
				settlements: settled,
				labels: derived.scene.labels?.length ?? 0,
				labelsAlong: (derived.scene.labels ?? []).filter(({ provenance }) =>
					alongIds.has(provenance[0] ?? ''),
				).length,
				labelsAcross: (derived.scene.labels ?? []).filter(({ provenance }) =>
					acrossIds.has(provenance[0] ?? ''),
				).length,
				routes: routed,
				bridges: marks.filter(({ id }) => id.startsWith('bridge/')).length,
				overMs,
				wholeMs,
				linePoints: lines.reduce(
					(sum, { runs }) => sum + runs.reduce((points, run) => points + run.points.length / 2, 0),
					0,
				),
				held: derived.places.filter(({ on }) => on).length,
				placed: derived.places.filter(({ thing }) => thing).length,
				stages: medians([derived.stats.stageMs]),
			};
			const rows = [
				open,
				...editRows(world, layers, spot, caches, named, [...EDITS, realmEdit(realms)]),
				zoneRow(world, layers, spot, caches, named),
				settlementRow(world, layers, spot, caches, named),
				renameRow(world, layers, caches, named),
				routeRow(world, layers, spot, caches, named),
				peakRow(world, layers, caches, named),
			];
			for (const row of rows) process.stdout.write(`${JSON.stringify(row)}\n`);
		}
		expect(worlds).toHaveLength(2);
	});
});

/** Samples in a hand-drawn outline: a stroke round a continent at a broad brush, and twice that. */
const OUTLINE_SAMPLES = [500, 2_000, 5_000];
/** Brush widths a sample lies from the last: as close as a stroke keeps them. */
const SAMPLE_SPACING_OF_BRUSH = 0.05;
const OUTLINE_BRUSH_M = 20_000;
/** Times each stroke's shape is worked out, as on that many pointer moves. */
const SHAPE_REPEATS = 30;

describe.runIf(process.env.PERF)('a brush stroke while it is drawn', () => {
	it('reports what working out its shape costs a pointer move, against its outline alone', () => {
		for (const count of OUTLINE_SAMPLES) {
			const radiusM = (count * SAMPLE_SPACING_OF_BRUSH * OUTLINE_BRUSH_M) / (Math.PI * 2);
			// Drawn on past its start, wavering as a hand does: the stroke encloses, and crosses itself.
			const samples = Array.from({ length: count + 1 }, (_, i) => {
				const angle = (i / count) * Math.PI * 2 * 1.05;
				const waver = 1 + 0.05 * Math.sin(angle * 9);
				return {
					x: Math.cos(angle) * radiusM * waver,
					y: Math.sin(angle) * radiusM,
					pressure: PRESSURE,
				};
			});
			const options = {
				diameterM: OUTLINE_BRUSH_M,
				pressureSensitive: false,
				closeDistanceM: OUTLINE_BRUSH_M,
			};
			const timed = (run: () => void) =>
				tenths(Array.from({ length: SHAPE_REPEATS }, () => fine(run)));
			const row = {
				samples: count,
				shapeMs: timed(() => strokeShape(samples, options)),
				outlineMs: timed(() => strokeOutline(samples, options)),
			};
			process.stdout.write(`${JSON.stringify(row)}\n`);
		}
		expect(OUTLINE_SAMPLES.length).toBeGreaterThan(0);
	});
});

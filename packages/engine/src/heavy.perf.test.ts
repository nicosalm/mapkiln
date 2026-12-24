// Timings on the heavy reference worlds (PLAN D39). Run on demand with `pnpm perf`; results
// are reported, not asserted, because machines and CI runners vary.
import { fantasyPack, inkStyle } from '@map/packs';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import {
	createCaches,
	DERIVE_STAGES,
	type Derived,
	type DeriveInput,
	type DeriveStage,
	deriveMap,
	type EngineCaches,
	type WorldLayers,
} from './derive';
import {
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
	heavyContinent,
	heavyReferenceWorld,
	TIMED_APART_M,
	TIMED_ROAD,
	TIMED_STROKES,
	type TimedSpots,
	type TimedStroke,
	type TimedWorld,
	typicalWorld,
} from './fixtures';
import { restoreFold, snapshotFold } from './fold-snapshot';
import { strokeOutline, strokeShape } from './stroke';
import { FoldCache, WHOLE_CLIPPING } from './surface';
import type { Summit } from './terrain';
import { asSent } from './test-derive';
import { unsigned } from './test-fixtures';

const SIZES = [400, 1_000];
const view = { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM };

function time(run: () => void): number {
	const started = performance.now();
	run();
	return Math.round(performance.now() - started);
}

/** A time in whole milliseconds. */
const rounded = (ms: number) => Math.round(ms);

const clock = () => performance.now();

/**
 * One derive as the engine's worker runs it, and how long it took: from a copy of the world,
 * as the page posts it. The copy is the page's to make, and is not timed.
 */
function sentDerive(input: DeriveInput, caches: EngineCaches): { derived: Derived; ms: number } {
	const sent = asSent(input);
	const started = clock();
	const derived = deriveMap(sent, caches, clock);
	return { derived, ms: clock() - started };
}
const PRESSURE = 0.5;
const STROKE_STEPS = 24;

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

interface Edit extends Omit<TimedStroke, 'layer'> {
	layer: keyof WorldLayers;
	/** Painted exactly as drawn, as a territory is: its edge has no corridor to wander in. */
	exact?: boolean;
}

/** A stroke of a realm or of an area, painted over open land. */
const PAINTED_STROKE = { lengthM: 150_000, widthM: 70_000 };

/** More land for a realm there is, painted over open land as its tool paints it. */
function realmEdit({ polities }: Pick<TimedWorld, 'polities'>): Edit {
	const [first] = polities;
	if (!first) throw new Error('the world has realms');
	return {
		edit: 'realm stroke',
		layer: 'political',
		value: first.id,
		at: 'inland',
		...PAINTED_STROKE,
		exact: true,
	};
}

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
	'entities' | 'zones' | 'polities' | 'points' | 'routes' | 'pieces' | 'flagged' | 'names' | 'faces'
>;

/** One settlement renamed on a world already open: only its name changes. */
function renameRow(world: string, layers: WorldLayers, caches: EngineCaches, named: Named) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, layers };
	const [first] = named.points ?? [];
	if (!first) throw new Error('the world has settlements');
	const renamed = (name: string) => ({ ...named.names, [first.id]: name });
	const totals: number[] = [];
	const stages: (Record<DeriveStage, number> | undefined)[] = [];
	for (let repeat = 0; repeat < REPEATS; repeat++) {
		sentDerive({ ...input, ...named, names: renamed(`Renamed ${repeat}`) }, caches);
		const { derived, ms } = sentDerive(
			{ ...input, ...named, names: renamed(`Again ${repeat}`) },
			caches,
		);
		totals.push(ms);
		stages.push(derived.stats.stageMs);
	}
	sentDerive({ ...input, ...named }, caches);
	return { world, edit: 'settlement renamed', ms: median(totals), stages: medians(stages) };
}

/** How far a piece is carried for the timings: out of its group, to where it stands by itself. */
const PIECE_CARRIED_M = 150_000;

/** One piece carried somewhere else on a world already open, and back: nothing else on the map changes. */
function pieceRow(world: string, layers: WorldLayers, caches: EngineCaches, named: Named) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, layers };
	const [first, ...rest] = named.pieces ?? [];
	if (!first) throw new Error('the world has pieces');
	const carried = (byM: number) => [{ ...first, x: first.x + byM }, ...rest];
	const totals: number[] = [];
	const stages: (Record<DeriveStage, number> | undefined)[] = [];
	for (let repeat = 0; repeat < REPEATS; repeat++) {
		sentDerive({ ...input, ...named }, caches);
		const { derived, ms } = sentDerive(
			{ ...input, ...named, pieces: carried(PIECE_CARRIED_M) },
			caches,
		);
		totals.push(ms);
		stages.push(derived.stats.stageMs);
	}
	sentDerive({ ...input, ...named }, caches);
	return { world, edit: 'piece moved', ms: median(totals), stages: medians(stages) };
}

/** One more route drawn on a world already open: nothing of the land changes. */
function routeRow(
	world: string,
	layers: WorldLayers,
	spots: TimedSpots,
	caches: EngineCaches,
	named: Named,
) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, layers };
	const [x, y] = spots.inland;
	const drawn = (count: number) => [
		...(named.routes ?? []),
		...Array.from({ length: count }, (_, i) => ({
			id: `perf_route_${i}`,
			classId: 'road',
			path: Float64Array.from([
				x,
				y + i * TIMED_APART_M,
				x + TIMED_ROAD.lengthM,
				y + i * TIMED_APART_M,
			]),
			corridorM: TIMED_ROAD.corridorM,
		})),
	];
	const totals: number[] = [];
	const stages: (Record<DeriveStage, number> | undefined)[] = [];
	for (let repeat = 0; repeat < REPEATS; repeat++) {
		sentDerive({ ...input, ...named, routes: drawn(1) }, caches);
		const { derived, ms } = sentDerive({ ...input, ...named, routes: drawn(2) }, caches);
		totals.push(ms);
		stages.push(derived.stats.stageMs);
	}
	sentDerive({ ...input, ...named }, caches);
	return { world, edit: 'road drawn', ms: median(totals), stages: medians(stages) };
}

/** One more settlement put on a world already open: nothing of the land changes. */
function settlementRow(
	world: string,
	layers: WorldLayers,
	spots: TimedSpots,
	caches: EngineCaches,
	named: Named,
) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, layers };
	const [x, y] = spots.inland;
	const settled = (count: number) => [
		...(named.points ?? []),
		...Array.from({ length: count }, (_, i) => ({
			id: `perf_point_${i}`,
			kind: 'settlement' as const,
			classId: 'town',
			x: x + i * TIMED_APART_M,
			y,
			anchor: 'course' as const,
		})),
	];
	const totals: number[] = [];
	const stages: (Record<DeriveStage, number> | undefined)[] = [];
	for (let repeat = 0; repeat < REPEATS; repeat++) {
		sentDerive({ ...input, ...named, points: settled(1) }, caches);
		const { derived, ms } = sentDerive({ ...input, ...named, points: settled(2) }, caches);
		totals.push(ms);
		stages.push(derived.stats.stageMs);
	}
	sentDerive({ ...input, ...named }, caches);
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
	sentDerive({ ...input, ...named }, caches);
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
		sentDerive({ ...input, ...named, peaks: moved(PEAK_MOVED_OF_FOOT) }, caches);
		const { derived, ms } = sentDerive(
			{ ...input, ...named, peaks: moved(-PEAK_MOVED_OF_FOOT) },
			caches,
		);
		totals.push(ms);
		stages.push(derived.stats.stageMs);
	}
	sentDerive({ ...input, ...named }, caches);
	return { world, edit: 'peak moved', ms: median(totals), stages: medians(stages) };
}

/** One more stroke of a zone on a world already open: ground added to one of its zones. */
function zoneRow(
	world: string,
	layers: WorldLayers,
	spots: TimedSpots,
	caches: EngineCaches,
	named: Named,
) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, layers };
	const [first, ...rest] = named.zones ?? [];
	if (!first) throw new Error('the world has zones');
	const [x, y] = spots.inland;
	const grown = (count: number) => [
		{
			...first,
			ops: [
				...first.ops,
				...Array.from({ length: count }, (_, i) => ({
					...stroke(
						`perf_zone_${i}`,
						x + i * TIMED_APART_M,
						y,
						PAINTED_STROKE.lengthM,
						PAINTED_STROKE.widthM,
					),
					adds: true,
				})),
			],
		},
		...rest,
	];
	const totals: number[] = [];
	const stages: (Record<DeriveStage, number> | undefined)[] = [];
	for (let repeat = 0; repeat < REPEATS; repeat++) {
		sentDerive({ ...input, ...named, zones: grown(1) }, caches);
		const { derived, ms } = sentDerive({ ...input, ...named, zones: grown(2) }, caches);
		totals.push(ms);
		stages.push(derived.stats.stageMs);
	}
	sentDerive({ ...input, ...named }, caches);
	return { world, edit: 'area stroke', ms: median(totals), stages: medians(stages) };
}

/** One more stroke of each kind on a world already open, timed stage by stage. */
function editRows(
	world: string,
	layers: WorldLayers,
	spots: TimedSpots,
	caches: EngineCaches,
	named: Named,
	edits: readonly Edit[],
) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, ...named };
	return edits.map(({ edit, layer, value, at, lengthM, widthM, exact }) => {
		const [x, y] = spots[at];
		const painted = (count: number): WorldLayers => ({
			...layers,
			[layer]: [
				...layers[layer],
				...Array.from({ length: count }, (_, i) => ({
					...stroke(`perf_${layer}_${i}`, x + i * TIMED_APART_M, y, lengthM, widthM),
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
			const before = sentDerive({ ...input, layers: painted(1) }, caches).derived.scene;
			const keys = new Map(before.items.map((item) => [item.id, item.key]));
			const computedBefore = caches.heights.computed;
			const { derived, ms } = sentDerive({ ...input, layers: painted(2) }, caches);
			totals.push(ms);
			stages.push(derived.stats.stageMs);
			tilesChanged = derived.scene.items.filter((item) => keys.get(item.id) !== item.key).length;
			heightsComputed = caches.heights.computed - computedBefore;
		}
		// Leave the world as it was for the next edit.
		sentDerive({ ...input, layers }, caches);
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
			const coldMs = rounded(sentDerive({ ...input, layers: world(before) }, caches).ms);
			const stored = structuredClone(snapshotFold(caches.fold, before, FIXTURE_FRAME));
			const reopened = createCaches();
			const again = asSent({ ...input, layers: world(before) });
			const reopenMs = time(() => {
				restoreFold(reopened.fold, stored, FIXTURE_FRAME);
				deriveMap(again, reopened);
			});
			const appendMs = rounded(sentDerive({ ...input, layers: world(ops) }, caches).ms);
			const undoMs = rounded(sentDerive({ ...input, layers: world(before) }, caches).ms);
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
		const coldMs = rounded(sentDerive({ ...input, layers: world }, caches).ms);
		const unchangedMs = rounded(sentDerive({ ...input, layers: world }, caches).ms);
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
		sentDerive({ ...input, layers: world }, caches);
		const relief = sentDerive({ ...input, layers: edited }, caches);
		const reliefEditMs = rounded(relief.ms);
		const { scene } = relief.derived;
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
		const worlds = [typicalWorld(), heavyReferenceWorld()];
		for (const { world, layers, spots, ...held } of worlds) {
			const caches = createCaches();
			const { entities: seeds, zones, polities, points, routes: roads } = held;
			const named = { ...held, faces };
			const opened = sentDerive({ ...input, layers, ...named }, caches);
			const { derived } = opened;
			const openMs = rounded(opened.ms);
			const unchangedMs = rounded(sentDerive({ ...input, layers, ...named }, caches).ms);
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
				...polities.map(({ id }) => id),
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
				names: seeds.length,
				zones: zones.length,
				realms: polities.length,
				settlements: points.length,
				labels: derived.scene.labels?.length ?? 0,
				labelsAlong: (derived.scene.labels ?? []).filter(({ provenance }) =>
					alongIds.has(provenance[0] ?? ''),
				).length,
				labelsAcross: (derived.scene.labels ?? []).filter(({ provenance }) =>
					acrossIds.has(provenance[0] ?? ''),
				).length,
				routes: roads.length,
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
				...editRows(world, layers, spots, caches, named, [...TIMED_STROKES, realmEdit(held)]),
				zoneRow(world, layers, spots, caches, named),
				settlementRow(world, layers, spots, caches, named),
				renameRow(world, layers, caches, named),
				pieceRow(world, layers, caches, named),
				routeRow(world, layers, spots, caches, named),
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

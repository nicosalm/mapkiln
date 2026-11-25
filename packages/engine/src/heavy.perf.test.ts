// Timings on the heavy reference worlds (PLAN D39). Run on demand with `pnpm perf`; results
// are reported, not asserted, because machines and CI runners vary.
import { fantasyPack, inkStyle } from '@map/packs';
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
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
	heavyContinent,
	heavyWorld,
	scatteredNames,
} from './fixtures';
import { restoreFold, snapshotFold } from './fold-snapshot';
import { strokeShape } from './stroke';

const SIZES = [400, 1_000];
/** Names on a typical world, and as many as the heavy reference world is to hold (PLAN D39). */
const TYPICAL_NAMES = 40;
const HEAVY_NAMES = 600;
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

const EDITS = [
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
] as const;

/** Timings vary from run to run (the collector, mostly): each edit is timed this many times. */
const REPEATS = 5;

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	return Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0);
}

function medians(runs: (Record<DeriveStage, number> | undefined)[]) {
	return Object.fromEntries(
		DERIVE_STAGES.map((stage) => [stage, median(runs.map((stageMs) => stageMs?.[stage] ?? 0))]),
	);
}

/** One more stroke of each kind on a world already open, timed stage by stage. */
function editRows(
	world: string,
	layers: WorldLayers,
	spot: EditSpot,
	caches: EngineCaches,
	entities: DeriveInput['entities'],
) {
	const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack, entities };
	return EDITS.map(({ edit, layer, value, at, lengthM, widthM }) => {
		const [x, y] = spot[at];
		const painted = (count: number): WorldLayers => ({
			...layers,
			[layer]: [
				...layers[layer],
				...Array.from({ length: count }, (_, i) => ({
					...stroke(`perf_${layer}_${i}`, x + i * STROKE_APART_M, y, lengthM, widthM),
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
			const world = (surface: WorldLayers['surface']) => ({ surface, relief: [], cover: [] });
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
	}, () => {
		const input = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack };
		const worlds = [
			{
				world: 'archipelago',
				layers: archipelagoWorld(),
				spot: { coast: [-600_000, 750_000], inland: [-200_000, -350_000] },
				names: TYPICAL_NAMES,
			},
			{
				world: 'heavy with terrain',
				layers: heavyWorld(1_000),
				spot: { coast: [0, 1_200_000], inland: [300_000, 0] },
				names: HEAVY_NAMES,
			},
		] satisfies { world: string; layers: WorldLayers; spot: EditSpot; names: number }[];
		for (const { world, layers, spot, names } of worlds) {
			const caches = createCaches();
			const entities = scatteredNames(names);
			let derived = deriveMap({ ...input, layers: { surface: [], relief: [], cover: [] } });
			const openMs = time(() => {
				derived = deriveMap({ ...input, layers, entities }, caches, clock);
			});
			const unchangedMs = time(() => deriveMap({ ...input, layers, entities }, caches, clock));
			const open = {
				world,
				edit: 'first open',
				ms: openMs,
				unchangedMs,
				tiles: derived.scene.items.length,
				names,
				placed: derived.places.filter(({ thing }) => thing).length,
				stages: medians([derived.stats.stageMs]),
			};
			for (const row of [open, ...editRows(world, layers, spot, caches, entities)]) {
				process.stdout.write(`${JSON.stringify(row)}\n`);
			}
		}
		expect(worlds).toHaveLength(2);
	});
});

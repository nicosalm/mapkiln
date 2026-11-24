// Timings on the heavy reference worlds (PLAN D39). Run on demand with `pnpm perf`; results
// are reported, not asserted, because machines and CI runners vary.
import { fantasyPack, inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { createCaches, deriveMap, type WorldLayers } from './derive';
import {
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
	heavyContinent,
} from './fixtures';
import { restoreFold, snapshotFold } from './fold-snapshot';

const SIZES = [400, 1_000];
const view = { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM };

function time(run: () => void): number {
	const started = performance.now();
	run();
	return Math.round(performance.now() - started);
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
});

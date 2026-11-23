// Timings on the heavy reference worlds (PLAN D39). Run on demand with `pnpm perf`; results
// are reported, not asserted, because machines and CI runners vary.
import { inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { createCaches, deriveInkMap } from './derive';
import { FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM, heavyContinent } from './fixtures';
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
			const input = { frame: FIXTURE_FRAME, view, style: inkStyle };
			const coldMs = time(() => deriveInkMap({ ...input, ops: before }, caches));
			const stored = structuredClone(snapshotFold(caches.fold, before, FIXTURE_FRAME));
			const reopened = createCaches();
			const reopenMs = time(() => {
				restoreFold(reopened.fold, stored, FIXTURE_FRAME);
				deriveInkMap({ ...input, ops: before }, reopened);
			});
			const appendMs = time(() => deriveInkMap({ ...input, ops }, caches));
			const undoMs = time(() => deriveInkMap({ ...input, ops: before }, caches));
			return { strokes, coldMs, reopenMs, appendMs, undoMs };
		});
		process.stdout.write(`${JSON.stringify(rows)}\n`);
		expect(rows).toHaveLength(SIZES.length);
	});
});

import type { Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FOLD_SNAPSHOT_VERSION, restoreFold, snapshotFold } from './fold-snapshot';
import { FoldCache, type FoldState, type SurfaceOp } from './surface';
import { circle, FRAME, op } from './test-fixtures';

const SPAN_M = 400_000;
const MIN_RADIUS_M = 20_000;
const MAX_RADIUS_M = 150_000;
const MAX_OPS = 12;

const strokeArb = fc.record({
	x: fc.integer({ min: -SPAN_M, max: SPAN_M }),
	y: fc.integer({ min: -SPAN_M, max: SPAN_M }),
	radius: fc.integer({ min: MIN_RADIUS_M, max: MAX_RADIUS_M }),
	water: fc.boolean(),
});
const opsArb = fc
	.array(strokeArb, { minLength: 1, maxLength: MAX_OPS })
	.map((strokes) => strokes.map((s) => op(circle(s.x, s.y, s.radius), s.water ? 'water' : 'land')));

/**
 * Clipper can return -0 coordinates; Int32Array storage turns them into 0. The two are the
 * same number to every later computation, so results are compared with -0 normalized.
 */
function normalized(state: FoldState): FoldState {
	const normalize = (paths: Paths64): Paths64 =>
		paths.map((path) => path.map((p) => ({ x: p.x + 0, y: p.y + 0, z: (p.z ?? 0) + 0 })));
	return { land: normalize(state.land), water: normalize(state.water) };
}

/** What IndexedDB stores: a structured clone, so nothing shared survives. */
function stored(ops: readonly SurfaceOp[]) {
	const cache = new FoldCache();
	cache.fold(ops, FRAME);
	return structuredClone(snapshotFold(cache, ops, FRAME));
}

describe('fold snapshots', () => {
	it('restoring and folding more ops equals folding everything fresh', () => {
		fc.assert(
			fc.property(opsArb, fc.nat(), (ops, cut) => {
				const prefix = ops.slice(0, cut % (ops.length + 1));
				const restored = new FoldCache();
				expect(restoreFold(restored, stored(prefix), FRAME)).toBe(true);
				const before = restored.replayed;
				const result = restored.fold(ops, FRAME);
				expect(restored.replayed - before).toBe(ops.length - prefix.length);
				expect(normalized(result)).toEqual(normalized(new FoldCache().fold(ops, FRAME)));
			}),
		);
	});

	it('falls back to a full fold when the stored ops are not a prefix', () => {
		const a = op(circle(0, 0, MAX_RADIUS_M));
		const b = op(circle(SPAN_M, 0, MAX_RADIUS_M));
		const restored = new FoldCache();
		restoreFold(restored, stored([a]), FRAME);
		expect(normalized(restored.fold([b], FRAME))).toEqual(
			normalized(new FoldCache().fold([b], FRAME)),
		);
	});

	it('snapshots the latest fold, and has nothing for one a newer stroke replaced', () => {
		const ops = [op(circle(0, 0, MAX_RADIUS_M))];
		const more = [...ops, op(circle(SPAN_M, 0, MIN_RADIUS_M))];
		const cache = new FoldCache();
		cache.fold(ops, FRAME);
		cache.fold(more, FRAME);
		expect(snapshotFold(cache, more, FRAME)?.ids).toEqual(more.map((o) => o.id));
		expect(snapshotFold(cache, ops, FRAME)).toBeUndefined();
	});

	it('rejects snapshots from another version, frame or in a broken shape', () => {
		const ops = [op(circle(0, 0, MAX_RADIUS_M))];
		const good = stored(ops);
		if (!good) throw new Error('expected a snapshot');
		const rejected = [
			undefined,
			'snapshot',
			{ ...good, version: FOLD_SNAPSHOT_VERSION + 1 },
			{ ...good, seed: FRAME.seed + 1 },
			{ ...good, quantumM: FRAME.quantumM * 2 },
			{ ...good, ids: [1] },
			{ ...good, land: { lengths: good.land.lengths, points: new Int32Array(1) } },
			{ ...good, water: { lengths: [1], points: [0, 0, 0] } },
		];
		for (const snapshot of rejected) {
			const cache = new FoldCache();
			expect(restoreFold(cache, snapshot, FRAME)).toBe(false);
			expect(cache.fold(ops, FRAME)).toEqual(new FoldCache().fold(ops, FRAME));
		}
	});

	it('has nothing to snapshot for ops it never folded', () => {
		const cache = new FoldCache();
		cache.fold([op(circle(0, 0, MAX_RADIUS_M))], FRAME);
		expect(snapshotFold(cache, [op(circle(0, 0, MIN_RADIUS_M))], FRAME)).toBeUndefined();
		expect(snapshotFold(cache, [], { ...FRAME, seed: FRAME.seed + 1 })).toBeUndefined();
	});
});

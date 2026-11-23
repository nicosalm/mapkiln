import { inkStyle } from '@map/packs';
import { difference, FillRule } from 'clipper2-ts';
import { describe, expect, it } from 'vitest';
import { createCaches, deriveInkMap, previewStroke } from './derive';
import { archipelago, FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from './fixtures';
import { pathsToRings, ringToPath } from './geometry';
import type { SurfaceOp } from './surface';
import { circle, op } from './test-fixtures';

const view = { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM };
const base = { frame: FIXTURE_FRAME, view, style: inkStyle };
const LAND_ITEM_ID = 'land';
const STROKE_RADIUS_M = 200_000;

function landRings(ops: SurfaceOp[], caches = createCaches()) {
	return (
		deriveInkMap({ ...base, ops }, caches).scene.items.find((item) => item.id === LAND_ITEM_ID)
			?.rings ?? []
	);
}

function toPaths(rings: readonly Float64Array[]) {
	return rings.map((ring) => ringToPath(ring, FIXTURE_FRAME.quantumM, 0));
}

describe('previewStroke', () => {
	const ops = archipelago().slice(0, 4);
	const candidate = { ...op(circle(600_000, 700_000, STROKE_RADIUS_M)), corridorM: 60_000 };

	it('shows exactly the land the committed stroke adds', () => {
		const caches = createCaches();
		const drawn = landRings(ops, caches);
		const preview = previewStroke({ ...base, ops }, candidate, drawn, caches);

		const committed = landRings([...ops, { ...candidate, id: 'committed' }]);
		const expected = pathsToRings(
			difference(toPaths(committed), toPaths(drawn), FillRule.NonZero),
			FIXTURE_FRAME.quantumM,
		);
		expect(preview).toEqual(expected);
		expect(preview.length).toBeGreaterThan(0);
	});

	it('leaves the caches valid for the next real derive', () => {
		const caches = createCaches();
		const drawn = landRings(ops, caches);
		previewStroke({ ...base, ops }, candidate, drawn, caches);
		expect(deriveInkMap({ ...base, ops }, caches).scene).toEqual(
			deriveInkMap({ ...base, ops }).scene,
		);
	});

	it('shows the land a water stroke removes', () => {
		const caches = createCaches();
		const drawn = landRings(ops, caches);
		const water = { ...op(circle(-600_000, 0, STROKE_RADIUS_M), 'water'), corridorM: 60_000 };
		expect(previewStroke({ ...base, ops }, water, drawn, caches).length).toBeGreaterThan(0);
	});
});

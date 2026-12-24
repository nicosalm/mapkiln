import { deriveMap } from '@map/engine';
import { FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from '@map/engine/fixtures';
import { DEFAULT_CONTENT_PACK, DEFAULT_STYLE } from '@map/packs';
import type { Bounds, Scene } from '@map/scene';
import { describe, expect, it } from 'vitest';
import { exportAreas, firstArea } from './areas';

const ISLAND_M = 400_000;
const SHEET: Bounds = { minX: -4.1e6, minY: -2.1e6, maxX: 4.1e6, maxY: 2.1e6 };
const NEAR: Bounds = { minX: -100_000, minY: -50_000, maxX: 100_000, maxY: 50_000 };

/** The map of a world with one square island in its middle, or with no land. */
function scene(land: boolean): Scene {
	const square = [-1, -1, 1, -1, 1, 1, -1, 1].map((side) => side * ISLAND_M);
	const surface = land
		? [
				{
					id: 'op',
					value: 'land' as const,
					shape: [Float64Array.from(square)],
					corridorM: 0,
					roughness: 0,
				},
			]
		: [];
	return deriveMap({
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: DEFAULT_STYLE,
		content: DEFAULT_CONTENT_PACK,
		layers: { surface, relief: [], cover: [], political: [] },
	}).scene;
}

const labels = (map: Scene, inView = NEAR) => exportAreas(map, inView).map(({ label }) => label);

describe('what an export shows', () => {
	it('offers the full map, the land and the current view, starting from the land', () => {
		const map = scene(true);
		const areas = exportAreas(map, NEAR);
		expect(labels(map)).toEqual(['Full map', 'Land', 'Current view']);
		expect(firstArea(areas)?.id).toBe('land');
		expect(areas[0]?.bounds).toEqual(map.extent);
		const land = areas[1]?.bounds;
		expect(land?.minX).toBeLessThan(-ISLAND_M);
		expect(land?.maxX).toBeGreaterThan(ISLAND_M);
		expect(areas[2]?.bounds).toEqual(NEAR);
	});

	it('offers no crop to the land where there is none, or where decorations stand round the map', () => {
		const sea = scene(false);
		expect(labels(sea)).toEqual(['Full map', 'Current view']);
		expect(firstArea(exportAreas(sea, NEAR))?.id).toBe('map');
		const framed: Scene = { ...scene(true), sheet: { bounds: SHEET, marks: [], labels: [] } };
		expect(labels(framed)).toEqual(['Full map', 'Current view']);
		expect(exportAreas(framed, NEAR)[0]?.bounds).toEqual(SHEET);
	});

	it('ends the current view at the edge of the map, and leaves it out past the edge', () => {
		const map = scene(true);
		const { extent } = map;
		const wide = { minX: extent.minX * 2, minY: 0, maxX: 0, maxY: extent.maxY * 2 };
		expect(exportAreas(map, wide).at(-1)?.bounds).toEqual({
			...wide,
			minX: extent.minX,
			maxY: extent.maxY,
		});
		const beyond = { ...NEAR, minX: extent.maxX + 1, maxX: extent.maxX + 2 };
		expect(labels(map, beyond)).toEqual(['Full map', 'Land']);
	});
});

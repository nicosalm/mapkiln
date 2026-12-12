import { fantasyPack, type StarterClasses, starterGenerator } from '@map/packs';
import type { Bounds } from '@map/scene';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIXTURE_EXTENT } from './fixtures';
import { type StarterLayers, starterContinent } from './starter';

const CLASSES: StarterClasses = { range: 'mountains', hills: 'hills', forest: 'forest' };
const UINT32_MAX = 0xffff_ffff;
/** A world laid out down the page: as high as the fixtures' is wide. */
const TALL: Bounds = { minX: -2_000_000, minY: -4_000_000, maxX: 2_000_000, maxY: 4_000_000 };

const strokesOf = ({ surface, relief, cover }: StarterLayers) => [...surface, ...relief, ...cover];

/** How near the world's edge a continent's strokes come: less than nothing where one crosses it. */
function clearOfEdge(layers: StarterLayers, extent: Bounds): number {
	let nearest = Number.POSITIVE_INFINITY;
	for (const { shape } of strokesOf(layers)) {
		for (const ring of shape) {
			for (let i = 0; i < ring.length; i += 2) {
				const [x, y] = [ring[i] ?? 0, ring[i + 1] ?? 0];
				nearest = Math.min(
					nearest,
					x - extent.minX,
					extent.maxX - x,
					y - extent.minY,
					extent.maxY - y,
				);
			}
		}
	}
	return nearest;
}

describe('a starter continent', () => {
	it('is the same for the same seed, and another for another', () => {
		const once = starterContinent(FIXTURE_EXTENT, 7, starterGenerator, CLASSES);
		expect(starterContinent(FIXTURE_EXTENT, 7, starterGenerator, CLASSES)).toEqual(once);
		expect(starterContinent(FIXTURE_EXTENT, 8, starterGenerator, CLASSES)).not.toEqual(once);
	});

	it('has land with water painted into it, a range, hills and forest, whatever the seed, all clear of the world’s edge', () => {
		fc.assert(
			fc.property(
				fc.integer({ min: 0, max: UINT32_MAX }),
				fc.constantFrom(FIXTURE_EXTENT, TALL),
				(seed, extent) => {
					const layers = starterContinent(extent, seed, starterGenerator, CLASSES);
					const painted = (ops: readonly { value: unknown }[], value: string) =>
						ops.filter((op) => op.value === value).length;
					expect(painted(layers.surface, 'land')).toBeGreaterThan(0);
					expect(painted(layers.surface, 'water')).toBeGreaterThan(0);
					expect(painted(layers.relief, CLASSES.range)).toBeGreaterThan(0);
					expect(painted(layers.relief, CLASSES.hills)).toBeGreaterThan(0);
					expect(painted(layers.cover, CLASSES.forest)).toBeGreaterThan(0);
					expect(clearOfEdge(layers, extent)).toBeGreaterThan(0);
					const ids = strokesOf(layers).map(({ id }) => id);
					expect(new Set(ids).size).toBe(ids.length);
				},
			),
		);
	});

	it('paints only in the classes its pack names', () => {
		const plain = starterContinent(FIXTURE_EXTENT, 7, starterGenerator, CLASSES);
		expect(new Set(plain.relief.map(({ value }) => value))).toEqual(
			new Set(['mountains', 'hills']),
		);
		expect(new Set(plain.cover.map(({ value }) => value))).toEqual(new Set(['forest']));

		const classes = fantasyPack.starter;
		if (!classes) throw new Error('The fantasy pack names no starter classes');
		const full = starterContinent(FIXTURE_EXTENT, 7, starterGenerator, classes);
		expect(full.relief.map(({ value }) => value)).toContain(classes.basin);
		expect(full.cover.map(({ value }) => value)).toContain(classes.grove);
	});
});

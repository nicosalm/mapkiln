// What a stroke leaves of the tiles it does not change. Every stage that keeps tiles tells a
// tile by what it holds, so a tile worked out again to what it was is the same tile to the
// stages after it, and to the page: its item keeps its key, and no backend draws it again.
import { fantasyPack, inkStyle } from '@map/packs';
import type { Scene, SurfaceItem } from '@map/scene';
import { describe, expect, it } from 'vitest';
import type { AreaOp } from './areas';
import { createCaches, type DeriveInput, deriveMap, type WorldLayers } from './derive';
import {
	archipelagoRealms,
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
	TIMED_STROKES,
} from './fixtures';
import { strokeShape } from './stroke';
import { asSent } from './test-derive';

const PRESSURE = 0.5;
const SAMPLES = 24;
/** Where the strokes are painted: open land on the archipelago's largest island, with a river near. */
const AT = { x: -200_000, y: -350_000 };

function stroke(id: string, value: string, lengthM: number, diameterM: number): AreaOp {
	const samples = Array.from({ length: SAMPLES + 1 }, (_, i) => ({
		x: AT.x,
		y: AT.y + (lengthM * i) / SAMPLES,
		pressure: PRESSURE,
	}));
	return {
		id,
		value,
		shape: strokeShape(samples, { diameterM, pressureSensitive: false, closeDistanceM: diameterM }),
		corridorM: diameterM * 0.4,
		roughness: 1,
	};
}

type Field = Float32Array | Int16Array | Uint8Array | undefined;

function sameField(one: Field, other: Field): boolean {
	if (!one || !other) return one === other;
	return one.length === other.length && one.every((value, k) => Object.is(value, other[k]));
}

/** Whether two items show the same picture: every sample of every field, to the last bit. */
function showsTheSame(one: SurfaceItem, other: SurfaceItem): boolean {
	return (
		sameField(one.heights, other.heights) &&
		sameField(one.inland, other.inland) &&
		sameField(one.canopy, other.canopy) &&
		sameField(one.flat, other.flat) &&
		sameField(one.rivers?.stretches, other.rivers?.stretches) &&
		sameField(one.rivers?.near, other.rivers?.near) &&
		sameField(one.realms?.holders, other.realms?.holders) &&
		sameField(one.realms?.colors, other.realms?.colors) &&
		sameField(one.realms?.edges, other.realms?.edges) &&
		sameField(one.realms?.toBorder, other.realms?.toBorder)
	);
}

const itemsOf = (scene: Scene) => new Map(scene.items.map((item) => [item.id, item]));

describe('the tiles a stroke leaves as they were', () => {
	const { political, polities } = archipelagoRealms();
	const world: WorldLayers = { ...archipelagoWorld(), political };
	const input = (layers: WorldLayers): DeriveInput =>
		asSent({
			layers,
			polities,
			frame: FIXTURE_FRAME,
			view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
			style: inkStyle,
			content: fantasyPack,
		});
	const [, mountain, forest] = TIMED_STROKES;
	if (!mountain || !forest) throw new Error('the timings paint a mountain and a forest stroke');
	const raised: WorldLayers = {
		...world,
		relief: [
			...world.relief,
			stroke('kept_relief', mountain.value, mountain.lengthM, mountain.widthM),
		],
	};
	const wooded: WorldLayers = {
		...raised,
		cover: [...raised.cover, stroke('kept_cover', forest.value, forest.lengthM, forest.widthM)],
	};

	it('keep their keys: only an item that shows something else has a new one', () => {
		const caches = createCaches();
		let before = itemsOf(deriveMap(input(world), caches).scene);
		for (const layers of [raised, wooded]) {
			const after = itemsOf(deriveMap(input(layers), caches).scene);
			let redrawn = 0;
			for (const [id, item] of after) {
				const was = before.get(id);
				if (!was) throw new Error('the strokes paint on land there was');
				const same = showsTheSame(item, was);
				expect(item.key === was.key, id).toBe(same);
				// With the very arrays it had, whatever strokes it now comes from: a backend that holds
				// them holds them still.
				if (same) expect(item.heights).toBe(was.heights);
				else redrawn += 1;
			}
			expect(redrawn).toBeGreaterThan(0);
			// Far fewer than the tiles built from a changed one: each of those has eight around it.
			expect(redrawn).toBeLessThan(after.size / 4);
			before = after;
		}
		// Keys and fingerprints are those a derive from nothing gives the same world.
		const fresh = createCaches();
		const anew = itemsOf(deriveMap(input(wooded), fresh).scene);
		for (const [id, item] of before) expect(item.key, id).toBe(anew.get(id)?.key);
		const ground = caches.heights.last?.heights.tiles;
		for (const [id, tile] of fresh.heights.last?.heights.tiles ?? []) {
			expect(ground?.get(id)?.fingerprint, id).toBe(tile.fingerprint);
		}
	});
});

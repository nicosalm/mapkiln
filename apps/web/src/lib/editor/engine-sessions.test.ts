import { type DeriveInput, deriveMap, type FoldSnapshot } from '@map/engine';
import {
	archipelago,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from '@map/engine/fixtures';
import { fantasyPack, inkStyle } from '@map/packs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineSessions, type Pictures } from './engine-sessions';
import type { SnapshotStore } from './snapshot-store';

const SAVE_DELAY_MS = 1_000;
const BUILD = 'this build';
const WORLD = 'world_a';
const ops = archipelago();
const LATER_STROKES = 3;

function input(count = ops.length): DeriveInput {
	return {
		layers: { surface: ops.slice(0, count), relief: [], cover: [], political: [] },
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
	};
}

function memoryStore(initial: Record<string, unknown> = {}) {
	const data = new Map(Object.entries(initial));
	const store: SnapshotStore & { saves: number; data: Map<string, unknown> } = {
		saves: 0,
		data,
		load: async (id) => structuredClone(data.get(id)),
		save: async (id, snapshot) => {
			store.saves += 1;
			data.set(id, structuredClone(snapshot));
		},
		remove: async (id) => {
			data.delete(id);
		},
	};
	return store;
}

function memoryStores(fold: Record<string, unknown> = {}) {
	return { fold: memoryStore(fold), scene: memoryStore() };
}

/**
 * Pictures as the worker makes them, but drawn at once: each is told by how many strokes its
 * map has. While `held` is set a drawing waits for it, then asks whether it is still wanted.
 */
function pictureMaker(stored: Record<string, unknown> = {}) {
	const store = memoryStore(stored);
	const made = {
		store,
		/** The maps whose pictures were drawn to the end, and the worlds said to have a new one. */
		drawn: [] as string[],
		announced: [] as string[],
		held: undefined as Promise<void> | undefined,
	};
	const pictures: Pictures = {
		store,
		key: (map) => `strokes:${map.layers.surface.length}`,
		draw: async (map, _derived, wanted) => {
			await made.held;
			if (!wanted()) return undefined;
			made.drawn.push(pictures.key(map));
			return { of: pictures.key(map) };
		},
		stored: (worldId) => made.announced.push(worldId),
	};
	return { pictures, made };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** These tests derive the fixture world several times each, terrain included. */
const SEVERAL_DERIVES_MS = 30_000;

describe('EngineSessions', { timeout: SEVERAL_DERIVES_MS }, () => {
	// Regression: every world someone looked at in the gallery left its map in their browser for
	// good, up to 35 MB of the room their own worlds are kept in.
	it('stores nothing of a world only visited, once edits pause or as it is closed', async () => {
		const stores = memoryStores();
		const { pictures, made } = pictureMaker();
		const sessions = new EngineSessions(stores, SAVE_DELAY_MS, BUILD, pictures);
		await sessions.derive(WORLD, input(), false);
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
		await sessions.close(WORLD);
		await sessions.idle();
		expect([stores.fold.saves, stores.scene.saves, made.store.saves]).toEqual([0, 0, 0]);
		expect(made.drawn).toEqual([]);
	});

	it('stores the fold once edits pause, then reopening replays only new strokes', async () => {
		const stores = memoryStores();
		const first = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		await first.derive(WORLD, input(ops.length - LATER_STROKES));
		expect(stores.fold.saves).toBe(0);
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
		expect(stores.fold.saves).toBe(1);

		const reopened = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		const derived = await reopened.derive(WORLD, input());
		expect(derived.stats.opsReplayed).toBe(LATER_STROKES);
		expect(derived.scene).toEqual(deriveMap(input()).scene);
	});

	it('times each stage of a derive by the clock it is given, and none without one', async () => {
		let ticks = 0;
		const timed = new EngineSessions(
			memoryStores(),
			SAVE_DELAY_MS,
			BUILD,
			undefined,
			() => ticks++,
		);
		const { stageMs } = (await timed.derive(WORLD, input())).stats;
		expect(stageMs?.coast).toBeGreaterThan(0);
		expect(stageMs?.labels).toBeGreaterThan(0);
		const untimed = new EngineSessions(memoryStores(), SAVE_DELAY_MS, BUILD);
		expect((await untimed.derive(WORLD, input())).stats.stageMs).toBeUndefined();
	});

	it('writes once for a burst of edits', async () => {
		const stores = memoryStores();
		const sessions = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		for (let count = 1; count <= LATER_STROKES; count++) {
			await sessions.derive(WORLD, input(count));
			await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS / 2);
		}
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
		expect(stores.fold.saves).toBe(1);
		expect(stores.scene.saves).toBe(1);
		expect((stores.fold.data.get(WORLD) as FoldSnapshot).ids).toHaveLength(LATER_STROKES);
	});

	it('stores right away on close, and a reopen in the same worker reads it', async () => {
		const stores = memoryStores();
		const sessions = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		await sessions.derive(WORLD, input());
		await sessions.close(WORLD);
		expect(stores.fold.saves).toBe(1);
		expect(stores.scene.saves).toBe(1);
		const derived = await sessions.derive(WORLD, input());
		expect(derived.stats.opsReplayed).toBe(0);
	});

	it('does not store again when nothing changed', async () => {
		const stores = memoryStores();
		const sessions = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		const same = input();
		await sessions.derive(WORLD, same);
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
		await sessions.derive(WORLD, same);
		await sessions.close(WORLD);
		expect(stores.fold.saves).toBe(1);
		expect(stores.scene.saves).toBe(1);
	});

	it('ignores an unreadable stored fold and derives the same map', async () => {
		const stores = memoryStores({ [WORLD]: { version: 'broken' } });
		const derived = await new EngineSessions(stores, SAVE_DELAY_MS, BUILD).derive(WORLD, input());
		expect(derived.stats.opsReplayed).toBe(ops.length);
		expect(derived.scene).toEqual(deriveMap(input()).scene);
	});

	it('derives a world whose edges moved as a fresh engine would, keeping only its fold', async () => {
		const sessions = new EngineSessions(memoryStores(), SAVE_DELAY_MS, BUILD);
		await sessions.derive(WORLD, input());
		const { minX, minY, maxX, maxY } = FIXTURE_EXTENT;
		const narrower = {
			...input(),
			view: { ...input().view, extent: { minX: minX / 2, minY, maxX, maxY: maxY / 2 } },
		};
		const moved = await sessions.derive(WORLD, narrower);
		expect(moved.stats.opsReplayed).toBe(0);
		expect(moved.scene).toEqual(deriveMap(narrower).scene);
		await sessions.close(WORLD);
	});

	it('keeps each world separate', async () => {
		const stores = memoryStores();
		const sessions = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		await sessions.derive(WORLD, input());
		await sessions.derive('world_b', input(1));
		await sessions.close(WORLD);
		await sessions.close('world_b');
		expect((stores.fold.data.get(WORLD) as FoldSnapshot).ids).toHaveLength(ops.length);
		expect((stores.fold.data.get('world_b') as FoldSnapshot).ids).toHaveLength(1);
	});

	it('shows a reopened world from its stored scene, and derives the next edit as ever', async () => {
		const stores = memoryStores();
		const first = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		const before = await first.derive(WORLD, input(ops.length - 1));
		await first.close(WORLD);

		const reopened = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		const shown = await reopened.derive(WORLD, input(ops.length - 1));
		expect(shown.scene).toEqual(before.scene);
		// The engine now derives the scene for itself, once what it stored has gone out.
		expect(vi.getTimerCount()).toBe(1);
		await vi.advanceTimersByTimeAsync(0);
		expect(vi.getTimerCount()).toBe(0);
		expect(stores.scene.saves).toBe(1);

		const edited = await reopened.derive(WORLD, input());
		expect(edited.stats.opsReplayed).toBe(1);
		expect(edited.scene).toEqual(deriveMap(input()).scene);
		await reopened.close(WORLD);
		expect(stores.scene.saves).toBe(2);
	});

	it('derives an edit that comes before it has caught up, and does not go back for the old scene', async () => {
		const stores = memoryStores();
		const first = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		await first.derive(WORLD, input(ops.length - 1));
		await first.close(WORLD);

		const reopened = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		await reopened.derive(WORLD, input(ops.length - 1));
		const edited = await reopened.derive(WORLD, input());
		expect(edited.scene).toEqual(deriveMap(input()).scene);
		// Only the save is left to wait for.
		expect(vi.getTimerCount()).toBe(1);
	});

	it('lists a world’s zones from what the engine itself derived, catching up first on a stored scene', async () => {
		const [stroke] = ops;
		const zoned: DeriveInput = {
			...input(),
			zones: [
				{
					id: 'e_field',
					classId: 'area',
					ops: [{ id: 'zop_1', shape: stroke?.shape ?? [], adds: true }],
				},
			],
		};
		const stores = memoryStores();
		const first = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		// A world that is not open has nothing to list.
		expect(await first.zones(WORLD, 10_000)).toEqual([]);
		await first.derive(WORLD, zoned);
		const listed = await first.zones(WORLD, 10_000);
		expect(listed).toMatchObject([
			{ entityId: 'e_field', thing: { type: 'zone', classId: 'area' } },
		]);
		expect(listed[0]?.rings.length).toBeGreaterThan(0);
		await first.close(WORLD);
		expect(await first.zones(WORLD, 10_000)).toEqual([]);

		// Shown from its stored scene, the engine has made nothing yet: asked, it derives first.
		const reopened = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		await reopened.derive(WORLD, zoned);
		expect(vi.getTimerCount()).toBe(1);
		expect(await reopened.zones(WORLD, 10_000)).toEqual(listed);
		expect(vi.getTimerCount()).toBe(0);
		// A finer step gives the same zones with more of their outline.
		const points = (found: typeof listed) =>
			found.reduce((sum, { rings }) => sum + rings.reduce((n, ring) => n + ring.length, 0), 0);
		expect(points(await reopened.zones(WORLD, 1_000))).toBeGreaterThanOrEqual(points(listed));
	});

	it('derives a world whose scene another build stored', async () => {
		const stores = memoryStores();
		const older = new EngineSessions(stores, SAVE_DELAY_MS, 'an older build');
		await older.derive(WORLD, input());
		await older.close(WORLD);

		const derived = await new EngineSessions(stores, SAVE_DELAY_MS, BUILD).derive(WORLD, input());
		// Derived, not restored: no timer is waiting to catch the engine up, only the save.
		expect(vi.getTimerCount()).toBe(1);
		expect(derived.scene).toEqual(deriveMap(input()).scene);
	});

	it('derives a world that changed since its scene was stored', async () => {
		const stores = memoryStores();
		const first = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
		await first.derive(WORLD, input(ops.length - 1));
		await first.close(WORLD);

		const derived = await new EngineSessions(stores, SAVE_DELAY_MS, BUILD).derive(WORLD, input());
		expect(derived.stats.opsReplayed).toBe(1);
		expect(derived.scene).toEqual(deriveMap(input()).scene);
	});
	describe('a world’s picture', () => {
		const settled = () => vi.advanceTimersByTimeAsync(0);

		it('is drawn and stored once edits pause, and the page is told', async () => {
			const { pictures, made } = pictureMaker();
			const sessions = new EngineSessions(memoryStores(), SAVE_DELAY_MS, BUILD, pictures);
			await sessions.derive(WORLD, input(1));
			await sessions.derive(WORLD, input(2));
			expect(made.drawn).toEqual([]);
			await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
			expect(made.drawn).toEqual(['strokes:2']);
			expect(made.store.data.get(WORLD)).toEqual({
				key: 'strokes:2',
				picture: { of: 'strokes:2' },
				drawnAt: Date.now(),
			});
			expect(made.announced).toEqual([WORLD]);
		});

		it('is not drawn again while the map is the same, by this session or the next', async () => {
			const { pictures, made } = pictureMaker();
			const stores = memoryStores();
			const sessions = new EngineSessions(stores, SAVE_DELAY_MS, BUILD, pictures);
			await sessions.derive(WORLD, input(1));
			await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
			await sessions.derive(WORLD, input(1));
			await sessions.close(WORLD);
			await settled();
			const reopened = new EngineSessions(stores, SAVE_DELAY_MS, BUILD, pictures);
			await reopened.derive(WORLD, input(1));
			await reopened.close(WORLD);
			await settled();
			expect(made.drawn).toEqual(['strokes:1']);
			expect(made.store.saves).toBe(1);
		});

		it('is drawn when its world is closed, for a world that has none of this map', async () => {
			const { pictures, made } = pictureMaker({ [WORLD]: { key: 'strokes:1', picture: {} } });
			const sessions = new EngineSessions(memoryStores(), SAVE_DELAY_MS, BUILD, pictures);
			await sessions.derive(WORLD, input(2));
			await sessions.close(WORLD);
			await settled();
			expect(made.drawn).toEqual(['strokes:2']);
			expect(made.store.data.get(WORLD)).toMatchObject({ key: 'strokes:2' });
		});

		it('is given up when an edit lands while it is drawn, and drawn of the newer map after it', async () => {
			const { pictures, made } = pictureMaker();
			const sessions = new EngineSessions(memoryStores(), SAVE_DELAY_MS, BUILD, pictures);
			let release = () => {};
			made.held = new Promise((resolve) => {
				release = resolve;
			});
			await sessions.derive(WORLD, input(1));
			await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
			// The drawing is under way when another stroke is derived.
			await sessions.derive(WORLD, input(2));
			release();
			made.held = undefined;
			await settled();
			expect(made.drawn).toEqual([]);
			expect(made.store.saves).toBe(0);
			await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
			expect(made.drawn).toEqual(['strokes:2']);
			expect(made.announced).toEqual([WORLD]);
		});

		it('is waited for by whoever keeps the engine running for it, and by no one else', async () => {
			const { pictures, made } = pictureMaker();
			const sessions = new EngineSessions(memoryStores(), SAVE_DELAY_MS, BUILD, pictures);
			let release = () => {};
			made.held = new Promise((resolve) => {
				release = resolve;
			});
			// With nothing drawn the engine is idle at once.
			await sessions.idle();
			await sessions.derive(WORLD, input(1));
			// Closing a world does not wait for its picture; the engine is idle only once it is stored.
			await sessions.close(WORLD);
			let idle = false;
			void sessions.idle().then(() => {
				idle = true;
			});
			await settled();
			expect(idle).toBe(false);
			expect(made.store.saves).toBe(0);
			release();
			await settled();
			expect(idle).toBe(true);
			expect(made.store.data.get(WORLD)).toMatchObject({ key: 'strokes:1' });
		});

		it('is drawn of a world shown from its stored scene, when that world has none', async () => {
			const stores = memoryStores();
			const first = new EngineSessions(stores, SAVE_DELAY_MS, BUILD);
			await first.derive(WORLD, input());
			await first.close(WORLD);
			const { pictures, made } = pictureMaker();
			const reopened = new EngineSessions(stores, SAVE_DELAY_MS, BUILD, pictures);
			await reopened.derive(WORLD, input());
			await reopened.close(WORLD);
			await settled();
			expect(made.drawn).toEqual([`strokes:${ops.length}`]);
		});
	});
});

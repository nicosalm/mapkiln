import { type DeriveInput, deriveMap, type FoldSnapshot } from '@map/engine';
import {
	archipelago,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from '@map/engine/fixtures';
import { fantasyPack, inkStyle } from '@map/packs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineSessions } from './engine-sessions';
import type { FoldStore } from './fold-store';

const SAVE_DELAY_MS = 1_000;
const WORLD = 'world_a';
const ops = archipelago();
const LATER_STROKES = 3;

function input(count = ops.length): DeriveInput {
	return {
		layers: { surface: ops.slice(0, count), relief: [], cover: [] },
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
	};
}

function memoryStore(initial: Record<string, unknown> = {}) {
	const data = new Map(Object.entries(initial));
	const store: FoldStore & { saves: number; data: Map<string, unknown> } = {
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

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** These tests derive the fixture world several times each, terrain included. */
const SEVERAL_DERIVES_MS = 30_000;

describe('EngineSessions', { timeout: SEVERAL_DERIVES_MS }, () => {
	it('stores the fold once edits pause, then reopening replays only new strokes', async () => {
		const store = memoryStore();
		const first = new EngineSessions(store, SAVE_DELAY_MS);
		await first.derive(WORLD, input(ops.length - LATER_STROKES));
		expect(store.saves).toBe(0);
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
		expect(store.saves).toBe(1);

		const reopened = new EngineSessions(store, SAVE_DELAY_MS);
		const derived = await reopened.derive(WORLD, input());
		expect(derived.stats.opsReplayed).toBe(LATER_STROKES);
		expect(derived.scene).toEqual(deriveMap(input()).scene);
	});

	it('writes once for a burst of edits', async () => {
		const store = memoryStore();
		const sessions = new EngineSessions(store, SAVE_DELAY_MS);
		for (let count = 1; count <= LATER_STROKES; count++) {
			await sessions.derive(WORLD, input(count));
			await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS / 2);
		}
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
		expect(store.saves).toBe(1);
		expect((store.data.get(WORLD) as FoldSnapshot).ids).toHaveLength(LATER_STROKES);
	});

	it('stores right away on close, and a reopen in the same worker reads it', async () => {
		const store = memoryStore();
		const sessions = new EngineSessions(store, SAVE_DELAY_MS);
		await sessions.derive(WORLD, input());
		await sessions.close(WORLD);
		expect(store.saves).toBe(1);
		const derived = await sessions.derive(WORLD, input());
		expect(derived.stats.opsReplayed).toBe(0);
	});

	it('does not store again when nothing changed', async () => {
		const store = memoryStore();
		const sessions = new EngineSessions(store, SAVE_DELAY_MS);
		const same = input();
		await sessions.derive(WORLD, same);
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
		await sessions.derive(WORLD, same);
		await sessions.close(WORLD);
		expect(store.saves).toBe(1);
	});

	it('ignores an unreadable stored fold and derives the same map', async () => {
		const store = memoryStore({ [WORLD]: { version: 'broken' } });
		const derived = await new EngineSessions(store, SAVE_DELAY_MS).derive(WORLD, input());
		expect(derived.stats.opsReplayed).toBe(ops.length);
		expect(derived.scene).toEqual(deriveMap(input()).scene);
	});

	it('never stores the candidate stroke of a preview', async () => {
		const store = memoryStore();
		const sessions = new EngineSessions(store, SAVE_DELAY_MS);
		const derivedOps = input(1);
		await sessions.derive(WORLD, derivedOps);
		const candidate = ops[1];
		if (!candidate) throw new Error('fixture has strokes');
		expect((await sessions.preview(WORLD, { layer: 'surface', candidate })).length).toBeGreaterThan(
			0,
		);
		await sessions.close(WORLD);
		expect((store.data.get(WORLD) as FoldSnapshot).ids).toEqual(
			derivedOps.layers.surface.map((o) => o.id),
		);
	});

	it('keeps each world separate', async () => {
		const store = memoryStore();
		const sessions = new EngineSessions(store, SAVE_DELAY_MS);
		await sessions.derive(WORLD, input());
		await sessions.derive('world_b', input(1));
		await sessions.close(WORLD);
		await sessions.close('world_b');
		expect((store.data.get(WORLD) as FoldSnapshot).ids).toHaveLength(ops.length);
		expect((store.data.get('world_b') as FoldSnapshot).ids).toHaveLength(1);
	});
});

import { type DeriveInput, deriveMap } from '@map/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Engine } from '../editor/engine-client';
import { testWorld } from '../testing/test-world';
import { PREFETCH, WorldPrefetcher } from './prefetch';
import { type OpenWorld, WorldNotFoundError } from './worlds';

/** Worlds that open at once, each remembering that it was opened and whether it was closed. */
function worlds() {
	const opened: string[] = [];
	const closed: string[] = [];
	const open = async (id: string): Promise<OpenWorld> => {
		if (id === 'missing') throw new WorldNotFoundError(`No world ${id} in this browser`);
		opened.push(id);
		const world = testWorld();
		return {
			...world,
			summary: { ...world.summary, id },
			close: async () => {
				closed.push(id);
			},
		};
	};
	return { open, opened, closed };
}

/** An engine that derives on the spot, or fails for the worlds it is told to. */
function engine(failing: readonly string[] = []) {
	const derived: { id: string; input: DeriveInput }[] = [];
	const closed: string[] = [];
	const fake: Engine = {
		derive: async (id, input) => {
			if (failing.includes(id)) throw new Error('the engine fell over');
			derived.push({ id, input });
			return deriveMap(input);
		},
		pick: async () => [],
		zones: async () => [],
		standing: async () => undefined,
		stand: async (_id, at) => at,
		holdName: async () => undefined,
		crowdedName: async () => undefined,
		roomiest: async () => undefined,
		unnamed: async () => [],
		peak: async () => undefined,
		summit: async () => undefined,
		close: async (id) => {
			closed.push(id);
		},
	};
	return { fake, derived, closed };
}

function prefetching(failing: readonly string[] = []) {
	const documents = worlds();
	const engines = engine(failing);
	return { documents, engines, prefetcher: new WorldPrefetcher(documents.open, engines.fake) };
}

const settled = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('world prefetcher', () => {
	it('prepares the world a pointer rests on, and none a pointer only crosses', async () => {
		const { documents, engines, prefetcher } = prefetching();
		prefetcher.rest('crossed');
		await vi.advanceTimersByTimeAsync(PREFETCH.restMs - 1);
		prefetcher.leave('crossed');
		prefetcher.rest('meant');
		await vi.advanceTimersByTimeAsync(PREFETCH.restMs);
		expect(documents.opened).toEqual(['meant']);
		expect(engines.derived.map(({ id }) => id)).toEqual(['meant']);
		expect(prefetcher.has('meant')).toBe(true);
		expect(prefetcher.has('crossed')).toBe(false);
		// Leaving the card afterwards undoes nothing: what was begun goes on.
		prefetcher.leave('meant');
		expect(prefetcher.has('meant')).toBe(true);
	});

	it('prepares at once on a press, and the same world only once however often it is meant', async () => {
		const { documents, engines, prefetcher } = prefetching();
		prefetcher.rest('a');
		const pressed = prefetcher.prepare('a');
		expect(prefetcher.prepare('a')).toBe(pressed);
		prefetcher.rest('a');
		await vi.advanceTimersByTimeAsync(PREFETCH.restMs * 2);
		await pressed;
		expect(documents.opened).toEqual(['a']);
		expect(engines.derived).toHaveLength(1);
	});

	it('hands a world over opened and with its map, once: from then on it is the taker’s', async () => {
		const { documents, engines, prefetcher } = prefetching();
		void prefetcher.prepare('a');
		const taken = await prefetcher.take('a');
		expect(taken?.world.summary.id).toBe('a');
		expect(taken?.derived).toEqual(deriveMap(taken?.input as DeriveInput));
		expect(taken?.input).toBe(engines.derived[0]?.input);
		expect(prefetcher.take('a')).toBeUndefined();
		expect(prefetcher.has('a')).toBe(false);
		// Neither letting go nor time closes what was handed over.
		await prefetcher.drop('a');
		await vi.advanceTimersByTimeAsync(PREFETCH.expireMs);
		expect(documents.closed).toEqual([]);
		expect(engines.closed).toEqual([]);
		expect(prefetcher.take('never')).toBeUndefined();
	});

	it('keeps the worlds meant last and lets go of the one before them', async () => {
		const { documents, engines, prefetcher } = prefetching();
		const ids = Array.from({ length: PREFETCH.keep + 1 }, (_, index) => `world_${index}`);
		for (const id of ids) await prefetcher.prepare(id);
		await settled();
		expect(documents.closed).toEqual(['world_0']);
		expect(engines.closed).toEqual(['world_0']);
		expect(ids.map((id) => prefetcher.has(id))).toEqual([false, ...ids.slice(1).map(() => true)]);
	});

	it('lets go of a prepared world nobody opened, after a while', async () => {
		const { documents, engines, prefetcher } = prefetching();
		await prefetcher.prepare('a');
		await vi.advanceTimersByTimeAsync(PREFETCH.expireMs - 1);
		expect(prefetcher.has('a')).toBe(true);
		await vi.advanceTimersByTimeAsync(1);
		expect(prefetcher.has('a')).toBe(false);
		expect(documents.closed).toEqual(['a']);
		expect(engines.closed).toEqual(['a']);
	});

	it('prepares the world edited last once the page has been still, unless a card is meant first', async () => {
		const still = prefetching();
		still.prefetcher.whenIdle('latest');
		await vi.advanceTimersByTimeAsync(PREFETCH.idleMs - 1);
		expect(still.documents.opened).toEqual([]);
		await vi.advanceTimersByTimeAsync(1);
		expect(still.documents.opened).toEqual(['latest']);

		const busy = prefetching();
		busy.prefetcher.whenIdle('latest');
		busy.prefetcher.rest('other');
		await vi.advanceTimersByTimeAsync(PREFETCH.idleMs + PREFETCH.restMs);
		expect(busy.documents.opened).toEqual(['other']);
	});

	it('forgets a world that would not open, and closes one whose map would not derive', async () => {
		const { documents, engines, prefetcher } = prefetching(['broken']);
		await expect(prefetcher.prepare('missing')).rejects.toBeInstanceOf(WorldNotFoundError);
		await settled();
		expect(prefetcher.has('missing')).toBe(false);
		expect(prefetcher.take('missing')).toBeUndefined();
		await expect(prefetcher.prepare('broken')).rejects.toThrow('the engine fell over');
		await settled();
		expect(documents.closed).toEqual(['broken']);
		expect(prefetcher.has('broken')).toBe(false);
		// Letting go of what never came to be closes nothing twice.
		await prefetcher.drop('broken');
		expect(documents.closed).toEqual(['broken']);
		expect(engines.closed).toEqual([]);
	});

	it('lets go of a world on request, waiting for a preparing under way', async () => {
		const { documents, engines, prefetcher } = prefetching();
		void prefetcher.prepare('a');
		const dropped = prefetcher.drop('a');
		expect(prefetcher.has('a')).toBe(false);
		await dropped;
		expect(documents.opened).toEqual(['a']);
		expect(documents.closed).toEqual(['a']);
		expect(engines.closed).toEqual(['a']);
		await prefetcher.drop('a');
		expect(documents.closed).toEqual(['a']);
	});

	describe('opening a world for the editor', () => {
		it('hands over the world as prepared, with the map the engine derived of it', async () => {
			const { documents, engines, prefetcher } = prefetching();
			const prepared = await prefetcher.prepare('a');
			const opened = await prefetcher.open('a');
			expect(opened.world).toBe(prepared.world);
			expect(opened.prepared).toEqual({ input: prepared.input, derived: prepared.derived });
			expect(documents.opened).toEqual(['a']);
			expect(engines.derived).toHaveLength(1);
			expect(prefetcher.has('a')).toBe(false);
		});

		it('waits for a preparing under way rather than opening the world a second time', async () => {
			const { documents, prefetcher } = prefetching();
			void prefetcher.prepare('a');
			const opened = await prefetcher.open('a');
			expect(opened.prepared).toBeDefined();
			expect(documents.opened).toEqual(['a']);
		});

		it('opens a world nobody prepared, with its map still to derive', async () => {
			const { documents, engines, prefetcher } = prefetching();
			const opened = await prefetcher.open('a');
			expect(opened.world.summary.id).toBe('a');
			expect(opened.prepared).toBeUndefined();
			expect(documents.opened).toEqual(['a']);
			expect(engines.derived).toEqual([]);
		});

		it('opens a world anew when its map would not derive ahead', async () => {
			const { documents, prefetcher } = prefetching(['broken']);
			void prefetcher.prepare('broken').catch(() => {});
			const opened = await prefetcher.open('broken');
			expect(opened.prepared).toBeUndefined();
			expect(documents.opened).toEqual(['broken', 'broken']);
			expect(documents.closed).toEqual(['broken']);
		});

		it('says a world is missing, prepared ahead or not, so the editor can say so', async () => {
			const { prefetcher } = prefetching();
			await expect(prefetcher.open('missing')).rejects.toBeInstanceOf(WorldNotFoundError);
			void prefetcher.prepare('missing').catch(() => {});
			await expect(prefetcher.open('missing')).rejects.toBeInstanceOf(WorldNotFoundError);
		});
	});

	it('stops waiting on cards and stillness when the page is left, and keeps what is prepared', async () => {
		const { documents, prefetcher } = prefetching();
		await prefetcher.prepare('ready');
		prefetcher.rest('resting');
		prefetcher.whenIdle('latest');
		prefetcher.stopWaiting();
		await vi.advanceTimersByTimeAsync(PREFETCH.idleMs + PREFETCH.restMs);
		expect(documents.opened).toEqual(['ready']);
		expect((await prefetcher.take('ready'))?.world.summary.id).toBe('ready');
	});
});

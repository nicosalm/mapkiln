import type { DeriveInput, Pointing } from '@map/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AHEAD_KEPT_MS, type EngineWorker, WorldEngines } from './engine-client';
import type { DerivedDelta } from './scene-delta';

const INPUT = {} as DeriveInput;
const POINTING: Pointing = { reachM: 1, stepM: 1 };

/** A scene with nothing in it, as the worker sends one. */
function emptyDelta(): DerivedDelta {
	return {
		scene: { items: [] } as unknown as DerivedDelta['scene'],
		places: [],
		routes: [],
		landM2: 0,
		stats: { opsReplayed: 0 },
	};
}

/** A promise settled from outside. */
function held(): { promise: Promise<void>; release: () => void } {
	let release = () => {};
	const promise = new Promise<void>((resolve) => {
		release = resolve;
	});
	return { promise, release };
}

/**
 * Workers that derive at once unless told to wait, and say what was asked of them. A worker
 * is idle when its test says so.
 */
function workers() {
	const spawned: {
		holders: string[];
		closed: string[];
		terminated: boolean;
		/** While set, a derive waits for it. */
		busy?: Promise<void>;
		idle: ReturnType<typeof held>;
	}[] = [];
	const spawn = (): EngineWorker => {
		const made: (typeof spawned)[number] = {
			holders: [],
			closed: [],
			terminated: false,
			idle: held(),
		};
		spawned.push(made);
		return {
			api: {
				derive: async (_worldId, _input, holder) => {
					made.holders.push(holder);
					await made.busy;
					return emptyDelta();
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
				close: async (worldId) => {
					made.closed.push(worldId);
				},
				idle: () => made.idle.promise,
			},
			unstarted: new Promise<never>(() => {}),
			terminate: () => {
				made.terminated = true;
			},
		};
	};
	return { spawned, spawn };
}

/** Workers whose script does not load until `loads` says that it does: until then none answers. */
function unloadedWorkers() {
	const { spawned, spawn } = workers();
	const line = { loads: false };
	return {
		spawned,
		line,
		spawn: (): EngineWorker => {
			const worker = spawn();
			if (line.loads) return worker;
			return {
				...worker,
				api: { ...worker.api, derive: () => new Promise(() => {}) },
				unstarted: Promise.reject(new Error('The script did not load')),
			};
		},
	};
}

/** Lets what is waiting on settled promises go on. */
async function settled(): Promise<void> {
	for (let turn = 0; turn < 5; turn++) await Promise.resolve();
}

describe('WorldEngines', () => {
	it('gives each world a worker of its own, and a world the same one while it is open', async () => {
		const { spawned, spawn } = workers();
		const engines = new WorldEngines(spawn);
		await engines.derive('a', INPUT);
		await engines.derive('b', INPUT);
		await engines.derive('a', INPUT);
		expect(spawned).toHaveLength(2);
		expect(spawned[0]?.holders).toHaveLength(2);
		// The page holds one store of a world's scene for as long as the world is open.
		expect(new Set(spawned[0]?.holders).size).toBe(1);
		expect(spawned[1]?.holders).toHaveLength(1);
	});

	// Regression: one worker derived every world, so opening a world waited out the seconds a
	// large one took to be made ready ahead of its own opening.
	it('derives one world while another is still being derived', async () => {
		const { spawned, spawn } = workers();
		const engines = new WorldEngines(spawn);
		await engines.derive('large', INPUT);
		const [large] = spawned;
		if (!large) throw new Error('a worker was spawned');
		const busy = held();
		large.busy = busy.promise;
		let largeDone = false;
		void engines.derive('large', INPUT).then(() => {
			largeDone = true;
		});
		await engines.derive('small', INPUT);
		expect(largeDone).toBe(false);
		busy.release();
		await settled();
		expect(largeDone).toBe(true);
	});

	it('lets a world’s worker go once the world is closed and it has nothing left to do, and not before', async () => {
		const { spawned, spawn } = workers();
		const engines = new WorldEngines(spawn);
		await engines.derive('a', INPUT);
		const [worker] = spawned;
		if (!worker) throw new Error('a worker was spawned');
		await engines.close('a');
		expect(worker.closed).toEqual(['a']);
		// It still draws the world's picture.
		await settled();
		expect(worker.terminated).toBe(false);
		worker.idle.release();
		await settled();
		expect(worker.terminated).toBe(true);
		// Opened again, the world gets a new worker, and its scene whole.
		await engines.derive('a', INPUT);
		expect(spawned).toHaveLength(2);
	});

	it('keeps the worker of a world opened again before it was let go, with a new store of its scene', async () => {
		const { spawned, spawn } = workers();
		const engines = new WorldEngines(spawn);
		await engines.derive('a', INPUT);
		const [worker] = spawned;
		if (!worker) throw new Error('a worker was spawned');
		await engines.close('a');
		await engines.derive('a', INPUT);
		worker.idle.release();
		await settled();
		expect(worker.terminated).toBe(false);
		expect(spawned).toHaveLength(1);
		expect(worker.holders).toHaveLength(2);
		expect(worker.holders[1]).not.toBe(worker.holders[0]);
		// Closed for good, it goes: the earlier closing was not the one to let it go.
		worker.idle = held();
		await engines.close('a');
		worker.idle.release();
		await settled();
		expect(worker.terminated).toBe(true);
	});

	it('finds nothing in a world that is not open, and asks no worker', async () => {
		const { spawned, spawn } = workers();
		const engines = new WorldEngines(spawn);
		expect(await engines.pick('a', 0, 0, POINTING)).toEqual([]);
		expect(await engines.zones('a', 1)).toEqual([]);
		await engines.close('a');
		expect(spawned).toHaveLength(0);
	});
});

describe('a worker started ahead of a world', () => {
	afterEach(() => vi.useRealTimers());

	it('is taken by the next world opened, and only by that one', async () => {
		const { spawn, spawned } = workers();
		const engines = new WorldEngines(spawn);
		engines.startAhead();
		engines.startAhead();
		expect(spawned).toHaveLength(1);
		await engines.derive('a', INPUT);
		expect(spawned).toHaveLength(1);
		expect(spawned[0]?.holders).toHaveLength(1);
		await engines.derive('b', INPUT);
		expect(spawned).toHaveLength(2);
	});

	it('is not started while a world is open, whose worker has read what it would', async () => {
		const { spawn, spawned } = workers();
		const engines = new WorldEngines(spawn);
		await engines.derive('a', INPUT);
		engines.startAhead();
		expect(spawned).toHaveLength(1);
	});

	it('is let go where no world comes to it, and kept once one has', async () => {
		vi.useFakeTimers();
		const { spawn, spawned } = workers();
		const engines = new WorldEngines(spawn);
		engines.startAhead();
		vi.advanceTimersByTime(AHEAD_KEPT_MS);
		expect(spawned[0]?.terminated).toBe(true);
		engines.startAhead();
		await engines.derive('a', INPUT);
		vi.advanceTimersByTime(AHEAD_KEPT_MS * 2);
		expect(spawned).toHaveLength(2);
		expect(spawned[1]?.terminated).toBe(false);
	});
});

// Regression: a map waited for good on a worker whose script did not load, and the page said that it
// was opening for as long as it was left.
describe('a worker that cannot be started', () => {
	it('fails the map that waits for it, and the next map asks a new worker', async () => {
		const { spawn, spawned, line } = unloadedWorkers();
		const engines = new WorldEngines(spawn);
		await expect(engines.derive('a', INPUT)).rejects.toThrow('The script did not load');
		expect(spawned[0]?.terminated).toBe(true);
		line.loads = true;
		await engines.derive('a', INPUT);
		expect(spawned).toHaveLength(2);
	});

	it('is given to no world where it was started ahead', async () => {
		const { spawn, spawned, line } = unloadedWorkers();
		const engines = new WorldEngines(spawn);
		engines.startAhead();
		await settled();
		line.loads = true;
		await engines.derive('a', INPUT);
		expect(spawned).toHaveLength(2);
	});
});

// Opening a world ahead of the click that asks for it. The worlds page knows which world is
// about to be opened before the editor does: the one whose card the pointer rests on, the
// keyboard is at, or a finger has just touched; and, with nothing else to go by, the one
// edited last. For that world the page reads the document and has the engine restore and
// warm its session, so that the editor finds the map already derived and the engine ready
// for the first stroke.
import { readWorld } from '@map/doc';
import { deriveInput, mapState } from '../editor/derive-input';
import type { PreparedMap } from '../editor/editor.svelte';
import { type Engine, workerEngine } from '../editor/engine-client';
import { type OpenWorld, openWorld } from './worlds';

export const PREFETCH = {
	/** A pointer that rests on a card this long means to open it: one only crossing does not. */
	restMs: 80,
	/** With no card meant, the world edited last is prepared this long after the page settles. */
	idleMs: 800,
	/** Worlds kept prepared at once: the one meant last, and the one before it. */
	keep: 2,
	/** A prepared world nobody opened is let go of after this long. */
	expireMs: 120_000,
} as const;

/** A world opened ahead of time, with its map as derived. */
export interface PreparedWorld extends PreparedMap {
	world: OpenWorld;
}

/** A world opened for the editor, with its map if that was derived ahead. */
export interface WorldToEdit {
	world: OpenWorld;
	prepared?: PreparedMap;
}

interface Preparing {
	prepared: Promise<PreparedWorld>;
	expiry: ReturnType<typeof setTimeout>;
}

export class WorldPrefetcher {
	readonly #open: (worldId: string) => Promise<OpenWorld>;
	readonly #engine: Engine;
	/** The worlds prepared or being prepared, oldest first. */
	readonly #preparing = new Map<string, Preparing>();
	/** Cards a pointer or the keyboard has come to and not yet stayed on long enough. */
	readonly #resting = new Map<string, ReturnType<typeof setTimeout>>();
	#idle: ReturnType<typeof setTimeout> | undefined;

	constructor(open: (worldId: string) => Promise<OpenWorld>, engine: Engine) {
		this.#open = open;
		this.#engine = engine;
	}

	/** Whether a world is prepared or being prepared. */
	has(worldId: string): boolean {
		return this.#preparing.has(worldId);
	}

	/** The pointer or the keyboard has come to a world's card: staying there means to open it. */
	rest(worldId: string): void {
		if (this.#preparing.has(worldId) || this.#resting.has(worldId)) return;
		this.#resting.set(
			worldId,
			setTimeout(() => {
				this.#resting.delete(worldId);
				void this.prepare(worldId);
			}, PREFETCH.restMs),
		);
	}

	/** It has gone from the card again. What was begun for the world goes on. */
	leave(worldId: string): void {
		clearTimeout(this.#resting.get(worldId));
		this.#resting.delete(worldId);
	}

	/** With no card meant yet, prepares a world once the page has been still a while. */
	whenIdle(worldId: string): void {
		clearTimeout(this.#idle);
		this.#idle = setTimeout(() => {
			if (this.#preparing.size === 0 && this.#resting.size === 0) void this.prepare(worldId);
		}, PREFETCH.idleMs);
	}

	/**
	 * Opens a world's document and has the engine derive its map, at once: a press on its card.
	 * Asked again for the same world, it is the same preparing.
	 */
	prepare(worldId: string): Promise<PreparedWorld> {
		this.leave(worldId);
		clearTimeout(this.#idle);
		const known = this.#preparing.get(worldId);
		if (known) return known.prepared;
		const prepared = this.#prepared(worldId);
		const expiry = setTimeout(() => void this.drop(worldId), PREFETCH.expireMs);
		this.#preparing.set(worldId, { prepared, expiry });
		// A world that would not open is forgotten: the editor opens it itself, and says why not.
		prepared.catch(() => {
			if (this.#preparing.get(worldId)?.prepared === prepared) this.#forget(worldId);
		});
		for (const older of [...this.#preparing.keys()].slice(0, -PREFETCH.keep)) {
			void this.drop(older);
		}
		return prepared;
	}

	async #prepared(worldId: string): Promise<PreparedWorld> {
		const world = await this.#open(worldId);
		try {
			const input = deriveInput(mapState(world.meta, readWorld(world.doc), world.summary.name));
			return { world, input, derived: await this.#engine.derive(worldId, input) };
		} catch (error) {
			await world.close();
			throw error;
		}
	}

	#forget(worldId: string): Preparing | undefined {
		const preparing = this.#preparing.get(worldId);
		clearTimeout(preparing?.expiry);
		this.#preparing.delete(worldId);
		return preparing;
	}

	/**
	 * Hands a world over to whoever opens it, as far as it has been prepared: nothing if it was
	 * not. From here on it is the taker's to close.
	 */
	take(worldId: string): Promise<PreparedWorld> | undefined {
		this.leave(worldId);
		return this.#forget(worldId)?.prepared;
	}

	/**
	 * Opens a world for the editor: as far as it was made ready ahead of the click, its document
	 * open and its map derived; otherwise, or if that failed, opened now with its map to derive.
	 */
	async open(worldId: string): Promise<WorldToEdit> {
		const taken = await this.take(worldId)?.catch(() => undefined);
		if (!taken) return { world: await this.#open(worldId) };
		const { world, input, derived } = taken;
		return { world, prepared: { input, derived } };
	}

	/** Lets go of a world prepared and not taken: its document closed, its engine session put away. */
	async drop(worldId: string): Promise<void> {
		this.leave(worldId);
		const preparing = this.#forget(worldId);
		if (!preparing) return;
		const prepared = await preparing.prepared.catch(() => undefined);
		if (!prepared) return;
		await prepared.world.close();
		await this.#engine.close(worldId);
	}

	/** Stops waiting on cards and on the page's stillness. What is prepared stays, to be taken. */
	stopWaiting(): void {
		for (const timer of this.#resting.values()) clearTimeout(timer);
		this.#resting.clear();
		clearTimeout(this.#idle);
	}
}

let shared: WorldPrefetcher | undefined;

/** The app's one prefetcher: the worlds page fills it, the editor's page takes from it. */
export function worldPrefetcher(): WorldPrefetcher {
	shared ??= new WorldPrefetcher(openWorld, workerEngine());
	return shared;
}

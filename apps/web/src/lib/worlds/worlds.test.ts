import { createSession, createWorldDoc, readMeta, readWorld } from '@map/doc';
import { DEFAULT_STYLE, resolveStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { WORLD_NAME_MAX_LENGTH } from '../account/limits';
import {
	caughtUp,
	fitWorldName,
	NEW_WORLD_INIT,
	newWorldInit,
	type OpenWorld,
	paintStarter,
	refusedError,
	roomSynced,
	VersionMismatchError,
	WorldNotFoundError,
} from './worlds';

describe('newWorldInit', () => {
	it('gives each new world a seed of its own and the same settings otherwise', () => {
		const first = newWorldInit();
		const second = newWorldInit();
		expect(first.seed).not.toBe(second.seed);
		expect({ ...first, seed: NEW_WORLD_INIT.seed }).toEqual(NEW_WORLD_INIT);
	});

	it('makes a seed the document accepts', () => {
		const init = newWorldInit();
		expect(readMeta(createWorldDoc(init)).seed).toBe(init.seed);
	});

	it('names the default style, so a new world is drawn in it', () => {
		const { defaultStyle } = readMeta(createWorldDoc(newWorldInit()));
		expect(resolveStyle(defaultStyle)).toBe(DEFAULT_STYLE);
	});
});

describe('paintStarter', () => {
	const starterOf = (seed: number) => {
		const doc = createWorldDoc({ ...NEW_WORLD_INIT, seed });
		paintStarter(doc, 'tester', 0);
		return doc;
	};

	it('paints a continent into a new world as strokes on its layers, the same for the same seed', () => {
		const doc = starterOf(7);
		const { layers } = readWorld(doc);
		expect(layers.surface.length).toBeGreaterThan(0);
		expect(layers.relief.length).toBeGreaterThan(0);
		expect(layers.cover.length).toBeGreaterThan(0);
		expect(readWorld(starterOf(7)).layers).toEqual(layers);
		expect(readWorld(starterOf(8)).layers).not.toEqual(layers);
	});

	it('leaves nothing for whoever opens the world to undo', () => {
		const session = createSession(starterOf(7), 'tester');
		expect(session.undo.canUndo()).toBe(false);
	});
});

describe('refusedError', () => {
	it('tells an app or a server that is behind as such, and anything else as a world not there', () => {
		expect(refusedError('w', 'update-app')).toBeInstanceOf(VersionMismatchError);
		expect(refusedError('w', 'update-app').message).toBe('Reload the page to update MapKiln.');
		expect(refusedError('w', 'server-behind')).toBeInstanceOf(VersionMismatchError);
		expect(refusedError('w', 'server-behind').message).toBe(
			'MapKiln is being updated. Try again in a minute.',
		);
		for (const refusal of ['forbidden', 'unauthorized', undefined] as const) {
			expect(refusedError('w', refusal)).toBeInstanceOf(WorldNotFoundError);
		}
	});
});

describe('fitWorldName', () => {
	it('gives a name Postgres will hold: trimmed, no longer than its limit, never empty', () => {
		expect(fitWorldName('  Aldmere  ')).toBe('Aldmere');
		expect(fitWorldName('   ')).toBe('Untitled world');
		const long = fitWorldName(`${'a'.repeat(WORLD_NAME_MAX_LENGTH)} and more`);
		expect(long).toHaveLength(WORLD_NAME_MAX_LENGTH);
		// Cut by whole characters: a name's last one is never left as half of a pair.
		expect(fitWorldName('🗺'.repeat(WORLD_NAME_MAX_LENGTH + 1))).toBe(
			'🗺'.repeat(WORLD_NAME_MAX_LENGTH),
		);
	});
});

describe('caughtUp', () => {
	const WAIT_MS = 20;
	const world = (whenSynced?: () => Promise<unknown>) =>
		({ summary: { name: 'Holt' }, room: whenSynced && { whenSynced } }) as unknown as OpenWorld;

	it('has nothing to wait for in a guest’s world, and waits for a cloud world’s room', async () => {
		await expect(caughtUp(world())).resolves.toBeUndefined();
		await expect(
			caughtUp(world(async () => ({ connection: 'online', synced: true }))),
		).resolves.toBeUndefined();
	});

	it('fails where its room refuses, or does not answer in time, without the world’s name, which error reports leave out', async () => {
		const refused = caughtUp(world(async () => ({ connection: 'refused' })));
		const silent = caughtUp(
			world(() => new Promise(() => {})),
			WAIT_MS,
		);
		for (const failed of [refused, silent]) {
			const { message } = await failed.then(
				() => new Error('It did not fail'),
				(error: Error) => error,
			);
			expect(message).toBe('A world could not be read from its room');
		}
	});
});

describe('roomSynced', () => {
	const WAIT_MS = 10;

	it('gives the room’s state once it has synced', async () => {
		const state = { connection: 'online', synced: true };
		await expect(roomSynced({ whenSynced: async () => state } as never, WAIT_MS)).resolves.toBe(
			state,
		);
	});

	// Regression: a cloud world's first open waited on its room for as long as the room was out of
	// reach, the page saying it was opening the world for good.
	it('gives nothing where the room does not answer in time', async () => {
		await expect(
			roomSynced({ whenSynced: () => new Promise(() => {}) } as never, WAIT_MS),
		).resolves.toBeUndefined();
	});
});

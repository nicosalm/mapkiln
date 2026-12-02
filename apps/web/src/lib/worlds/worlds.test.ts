import { createWorldDoc, readMeta } from '@map/doc';
import { describe, expect, it } from 'vitest';
import { WORLD_NAME_MAX_LENGTH } from '../account/limits';
import {
	caughtUp,
	fitWorldName,
	NEW_WORLD_INIT,
	newWorldInit,
	type OpenWorld,
	refusedError,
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
});

describe('refusedError', () => {
	it('tells an app or a server that is behind as such, and anything else as a world not there', () => {
		expect(refusedError('w', 'update-app')).toBeInstanceOf(VersionMismatchError);
		expect(refusedError('w', 'update-app').message).toBe('Reload to update MapKiln.');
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

	it('fails by the world’s name where its room refuses, or does not answer in time', async () => {
		await expect(caughtUp(world(async () => ({ connection: 'refused' })))).rejects.toThrow('Holt');
		await expect(
			caughtUp(
				world(() => new Promise(() => {})),
				WAIT_MS,
			),
		).rejects.toThrow('Holt');
	});
});

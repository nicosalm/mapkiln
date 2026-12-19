import { createWorldDoc, importWorldFile, readMeta, WORLD_FILE_EXTENSION } from '@map/doc';
import { strFromU8, unzipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SUBSCRIBED_HINT } from '../billing/supporter';
import type { CloudContext, CloudWorld } from '../worlds/cloud';
import { NEW_WORLD_INIT } from '../worlds/worlds';
import {
	accountArchive,
	archiveFileNames,
	deleteAccount,
	WorldNotArchivedError,
} from './export-account';
import type { Account } from './session.svelte';

const cloud = vi.hoisted(() => ({ worlds: [] as unknown[], refused: new Set<string>() }));
const opened = vi.hoisted(() => ({
	ids: [] as string[],
	closed: [] as string[],
	deleted: [] as string[],
}));

vi.mock('../worlds/cloud', async (actual) => ({
	...(await actual<typeof import('../worlds/cloud')>()),
	listCloudWorlds: async () => cloud.worlds,
}));
vi.mock('../worlds/worlds', async (actual) => ({
	...(await actual<typeof import('../worlds/worlds')>()),
	openWorld: async (id: string) => {
		opened.ids.push(id);
		const { createWorldDoc } = await import('@map/doc');
		const { NEW_WORLD_INIT } = await import('../worlds/worlds');
		const name = (cloud.worlds as { id: string; name: string }[]).find(
			(world) => world.id === id,
		)?.name;
		return {
			summary: { id, name },
			doc: createWorldDoc({ ...NEW_WORLD_INIT, seed: opened.ids.length }),
			room: {
				whenSynced: async () => ({ connection: cloud.refused.has(id) ? 'refused' : 'online' }),
			},
			close: async () => void opened.closed.push(id),
		};
	},
	deleteWorld: async (id: string) => void opened.deleted.push(id),
}));

const NOW = Date.UTC(2026, 11, 2);
const ACCOUNT: Account = {
	id: 'ada',
	email: 'ada@example.com',
	name: 'Ada',
	username: 'ada',
	bio: 'Maps of cold seas.',
};

function world(
	id: string,
	name: string,
	role: CloudWorld['role'],
	extra: Partial<CloudWorld> = {},
): CloudWorld {
	return {
		id,
		name,
		role,
		ownerId: role === 'owner' ? ACCOUNT.id : 'bo',
		createdAt: NOW,
		updatedAt: NOW,
		visibility: 'private',
		memberCount: 1,
		...extra,
	};
}

function context(
	rpc = vi.fn(async (): Promise<{ error: { message: string } | null }> => ({ error: null })),
): CloudContext {
	const client = { rpc, auth: { signOut: vi.fn(async () => ({ error: null })) } };
	return { client, realtimeUrl: '', accounts: {} } as unknown as CloudContext;
}

beforeEach(() => {
	cloud.worlds = [];
	cloud.refused.clear();
	opened.ids = [];
	opened.closed = [];
	opened.deleted = [];
});

describe('archiveFileNames', () => {
	it('keeps letters and digits of any script, numbers a repeated name and names an empty one', () => {
		expect(archiveFileNames(['Ærøy', 'Holt/Wick?', 'Ærøy', '***'])).toEqual([
			`Ærøy${WORLD_FILE_EXTENSION}`,
			`HoltWick${WORLD_FILE_EXTENSION}`,
			`Ærøy 2${WORLD_FILE_EXTENSION}`,
			`World${WORLD_FILE_EXTENSION}`,
		]);
	});
});

describe('accountArchive', () => {
	it('holds each owned world as a world file, trash included, and records of every world', async () => {
		cloud.worlds = [
			world('w1', 'Holt', 'owner'),
			world('w2', 'Wick', 'owner', { deletedAt: NOW }),
			world('w3', 'Shared', 'editor', { ownerName: 'Bo' }),
		];
		const files = unzipSync(await accountArchive(context(), ACCOUNT, NOW));
		expect(Object.keys(files).sort()).toEqual(['Holt.world', 'Wick.world', 'account.json'].sort());
		const holt = importWorldFile(files['Holt.world'] as Uint8Array);
		expect(holt.header.name).toBe('Holt');
		expect(readMeta(holt.doc).seed).toBe(
			readMeta(createWorldDoc({ ...NEW_WORLD_INIT, seed: 1 })).seed,
		);
		const records = JSON.parse(strFromU8(files['account.json'] as Uint8Array));
		expect(records.account).toEqual({
			id: 'ada',
			email: 'ada@example.com',
			displayName: null,
			username: 'ada',
			bio: 'Maps of cold seas.',
			website: null,
		});
		expect(records.worlds).toEqual([
			{ id: 'w1', name: 'Holt', role: 'owner', owner: 'you', inTrash: false },
			{ id: 'w2', name: 'Wick', role: 'owner', owner: 'you', inTrash: true },
			{ id: 'w3', name: 'Shared', role: 'editor', owner: 'Bo', inTrash: false },
		]);
		expect(opened.ids).toEqual(['w1', 'w2']);
		expect(opened.closed).toEqual(['w1', 'w2']);
	});

	it('fails rather than leave out a world its room would not give, and closes what it opened', async () => {
		cloud.worlds = [world('w1', 'Holt', 'owner'), world('w2', 'Wick', 'owner')];
		cloud.refused.add('w2');
		const failed = accountArchive(context(), ACCOUNT, NOW);
		await expect(failed).rejects.toThrow(WorldNotArchivedError);
		await expect(failed).rejects.toMatchObject({ worldName: 'Wick' });
		expect(opened.closed).toEqual(['w1', 'w2']);
	});
});

describe('deleteAccount', () => {
	it('deletes the account, then this browser’s copies of every world it had, then its session', async () => {
		cloud.worlds = [world('w1', 'Holt', 'owner'), world('w3', 'Shared', 'viewer')];
		const cloudContext = context();
		await deleteAccount(cloudContext);
		expect(cloudContext.client.rpc).toHaveBeenCalledWith('delete_my_account');
		expect(opened.deleted.sort()).toEqual(['w1', 'w3']);
		expect(cloudContext.client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
	});

	it('keeps everything in this browser when the account was not deleted', async () => {
		cloud.worlds = [world('w1', 'Holt', 'owner')];
		const cloudContext = context(
			vi.fn(async () => ({ error: { message: 'sign in to delete your account' } })),
		);
		await expect(deleteAccount(cloudContext)).rejects.toThrow('sign in');
		expect(opened.deleted).toEqual([]);
		expect(cloudContext.client.auth.signOut).not.toHaveBeenCalled();
	});

	it('says when a subscription that still renews kept the account', async () => {
		cloud.worlds = [world('w1', 'Holt', 'owner')];
		const cloudContext = context(
			vi.fn(async () => ({
				error: { message: 'cancel the subscription', code: '23514', hint: 'subscribed' },
			})),
		);
		await expect(deleteAccount(cloudContext)).rejects.toMatchObject({ hint: SUBSCRIBED_HINT });
		expect(opened.deleted).toEqual([]);
	});
});

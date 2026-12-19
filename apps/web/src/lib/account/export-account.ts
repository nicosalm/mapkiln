// Everything an account has, to keep (PLAN D38, DATA_MODEL §8): a `.world` file for each world it
// owns, and its records as JSON, in one zip. Offered before an account is deleted, and any time.
import { exportWorldFile, WORLD_FILE_EXTENSION } from '@map/doc';
import { SITE } from '@map/shared';
import { strToU8, zipSync } from 'fflate';
import { downloadBlob } from '../download';
import { type CloudContext, CloudError, listCloudWorlds } from '../worlds/cloud';
import { caughtUp, deleteWorld, openWorld } from '../worlds/worlds';
import type { Account } from './session.svelte';

const RECORDS_FILE = 'account.json';
const ARCHIVE_NAME = `${SITE.name.toLowerCase()}-account.zip`;
const JSON_INDENT = 2;

/** A world the archive could not take as its room holds it: no archive is made without it. */
export class WorldNotArchivedError extends Error {
	constructor(
		readonly worldName: string,
		options?: ErrorOptions,
	) {
		super(`${worldName} could not be archived`, options);
	}
}

/** A file name a world's name can be saved under, numbered where two worlds share one. */
export function archiveFileNames(names: readonly string[]): string[] {
	const used = new Map<string, number>();
	return names.map((name) => {
		const safe = name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'World';
		const count = (used.get(safe) ?? 0) + 1;
		used.set(safe, count);
		return `${count === 1 ? safe : `${safe} ${count}`}${WORLD_FILE_EXTENSION}`;
	});
}

/** Builds the archive: each owned world as it stands in its room, and the account's records. */
export async function accountArchive(
	cloud: CloudContext,
	account: Account,
	now = Date.now(),
): Promise<Uint8Array> {
	const worlds = await listCloudWorlds(cloud.client);
	const owned = worlds.filter((world) => world.role === 'owner');
	const files: Record<string, Uint8Array> = {};
	const names = archiveFileNames(owned.map((world) => world.name));
	for (const [index, world] of owned.entries()) {
		const open = await openWorld(world.id);
		try {
			await caughtUp(open).catch((error: unknown) => {
				throw new WorldNotArchivedError(world.name, { cause: error });
			});
			files[names[index] as string] = exportWorldFile(open.doc, world.name, now);
		} finally {
			await open.close();
		}
	}
	const records = {
		exportedAt: new Date(now).toISOString(),
		account: {
			id: account.id,
			email: account.email,
			displayName: account.displayName ?? null,
			username: account.username ?? null,
			bio: account.bio ?? null,
			website: account.website ?? null,
		},
		worlds: worlds.map((world) => ({
			id: world.id,
			name: world.name,
			role: world.role,
			owner: world.role === 'owner' ? 'you' : (world.ownerName ?? null),
			inTrash: world.deletedAt !== undefined,
		})),
	};
	files[RECORDS_FILE] = strToU8(JSON.stringify(records, null, JSON_INDENT));
	return zipSync(files);
}

export async function downloadAccountArchive(cloud: CloudContext, account: Account): Promise<void> {
	const bytes = await accountArchive(cloud, account);
	downloadBlob(new Blob([bytes as BlobPart], { type: 'application/zip' }), ARCHIVE_NAME);
}

/**
 * Deletes the account for good (PLAN D38): its worlds, its place in others', and the account,
 * then this browser's copies of every world it had and its session.
 */
export async function deleteAccount(cloud: CloudContext): Promise<void> {
	const worlds = await listCloudWorlds(cloud.client);
	const { error } = await cloud.client.rpc('delete_my_account');
	if (error) throw new CloudError(error.message, error.code, error.hint);
	await Promise.all(worlds.map((world) => deleteWorld(world.id)));
	// The user is gone, so there is no session on the server to end.
	await cloud.client.auth.signOut({ scope: 'local' });
}

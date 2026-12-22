// A world's versions (DATA_MODEL §8): listed by Postgres for those who may edit it; kept by the
// room before each member's first edit of a day and before a migration, and by a person, by name or as the
// world stood before they restore another. Restoring writes a version over the world as one
// change its author can undo, once the world as it stood is kept.

import { migrate, restoreVersion, SCHEMA_VERSION, schemaVersionOf } from '@map/doc';
import * as Y from 'yjs';
import { photoUrl } from '../account/photo';
import type { Supabase } from '../supabase/types';
import type { OpenWorld } from './worlds';

export const VERSION_KINDS = ['daily', 'named', 'restore', 'migration'] as const;
export type VersionKind = (typeof VERSION_KINDS)[number];
/** The versions a person keeps; the others are the room's. */
export type PersonVersionKind = Extract<VersionKind, 'named' | 'restore'>;

/** The fields of the form a version is sent to the server in. */
export const VERSION_FORM = {
	kind: 'kind',
	name: 'name',
	schema: 'schema',
	state: 'state',
} as const;

/** What the server answers where a world has had its day's versions. */
export const TOO_MANY_VERSIONS = 429;

export interface WorldVersion {
	id: string;
	kind: VersionKind;
	/** A version kept by name has one. */
	name?: string;
	createdAtMs: number;
	/**
	 * Who kept it, or for one of the room's daily versions the member whose first edit of the day
	 * it was kept before (PLAN D151); none for the room's others, or once their account is gone.
	 */
	by?: { id: string; name?: string; photo?: string };
}

interface HistoryRow {
	id: string;
	kind: VersionKind;
	name: string | null;
	created_at: string;
	created_by: string | null;
	creator_name: string | null;
	creator_photo: string | null;
}

/** Why a version could not be kept or read. */
export class VersionError extends Error {
	constructor(readonly reason: 'limit' | 'refused' | 'missing') {
		super(`Version ${reason}`);
	}
}

/** Where a world's versions are sent, and where one is read back. */
export function versionsPath(worldId: string, versionId?: string): string {
	return `/api/worlds/${worldId}/versions${versionId ? `/${versionId}` : ''}`;
}

/** A world's versions, newest first. */
export async function listVersions(client: Supabase, worldId: string): Promise<WorldVersion[]> {
	const { data, error } = await client.rpc('world_history', { p_world_id: worldId });
	if (error) throw new Error(error.message);
	return ((data as HistoryRow[] | null) ?? []).map((row) => ({
		id: row.id,
		kind: row.kind,
		...(row.name ? { name: row.name } : {}),
		createdAtMs: Date.parse(row.created_at),
		...(row.created_by
			? {
					by: {
						id: row.created_by,
						...(row.creator_name ? { name: row.creator_name } : {}),
						...(row.creator_photo ? { photo: photoUrl(row.creator_photo) } : {}),
					},
				}
			: {}),
	}));
}

/** Keeps a version of the world as `doc` holds it, by name or before a restore. */
export async function keepVersion(
	worldId: string,
	doc: Y.Doc,
	kind: PersonVersionKind,
	name?: string,
): Promise<string> {
	const form = new FormData();
	form.set(VERSION_FORM.kind, kind);
	if (name) form.set(VERSION_FORM.name, name);
	form.set(VERSION_FORM.schema, String(schemaVersionOf(doc) ?? SCHEMA_VERSION));
	form.set(VERSION_FORM.state, new Blob([Y.encodeStateAsUpdate(doc) as BlobPart]));
	const response = await fetch(versionsPath(worldId), { method: 'POST', body: form });
	if (response.status === TOO_MANY_VERSIONS) throw new VersionError('limit');
	if (!response.ok) throw new VersionError('refused');
	return ((await response.json()) as { id: string }).id;
}

/** A version as a document of its own, brought up to this app's schema. */
export async function versionDoc(worldId: string, versionId: string): Promise<Y.Doc> {
	const response = await fetch(versionsPath(worldId, versionId));
	if (!response.ok) throw new VersionError('missing');
	const doc = new Y.Doc();
	Y.applyUpdate(doc, new Uint8Array(await response.arrayBuffer()));
	migrate(doc);
	return doc;
}

/**
 * Writes a version over an open world, once the world as it stands is kept: nothing is
 * restored where that cannot be. Returns whether anything changed.
 */
export async function restoreWorldVersion(world: OpenWorld, versionId: string): Promise<boolean> {
	const version = await versionDoc(world.summary.id, versionId);
	try {
		await keepVersion(world.summary.id, world.doc, 'restore');
		return restoreVersion(world.session, version);
	} finally {
		version.destroy();
	}
}

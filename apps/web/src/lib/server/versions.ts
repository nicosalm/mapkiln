// Versions a person keeps of a world (DATA_MODEL §8): the state their browser holds, by name or
// as it stood before they restore another, written to R2 under their own session and listed by
// Postgres only where they may edit the world. Read back the same way, for restoring.

import { versionObject, WORLD_MAX_BYTES } from '@map/sync';
import type { SupabaseClient } from '@supabase/supabase-js';
import { WORLD_NAME_MAX_LENGTH } from '../account/limits';
import { type PersonVersionKind, VERSION_FORM } from '../worlds/versions';

/** What of R2 the versions use. */
export type VersionBlobs = Pick<R2Bucket, 'put' | 'get' | 'delete'>;

/** The largest state kept: the world size limit (PLAN D87), to which the room holds every world. */
export const VERSION_MAX_BYTES = WORLD_MAX_BYTES;
/** What Postgres answers where a world has had its day's versions (`private.versions_per_world_per_day()`). */
const LIMIT_REACHED = '54000';

export interface VersionUpload {
	kind: PersonVersionKind;
	name: string | undefined;
	schemaVersion: number;
	state: Uint8Array;
}

/** The version an upload carries, or none where its fields do not make one. */
export async function readVersionUpload(form: FormData): Promise<VersionUpload | undefined> {
	const kind = form.get(VERSION_FORM.kind);
	if (kind !== 'named' && kind !== 'restore') return undefined;
	const named = form.get(VERSION_FORM.name);
	const name = typeof named === 'string' ? named.trim() : '';
	if (kind === 'named' && (name.length === 0 || [...name].length > WORLD_NAME_MAX_LENGTH)) {
		return undefined;
	}
	const schemaVersion = Number(form.get(VERSION_FORM.schema));
	if (!Number.isSafeInteger(schemaVersion) || schemaVersion <= 0) return undefined;
	const state = form.get(VERSION_FORM.state);
	if (!(state instanceof Blob) || state.size === 0 || state.size > VERSION_MAX_BYTES)
		return undefined;
	return {
		kind,
		name: kind === 'named' ? name : undefined,
		schemaVersion,
		state: new Uint8Array(await state.arrayBuffer()),
	};
}

export type StoredVersion = { id: string } | 'forbidden' | 'limit';

/** A world's versions as Postgres lists them, to those who may edit it alone: none for anyone else. */
async function listed(supabase: SupabaseClient, worldId: string): Promise<string[] | undefined> {
	const { data, error } = await supabase.rpc('world_history', { p_world_id: worldId });
	return error ? undefined : ((data as { id: string }[] | null) ?? []).map(({ id }) => id);
}

/**
 * Keeps a version, for someone who may edit its world, asked before anything is written: its
 * state in R2 before Postgres lists it, so a listed version is never missing, and gone again
 * where Postgres refuses it.
 */
export async function storeVersion(
	blobs: VersionBlobs,
	supabase: SupabaseClient,
	worldId: string,
	upload: VersionUpload,
): Promise<StoredVersion> {
	if (!(await listed(supabase, worldId))) return 'forbidden';
	const id = crypto.randomUUID();
	const object = versionObject(worldId, id);
	await blobs.put(object, upload.state);
	const { error } = await supabase.rpc('add_world_version', {
		p_world_id: worldId,
		p_id: id,
		p_kind: upload.kind,
		p_name: upload.name ?? null,
		p_doc_bytes: upload.state.byteLength,
		p_schema_version: upload.schemaVersion,
	});
	if (!error) return { id };
	await blobs.delete(object);
	return error.code === LIMIT_REACHED ? 'limit' : 'forbidden';
}

/** A version's state, for someone who may edit its world; none for anyone else, or another world's. */
export async function readVersion(
	blobs: VersionBlobs,
	supabase: SupabaseClient,
	worldId: string,
	versionId: string,
): Promise<R2ObjectBody | undefined> {
	if (!(await listed(supabase, worldId))?.includes(versionId)) return undefined;
	return (await blobs.get(versionObject(worldId, versionId))) ?? undefined;
}

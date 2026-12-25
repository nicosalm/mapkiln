// What the room writes to Postgres with the secret key, one of the three places it is used
// (CLAUDE.md, Admin & entitlements): a world's size and last change (DATA_MODEL §8), and the
// versions the room keeps of it.
import { versionObject } from '@map/sync';
import { reportFailure } from './error-reports';
import { HttpStatus } from './http';

/** Whether Postgres could not answer now, and may answer the same request later. */
const mayAnswerLater = (status: number) =>
	status === HttpStatus.tooManyRequests || status >= HttpStatus.serverError;

/**
 * Writes a world's size and last change. Throws where Postgres could not answer now, so that the
 * room tries again: dropped, they would stay wrong until the world's next edit.
 */
export async function mirrorWorld(env: Env, worldId: string, docBytes: number): Promise<void> {
	const secret = env.SUPABASE_SECRET_KEY;
	if (!secret) return;
	const response = await fetch(
		`${env.SUPABASE_URL}/rest/v1/worlds?id=eq.${encodeURIComponent(worldId)}`,
		{
			method: 'PATCH',
			headers: {
				apikey: secret,
				'content-type': 'application/json',
				prefer: 'return=minimal',
			},
			body: JSON.stringify({ doc_bytes: docBytes, updated_at: new Date().toISOString() }),
		},
	);
	if (!response.ok) {
		console.error('mirror failed', worldId, response.status, await response.text());
		const refused = new Error(`Postgres answered ${response.status}`);
		if (mayAnswerLater(response.status)) throw refused;
		await reportFailure(env, refused, 'mirroring a world');
	}
}

/** The versions the room keeps: one a day while a world is edited, and one before a migration. */
export type RoomVersionKind = 'daily' | 'migration';

/**
 * Keeps a version of a world: its state in R2, then its row, which lists it. Where the row
 * cannot be written the state goes too, so nothing in R2 is left that no row names. `before`
 * is the member whose first edit of the day the version was kept ahead of: the row names them
 * where a person's own version names who kept it.
 */
export async function keepVersion(
	env: Env,
	worldId: string,
	kind: RoomVersionKind,
	state: Uint8Array,
	schemaVersion: number,
	before?: string,
): Promise<void> {
	const secret = env.SUPABASE_SECRET_KEY;
	if (!secret) return;
	const id = crypto.randomUUID();
	const object = versionObject(worldId, id);
	await env.BLOBS.put(object, state);
	const response = await fetch(`${env.SUPABASE_URL}/rest/v1/world_versions`, {
		method: 'POST',
		headers: { apikey: secret, 'content-type': 'application/json', prefer: 'return=minimal' },
		body: JSON.stringify({
			id,
			world_id: worldId,
			kind,
			doc_bytes: state.byteLength,
			schema_version: schemaVersion,
			...(before ? { created_by: before } : {}),
		}),
	}).catch(() => undefined);
	if (!response?.ok) {
		console.error('keeping a version failed', worldId, kind, response?.status);
		const refused = new Error(`Postgres answered ${response?.status ?? 'nothing'}`);
		await reportFailure(env, refused, 'keeping a version');
		await env.BLOBS.delete(object);
	}
}

/**
 * The newest version kept of a world, as its state: what a room that has lost what it stored
 * brings its world back from. None where none is kept, or where it cannot be read now.
 */
export async function newestVersion(env: Env, worldId: string): Promise<Uint8Array | undefined> {
	const secret = env.SUPABASE_SECRET_KEY;
	if (!secret) return undefined;
	const query = `world_id=eq.${encodeURIComponent(worldId)}&select=id&order=created_at.desc&limit=1`;
	const response = await fetch(`${env.SUPABASE_URL}/rest/v1/world_versions?${query}`, {
		headers: { apikey: secret },
	}).catch(() => undefined);
	if (!response?.ok) return undefined;
	const [newest] = (await response.json()) as { id: string }[];
	if (!newest) return undefined;
	const object = await env.BLOBS.get(versionObject(worldId, newest.id));
	return object ? new Uint8Array(await object.arrayBuffer()) : undefined;
}

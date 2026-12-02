// Worlds in the cloud (PLAN M5): their names and who may do what live in Postgres, read and
// changed here through the access rules; their content lives in each world's room. The app sets
// the context once it knows its Supabase project, so this module reads no configuration itself.
import type { Role } from '@map/sync';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Account, AccountSession } from '../account/session.svelte';

export interface CloudContext {
	client: SupabaseClient;
	realtimeUrl: string;
	accounts: AccountSession;
}

let context: CloudContext | undefined;

export function setCloudContext(next: CloudContext | undefined): void {
	context = next;
}

/** The cloud and the person signed in to it, once the session is known; none for a guest. */
export async function signedIn(): Promise<{ cloud: CloudContext; account: Account } | undefined> {
	if (!context) return undefined;
	await context.accounts.settled();
	const account = context.accounts.account;
	return account ? { cloud: context, account } : undefined;
}

export interface CloudWorld {
	id: string;
	name: string;
	role: Role;
	ownerId: string;
	ownerName?: string;
	createdAt: number;
	updatedAt: number;
	/** When it went to the trash, for its owner. */
	deletedAt?: number;
}

interface CloudWorldRow {
	id: string;
	name: string;
	role: Role;
	owner_id: string;
	owner_name: string | null;
	created_at: string;
	updated_at: string;
	deleted_at: string | null;
}

function toWorld(row: CloudWorldRow): CloudWorld {
	return {
		id: row.id,
		name: row.name,
		role: row.role,
		ownerId: row.owner_id,
		ownerName: row.owner_name ?? undefined,
		createdAt: Date.parse(row.created_at),
		updatedAt: Date.parse(row.updated_at),
		deletedAt: row.deleted_at ? Date.parse(row.deleted_at) : undefined,
	};
}

export class CloudError extends Error {}

function check<T>({ data, error }: { data: unknown; error: { message: string } | null }): T {
	if (error) throw new CloudError(error.message);
	return data as T;
}

/** Every world the person has a role in, the trash included for its owner, newest first. */
export async function listCloudWorlds(client: SupabaseClient): Promise<CloudWorld[]> {
	const rows = check<CloudWorldRow[] | null>(await client.rpc('my_worlds'));
	return (rows ?? []).map(toWorld);
}

export async function findCloudWorld(
	client: SupabaseClient,
	id: string,
): Promise<CloudWorld | undefined> {
	const rows = check<CloudWorldRow[] | null>(await client.rpc('my_worlds').eq('id', id));
	const row = rows?.[0];
	return row ? toWorld(row) : undefined;
}

/** Makes a cloud world, or claims a guest world, under the id the browser gave it. */
export async function createCloudWorld(
	client: SupabaseClient,
	id: string,
	name: string,
): Promise<void> {
	check(await client.rpc('create_world', { p_id: id, p_name: name }));
}

export async function renameCloudWorld(
	client: SupabaseClient,
	id: string,
	name: string,
): Promise<void> {
	check(await client.from('worlds').update({ name }).eq('id', id));
}

export async function trashCloudWorld(client: SupabaseClient, id: string): Promise<void> {
	check(await client.rpc('trash_world', { p_id: id }));
}

export async function restoreCloudWorld(client: SupabaseClient, id: string): Promise<void> {
	check(await client.rpc('restore_world', { p_id: id }));
}

/** The access token the room's hello carries, refreshed by Supabase when it is near its end. */
export async function accessToken(client: SupabaseClient): Promise<string | undefined> {
	const { data } = await client.auth.getSession();
	return data.session?.access_token;
}

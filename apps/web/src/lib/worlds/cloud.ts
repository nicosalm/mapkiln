// Worlds in the cloud (PLAN M5): their names and who may do what live in Postgres, read and
// changed here through the access rules; their content lives in each world's room. The app sets
// the context once it knows its Supabase project, so this module reads no configuration itself.

import type { Role } from '@map/sync';
import { z } from 'zod';
import type { Entitlements, Quota } from '../account/entitlements';
import { NEW_WORLDS_PER_HOUR, TIER_ENTITLEMENTS } from '../account/limits';
import { photoUrl } from '../account/photo';
import type { Account, AccountSession } from '../account/session.svelte';
import { couldNot } from '../failures';
import type { Supabase } from '../supabase/types';

export interface CloudContext {
	client: Supabase;
	realtimeUrl: string;
	accounts: AccountSession;
}

let context: CloudContext | undefined;

export function setCloudContext(next: CloudContext | undefined): void {
	context = next;
}

/** The cloud, signed in or not, where the deployment has one. */
export function cloudContext(): CloudContext | undefined {
	return context;
}

/** The cloud and the person signed in to it, once the session is known; none for a guest. */
export async function signedIn(): Promise<{ cloud: CloudContext; account: Account } | undefined> {
	if (!context) return undefined;
	await context.accounts.settled();
	const account = context.accounts.account;
	return account ? { cloud: context, account } : undefined;
}

const VISIBILITY_VALUES = ['private', 'link', 'listed'] as const;
/**
 * A visibility as Postgres holds it, as text its check allows only these in: read as private
 * where it is none of them, so a world is never shown as more open than it is.
 */
const VisibilityRead = z.enum(VISIBILITY_VALUES).catch('private');

/** A world as Postgres lists it for the person signed in: their own, shared with them, or in their trash. */
export const CloudWorldSchema = z.object({
	id: z.string(),
	name: z.string(),
	role: z.enum(['owner', 'editor', 'viewer'] satisfies Role[]),
	ownerId: z.string(),
	ownerName: z.string().optional(),
	createdAt: z.number(),
	updatedAt: z.number(),
	/** When it went to the trash, for its owner. */
	deletedAt: z.number().optional(),
	visibility: z.enum(VISIBILITY_VALUES),
	/** Everyone in it, its owner included. */
	memberCount: z.number(),
	/** Its thumbnail's key in R2, for its owner (PLAN D101). */
	thumbnailKey: z.string().optional(),
});
export type CloudWorld = z.infer<typeof CloudWorldSchema>;

interface CloudWorldRow {
	id: string;
	name: string;
	role: Role;
	owner_id: string;
	owner_name: string | null;
	created_at: string;
	updated_at: string;
	deleted_at: string | null;
	visibility: string;
	member_count: number;
	thumbnail_key: string | null;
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
		visibility: VisibilityRead.parse(row.visibility),
		memberCount: row.member_count,
		thumbnailKey: row.thumbnail_key ?? undefined,
	};
}

export class CloudError extends Error {
	constructor(
		message: string,
		/** Postgres's SQLSTATE, where the error came from it. */
		readonly code?: string,
		/** Postgres's hint: a refusal at a plan's limit names the limit there. */
		readonly hint?: string,
	) {
		super(message);
	}
}
/** An error whose message is written for the person, to show as it is. */
export class ShownError extends Error {}

/** Postgres's SQLSTATE for a refusal at a limit (`program_limit_exceeded`). */
const AT_LIMIT = '54000';
/** What a person is told of a refusal: its title, and how to go on. */
type Refusal = { title: string; description: string };

/** Whether Supporter would allow the account more worlds than it may have now. */
export function supporterHoldsMore(held?: Entitlements): boolean {
	const most = TIER_ENTITLEMENTS.supporter.maxWorlds;
	return held === undefined || most === null || (held.maxWorlds ?? most) < most;
}

/**
 * The message for an account that owns as many cloud worlds as its plan allows. It suggests
 * Supporter, unless the account can already have that many worlds.
 */
export function worldLimitNotice(held?: Entitlements): Refusal {
	return {
		title: 'Cloud world limit reached',
		description: supporterHoldsMore(held)
			? 'Upgrade to Supporter, or move a world to the trash.'
			: 'Move a world to the trash.',
	};
}

/** What is said when the account has made as many worlds as an hour allows (PLAN D125). */
export const AT_NEW_WORLD_RATE = {
	title: 'Too many new worlds',
	description: `An account can make ${NEW_WORLDS_PER_HOUR} worlds an hour. Try again later.`,
} as const;

/** The limit a refusal was at, by the hint Postgres names it with, if it was at one. */
export function limitHint(error: unknown): string | undefined {
	return error instanceof CloudError && error.code === AT_LIMIT ? error.hint : undefined;
}

/** The plan's limit a refusal was at, by its entitlement's key, if it was at one. */
export function limitReached(error: unknown): Quota | undefined {
	const hint = limitHint(error);
	return hint === 'maxWorlds' || hint === 'maxEditors' ? hint : undefined;
}

/**
 * What to tell the person when making a world was refused at a limit, if it was. `held` is what
 * their plan includes, if it is known.
 */
export function newWorldRefusal(error: unknown, held?: Entitlements): Refusal | undefined {
	const hint = limitHint(error);
	if (hint === 'maxWorlds') return worldLimitNotice(held);
	return hint === 'newWorlds' ? AT_NEW_WORLD_RATE : undefined;
}

/**
 * Postgres's answer, or its refusal as a `CloudError`. The answer is typed by the database
 * (`supabase/types.ts`): a row type given here must be one the answer fits.
 */
export function check<T>(
	answer:
		| { data: T; error: null }
		| { data: null; error: { message: string; code?: string; hint?: string } },
): T {
	if (answer.error) {
		const { message, code, hint } = answer.error;
		throw new CloudError(message, code, hint || undefined);
	}
	return answer.data;
}

/** Every world the person has a role in, the trash included for its owner, newest first. */
export async function listCloudWorlds(client: Supabase): Promise<CloudWorld[]> {
	const rows = check<CloudWorldRow[] | null>(await client.rpc('my_worlds'));
	return (rows ?? []).map(toWorld);
}

export async function findCloudWorld(
	client: Supabase,
	id: string,
): Promise<CloudWorld | undefined> {
	const rows = check<CloudWorldRow[] | null>(await client.rpc('my_worlds').eq('id', id));
	const row = rows?.[0];
	return row ? toWorld(row) : undefined;
}

/** Makes a cloud world under the id the browser gave it, refused past the account's limit. */
export async function createCloudWorld(client: Supabase, id: string, name: string): Promise<void> {
	check(await client.rpc('create_world', { p_id: id, p_name: name }));
}

/** Takes a guest's world into the account, past its limit up to the fair-use number (PLAN D100). */
export async function claimCloudWorld(client: Supabase, id: string, name: string): Promise<void> {
	check(await client.rpc('claim_world', { p_id: id, p_name: name }));
}

export async function renameCloudWorld(client: Supabase, id: string, name: string): Promise<void> {
	check(await client.from('worlds').update({ name }).eq('id', id));
}

/** The world's description, which its card in the gallery shows (PLAN D86). */
export async function cloudWorldDescription(client: Supabase, id: string): Promise<string> {
	const row = check<{ description: string | null } | null>(
		await client.from('worlds').select('description').eq('id', id).maybeSingle(),
	);
	return row?.description ?? '';
}

export async function describeCloudWorld(
	client: Supabase,
	id: string,
	description: string,
): Promise<void> {
	check(
		await client
			.from('worlds')
			.update({ description: description.trim() || null })
			.eq('id', id),
	);
}

export async function trashCloudWorld(client: Supabase, id: string): Promise<void> {
	check(await client.rpc('trash_world', { p_id: id }));
}

export async function restoreCloudWorld(client: Supabase, id: string): Promise<void> {
	check(await client.rpc('restore_world', { p_id: id }));
}

/** Deletes a world in the trash permanently, its room and what is stored of it with it. */
export async function deleteCloudWorld(client: Supabase, id: string): Promise<void> {
	check(await client.rpc('delete_world', { p_id: id }));
}

/** The access token the room's hello carries, refreshed by Supabase when it is near its end. */
export async function accessToken(client: Supabase): Promise<string | undefined> {
	const { data } = await client.auth.getSession();
	return data.session?.access_token;
}

/** Someone in a world, as its members see them (PLAN D15). */
export interface WorldPerson {
	userId: string;
	role: Role;
	name?: string;
	username: string;
	photo?: string;
}

interface PersonRow {
	user_id: string;
	role: Role;
	display_name: string | null;
	username: string;
	photo: string | null;
}

export async function worldPeople(client: Supabase, worldId: string): Promise<WorldPerson[]> {
	const rows = check<PersonRow[] | null>(await client.rpc('world_people', { p_world_id: worldId }));
	return (rows ?? []).map((row) => ({
		userId: row.user_id,
		role: row.role,
		name: row.display_name ?? undefined,
		username: row.username,
		photo: row.photo ? photoUrl(row.photo) : undefined,
	}));
}

export async function setMemberRole(
	client: Supabase,
	worldId: string,
	userId: string,
	role: Role,
): Promise<void> {
	check(
		await client.rpc('set_member_role', { p_world_id: worldId, p_user_id: userId, p_role: role }),
	);
}

/** Removes someone, or, for oneself, leaves the world. */
export async function removeMember(
	client: Supabase,
	worldId: string,
	userId: string,
): Promise<void> {
	check(await client.rpc('remove_member', { p_world_id: worldId, p_user_id: userId }));
}

export type InviteRole = Exclude<Role, 'owner'>;

/** The role an invite link gives. The public link is for viewing (PLAN D41). */
const LINK_ROLE: InviteRole = 'editor';

/** The token of the world's invite link, for its owner. It is made when first asked for. */
export async function inviteLinkToken(client: Supabase, worldId: string): Promise<string> {
	const rows = check<{ role: Role; token: string }[] | null>(
		await client.rpc('invite_links', { p_world_id: worldId }),
	);
	return rows?.find((row) => row.role === LINK_ROLE)?.token ?? '';
}

/** What the invite page shows before anyone joins. */
export interface InvitePreview {
	worldName: string;
	/** Undefined if the person who sent it has no display name. */
	inviterName?: string;
	role: InviteRole;
}

/** Reads the invite with this token. It needs no account. Undefined if the invite has expired. */
export async function invitePreview(
	client: Supabase,
	token: string,
): Promise<InvitePreview | undefined> {
	const rows = check<{ world_name: string; inviter_name: string | null; role: Role }[] | null>(
		await client.rpc('invite_preview', { p_token: token }),
	);
	const [row] = rows ?? [];
	if (!row || row.role === 'owner') return undefined;
	return {
		worldName: row.world_name,
		inviterName: row.inviter_name ?? undefined,
		role: row.role,
	};
}

export async function renewInviteLink(client: Supabase, worldId: string): Promise<string> {
	return check<string>(
		await client.rpc('renew_invite_link', { p_world_id: worldId, p_role: LINK_ROLE }),
	);
}

/** The invite was sent by email to another address than the one signed in (`accept_invite`). */
export const INVITE_FOR_ANOTHER_EMAIL = '28000';

/** Joins the world an invite link names; returns its id. */
export async function acceptInvite(client: Supabase, token: string): Promise<string> {
	return check<string>(await client.rpc('accept_invite', { p_token: token }));
}

export type Visibility = CloudWorld['visibility'];

export interface Sharing {
	visibility: Visibility;
	publicToken?: string;
	/** Why staff took the world down, while it is: it stays private until then (PLAN D92). */
	takedownReason?: string;
	/** Taken down for copyright, which its owner may answer with a counter-notice. */
	takedownForCopyright?: true;
}

export async function worldSharing(client: Supabase, worldId: string): Promise<Sharing> {
	const rows = check<
		| {
				visibility: string;
				public_token: string | null;
				takedown_reason: string | null;
				takedown_kind?: string | null;
		  }[]
		| null
	>(await client.rpc('world_sharing', { p_world_id: worldId }));
	const row = rows?.[0];
	return {
		visibility: VisibilityRead.parse(row?.visibility),
		publicToken: row?.public_token ?? undefined,
		takedownReason: row?.takedown_reason ?? undefined,
		takedownForCopyright: row?.takedown_kind === 'copyright' || undefined,
	};
}

/** Opens the world to its public link or closes it; returns the link's token while open. */
export async function setVisibility(
	client: Supabase,
	worldId: string,
	visibility: Visibility,
): Promise<string | undefined> {
	return (
		check<string | null>(
			await client.rpc('set_visibility', { p_world_id: worldId, p_visibility: visibility }),
		) ?? undefined
	);
}

export async function renewPublicLink(client: Supabase, worldId: string): Promise<string> {
	return check<string>(await client.rpc('renew_public_link', { p_world_id: worldId }));
}

/** The world a public link opens, asked as anyone; none once the link no longer works. */
export async function publicWorld(
	client: Supabase,
	token: string,
): Promise<{ id: string; name: string } | undefined> {
	const rows = check<{ id: string; name: string }[] | null>(
		await client.rpc('public_world', { p_token: token }),
	);
	return rows?.[0];
}

/** An invite sent to an address and not yet taken. */
export interface EmailInvite {
	email: string;
	role: InviteRole;
}

export async function emailInvites(client: Supabase, worldId: string): Promise<EmailInvite[]> {
	const rows = check<{ email: string; role: Role }[] | null>(
		await client.rpc('email_invites', { p_world_id: worldId }),
	);
	// No one is invited to own a world: an owner's row would be none of these.
	return (rows ?? []).flatMap(({ email, role }) => (role === 'owner' ? [] : [{ email, role }]));
}

export async function cancelEmailInvite(
	client: Supabase,
	worldId: string,
	email: string,
): Promise<void> {
	check(await client.rpc('cancel_email_invite', { p_world_id: worldId, p_email: email }));
}

/**
 * Invites someone by email: the app's server makes the invite under this session and sends it.
 * Throws with what to tell the person when it could not.
 */
export async function sendEmailInvite(
	worldId: string,
	email: string,
	role: InviteRole,
): Promise<void> {
	const response = await fetch(`/api/worlds/${worldId}/invites`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email, role }),
	});
	if (response.ok) return;
	const body = (await response.json().catch(() => undefined)) as { message?: string } | undefined;
	throw new ShownError(body?.message ?? couldNot('send the invite'));
}

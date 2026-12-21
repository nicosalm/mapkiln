// Accounts as the admin area finds, shows and changes them (PLAN D46, D48, D88), through the
// service role. What Postgres gives is read through a schema, so a change there fails here loudly.

import { z } from 'zod';
import { EntitlementsSchema } from '../../account/entitlements';
import { PAID_TIERS } from '../../account/plan';
import {
	END_FORM,
	GRANT_FORM,
	GRANT_MAX_DAYS,
	GRANTED_TIER,
	REASON_MAX_LENGTH,
	STANDING_FORM,
	WORLD_FORM,
} from '../../admin/forms';
import { ADMIN_PAGE_MAX, ADMIN_PAGE_ROWS } from '../../admin/paging';
import type { Page } from '../../paging';
import type { Supabase } from '../../supabase/types';

const DAY_MS = 86_400_000;

/** A page of a list as Postgres gives it, its items read through `item`. */
export function pageSchema<T extends z.ZodType>(item: T) {
	return z.object({ total: z.number(), items: z.array(item) });
}

const FoundSchema = z.object({
	id: z.uuid(),
	email: z.string().nullable(),
	displayName: z.string().nullable(),
	username: z.string(),
	/** The key of the photo the account uploaded, shown or not (PLAN D54). */
	photo: z.string().nullable(),
	createdAt: z.string(),
	lastSeenAt: z.string().nullable(),
	suspendedAt: z.string().nullable(),
});

export type FoundAccount = z.infer<typeof FoundSchema>;

/** Accounts whose email or name holds the query, or whose id is it, the newest first, a page at a time. */
export async function listAccounts(
	service: Supabase,
	query: string,
	pageIndex: number,
	rows = ADMIN_PAGE_ROWS,
): Promise<Page<FoundAccount>> {
	const { data, error } = await service.rpc('admin_accounts', {
		p_query: query,
		p_limit: rows,
		p_offset: pageIndex * rows,
	});
	if (error) throw new Error(error.message);
	return pageSchema(FoundSchema).parse(data);
}

const OwnedWorldSchema = z.object({
	id: z.uuid(),
	name: z.string(),
	docBytes: z.number().nullable(),
	visibility: z.enum(['private', 'link', 'listed']),
	updatedAt: z.string(),
	deletedAt: z.string().nullable(),
	/** Why staff took it down, while it is (PLAN D92). */
	takedownReason: z.string().nullable(),
	members: z.number(),
});

export type OwnedWorld = z.infer<typeof OwnedWorldSchema>;

/** The worlds an account owns, the last edited first, a page at a time. */
export async function accountWorlds(
	service: Supabase,
	accountId: string,
	pageIndex: number,
): Promise<Page<OwnedWorld>> {
	const { data, error } = await service.rpc('admin_account_worlds', {
		p_user: accountId,
		p_limit: ADMIN_PAGE_ROWS,
		p_offset: pageIndex * ADMIN_PAGE_ROWS,
	});
	if (error) throw new Error(error.message);
	return pageSchema(OwnedWorldSchema).parse(data);
}

/** One of an account's worlds, and whether it is in the trash; undefined where it owns no such world. */
export async function ownedWorld(
	service: Supabase,
	accountId: string,
	worldId: string,
): Promise<{ inTrash: boolean } | undefined> {
	const { data, error } = await service
		.from('worlds')
		.select('deleted_at')
		.eq('id', worldId)
		.eq('owner_id', accountId)
		.maybeSingle<{ deleted_at: string | null }>();
	if (error) throw new Error(error.message);
	return data ? { inTrash: data.deleted_at !== null } : undefined;
}

const AccountSchema = z.object({
	id: z.uuid(),
	email: z.string().nullable(),
	displayName: z.string().nullable(),
	username: z.string(),
	photo: z.string().nullable(),
	bio: z.string().nullable(),
	website: z.string().nullable(),
	createdAt: z.string(),
	lastSignInAt: z.string().nullable(),
	lastSeenAt: z.string().nullable(),
	secondFactor: z.boolean(),
	karma: z.number(),
	worldCount: z.number(),
	trashCount: z.number(),
	memberships: z.number(),
	entitlements: z.array(
		z.object({
			id: z.uuid(),
			source: z.enum(['grant', 'purchase', 'promo']),
			tier: z.enum(PAID_TIERS).nullable(),
			grants: z.record(z.string(), z.unknown()).nullable(),
			reason: z.string().nullable(),
			grantedBy: z.string().nullable(),
			startsAt: z.string(),
			endsAt: z.string().nullable(),
		}),
	),
	suspendedAt: z.string().nullable(),
	effective: EntitlementsSchema,
	/** Postgres's time as it read the account: rows run and end by its clock, not the server's. */
	now: z.string(),
});

export type AdminAccount = z.infer<typeof AccountSchema>;
export type HeldEntitlement = AdminAccount['entitlements'][number];

export async function loadAccount(
	service: Supabase,
	id: string,
): Promise<AdminAccount | undefined> {
	const { data, error } = await service.rpc('admin_account', { p_user: id });
	if (error) throw new Error(error.message);
	return data === null ? undefined : AccountSchema.parse(data);
}

const GrantSchema = z.object({
	days: z.union([z.literal(''), z.coerce.number().int().min(1).max(GRANT_MAX_DAYS)]),
	reason: z.string().trim().min(1).max(REASON_MAX_LENGTH),
});

/** A grant asked for: undefined days is for good. */
export interface Grant {
	days: number | undefined;
	reason: string;
}

export function parseGrant(form: FormData): Grant | undefined {
	const parsed = GrantSchema.safeParse({
		days: form.get(GRANT_FORM.days) ?? '',
		reason: form.get(GRANT_FORM.reason),
	});
	if (!parsed.success) return undefined;
	const { days, reason } = parsed.data;
	return { days: days === '' ? undefined : days, reason };
}

/** The row a grant writes: the tier, through config. */
export function grantRow(adminId: string, accountId: string, grant: Grant, nowMs: number) {
	return {
		user_id: accountId,
		source: 'grant',
		tier: GRANTED_TIER,
		reason: grant.reason,
		granted_by: adminId,
		ends_at: grant.days === undefined ? null : new Date(nowMs + grant.days * DAY_MS).toISOString(),
	};
}

export async function grantTo(
	service: Supabase,
	adminId: string,
	accountId: string,
	grant: Grant,
): Promise<void> {
	const { error } = await service
		.from('entitlements')
		.insert(grantRow(adminId, accountId, grant, Date.now()));
	if (error) throw new Error(error.message);
}

const EndSchema = z.object({
	entitlement: z.uuid(),
	reason: z.string().trim().min(1).max(REASON_MAX_LENGTH),
});

export function parseEnd(form: FormData): { entitlement: string; reason: string } | undefined {
	const parsed = EndSchema.safeParse({
		entitlement: form.get(END_FORM.entitlement),
		reason: form.get(END_FORM.reason),
	});
	return parsed.success ? parsed.data : undefined;
}

/** Ends one of an account's grants still running, by Postgres's clock; false where none was. */
export async function endGrant(
	service: Supabase,
	accountId: string,
	entitlementId: string,
): Promise<boolean> {
	const { data, error } = await service.rpc('admin_end_grant', {
		p_user: accountId,
		p_entitlement: entitlementId,
	});
	if (error) throw new Error(error.message);
	return data === true;
}

const Reason = z.string().trim().min(1).max(REASON_MAX_LENGTH);
const WorldId = z.uuid();

/** The reason given for an action on an account. */
export function parseReason(form: FormData): string | undefined {
	const parsed = Reason.safeParse(form.get(STANDING_FORM.reason));
	return parsed.success ? parsed.data : undefined;
}

/** Whether the form types out the account's email, which a deletion asks for to confirm it. */
export function confirmsDeletion(form: FormData, email: string | null): boolean {
	const typed = String(form.get(STANDING_FORM.confirm) ?? '')
		.trim()
		.toLowerCase();
	return email !== null && typed === email.toLowerCase();
}

export function parseTransfer(
	form: FormData,
): { world: string; to: string; reason: string } | undefined {
	const world = WorldId.safeParse(form.get(WORLD_FORM.world));
	const to = z.string().trim().min(1).safeParse(form.get(WORLD_FORM.to));
	const reason = Reason.safeParse(form.get(WORLD_FORM.reason));
	if (!world.success || !to.success || !reason.success) return undefined;
	return { world: world.data, to: to.data, reason: reason.data };
}

/** A world of the account's and the reason given: to bring it back, or to open it to read. */
export function parseWorldReason(form: FormData): { world: string; reason: string } | undefined {
	const world = WorldId.safeParse(form.get(WORLD_FORM.world));
	const reason = Reason.safeParse(form.get(WORLD_FORM.reason));
	return world.success && reason.success ? { world: world.data, reason: reason.data } : undefined;
}

/** How long a suspension's ban runs, a hundred years: until an admin ends it. */
const SUSPENSION_BAN = '876000h';
const NO_BAN = 'none';

/**
 * Suspends an account or ends its suspension. Supabase's ban comes first, as it is what keeps the
 * account out (no sign-in, no token renewed); the mark the admin area shows follows it.
 */
export async function setSuspended(
	service: Supabase,
	accountId: string,
	suspended: boolean,
): Promise<void> {
	const { error: banned } = await service.auth.admin.updateUserById(accountId, {
		ban_duration: suspended ? SUSPENSION_BAN : NO_BAN,
	});
	if (banned) throw new Error(banned.message);
	const { error } = await service.rpc('admin_mark_suspended', {
		p_user: accountId,
		p_suspended: suspended,
	});
	if (error) throw new Error(error.message);
}

/** Takes an account's photo down (PLAN D54); whether it had one. Postgres has the room delete it from R2. */
export async function removePhoto(service: Supabase, accountId: string): Promise<boolean> {
	const { data, error } = await service.rpc('admin_remove_photo', { p_user: accountId });
	if (error) throw new Error(error.message);
	return data === true;
}

/**
 * What a profile says that staff may clear or reset (PLAN D135): the bio and website are emptied,
 * the display name goes back to the default and the username to a fresh one.
 */
export type ProfileText = 'bio' | 'website' | 'display_name' | 'username';

/** Clears or resets one part of an account's profile, which its owner may change again; whether it changed. */
export async function clearProfileText(
	service: Supabase,
	accountId: string,
	field: ProfileText,
): Promise<boolean> {
	const { data, error } = await service.rpc('admin_clear_profile', {
		p_user: accountId,
		p_field: field,
	});
	if (error) throw new Error(error.message);
	return data === true;
}

export async function deleteAccount(service: Supabase, accountId: string): Promise<void> {
	const { error } = await service.rpc('admin_delete_account', { p_user: accountId });
	if (error) throw new Error(error.message);
}

/** The account a field names by its id or its whole email, if one does. */
export async function accountNamed(service: Supabase, named: string): Promise<string | undefined> {
	const found = await listAccounts(service, named, 0, ADMIN_PAGE_MAX);
	const wanted = named.toLowerCase();
	return found.items.find(
		(account) => account.id === wanted || account.email?.toLowerCase() === wanted,
	)?.id;
}

export async function transferWorld(
	service: Supabase,
	worldId: string,
	ownerId: string,
): Promise<void> {
	const { error } = await service.rpc('admin_transfer_world', {
		p_world: worldId,
		p_owner: ownerId,
	});
	if (error) throw new Error(error.message);
}

/** Brings a world back from the trash; false where it was not there. */
export async function restoreWorld(service: Supabase, worldId: string): Promise<boolean> {
	const { data, error } = await service.rpc('admin_restore_world', { p_world: worldId });
	if (error) throw new Error(error.message);
	return data === true;
}

/** A token that opens one world to read for a short while (`private.admin_view_minutes()`). */
export async function viewToken(
	service: Supabase,
	worldId: string,
	adminId: string,
): Promise<string> {
	const { data, error } = await service.rpc('admin_view_token', {
		p_world: worldId,
		p_admin: adminId,
	});
	if (error || typeof data !== 'string') throw new Error(error?.message ?? 'No token was given.');
	return data;
}

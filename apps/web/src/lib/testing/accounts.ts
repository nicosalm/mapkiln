// Helpers for end-to-end tests against the local Supabase (`supabase start`): sign-in codes from
// its mail catcher, and its admin API with the local secret key, which apps/realtime keeps in
// `.dev.vars` and which `supabase start` gives every local stack alike.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import type { PaidTier } from '../account/plan';

const SUPABASE_URL = 'http://127.0.0.1:54321';
const MAILPIT_URL = 'http://127.0.0.1:54324';
const MAIL_POLL_MS = 200;
const MAIL_WAIT_MS = 10_000;
const MINUTE_MS = 60_000;
const CODE = /\b\d{6}\b/;
const REALTIME_VARS = new URL('../../../../realtime/.dev.vars', import.meta.url);

export const freshEmail = (what: string) => `${what}-${crypto.randomUUID()}@test.invalid`;

export async function codeSentTo(email: string): Promise<string> {
	const deadline = Date.now() + MAIL_WAIT_MS;
	while (Date.now() < deadline) {
		const found = (await (
			await fetch(`${MAILPIT_URL}/api/v1/search?query=to:${email}`)
		).json()) as {
			messages?: { ID: string }[];
		};
		const id = found.messages?.[0]?.ID;
		if (id) {
			const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${id}`)).json()) as {
				Text: string;
			};
			const code = CODE.exec(message.Text)?.[0];
			if (code) return code;
		}
		await new Promise((resolve) => setTimeout(resolve, MAIL_POLL_MS));
	}
	throw new Error(`No code reached ${email}`);
}

/** Signs in with a code from the sign-in page, opened with `next` to return to. */
export async function signIn(page: Page, email: string, next = '/worlds') {
	await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a code' }).click();
	await expect(page.getByLabel('Code')).toBeFocused();
	await page.getByLabel('Code').fill(await codeSentTo(email));
	await page.getByRole('button', { name: 'Sign in' }).click();
	// The Account button shows before the page signed in from is left, and leaving takes its bar, with
	// any menu opened in it, away.
	await expect(page).not.toHaveURL(/\/sign-in/);
	await expect(page.getByRole('button', { name: 'Account', exact: true })).toBeVisible();
}

function secretKey(): string {
	const line = readFileSync(REALTIME_VARS, 'utf8')
		.split('\n')
		.find((entry) => entry.startsWith('SUPABASE_SECRET_KEY='));
	if (!line) throw new Error('apps/realtime/.dev.vars has no SUPABASE_SECRET_KEY');
	return line.slice('SUPABASE_SECRET_KEY='.length).trim();
}

async function admin(path: string, init: RequestInit = {}): Promise<Response> {
	const key = secretKey();
	const response = await fetch(`${SUPABASE_URL}${path}`, {
		...init,
		headers: {
			apikey: key,
			authorization: `Bearer ${key}`,
			'content-type': 'application/json',
			...init.headers,
		},
	});
	if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
	return response;
}

export async function userIdOf(email: string): Promise<string> {
	const { users } = (await (await admin('/auth/v1/admin/users?per_page=1000')).json()) as {
		users: { id: string; email: string }[];
	};
	const user = users.find((candidate) => candidate.email === email);
	if (!user) throw new Error(`No user ${email}`);
	return user.id;
}

async function profileOf(email: string): Promise<{ display_name: string; username: string }> {
	const id = await userIdOf(email);
	const [profile] = (await (
		await admin(`/rest/v1/profiles?id=eq.${id}&select=display_name,username`)
	).json()) as { display_name: string; username: string }[];
	if (!profile) throw new Error(`No profile for ${email}`);
	return profile;
}

/** The display name an account goes by, which signing up by email never takes from the address. */
export const displayNameOf = async (email: string) => (await profileOf(email)).display_name;

export const usernameOf = async (email: string) => (await profileOf(email)).username;

/**
 * Makes an account with a name, as a provider that gives one does, so it is told apart by name
 * from others signed up by email, who all start as Mapmaker. It then signs in by a code as any.
 */
export async function makeNamedAccount(email: string, name: string): Promise<void> {
	await admin('/auth/v1/admin/users', {
		method: 'POST',
		body: JSON.stringify({ email, email_confirm: true, user_metadata: { full_name: name } }),
	});
}

/** Gives someone a role in a world, as an invite will once there are invites. */
export async function addMember(worldId: string, email: string, role: 'editor' | 'viewer') {
	await admin('/rest/v1/world_members', {
		method: 'POST',
		headers: { prefer: 'return=minimal' },
		body: JSON.stringify({ world_id: worldId, user_id: await userIdOf(email), role }),
	});
}

/** Gives someone a cloud world of their own, as making one would, with no limit asked. */
export async function addWorld(email: string, name: string): Promise<string> {
	const id = crypto.randomUUID();
	const owner = await userIdOf(email);
	const minimal = { method: 'POST', headers: { prefer: 'return=minimal' } } as const;
	await admin('/rest/v1/worlds', {
		...minimal,
		body: JSON.stringify({ id, owner_id: owner, name }),
	});
	await admin('/rest/v1/world_members', {
		...minimal,
		body: JSON.stringify({ world_id: id, user_id: owner, role: 'owner' }),
	});
	return id;
}

/**
 * The end-to-end tests' admin: an account of their own under an id that ADMIN_USER_IDS in
 * `.dev.vars` names, as no account but a test's should be.
 */
export const E2E_ADMIN_ID = 'a0d10000-0000-4000-8000-00000000e2e0';
const WEB_VARS = new URL('../../../.dev.vars', import.meta.url);

/** A variable this app's local config sets, empty where it sets none. */
function webVar(name: string): string {
	let vars = '';
	try {
		vars = readFileSync(WEB_VARS, 'utf8');
	} catch {
		return '';
	}
	return (
		vars
			.split('\n')
			.find((line) => line.startsWith(`${name}=`))
			?.slice(name.length + 1)
			.trim() ?? ''
	);
}

/** Whether this app's local config makes the test's admin one, with the service role's key. */
export function adminConfigured(): boolean {
	return (
		webVar('ADMIN_USER_IDS').includes(E2E_ADMIN_ID) && webVar('SUPABASE_SECRET_KEY').length > 0
	);
}

/** Makes an account under a given id afresh, deleting the one there first: a test's own, nobody else's. */
export async function remakeAccount(id: string, email: string): Promise<void> {
	await admin(`/auth/v1/admin/users/${id}`, { method: 'DELETE' }).catch(() => undefined);
	await admin('/auth/v1/admin/users', {
		method: 'POST',
		body: JSON.stringify({ id, email, email_confirm: true }),
	});
}

/** Makes an account that has never signed in, and gives its id. */
export async function makeAccount(email: string): Promise<string> {
	const made = (await (
		await admin('/auth/v1/admin/users', {
			method: 'POST',
			body: JSON.stringify({ email, email_confirm: true }),
		})
	).json()) as { id: string };
	return made.id;
}

/** Shares a world as its owner would from its share settings: listed in the gallery, open to its link, or private. */
export async function shareWorld(
	worldId: string,
	visibility: 'private' | 'link' | 'listed',
	description?: string,
): Promise<void> {
	await admin(`/rest/v1/worlds?id=eq.${worldId}`, {
		method: 'PATCH',
		headers: { prefer: 'return=minimal' },
		body: JSON.stringify({
			visibility,
			...(visibility === 'listed' ? { listed_at: new Date().toISOString() } : {}),
			...(description === undefined ? {} : { description }),
		}),
	});
}

/** Writes what an account's profile says, as its owner would in account settings. */
export async function setProfileText(
	accountId: string,
	text: { bio?: string | null; website?: string | null },
): Promise<void> {
	await admin(`/rest/v1/profiles?id=eq.${accountId}`, {
		method: 'PATCH',
		headers: { prefer: 'return=minimal' },
		body: JSON.stringify(text),
	});
}

/**
 * Gives an account Supporter by subscription, as Stripe's webhook writes one: one that renews, or
 * one that has ended.
 */
export async function subscribe(email: string, { ended = false } = {}): Promise<void> {
	const id = await userIdOf(email);
	const [startedMs, endedMs] = [Date.now() - 2 * MINUTE_MS, Date.now() - MINUTE_MS];
	await admin('/rest/v1/rpc/record_subscription', {
		method: 'POST',
		body: JSON.stringify({
			p_user: id,
			p_customer: `cus_test_${id}`,
			p_subscription: `sub_test_${id}`,
			p_starts: new Date(startedMs).toISOString(),
			p_ends: ended ? new Date(endedMs).toISOString() : null,
		}),
	});
}

/** Moves a world to the trash, as its owner would. */
export async function trashWorld(worldId: string): Promise<void> {
	await admin(`/rest/v1/worlds?id=eq.${worldId}`, {
		method: 'PATCH',
		headers: { prefer: 'return=minimal' },
		body: JSON.stringify({ deleted_at: new Date().toISOString() }),
	});
}

/** Who owns a world, and whether it is in the trash. */
export async function worldRow(
	worldId: string,
): Promise<{ owner_id: string; deleted_at: string | null; visibility: string } | undefined> {
	const rows = (await admin(
		`/rest/v1/worlds?id=eq.${worldId}&select=owner_id,deleted_at,visibility`,
	).then((response) => response.json())) as {
		owner_id: string;
		deleted_at: string | null;
		visibility: string;
	}[];
	return rows[0];
}

/** What the admin audit log holds of an admin's, newest first. */
export async function auditedBy(
	actorId: string,
): Promise<{ action: string; target_id: string; created_at: string }[]> {
	return (await admin(
		`/rest/v1/admin_audit_log?actor_id=eq.${actorId}&order=id.desc&select=action,target_id,created_at`,
	).then((response) => response.json())) as {
		action: string;
		target_id: string;
		created_at: string;
	}[];
}

/** Puts an account on a tier for good, as an admin's grant does. */
export async function grantTier(email: string, tier: PaidTier): Promise<void> {
	await admin('/rest/v1/entitlements', {
		method: 'POST',
		headers: { prefer: 'return=minimal' },
		body: JSON.stringify({
			user_id: await userIdOf(email),
			source: 'grant',
			tier,
			reason: 'an end-to-end test',
			granted_by: E2E_ADMIN_ID,
		}),
	});
}

/** An account's rows of entitlements, newest first. */
export async function entitlementRowsOf(
	userId: string,
): Promise<{ tier: string; ends_at: string | null; created_at: string }[]> {
	return (await admin(
		`/rest/v1/entitlements?user_id=eq.${userId}&order=created_at.desc&select=tier,ends_at,created_at`,
	).then((response) => response.json())) as {
		tier: string;
		ends_at: string | null;
		created_at: string;
	}[];
}

/** An authenticator app's code for a key (RFC 6238: 30 s steps, 6 digits, HMAC-SHA1), `stepsAhead` steps on. */
export function authenticatorCode(base32Key: string, stepsAhead = 0, nowMs = Date.now()): string {
	const STEP_S = 30;
	const DIGITS = 6;
	const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
	const BITS_PER_CHAR = 5;
	const BITS_PER_BYTE = 8;
	let bits = '';
	for (const char of base32Key.replace(/=+$/, '').toUpperCase()) {
		bits += BASE32.indexOf(char).toString(2).padStart(BITS_PER_CHAR, '0');
	}
	const key = Buffer.from(
		Array.from({ length: Math.floor(bits.length / BITS_PER_BYTE) }, (_, i) =>
			Number.parseInt(bits.slice(i * BITS_PER_BYTE, (i + 1) * BITS_PER_BYTE), 2),
		),
	);
	const counter = Buffer.alloc(BITS_PER_BYTE);
	counter.writeBigUInt64BE(BigInt(Math.floor(nowMs / 1000 / STEP_S) + stepsAhead));
	const mac = createHmac('sha1', key).update(counter).digest();
	const offset = (mac.at(-1) ?? 0) & 0x0f;
	const value = mac.readUInt32BE(offset) & 0x7fffffff;
	return String(value % 10 ** DIGITS).padStart(DIGITS, '0');
}

/** An account as if it signed up this many days ago: old enough to list and to vote (PLAN D130). */
export async function ageAccount(email: string, days = 7): Promise<void> {
	const signedUp = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
	await admin(`/rest/v1/profiles?id=eq.${await userIdOf(email)}`, {
		method: 'PATCH',
		headers: { prefer: 'return=minimal' },
		body: JSON.stringify({ created_at: signedUp }),
	});
}

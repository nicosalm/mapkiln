// Helpers for end-to-end tests against the local Supabase (`supabase start`): sign-in codes from
// its mail catcher, and its admin API with the local secret key, which apps/realtime keeps in
// `.dev.vars` and which `supabase start` gives every local stack alike.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

const SUPABASE_URL = 'http://127.0.0.1:54321';
const MAILPIT_URL = 'http://127.0.0.1:54324';
const MAIL_POLL_MS = 200;
const MAIL_WAIT_MS = 10_000;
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

/** Gives someone a role in a world, as an invite will once there are invites. */
export async function addMember(worldId: string, email: string, role: 'editor' | 'viewer') {
	await admin('/rest/v1/world_members', {
		method: 'POST',
		headers: { prefer: 'return=minimal' },
		body: JSON.stringify({ world_id: worldId, user_id: await userIdOf(email), role }),
	});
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

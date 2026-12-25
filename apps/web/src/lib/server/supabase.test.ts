import type { Cookies } from '@sveltejs/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdsSession, requestSupabase } from './supabase';

vi.mock('$app/env/public', () => ({
	SUPABASE_URL: 'https://project.supabase.co',
	SUPABASE_PUBLISHABLE_KEY: 'publishable',
}));

const COOKIE = 'sb-project-auth-token';
const HOUR_S = 60 * 60;
const TOO_MANY_REQUESTS = 429;
const nowS = () => Math.floor(Date.now() / 1000);

/** A session as Supabase keeps one in a cookie, good until `expiresAt` in seconds. */
const session = (expiresAt: number, token = 'old') => ({
	access_token: token,
	refresh_token: `refresh-${token}`,
	expires_at: expiresAt,
	expires_in: HOUR_S,
	token_type: 'bearer',
	user: { id: 'u1' },
});
const kept = (value: object) =>
	`base64-${Buffer.from(JSON.stringify(value)).toString('base64url')}`;

/** A request's cookies, and what the answer would set of them. */
function jar(value: string) {
	const answered = new Map<string, string>();
	const cookies = {
		getAll: () => [{ name: COOKIE, value }],
		set: (name: string, to: string) => void answered.set(name, to),
	} as unknown as Cookies;
	return { cookies, answered };
}

/** Lets what the client does of a session's end or renewal, told to it as an event, be done. */
const told = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => vi.unstubAllGlobals());

describe('Supabase for a request', () => {
	// Regression: the server renews an expired session from an address all of its requests share,
	// and one refused for asking too often signed the person out.
	it('leaves a session it was refused to renew as it is', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				Response.json({ code: 'over_request_rate_limit' }, { status: TOO_MANY_REQUESTS }),
			),
		);
		const { cookies, answered } = jar(kept(session(nowS() - HOUR_S)));
		const { data } = (await requestSupabase(cookies)?.auth.getSession()) ?? {};
		await told();
		expect(fetch).toHaveBeenCalled();
		expect(data?.session).toBeNull();
		expect([...answered]).toEqual([]);
	});

	it('keeps a session it has renewed', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(session(nowS() + HOUR_S, 'new'))),
		);
		const { cookies, answered } = jar(kept(session(nowS() - HOUR_S)));
		await requestSupabase(cookies)?.auth.getSession();
		await told();
		expect(answered.get(COOKIE)).toMatch(/^base64-/);
	});
});

describe('whether a request comes with a session', () => {
	const asking = (cookie?: string) =>
		new Request('https://mapkiln.com/', { headers: cookie ? { cookie } : {} });

	it('is told from its cookies alone', () => {
		expect(holdsSession(asking(`theme=dark; ${COOKIE}=base64-x`))).toBe(true);
		expect(holdsSession(asking('theme=dark'))).toBe(false);
		expect(holdsSession(asking())).toBe(false);
	});
});

import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { DISPLAY_NAME_MAX_LENGTH } from './limits';
import { AccountSettings, currentSignIn, INITIALS } from './settings.svelte';

const USER_ID = 'u1';
const PASSKEY = { id: 'pk1', created_at: '2026-12-01T00:00:00Z' };

function fakeClient(options: { updateError?: unknown; registerError?: unknown } = {}) {
	const updates: unknown[] = [];
	const rpcs: unknown[] = [];
	let passkeys = [PASSKEY];
	const client = {
		auth: {
			getUser: async () => ({
				data: {
					user: {
						identities: [
							{
								provider: 'google',
								identity_data: {
									email: 'ada@example.com',
									avatar_url: 'https://photos.test/ada.png',
								},
							},
							{ provider: 'email', identity_data: {} },
						],
					},
				},
			}),
			getClaims: async () => ({
				data: { claims: { amr: [{ method: 'otp', timestamp: 1 }] } },
				error: null,
			}),
			registerPasskey: vi.fn(async () => {
				if (options.registerError) return { data: null, error: options.registerError };
				passkeys = [...passkeys, { id: 'pk2', created_at: '2026-12-02T00:00:00Z' }];
				return { data: { id: 'pk2' }, error: null };
			}),
			passkey: {
				list: async () => ({ data: passkeys, error: null }),
				delete: vi.fn(async ({ passkeyId }: { passkeyId: string }) => {
					passkeys = passkeys.filter((passkey) => passkey.id !== passkeyId);
					return { data: null, error: null };
				}),
			},
		},
		rpc: async (name: string, args: unknown) => {
			rpcs.push({ name, args });
			return { error: null };
		},
		from: (table: string) => ({
			update: (values: unknown) => ({
				eq: async (column: string, value: string) => {
					updates.push({ table, values, column, value });
					return { error: options.updateError ?? null };
				},
			}),
		}),
	} as unknown as SupabaseClient;
	return { client, updates, rpcs };
}

describe('account settings', () => {
	it('lists the ways the person signs in and their passkeys', async () => {
		const { client } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		await settings.load();
		expect(settings.identities).toEqual([
			{ provider: 'google', email: 'ada@example.com', lastSignInAt: undefined },
			{ provider: 'email', email: undefined, lastSignInAt: undefined },
		]);
		expect(settings.passkeys).toEqual([PASSKEY]);
		expect(settings.current).toEqual({ kind: 'identity', provider: 'email' });
	});

	it('saves the name trimmed and cut to fit, an empty one as none, and tells the bars', async () => {
		const { client, updates } = fakeClient();
		const saved = vi.fn(async () => {});
		const settings = new AccountSettings(client, USER_ID, saved);
		await settings.saveName(`  ${'x'.repeat(DISPLAY_NAME_MAX_LENGTH + 5)} `);
		await settings.saveName('   ');
		expect(updates).toEqual([
			{
				table: 'profiles',
				values: { display_name: 'x'.repeat(DISPLAY_NAME_MAX_LENGTH) },
				column: 'id',
				value: USER_ID,
			},
			{ table: 'profiles', values: { display_name: null }, column: 'id', value: USER_ID },
		]);
		expect(saved).toHaveBeenCalledTimes(2);
	});

	it('says when a change did not save, and leaves the bars as they were', async () => {
		const { client } = fakeClient({ updateError: { code: '23514' } });
		const saved = vi.fn(async () => {});
		const settings = new AccountSettings(client, USER_ID, saved);
		await settings.saveName('Ada');
		expect(settings.error).toBe('That did not save. Try again.');
		expect(saved).not.toHaveBeenCalled();
	});

	it('offers the photo of each way that gives one, and chooses through the database', async () => {
		const { client, rpcs } = fakeClient();
		const saved = vi.fn(async () => {});
		const settings = new AccountSettings(client, USER_ID, saved);
		await settings.load();
		expect(settings.photos).toEqual([{ source: 'google', url: 'https://photos.test/ada.png' }]);
		await settings.chooseAvatar(INITIALS);
		expect(rpcs).toEqual([{ name: 'choose_avatar', args: { p_source: INITIALS } }]);
		expect(saved).toHaveBeenCalledOnce();
	});

	it('adds and removes passkeys, showing the list as it then stands', async () => {
		const { client } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		await settings.load();
		await settings.addPasskey();
		expect(settings.passkeys.map((passkey) => passkey.id)).toEqual(['pk1', 'pk2']);
		await settings.removePasskey('pk1');
		expect(settings.passkeys.map((passkey) => passkey.id)).toEqual(['pk2']);
		expect(settings.error).toBeUndefined();
	});

	it('says nothing when the person closes the passkey prompt, and reports a real failure', async () => {
		const cancelled = new AccountSettings(
			fakeClient({ registerError: { name: 'NotAllowedError' } }).client,
			USER_ID,
			async () => {},
		);
		await cancelled.addPasskey();
		expect(cancelled.error).toBeUndefined();
		const failed = new AccountSettings(
			fakeClient({ registerError: { name: 'AuthApiError' } }).client,
			USER_ID,
			async () => {},
		);
		await failed.addPasskey();
		expect(failed.error).toBe('The passkey was not added. Try again.');
	});
});

describe('how this session was signed in', () => {
	const SIGNED_IN_S = 1_796_000_000;
	const at = (offsetS: number) => (SIGNED_IN_S + offsetS) * 1000;
	const identities = [
		{ provider: 'google', lastSignInAt: at(-3_600) },
		{ provider: 'github', lastSignInAt: at(2) },
		{ provider: 'email', lastSignInAt: at(0) },
	];
	const passkeys = [
		{
			id: 'old',
			created_at: '2026-11-01T00:00:00Z',
			last_used_at: new Date(at(-86_400)).toISOString(),
		},
		{ id: 'this', created_at: '2026-11-01T00:00:00Z', last_used_at: new Date(at(1)).toISOString() },
	];

	it('names the email code for a code or a link', () => {
		for (const method of ['otp', 'magiclink']) {
			expect(currentSignIn([{ method, timestamp: SIGNED_IN_S }], identities, passkeys)).toEqual({
				kind: 'identity',
				provider: 'email',
			});
		}
	});

	it('tells the provider by which one signed in at the session’s time', () => {
		expect(
			currentSignIn([{ method: 'oauth', timestamp: SIGNED_IN_S }], identities, passkeys),
		).toEqual({
			kind: 'identity',
			provider: 'github',
		});
	});

	it('takes any other method for the passkey used at that time', () => {
		expect(
			currentSignIn([{ method: 'passkey', timestamp: SIGNED_IN_S }], identities, passkeys),
		).toEqual({
			kind: 'passkey',
			passkeyId: 'this',
		});
	});

	it('takes the latest of the kind where the claim gives no time', () => {
		expect(currentSignIn(['oauth'], identities, passkeys)).toEqual({
			kind: 'identity',
			provider: 'github',
		});
	});

	it('says nothing it cannot tell', () => {
		expect(currentSignIn(undefined, identities, passkeys)).toBeUndefined();
		expect(
			currentSignIn([{ method: 'oauth', timestamp: SIGNED_IN_S + 86_400 }], identities, passkeys),
		).toBeUndefined();
	});
});

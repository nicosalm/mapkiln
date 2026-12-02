import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { AccountSession } from './session.svelte';

type Listener = (event: string, session: Session | null) => void;

function fakeClient(
	profile: Record<string, unknown> | null,
	levels = { currentLevel: 'aal1', nextLevel: 'aal1' },
) {
	let listener: Listener = () => {};
	const signOut = vi.fn().mockResolvedValue({ error: null });
	const client = {
		auth: {
			onAuthStateChange: (callback: Listener) => {
				listener = callback;
				return { data: { subscription: { unsubscribe() {} } } };
			},
			signOut,
			mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: levels, error: null }) },
		},
		from: () => ({
			select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile, error: null }) }) }),
		}),
	} as unknown as SupabaseClient;
	return { client, emit: (session: Session | null) => listener('EVENT', session), signOut };
}

const session = (id: string, email: string) => ({ user: { id, email } }) as unknown as Session;

describe('account session', () => {
	it('has no accounts where no Supabase project is configured', () => {
		const accounts = new AccountSession();
		accounts.start(undefined);
		expect(accounts.status).toBe('unavailable');
	});

	it('is loading until the first answer, then a guest', async () => {
		const accounts = new AccountSession();
		const { client, emit } = fakeClient(null);
		accounts.start(client);
		expect(accounts.status).toBe('loading');
		emit(null);
		await vi.waitFor(() => expect(accounts.status).toBe('guest'));
	});

	it('names the person from their profile, with their photo unless they hid it', async () => {
		const accounts = new AccountSession();
		const { client, emit } = fakeClient({
			display_name: 'Ada Lane',
			avatar_url: 'https://photos.test/ada.png',
			avatar_hidden: false,
		});
		accounts.start(client);
		emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(accounts.status).toBe('signed-in'));
		expect(accounts.account).toEqual({
			id: 'u1',
			email: 'ada@example.com',
			name: 'Ada Lane',
			photo: 'https://photos.test/ada.png',
			displayName: 'Ada Lane',
			hasPhoto: true,
			avatarHidden: false,
		});
	});

	it('falls back to the email for a name and initials for a hidden photo', async () => {
		const accounts = new AccountSession();
		const { client, emit } = fakeClient({
			display_name: null,
			avatar_url: 'https://photos.test/bo.png',
			avatar_hidden: true,
		});
		accounts.start(client);
		emit(session('u2', 'bo@example.com'));
		await vi.waitFor(() => expect(accounts.status).toBe('signed-in'));
		expect(accounts.account?.name).toBe('bo@example.com');
		expect(accounts.account?.photo).toBeUndefined();
	});

	it('becomes a guest again on signing out', async () => {
		const accounts = new AccountSession();
		const { client, emit, signOut } = fakeClient({
			display_name: 'Ada',
			avatar_url: null,
			avatar_hidden: false,
		});
		accounts.start(client);
		emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(accounts.status).toBe('signed-in'));
		await accounts.signOut();
		expect(signOut).toHaveBeenCalledOnce();
		emit(null);
		await vi.waitFor(() => expect(accounts.status).toBe('guest'));
		expect(accounts.account).toBeUndefined();
	});

	it('holds an account with two-factor at the second factor until its code is given', async () => {
		const accounts = new AccountSession();
		const { client, emit } = fakeClient(
			{ display_name: 'Ada', avatar_url: null, avatar_hidden: false },
			{
				currentLevel: 'aal1',
				nextLevel: 'aal2',
			},
		);
		accounts.start(client);
		emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(accounts.status).toBe('second-factor'));
		expect(accounts.account).toBeUndefined();
	});
});

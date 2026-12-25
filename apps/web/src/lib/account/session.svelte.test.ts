import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rememberedAccount, rememberMarks } from './remembered';
import { AccountSession } from './session.svelte';

type Listener = (event: string, session: Session | null) => void;

function fakeClient(
	profile: Record<string, unknown> | null,
	levels = { currentLevel: 'aal1', nextLevel: 'aal1' },
) {
	let listener: Listener = () => {};
	const signOut = vi.fn().mockResolvedValue({ error: null });
	const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
	const client = {
		rpc,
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
	return { client, emit: (session: Session | null) => listener('EVENT', session), signOut, rpc };
}

const session = (id: string, email: string) => ({ user: { id, email } }) as unknown as Session;

afterEach(() => localStorage.clear());

describe('account session', () => {
	it('notes that a signed-in account was seen, and nothing of a guest or one owing its second factor', async () => {
		const signedIn = fakeClient({ display_name: 'Ada' });
		const accounts = new AccountSession();
		accounts.start(signedIn.client);
		signedIn.emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(signedIn.rpc).toHaveBeenCalledWith('note_seen'));

		const owing = fakeClient({ display_name: 'Bo' }, { currentLevel: 'aal1', nextLevel: 'aal2' });
		const second = new AccountSession();
		second.start(owing.client);
		owing.emit(session('u2', 'bo@example.com'));
		await vi.waitFor(() => expect(second.status).toBe('second-factor'));
		const guest = fakeClient(null);
		const third = new AccountSession();
		third.start(guest.client);
		guest.emit(null);
		await vi.waitFor(() => expect(third.status).toBe('guest'));
		expect(owing.rpc).not.toHaveBeenCalled();
		expect(guest.rpc).not.toHaveBeenCalled();
	});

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

	it('names the person from their profile, with the photo they show', async () => {
		const accounts = new AccountSession();
		const { client, emit } = fakeClient({
			display_name: 'Ada Lane',
			photo_key: 'avatars/00000000-0000-4000-8000-000000000001/AAAAAAAAAAAAAAAAAAAAAA.webp',
			photo_shown: true,
		});
		accounts.start(client);
		emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(accounts.status).toBe('signed-in'));
		expect(accounts.account).toEqual({
			id: 'u1',
			email: 'ada@example.com',
			name: 'Ada Lane',
			photo: '/api/avatars/00000000-0000-4000-8000-000000000001/AAAAAAAAAAAAAAAAAAAAAA.webp',
			displayName: 'Ada Lane',
			photoKey: 'avatars/00000000-0000-4000-8000-000000000001/AAAAAAAAAAAAAAAAAAAAAA.webp',
		});
	});

	it('falls back to the email for a name, and to the identicon where the photo is not shown', async () => {
		const accounts = new AccountSession();
		const { client, emit } = fakeClient({
			display_name: null,
			photo_key: 'avatars/00000000-0000-4000-8000-000000000001/AAAAAAAAAAAAAAAAAAAAAA.webp',
			photo_shown: false,
		});
		accounts.start(client);
		emit(session('u2', 'bo@example.com'));
		await vi.waitFor(() => expect(accounts.status).toBe('signed-in'));
		expect(accounts.account?.name).toBe('bo@example.com');
		expect(accounts.account?.photo).toBeUndefined();
	});

	// Regression: signing out asked the server first, so offline, or with the page closed before
	// the answer, this browser stayed signed in.
	it('becomes a guest again on signing out, which ends this browser’s session whatever the server answers', async () => {
		const accounts = new AccountSession();
		const { client, emit, signOut } = fakeClient({
			display_name: 'Ada',
			photo_key: null,
			photo_shown: false,
		});
		accounts.start(client);
		emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(accounts.status).toBe('signed-in'));
		await accounts.signOut();
		expect(signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' });
		emit(null);
		await vi.waitFor(() => expect(accounts.status).toBe('guest'));
		expect(accounts.account).toBeUndefined();
	});

	it('names who this browser last saw signed in while the first answer is out, with their marks', async () => {
		const first = fakeClient({
			display_name: 'Ada Lane',
			photo_key: 'avatars/00000000-0000-4000-8000-000000000001/AAAAAAAAAAAAAAAAAAAAAA.webp',
			photo_shown: true,
		});
		const before = new AccountSession();
		before.start(first.client);
		first.emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(before.status).toBe('signed-in'));
		rememberMarks('u1', ['staff']);

		const next = fakeClient({ display_name: 'Ada L.', photo_key: null, photo_shown: false });
		const after = new AccountSession();
		after.start(next.client);
		expect(after.remembered).toBeUndefined();
		after.recall(true);
		expect(after.remembered).toEqual({
			id: 'u1',
			name: 'Ada Lane',
			displayName: 'Ada Lane',
			photo: '/api/avatars/00000000-0000-4000-8000-000000000001/AAAAAAAAAAAAAAAAAAAAAA.webp',
			marks: ['staff'],
		});
		next.emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(after.status).toBe('signed-in'));
		expect(after.remembered).toBeUndefined();
		expect(rememberedAccount()).toEqual({
			id: 'u1',
			name: 'Ada L.',
			displayName: 'Ada L.',
			marks: ['staff'],
		});
	});

	// A world opens from what is remembered, and others in it are shown the display name.
	it('remembers no display name for someone who has none, whose name is their email address', async () => {
		const ada = fakeClient({ display_name: null, photo_key: null, photo_shown: false });
		const accounts = new AccountSession();
		accounts.start(ada.client);
		ada.emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(accounts.status).toBe('signed-in'));
		expect(rememberedAccount()).toEqual({ id: 'u1', name: 'ada@example.com', marks: [] });
	});

	it('forgets them once the session is no one’s, and keeps no marks for another account', async () => {
		const ada = fakeClient({ display_name: 'Ada', photo_key: null, photo_shown: false });
		const accounts = new AccountSession();
		accounts.start(ada.client);
		ada.emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(accounts.status).toBe('signed-in'));
		rememberMarks('u1', ['staff']);
		ada.emit(session('u2', 'bo@example.com'));
		await vi.waitFor(() => expect(rememberedAccount()?.id).toBe('u2'));
		expect(rememberedAccount()?.marks).toEqual([]);
		ada.emit(null);
		await vi.waitFor(() => expect(accounts.status).toBe('guest'));
		expect(rememberedAccount()).toBeUndefined();

		const settled = new AccountSession();
		settled.start(undefined);
		settled.recall(true);
		expect(settled.remembered).toBeUndefined();
	});

	it('is a guest from the first frame in a browser that holds no session, drawing no one it last saw', async () => {
		const ada = fakeClient({ display_name: 'Ada', photo_key: null, photo_shown: false });
		const before = new AccountSession();
		before.start(ada.client);
		ada.emit(session('u1', 'ada@example.com'));
		await vi.waitFor(() => expect(before.status).toBe('signed-in'));

		const { client, emit } = fakeClient(null);
		const accounts = new AccountSession();
		accounts.start(client);
		const settled = vi.fn();
		void accounts.settled().then(settled);
		accounts.recall(false);
		expect(accounts.status).toBe('guest');
		expect(accounts.remembered).toBeUndefined();
		await vi.waitFor(() => expect(settled).toHaveBeenCalled());
		// Supabase's first answer, which always follows, forgets who was last seen.
		emit(null);
		await vi.waitFor(() => expect(rememberedAccount()).toBeUndefined());
		expect(accounts.status).toBe('guest');
	});

	it('waits for Supabase where the browser holds a session or a sign-in under way', () => {
		const accounts = new AccountSession();
		accounts.start(fakeClient(null).client);
		accounts.recall(true);
		expect(accounts.status).toBe('loading');
	});

	it('holds an account with two-factor at the second factor until its code is given', async () => {
		const accounts = new AccountSession();
		const { client, emit } = fakeClient(
			{ display_name: 'Ada', photo_key: null, photo_shown: false },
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

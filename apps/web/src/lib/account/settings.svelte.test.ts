import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { notify } from '../notify';
import { BIO_MAX_LENGTH, DISPLAY_NAME_MAX_LENGTH, WEBSITE_MAX_LENGTH } from './limits';
import { PHOTO, PHOTO_API, PHOTO_MESSAGES } from './photo';
import {
	AccountSettings,
	bioOf,
	changedFields,
	currentSignIn,
	NAME_REFUSED,
	type ProfileDraft,
	type SavedProfile,
	USERNAME_REFUSED,
	WEBSITE_INVALID,
	websiteOf,
} from './settings.svelte';

const QR_SIDE_PX = 10;
/** A QR code's SVG as Supabase draws it, colors written with `#`. */
const QR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="${QR_SIDE_PX}" height="${QR_SIDE_PX}"><rect width="${QR_SIDE_PX}" height="${QR_SIDE_PX}" fill="#000000"/></svg>`;

const USER_ID = 'u1';
const PASSKEY = { id: 'pk1', created_at: '2026-12-01T00:00:00Z' };
const SAVED: SavedProfile = { displayName: 'Ada' };
const draftOf = (changes: Partial<ProfileDraft> = {}): ProfileDraft => ({
	displayName: 'Ada',
	bio: '',
	website: '',
	...changes,
});

/** Spies on success toasts for the rest of the test. */
function toasts() {
	const said = vi.spyOn(notify, 'success').mockImplementation(() => 0);
	onTestFinished(() => {
		said.mockRestore();
	});
	return said;
}

function fakeClient(
	options: {
		/** The error an update answers with, or one picked by the values it writes. */
		updateError?: unknown;
		registerError?: unknown;
		wrongCode?: boolean;
		signOutError?: unknown;
	} = {},
) {
	const updates: unknown[] = [];
	const factors: { id: string; status: 'verified' | 'unverified' }[] = [];
	const mfa = {
		listFactors: async () => ({
			data: { all: factors, totp: factors.filter((factor) => factor.status === 'verified') },
			error: null,
		}),
		enroll: vi.fn(async () => {
			factors.push({ id: `f${factors.length}`, status: 'unverified' });
			return {
				data: {
					id: factors.at(-1)?.id,
					// As supabase-js gives it: the SVG behind a data URL prefix, neither encoded.
					totp: { qr_code: `data:image/svg+xml;utf-8,${QR_SVG}`, secret: 'KEY', uri: 'otpauth://' },
				},
				error: null,
			};
		}),
		challengeAndVerify: vi.fn(async ({ factorId }: { factorId: string }) => {
			if (options.wrongCode) return { data: null, error: { code: 'mfa_verification_failed' } };
			const factor = factors.find((candidate) => candidate.id === factorId);
			if (factor) factor.status = 'verified';
			return { data: {}, error: null };
		}),
		unenroll: vi.fn(async ({ factorId }: { factorId: string }) => {
			factors.splice(
				factors.findIndex((factor) => factor.id === factorId),
				1,
			);
			return { data: {}, error: null };
		}),
	};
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
								},
							},
							{ provider: 'email', identity_data: {} },
						],
					},
				},
			}),
			mfa,
			signOut: vi.fn(async (_options: { scope: string }) => ({
				error: options.signOutError ?? null,
			})),
			refreshSession: async () => ({ data: {}, error: null }),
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
					const { updateError } = options;
					return {
						error: (typeof updateError === 'function' ? updateError(values) : updateError) ?? null,
					};
				},
			}),
		}),
	} as unknown as SupabaseClient;
	return { client, updates, rpcs, mfa };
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

	it('saves only the fields that changed, each as it is kept, and tells the bars once', async () => {
		const said = toasts();
		const { client, updates } = fakeClient();
		const saved = vi.fn(async () => {});
		const settings = new AccountSettings(client, USER_ID, saved);
		const draft = draftOf({
			displayName: `  ${'x'.repeat(DISPLAY_NAME_MAX_LENGTH + 5)} `,
			bio: '  Maps   of the isles ',
			website: 'ada.example',
		});
		expect(await settings.saveProfile(draft, SAVED)).toBe(true);
		expect(updates.map((update) => (update as { values: unknown }).values)).toEqual([
			{ display_name: 'x'.repeat(DISPLAY_NAME_MAX_LENGTH) },
			{ bio: 'Maps of the isles' },
			{ website: 'https://ada.example/' },
		]);
		expect(saved).toHaveBeenCalledOnce();
		expect(said.mock.calls).toEqual([['Profile saved']]);
		expect(settings.errors).toEqual({});
	});

	it('saves an emptied display name as none', async () => {
		const { client, updates } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		await settings.saveProfile(draftOf({ displayName: '   ' }), SAVED);
		expect(updates).toEqual([
			{ table: 'profiles', values: { display_name: null }, column: 'id', value: USER_ID },
		]);
	});

	it('writes nothing and says nothing where nothing changed', async () => {
		const said = toasts();
		const { client, updates } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		expect(changedFields(draftOf({ displayName: ' Ada ' }), SAVED)).toEqual([]);
		expect(await settings.saveProfile(draftOf(), SAVED)).toBe(true);
		expect(updates).toEqual([]);
		expect(said).not.toHaveBeenCalled();
	});

	// Regression: Enter in Bio saved the profile again while the first save was under way.
	it('saves once where a second save is asked for while the first is under way', async () => {
		toasts();
		const { client, updates } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		const draft = draftOf({ bio: 'Maps' });
		const done = await Promise.all([
			settings.saveProfile(draft, SAVED),
			settings.saveProfile(draft, SAVED),
		]);
		expect(done).toEqual([true, false]);
		expect(updates).toHaveLength(1);
	});

	// Regression: Discard put the saved profile back and left the errors of the fields it reset.
	it('forgets the profile’s errors on discarding, and keeps the rest of the page’s', async () => {
		const settings = new AccountSettings(fakeClient().client, USER_ID, async () => {});
		await settings.saveProfile(draftOf({ website: 'not a site' }), SAVED);
		await settings.uploadPhoto(
			new Blob(),
			(async () => new Response(null, { status: 500 })) as unknown as typeof fetch,
		);
		settings.clearProfileErrors();
		expect(settings.errors).toEqual({ avatar: PHOTO_MESSAGES.failed });
	});

	it('reads a website typed without its scheme as the one saved', () => {
		const saved = { ...SAVED, website: 'https://ada.example/' };
		expect(changedFields(draftOf({ website: 'ada.example' }), saved)).toEqual([]);
	});

	// Regression: each field had its own Save, and a second edited field was left unsaved without notice.
	it('saves the other fields where one is refused, and names the one refused beside it', async () => {
		const said = toasts();
		const { client, updates } = fakeClient({
			updateError: (values: object) =>
				'display_name' in values ? { code: '23514', hint: 'reserved' } : undefined,
		});
		const saved = vi.fn(async () => {});
		const settings = new AccountSettings(client, USER_ID, saved);
		const done = await settings.saveProfile(draftOf({ displayName: 'Staff', bio: 'Maps' }), SAVED);
		expect(done).toBe(false);
		expect(updates).toHaveLength(2);
		expect(settings.errors).toEqual({ displayName: NAME_REFUSED.reserved });
		expect(saved).toHaveBeenCalledOnce();
		expect(said).not.toHaveBeenCalled();
	});

	it('writes nothing for a website that is not one, and says why beside it', async () => {
		const { client, updates } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		const draft = draftOf({ website: 'not a site', bio: 'Maps' });
		expect(await settings.saveProfile(draft, SAVED)).toBe(false);
		expect(updates).toEqual([]);
		expect(settings.errors).toEqual({ website: WEBSITE_INVALID });
	});

	it('says when a field did not save, and leaves the bars as they were', async () => {
		const { client } = fakeClient({ updateError: { code: '08006' } });
		const saved = vi.fn(async () => {});
		const settings = new AccountSettings(client, USER_ID, saved);
		await settings.saveProfile(draftOf({ displayName: 'Ada Lane' }), SAVED);
		expect(settings.errors).toEqual({
			displayName: 'Could not save your display name. Try again.',
		});
		expect(saved).not.toHaveBeenCalled();
	});

	it.each([
		['uses a word kept for staff', { code: '23514', hint: 'reserved' }, NAME_REFUSED.reserved],
		[
			'has changed as often as a day allows',
			{ code: '54000', hint: 'nameChanges' },
			NAME_REFUSED.nameChanges,
		],
	])('says why a display name was refused where it %s', async (_, updateError, said) => {
		const { client } = fakeClient({ updateError });
		const settings = new AccountSettings(client, USER_ID, async () => {});
		await settings.saveProfile(draftOf({ displayName: 'Staff' }), SAVED);
		expect(settings.errors).toEqual({ displayName: said });
	});

	it('changes the username on its own, trimmed, says so and tells the bars', async () => {
		const said = toasts();
		const { client, updates } = fakeClient();
		const saved = vi.fn(async () => {});
		const settings = new AccountSettings(client, USER_ID, saved);
		expect(await settings.changeUsername(' ada_lane ')).toBe(true);
		expect(updates).toEqual([
			{ table: 'profiles', values: { username: 'ada_lane' }, column: 'id', value: USER_ID },
		]);
		expect(saved).toHaveBeenCalledOnce();
		expect(said.mock.calls).toEqual([['Username changed']]);
	});

	it.each([
		['out of its form', 'Ada Lane'],
		['too short', 'ad'],
	])('writes no username %s, and says why', async (_, typed) => {
		const { client, updates } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		expect(await settings.changeUsername(typed)).toBe(false);
		expect(updates).toEqual([]);
		expect(settings.errors).toEqual({ username: USERNAME_REFUSED.invalid });
	});

	it.each([
		['is taken', { code: '23505' }, USERNAME_REFUSED.taken],
		['uses a reserved word', { code: '23514', hint: 'reserved' }, USERNAME_REFUSED.reserved],
		['breaks its form', { code: '23514' }, USERNAME_REFUSED.invalid],
		[
			'has changed as often as a day allows',
			{ code: '54000', hint: 'nameChanges' },
			USERNAME_REFUSED.nameChanges,
		],
	])('says why a username was refused where it %s', async (_, updateError, said) => {
		const { client } = fakeClient({ updateError });
		const settings = new AccountSettings(client, USER_ID, async () => {});
		expect(await settings.changeUsername('ada_lane')).toBe(false);
		expect(settings.errors).toEqual({ username: said });
		settings.clearUsernameError();
		expect(settings.errors).toEqual({});
	});

	// Regression: starting two-factor cleared the website's error while the address was still wrong.
	it('keeps an error in one part of the page while another part is used', async () => {
		const settings = new AccountSettings(fakeClient().client, USER_ID, async () => {});
		await settings.saveProfile(draftOf({ website: 'not a site' }), SAVED);
		await settings.startTwoFactor();
		expect(settings.errors).toEqual({ website: WEBSITE_INVALID });
	});

	it('uploads a photo, shows it or the identicon, and removes it, telling the page each time', async () => {
		const { client, rpcs } = fakeClient();
		const saved = vi.fn(async () => {});
		const settings = new AccountSettings(client, USER_ID, saved);
		const send = vi.fn(async () => new Response(null, { status: 204 }));
		const photo = new Blob(['webp'], { type: PHOTO.imageType });
		await settings.uploadPhoto(photo, send as unknown as typeof fetch);
		expect(send).toHaveBeenCalledWith(PHOTO_API, {
			method: 'PUT',
			headers: { 'content-type': PHOTO.imageType },
			body: photo,
		});
		await settings.showPhoto(false);
		expect(rpcs).toEqual([{ name: 'show_photo', args: { p_shown: false } }]);
		await settings.removePhoto(send as unknown as typeof fetch);
		expect(send).toHaveBeenLastCalledWith(PHOTO_API, { method: 'DELETE' });
		expect(saved).toHaveBeenCalledTimes(3);
		expect(settings.errors).toEqual({});
	});

	it('says why a photo was not kept: a day’s changes used up, or anything else', async () => {
		const { client } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		const refusing = (status: number, body: unknown) =>
			(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
		await settings.uploadPhoto(new Blob(), refusing(429, { reason: 'photoChanges' }));
		expect(settings.errors).toEqual({ avatar: PHOTO_MESSAGES.photoChanges });
		await settings.uploadPhoto(new Blob(), refusing(500, {}));
		expect(settings.errors).toEqual({ avatar: PHOTO_MESSAGES.failed });
	});

	it('adds and removes passkeys, showing the list as it then stands, and says so', async () => {
		const said = toasts();
		const { client } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		await settings.load();
		await settings.addPasskey();
		expect(settings.passkeys.map((passkey) => passkey.id)).toEqual(['pk1', 'pk2']);
		await settings.removePasskey('pk1');
		expect(settings.passkeys.map((passkey) => passkey.id)).toEqual(['pk2']);
		expect(settings.errors).toEqual({});
		expect(said.mock.calls).toEqual([['Passkey added'], ['Passkey removed']]);
	});

	it('says nothing when the person closes the passkey prompt, and reports a real failure', async () => {
		const said = toasts();
		const cancelled = new AccountSettings(
			fakeClient({ registerError: { name: 'NotAllowedError' } }).client,
			USER_ID,
			async () => {},
		);
		await cancelled.addPasskey();
		expect(cancelled.errors).toEqual({});
		expect(said).not.toHaveBeenCalled();
		const failed = new AccountSettings(
			fakeClient({ registerError: { name: 'AuthApiError' } }).client,
			USER_ID,
			async () => {},
		);
		await failed.addPasskey();
		expect(failed.errors).toEqual({ passkeys: 'Could not add the passkey. Try again.' });
	});
});

describe('the other sessions', () => {
	it('ends every session but this one, and says so', async () => {
		const said = toasts();
		const { client } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		await settings.signOutOthers();
		expect(vi.mocked(client.auth.signOut).mock.calls).toEqual([[{ scope: 'others' }]]);
		expect(settings.errors).toEqual({});
		expect(said.mock.calls).toEqual([['Signed out of other sessions']]);
	});

	it('says beside the button when the server could not be asked, and claims nothing', async () => {
		const said = toasts();
		const { client } = fakeClient({ signOutError: { status: 0 } });
		const settings = new AccountSettings(client, USER_ID, async () => {});
		await settings.signOutOthers();
		expect(settings.errors.sessions).toBe(
			'Could not sign out other sessions. Check your connection and try again.',
		);
		expect(said).not.toHaveBeenCalled();
		expect(settings.busy).toBe(false);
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

describe('two-factor', () => {
	it('turns on with the app’s first code, shows the key and QR code meanwhile, and turns off', async () => {
		const said = toasts();
		const { client } = fakeClient();
		const saved = vi.fn(async () => {});
		const settings = new AccountSettings(client, USER_ID, saved);
		await settings.load();
		expect(settings.twoFactorId).toBeUndefined();
		await settings.startTwoFactor();
		expect(settings.enrollment?.secret).toBe('KEY');
		const qrCode = new Image();
		qrCode.src = settings.enrollment?.qrCode ?? '';
		await qrCode.decode();
		expect(qrCode.naturalWidth).toBe(QR_SIDE_PX);
		expect(await settings.confirmTwoFactor('12 34 56')).toBe(true);
		expect(settings.enrollment).toBeUndefined();
		expect(settings.twoFactorId).toBe('f0');
		expect(saved).toHaveBeenCalled();
		expect(await settings.turnOffTwoFactor()).toBe(true);
		expect(settings.twoFactorId).toBeUndefined();
		expect(said.mock.calls).toEqual([
			['Two-factor authentication turned on'],
			['Two-factor authentication turned off'],
		]);
	});

	it('says a wrong code is wrong, and keeps the half-made factor to try again', async () => {
		const { client } = fakeClient({ wrongCode: true });
		const settings = new AccountSettings(client, USER_ID, async () => {});
		await settings.startTwoFactor();
		expect(await settings.confirmTwoFactor('000000')).toBe(false);
		expect(settings.errors.twoFactor).toMatch(/incorrect/);
		expect(settings.enrollment).toBeDefined();
		expect(settings.twoFactorId).toBeUndefined();
	});

	// Regression: Cancel left a wrong code's error under the Turn on button that replaced the form.
	it('forgets a wrong code’s error on cancelling', async () => {
		const settings = new AccountSettings(
			fakeClient({ wrongCode: true }).client,
			USER_ID,
			async () => {},
		);
		await settings.startTwoFactor();
		await settings.confirmTwoFactor('000000');
		await settings.cancelTwoFactor();
		expect(settings.errors).toEqual({});
	});

	it('clears a half-made factor before starting again, and on cancelling', async () => {
		const { client, mfa } = fakeClient();
		const settings = new AccountSettings(client, USER_ID, async () => {});
		await settings.startTwoFactor();
		await settings.startTwoFactor();
		expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'f0' });
		await settings.cancelTwoFactor();
		expect(settings.enrollment).toBeUndefined();
		expect(mfa.unenroll).toHaveBeenCalledTimes(2);
	});
});

describe('a bio and a website as they are kept', () => {
	it('keeps a bio on one line, its spaces collapsed and cut to fit, none when left empty', () => {
		expect(bioOf('  Maps of\ncold   seas.  ')).toBe('Maps of cold seas.');
		expect(bioOf('a'.repeat(BIO_MAX_LENGTH + 5))).toHaveLength(BIO_MAX_LENGTH);
		expect(bioOf(' \n ')).toBeNull();
	});

	it('puts https before a website typed without a scheme, and keeps one typed with http', () => {
		expect(websiteOf('ada.example/maps')).toEqual({ website: 'https://ada.example/maps' });
		expect(websiteOf(' http://ada.example ')).toEqual({ website: 'http://ada.example/' });
		expect(websiteOf('')).toEqual({ website: null });
	});

	it('refuses what is not a page’s address', () => {
		for (const typed of [
			'javascript:alert(1)',
			'mailto:ada@example.com',
			'localhost',
			'https://no-dot',
			'two words.example',
			`https://a.example/${'a'.repeat(WEBSITE_MAX_LENGTH)}`,
		])
			expect(websiteOf(typed), typed).toBe('invalid');
	});
});

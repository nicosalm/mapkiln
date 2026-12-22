// What a person changes about their own account (PLAN D53, D54, D135): their name, their bio and
// website, the photo on their avatar or their identicon in its place, and their passkeys. The ways they sign in are read from
// their Supabase user.
import type { PasskeyListItem, UserIdentity } from '@supabase/supabase-js';
import { CHECK_CONNECTION, couldNot } from '../failures';
import { notify } from '../notify';
import type { Supabase } from '../supabase/types';
import {
	BIO_MAX_LENGTH,
	DISPLAY_NAME_MAX_LENGTH,
	NAME_CHANGES_PER_DAY,
	USERNAME_MAX_LENGTH,
	USERNAME_MIN_LENGTH,
	WEBSITE_MAX_LENGTH,
} from './limits';
import { isPhotoRefusal, PHOTO, PHOTO_API, PHOTO_MESSAGES } from './photo';
import type { Account } from './session.svelte';

export interface SignInIdentity {
	provider: string;
	email?: string;
	/** When this way last signed the person in, in ms. */
	lastSignInAt?: number;
}

/** How the session in this browser was signed in: a provider's identity, the email code, or a passkey. */
export type CurrentSignIn =
	| { kind: 'identity'; provider: string }
	| { kind: 'passkey'; passkeyId: string };

/** A sign-in's own record and the time Supabase put on the session differ by a request's length. */
const SIGN_IN_MATCH_MS = 60_000;
const MS_PER_S = 1000;
/** The session's methods (its `amr` claim) that mean a code or a link sent by email. */
const EMAIL_METHODS = new Set(['otp', 'magiclink']);
const PROVIDER_METHOD = 'oauth';
const EMAIL_PROVIDER = 'email';

/**
 * Tells how this session was signed in, from the first entry of its `amr` claim. Supabase names
 * a provider only as `oauth`, so the provider is the identity that signed in nearest that time;
 * a passkey has no method of its own in the list, so it is the passkey used nearest it.
 */
export function currentSignIn(
	amr: readonly ({ method: string; timestamp: number } | string)[] | undefined,
	identities: readonly SignInIdentity[],
	passkeys: readonly PasskeyListItem[],
): CurrentSignIn | undefined {
	const entry = amr?.[0];
	if (entry === undefined) return undefined;
	const method = typeof entry === 'string' ? entry : entry.method;
	// The plain form names the method only: the latest sign-in of that kind is then the one.
	const at = typeof entry === 'string' ? undefined : entry.timestamp * MS_PER_S;
	const pick = <T>(items: readonly T[], time: (item: T) => number | undefined) => {
		const timed = items.filter((item) => time(item) !== undefined);
		const distance = (item: T) =>
			at === undefined ? -(time(item) ?? 0) : Math.abs((time(item) ?? 0) - at);
		return timed
			.filter((item) => at === undefined || distance(item) <= SIGN_IN_MATCH_MS)
			.sort((a, b) => distance(a) - distance(b))[0];
	};
	if (EMAIL_METHODS.has(method)) return { kind: 'identity', provider: EMAIL_PROVIDER };
	if (method === PROVIDER_METHOD) {
		const identity = pick(
			identities.filter((candidate) => candidate.provider !== EMAIL_PROVIDER),
			(candidate) => candidate.lastSignInAt,
		);
		return identity && { kind: 'identity', provider: identity.provider };
	}
	const passkey = pick(passkeys, (candidate) =>
		candidate.last_used_at ? Date.parse(candidate.last_used_at) : undefined,
	);
	return passkey && { kind: 'passkey', passkeyId: passkey.id };
}

/** Postgres's SQLSTATEs where a username is another account's, or does not fit its form. */
const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';
/** Refusals Postgres names in their hint, of either name (PLAN D91, D125). */
type HintedRefusal = 'reserved' | 'nameChanges';
type UsernameRefusal = HintedRefusal | 'taken' | 'invalid';

const NAME_CHANGES = `You can change your display name and username ${NAME_CHANGES_PER_DAY} times a day in total. Try again tomorrow.`;
/** The characters Postgres allows in a username (`profiles_username_format`). */
const USERNAME_CHARACTERS = /^[a-z0-9_]+$/;
/** A username's form, as its field says it. */
export const USERNAME_FORM = `${USERNAME_MIN_LENGTH} to ${USERNAME_MAX_LENGTH} lowercase letters, numbers and underscores.`;
export const NAME_REFUSED: Record<HintedRefusal, string> = {
	reserved: 'Names cannot use the words staff, admin, moderator or MapKiln. Choose another.',
	nameChanges: NAME_CHANGES,
};
export const USERNAME_REFUSED: Record<UsernameRefusal, string> = {
	reserved: 'That username is reserved. Choose another.',
	taken: 'That username is taken. Choose another.',
	invalid: `Use ${USERNAME_FORM}`,
	nameChanges: NAME_CHANGES,
};

/** Writes a name to the profile: `saved`, a refusal Postgres named, or `failed` with its code. */
async function writeProfile(
	client: Supabase,
	userId: string,
	values:
		| { display_name: string | null }
		| { username: string }
		| { bio: string | null }
		| { website: string | null },
): Promise<{ outcome: 'saved' | HintedRefusal | 'failed'; code?: string }> {
	const { error } = await client.from('profiles').update(values).eq('id', userId);
	if (!error) return { outcome: 'saved' };
	const { hint, code } = error as { hint?: string; code?: string };
	return { outcome: hint === 'reserved' || hint === 'nameChanges' ? hint : 'failed', code };
}

/** Writes the person's display name, trimmed and cut to fit. Left empty, the account has none. */
export async function writeDisplayName(
	client: Supabase,
	userId: string,
	displayName: string,
): Promise<'saved' | HintedRefusal | 'failed'> {
	const name = displayName.trim().slice(0, DISPLAY_NAME_MAX_LENGTH);
	return (await writeProfile(client, userId, { display_name: name || null })).outcome;
}

/** Writes the person's username: the unique constraint and the check on its form refuse it too. */
async function writeUsername(
	client: Supabase,
	userId: string,
	username: string,
): Promise<'saved' | UsernameRefusal | 'failed'> {
	const { outcome, code } = await writeProfile(client, userId, { username: username.trim() });
	if (outcome !== 'failed') return outcome;
	if (code === UNIQUE_VIOLATION) return 'taken';
	return code === CHECK_VIOLATION ? 'invalid' : 'failed';
}

/** A bio as it is kept: one line, its spaces collapsed, cut to fit. Left empty, the profile has none. */
export function bioOf(typed: string): string | null {
	const line = typed
		.replace(/[\p{Cc}\s]+/gu, ' ')
		.trim()
		.slice(0, BIO_MAX_LENGTH)
		.trim();
	return line || null;
}

const WEB_SCHEMES = new Set(['http:', 'https:']);
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * A website as it is kept: an http or https address, `https://` put before one typed without a
 * scheme. Left empty, the profile has none; anything else that is not a page's address is refused.
 */
export function websiteOf(typed: string): { website: string | null } | 'invalid' {
	const trimmed = typed.trim();
	if (!trimmed) return { website: null };
	if (/\s/.test(trimmed)) return 'invalid';
	let url: URL;
	try {
		url = new URL(SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`);
	} catch {
		return 'invalid';
	}
	const website = url.href;
	if (
		!WEB_SCHEMES.has(url.protocol) ||
		!url.hostname.includes('.') ||
		website.length > WEBSITE_MAX_LENGTH
	) {
		return 'invalid';
	}
	return { website };
}

export const WEBSITE_INVALID = `Enter a web address, such as example.com, of up to ${WEBSITE_MAX_LENGTH} characters.`;

const WRONG_CODE = 'That code is not right. Check your authenticator app and try again.';
/** How the authenticator app is named among the account's factors; Supabase wants one name each. */
const AUTHENTICATOR_NAME = 'Authenticator app';
/**
 * supabase-js gives the QR code as SVG behind this prefix, unencoded: a `#` in its colors would
 * end the address there, so the SVG is encoded again behind it.
 */
const SVG_DATA_URL = 'data:image/svg+xml;utf-8,';

function svgDataUrl(qrCode: string): string {
	const svg = qrCode.startsWith(SVG_DATA_URL) ? qrCode.slice(SVG_DATA_URL.length) : qrCode;
	return `${SVG_DATA_URL}${encodeURIComponent(svg)}`;
}

/** Turning two-factor on, half done: the code to scan and the key to type in its place. */
export interface TwoFactorEnrollment {
	factorId: string;
	qrCode: string;
	secret: string;
}
/** A person closing the browser's passkey prompt is not an error worth a message. */
const CANCELLED_PASSKEY = 'NotAllowedError';

/**
 * The profile's fields as typed on the page. The username is not among them: it changes the
 * profile's address, so it is changed on its own (`changeUsername`).
 */
export interface ProfileDraft {
	displayName: string;
	bio: string;
	website: string;
}
export type ProfileField = keyof ProfileDraft;
/** The profile as saved, which the draft is compared against. */
export type SavedProfile = Pick<Account, ProfileField>;

/** The order the fields are written in when the profile is saved. */
const PROFILE_FIELDS: readonly ProfileField[] = ['displayName', 'bio', 'website'];
const FIELD_FAILED: Record<ProfileField, string> = {
	displayName: couldNot('save your display name'),
	bio: couldNot('save your bio'),
	website: couldNot('save your website'),
};

/** The fields whose typed value differs from the saved one, compared as each is kept. */
export function changedFields(draft: ProfileDraft, saved: SavedProfile): ProfileField[] {
	const changed: Record<ProfileField, boolean> = {
		displayName: draft.displayName.trim() !== (saved.displayName ?? ''),
		bio: bioOf(draft.bio) !== (saved.bio ?? null),
		website: (() => {
			const kept = websiteOf(draft.website);
			return kept === 'invalid' || kept.website !== (saved.website ?? null);
		})(),
	};
	return PROFILE_FIELDS.filter((field) => changed[field]);
}

/** Whether a username fits the form Postgres holds it to, checked before it is written. */
export function usernameFits(typed: string): boolean {
	const username = typed.trim();
	return username.length >= USERNAME_MIN_LENGTH && USERNAME_CHARACTERS.test(username);
}

/** The part of the account page an error is shown in. */
export type ErrorPlace =
	| ProfileField
	| 'username'
	| 'avatar'
	| 'passkeys'
	| 'twoFactor'
	| 'sessions';
/** What is under way: a save of the profile or the username, the avatar, a passkey, two-factor, or ending the other sessions. */
export type Work =
	| 'profile'
	| 'username'
	| 'avatar'
	| 'addPasskey'
	| `removePasskey:${string}`
	| 'twoFactor'
	| 'sessions';

export class AccountSettings {
	identities = $state<SignInIdentity[]>([]);
	passkeys = $state<PasskeyListItem[]>([]);
	/** How this browser's session was signed in, once known. */
	current = $state<CurrentSignIn | undefined>(undefined);
	/** The authenticator app the account signs in with as its second factor, if it has one. */
	twoFactorId = $state<string | undefined>(undefined);
	enrollment = $state<TwoFactorEnrollment | undefined>(undefined);
	/** What went wrong in each part of the page, shown beside what was tried. */
	errors = $state<Partial<Record<ErrorPlace, string>>>({});
	working = $state<Work | undefined>(undefined);

	get busy(): boolean {
		return this.working !== undefined;
	}

	constructor(
		private readonly client: Supabase,
		private readonly userId: string,
		/** Called once the profile has changed, so every bar shows the new name. */
		private readonly onProfileSaved: () => Promise<void>,
	) {}

	async load(): Promise<void> {
		const [{ data: user }, { data: passkeys }, { data: claims }] = await Promise.all([
			this.client.auth.getUser(),
			this.client.auth.passkey.list(),
			this.client.auth.getClaims(),
		]);
		const identities = user.user?.identities ?? [];
		this.identities = identities.map(toIdentity);
		this.passkeys = passkeys ?? [];
		this.current = currentSignIn(claims?.claims.amr, this.identities, this.passkeys);
		await this.loadTwoFactor();
	}

	/**
	 * Saves the fields that changed, each written on its own so a refusal names its field. A
	 * website that would be refused stops the save before anything is written. True once every
	 * changed field is saved; false, writing nothing, while other work is under way.
	 */
	async saveProfile(draft: ProfileDraft, saved: SavedProfile): Promise<boolean> {
		if (this.busy) return false;
		const fields = changedFields(draft, saved);
		const invalid: Partial<Record<ProfileField, string>> =
			fields.includes('website') && websiteOf(draft.website) === 'invalid'
				? { website: WEBSITE_INVALID }
				: {};
		this.clearProfileErrors();
		this.errors = { ...this.errors, ...invalid };
		if (fields.length === 0) return true;
		if (Object.keys(invalid).length > 0) return false;
		this.working = 'profile';
		const refused: Partial<Record<ProfileField, string>> = {};
		try {
			let anySaved = false;
			for (const field of fields) {
				const outcome = await this.writeField(field, draft).catch(() => false as const);
				if (outcome === true) anySaved = true;
				else refused[field] = outcome === false ? FIELD_FAILED[field] : outcome;
			}
			if (anySaved) await this.onProfileSaved();
		} finally {
			this.errors = { ...this.errors, ...refused };
			this.working = undefined;
		}
		const done = Object.keys(refused).length === 0;
		if (done) notify.success('Profile saved');
		return done;
	}

	/** Forgets the errors beside the profile's fields, as its changes are discarded. */
	clearProfileErrors() {
		this.errors = Object.fromEntries(
			Object.entries(this.errors).filter(
				([place]) => !PROFILE_FIELDS.includes(place as ProfileField),
			),
		);
	}

	/** Changes the username, which moves the profile to a new address. True once changed. */
	async changeUsername(typed: string): Promise<boolean> {
		if (!usernameFits(typed)) {
			this.setError('username', USERNAME_REFUSED.invalid);
			return false;
		}
		return this.run(
			'username',
			couldNot('change your username'),
			async () => {
				const written = await writeUsername(this.client, this.userId, typed);
				if (written === 'failed') return false;
				if (written !== 'saved') return USERNAME_REFUSED[written];
				await this.onProfileSaved();
				notify.success('Username changed');
				return true;
			},
			'username',
		);
	}

	/** Forgets the username's error, as its dialog closes. */
	clearUsernameError() {
		this.setError('username', undefined);
	}

	/** Writes one field: true once saved, false where it failed, or why it was refused. */
	private async writeField(field: ProfileField, draft: ProfileDraft): Promise<boolean | string> {
		if (field === 'displayName') {
			const written = await writeDisplayName(this.client, this.userId, draft.displayName);
			return written === 'saved' || (written !== 'failed' && NAME_REFUSED[written]);
		}
		const values = field === 'bio' ? { bio: bioOf(draft.bio) } : websiteOf(draft.website);
		if (values === 'invalid') return WEBSITE_INVALID;
		const { outcome } = await writeProfile(this.client, this.userId, values);
		return outcome === 'saved';
	}

	/** Uploads a photo the page has prepared (`photo-image.ts`), which the avatar shows at once. */
	async uploadPhoto(photo: Blob, send: typeof fetch = fetch): Promise<void> {
		await this.run(
			'avatar',
			PHOTO_MESSAGES.failed,
			async () => {
				const response = await send(PHOTO_API, {
					method: 'PUT',
					headers: { 'content-type': PHOTO.imageType },
					body: photo,
				});
				if (!response.ok) {
					const body = (await response.json().catch(() => undefined)) as
						| { reason?: unknown }
						| undefined;
					return isPhotoRefusal(body?.reason) ? PHOTO_MESSAGES[body.reason] : false;
				}
				await this.onProfileSaved();
				return true;
			},
			'avatar',
		);
	}

	/** Shows the uploaded photo on the avatar, or the identicon in its place. */
	async showPhoto(shown: boolean): Promise<void> {
		await this.run(
			'avatar',
			couldNot('change your avatar'),
			async () => {
				const { error } = await this.client.rpc('show_photo', { p_shown: shown });
				if (error) return false;
				await this.onProfileSaved();
				return true;
			},
			'avatar',
		);
	}

	/** Deletes the uploaded photo: the identicon stands in its place. */
	async removePhoto(send: typeof fetch = fetch): Promise<void> {
		await this.run(
			'avatar',
			couldNot('remove your photo'),
			async () => {
				const response = await send(PHOTO_API, { method: 'DELETE' });
				if (!response.ok) return false;
				await this.onProfileSaved();
				return true;
			},
			'avatar',
		);
	}

	async addPasskey(): Promise<void> {
		await this.run(
			'passkeys',
			couldNot('add the passkey'),
			async () => {
				try {
					const { error } = await this.client.auth.registerPasskey();
					if (error) return error.name === CANCELLED_PASSKEY;
				} catch (error) {
					return error instanceof Error && error.name === CANCELLED_PASSKEY;
				}
				await this.loadPasskeys();
				notify.success('Passkey added');
				return true;
			},
			'addPasskey',
		);
	}

	async removePasskey(passkeyId: string): Promise<void> {
		await this.run(
			'passkeys',
			couldNot('remove the passkey'),
			async () => {
				const { error } = await this.client.auth.passkey.delete({ passkeyId });
				if (error) return false;
				await this.loadPasskeys();
				notify.success('Passkey removed');
				return true;
			},
			`removePasskey:${passkeyId}`,
		);
	}

	/**
	 * Ends the account's sessions in every browser but this one (PLAN D122). The server ends them,
	 * so nothing is ended where it does not answer. A token another browser already holds runs
	 * until it expires: Postgres and the room check its signature, not its session.
	 */
	async signOutOthers(): Promise<void> {
		await this.run(
			'sessions',
			couldNot('sign out other sessions', CHECK_CONNECTION),
			async () => {
				const { error } = await this.client.auth.signOut({ scope: 'others' });
				if (error) return false;
				notify.success('Signed out of other sessions');
				return true;
			},
			'sessions',
		);
	}

	/** Begins turning two-factor on: a new authenticator factor, its QR code and key to add to an app. */
	async startTwoFactor(): Promise<void> {
		await this.run(
			'twoFactor',
			couldNot('turn on two-factor authentication'),
			async () => {
				const { data: factors } = await this.client.auth.mfa.listFactors();
				for (const stale of factors?.all.filter((factor) => factor.status === 'unverified') ?? []) {
					await this.client.auth.mfa.unenroll({ factorId: stale.id });
				}
				const { data, error } = await this.client.auth.mfa.enroll({
					factorType: 'totp',
					friendlyName: AUTHENTICATOR_NAME,
				});
				if (error || !data) return false;
				this.enrollment = {
					factorId: data.id,
					qrCode: svgDataUrl(data.totp.qr_code),
					secret: data.totp.secret,
				};
				return true;
			},
			'twoFactor',
		);
	}

	/** Finishes turning two-factor on with the app's first code. True once on. */
	async confirmTwoFactor(rawCode: string): Promise<boolean> {
		const enrollment = this.enrollment;
		if (!enrollment) return false;
		const code = rawCode.replace(/\s/g, '');
		return this.run(
			'twoFactor',
			WRONG_CODE,
			async () => {
				const { error } = await this.client.auth.mfa.challengeAndVerify({
					factorId: enrollment.factorId,
					code,
				});
				if (error) return false;
				this.enrollment = undefined;
				await this.loadTwoFactor();
				await this.onProfileSaved();
				notify.success('Two-factor authentication turned on');
				return true;
			},
			'twoFactor',
		);
	}

	async cancelTwoFactor(): Promise<void> {
		const enrollment = this.enrollment;
		if (!enrollment) return;
		this.enrollment = undefined;
		this.setError('twoFactor', undefined);
		await this.client.auth.mfa.unenroll({ factorId: enrollment.factorId });
	}

	/** True once off. */
	async turnOffTwoFactor(): Promise<boolean> {
		const factorId = this.twoFactorId;
		if (!factorId) return false;
		return this.run(
			'twoFactor',
			couldNot('turn off two-factor authentication'),
			async () => {
				const { error } = await this.client.auth.mfa.unenroll({ factorId });
				if (error) return false;
				await this.client.auth.refreshSession();
				await this.loadTwoFactor();
				notify.success('Two-factor authentication turned off');
				return true;
			},
			'twoFactor',
		);
	}

	private async loadTwoFactor() {
		const { data } = await this.client.auth.mfa.listFactors();
		this.twoFactorId = data?.totp[0]?.id;
	}

	private async loadPasskeys() {
		const { data } = await this.client.auth.passkey.list();
		this.passkeys = data ?? [];
	}

	/**
	 * Runs an attempt, which answers true once done, false where it failed, or why it was refused.
	 * Only the error in `place` is cleared or set, so one part of the page never hides another's.
	 * True once done.
	 */
	private async run(
		place: ErrorPlace,
		failure: string,
		attempt: () => Promise<boolean | string>,
		work: Work,
	): Promise<boolean> {
		this.working = work;
		this.setError(place, undefined);
		try {
			const outcome = await attempt();
			if (outcome !== true) this.setError(place, outcome === false ? failure : outcome);
			return outcome === true;
		} catch {
			this.setError(place, failure);
			return false;
		} finally {
			this.working = undefined;
		}
	}

	private setError(place: ErrorPlace, text: string | undefined) {
		const { [place]: _, ...others } = this.errors;
		this.errors = text === undefined ? others : { ...others, [place]: text };
	}
}

function toIdentity(identity: UserIdentity): SignInIdentity {
	const email = identity.identity_data?.email;
	return {
		provider: identity.provider,
		email: typeof email === 'string' ? email : undefined,
		lastSignInAt: identity.last_sign_in_at ? Date.parse(identity.last_sign_in_at) : undefined,
	};
}

// What a person changes about their own account (PLAN D53, D54): their name, initials in place of
// a photo, and their passkeys. The ways they sign in are read from their Supabase user.
import type { PasskeyListItem, SupabaseClient, UserIdentity } from '@supabase/supabase-js';
import { DISPLAY_NAME_MAX_LENGTH } from './limits';

/** A photo the avatar may show: that of a way the person signs in with (PLAN D54). */
export interface AvatarPhoto {
	source: string;
	url: string;
}

/** The avatar shows the person's initials in place of any photo. */
export const INITIALS = 'initials';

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

/** A name Postgres refused for using a reserved word (PLAN D91): the hint it gives. */
const RESERVED_HINT = 'reserved';
export const RESERVED_NAME =
	'Names cannot use the words staff, admin, moderator or MapKiln. Choose another.';

/**
 * Writes the person's display name: `saved`, `reserved` where it uses a word kept for staff, or
 * `failed`. Left empty, their email stands in for it.
 */
export async function writeDisplayName(
	client: SupabaseClient,
	userId: string,
	displayName: string,
): Promise<'saved' | 'reserved' | 'failed'> {
	const name = displayName.trim().slice(0, DISPLAY_NAME_MAX_LENGTH);
	const { error } = await client
		.from('profiles')
		.update({ display_name: name || null })
		.eq('id', userId);
	if (!error) return 'saved';
	return (error as { hint?: string }).hint === RESERVED_HINT ? 'reserved' : 'failed';
}

const SAVE_FAILED = 'That did not save. Try again.';
const TWO_FACTOR_FAILED = 'Two-factor did not change. Try again.';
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
const PASSKEY_FAILED = 'The passkey was not added. Try again.';
/** A person closing the browser's passkey prompt is not an error worth a message. */
const CANCELLED_PASSKEY = 'NotAllowedError';

export class AccountSettings {
	identities = $state<SignInIdentity[]>([]);
	passkeys = $state<PasskeyListItem[]>([]);
	/** How this browser's session was signed in, once known. */
	current = $state<CurrentSignIn | undefined>(undefined);
	/** The photos the avatar may show, one for each way of signing in that gives one. */
	photos = $state<AvatarPhoto[]>([]);
	/** The authenticator app the account signs in with as its second factor, if it has one. */
	twoFactorId = $state<string | undefined>(undefined);
	enrollment = $state<TwoFactorEnrollment | undefined>(undefined);
	error = $state<string | undefined>(undefined);
	busy = $state(false);

	constructor(
		private readonly client: SupabaseClient,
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
		this.photos = identities.flatMap((identity) => {
			const url = photoOf(identity.identity_data);
			return url ? [{ source: identity.provider, url }] : [];
		});
		this.passkeys = passkeys ?? [];
		this.current = currentSignIn(claims?.claims.amr, this.identities, this.passkeys);
		await this.loadTwoFactor();
	}

	async saveName(displayName: string): Promise<void> {
		await this.run(SAVE_FAILED, async () => {
			const written = await writeDisplayName(this.client, this.userId, displayName);
			if (written === 'reserved') return RESERVED_NAME;
			if (written === 'failed') return false;
			await this.onProfileSaved();
			return true;
		});
	}

	/** Shows a way's photo on the avatar, or `INITIALS`. */
	async chooseAvatar(source: string): Promise<void> {
		await this.run(SAVE_FAILED, async () => {
			const { error } = await this.client.rpc('choose_avatar', { p_source: source });
			if (error) return false;
			await this.onProfileSaved();
			return true;
		});
	}

	async addPasskey(): Promise<void> {
		await this.run(PASSKEY_FAILED, async () => {
			try {
				const { error } = await this.client.auth.registerPasskey();
				if (error) return error.name === CANCELLED_PASSKEY;
			} catch (error) {
				if (!(error instanceof Error && error.name === CANCELLED_PASSKEY)) return false;
			}
			await this.loadPasskeys();
			return true;
		});
	}

	async removePasskey(passkeyId: string): Promise<void> {
		await this.run(SAVE_FAILED, async () => {
			const { error } = await this.client.auth.passkey.delete({ passkeyId });
			if (error) return false;
			await this.loadPasskeys();
			return true;
		});
	}

	/** Begins turning two-factor on: a new authenticator factor, its QR code and key to add to an app. */
	async startTwoFactor(): Promise<void> {
		await this.run(TWO_FACTOR_FAILED, async () => {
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
		});
	}

	/** Finishes turning two-factor on with the app's first code. */
	async confirmTwoFactor(rawCode: string): Promise<void> {
		const enrollment = this.enrollment;
		if (!enrollment) return;
		const code = rawCode.replace(/\s/g, '');
		await this.run(WRONG_CODE, async () => {
			const { error } = await this.client.auth.mfa.challengeAndVerify({
				factorId: enrollment.factorId,
				code,
			});
			if (error) return false;
			this.enrollment = undefined;
			await this.loadTwoFactor();
			await this.onProfileSaved();
			return true;
		});
	}

	async cancelTwoFactor(): Promise<void> {
		const enrollment = this.enrollment;
		if (!enrollment) return;
		this.enrollment = undefined;
		await this.client.auth.mfa.unenroll({ factorId: enrollment.factorId });
	}

	async turnOffTwoFactor(): Promise<void> {
		const factorId = this.twoFactorId;
		if (!factorId) return;
		await this.run(TWO_FACTOR_FAILED, async () => {
			const { error } = await this.client.auth.mfa.unenroll({ factorId });
			if (error) return false;
			await this.client.auth.refreshSession();
			await this.loadTwoFactor();
			return true;
		});
	}

	private async loadTwoFactor() {
		const { data } = await this.client.auth.mfa.listFactors();
		this.twoFactorId = data?.totp[0]?.id;
	}

	private async loadPasskeys() {
		const { data } = await this.client.auth.passkey.list();
		this.passkeys = data ?? [];
	}

	/** Runs a change; `attempt` returns whether it worked, and a failure says `failure`. */
	/** Runs an attempt, which answers true once done, false where it failed, or what to say of why. */
	private async run(failure: string, attempt: () => Promise<boolean | string>) {
		this.busy = true;
		this.error = undefined;
		try {
			const outcome = await attempt();
			if (outcome !== true) this.error = outcome === false ? failure : outcome;
		} catch {
			this.error = failure;
		} finally {
			this.busy = false;
		}
	}
}

/** A provider's photo, under whichever key it gives one (as `private.photo_of` reads it). */
function photoOf(data: UserIdentity['identity_data']): string | undefined {
	const url = data?.avatar_url ?? data?.picture;
	return typeof url === 'string' && url !== '' ? url : undefined;
}

function toIdentity(identity: UserIdentity): SignInIdentity {
	const email = identity.identity_data?.email;
	return {
		provider: identity.provider,
		email: typeof email === 'string' ? email : undefined,
		lastSignInAt: identity.last_sign_in_at ? Date.parse(identity.last_sign_in_at) : undefined,
	};
}

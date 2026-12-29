// Signing in and signing up, one flow for both (PLAN D53): a provider, a passkey, or a code sent
// by email. Signing in with a code makes the account the first time; the bot check at sign-up
// (D95) gives a token that goes with each request Supabase checks.

import { couldNot } from '../failures';
import { notify } from '../notify';
import type { Supabase } from '../supabase/types';
import { forgetAttempt, type Provider, rememberAttempt } from './sign-in-methods';

/** The length of the code Supabase sends (`auth.email.otp_length` in supabase/config.toml). */
export const SIGN_IN_CODE_LENGTH = 6;

export type SignInStep = { kind: 'choose' } | { kind: 'code'; email: string };

/** What a person is told when a step fails, by Supabase's error code. */
const ERROR_COPY: Record<string, string> = {
	otp_expired: 'That code is wrong or has expired. Check it, or send a new code.',
	over_email_send_rate_limit: 'A code was sent a moment ago. Wait a minute before asking again.',
	captcha_failed: 'The security check failed. Try again.',
	email_address_invalid: 'That email address cannot receive codes. Check it and try again.',
	user_banned: 'This account is suspended.',
	mfa_verification_failed: 'That code is incorrect. Check your authenticator app and try again.',
	mfa_challenge_expired: 'That code has expired. Enter the current code from your app.',
};
const FALLBACK_COPY = couldNot('sign in');
/** Where a way of signing in would have made an account, and none is made for now. */
export const SIGNUPS_PAUSED_COPY =
	'New accounts are paused right now. If you already have an account, sign in the way you did before.';
/** A person closing the browser's passkey prompt is not an error worth a message. */
const CANCELLED_PASSKEY = { name: 'NotAllowedError', code: 'ERROR_CEREMONY_ABORTED' };

interface FlowError {
	code?: string;
	name?: string;
}

const isCancelledPasskey = (error: FlowError) =>
	error.name === CANCELLED_PASSKEY.name || error.code === CANCELLED_PASSKEY.code;

export class SignInFlow {
	step = $state<SignInStep>({ kind: 'choose' });
	busy = $state(false);
	/** Whether the work under way is a code being sent, rather than signing in. */
	sending = $state(false);
	error = $state<string | undefined>(undefined);

	constructor(
		private readonly client: Supabase,
		/** Where a provider sends the person back to. */
		private readonly returnUrl: () => string,
		/** The bot check's next token, when the deployment asks for one. */
		private readonly captchaToken: () => Promise<string | undefined> = async () => undefined,
		/** Whether new accounts are paused, asked once a way of signing in has failed. */
		private readonly signupsPaused: () => Promise<boolean> = async () => false,
	) {}

	async sendCode(rawEmail: string): Promise<void> {
		const email = rawEmail.trim();
		// Sent again from the step that asks for it, the page does not change: the new code is said.
		const again = this.step.kind === 'code';
		this.sending = true;
		await this.run('email', async () => {
			const { error } = await this.client.auth.signInWithOtp({
				email,
				options: { shouldCreateUser: true, captchaToken: await this.captchaToken() },
			});
			if (error) return error;
			this.step = { kind: 'code', email };
			if (again) notify.success('New code sent', { description: `Check ${email}.` });
			return error;
		});
		this.sending = false;
	}

	async verifyCode(rawCode: string): Promise<void> {
		if (this.step.kind !== 'code') return;
		const { email } = this.step;
		const token = rawCode.replace(/\s/g, '');
		await this.run('email', async () => {
			const { error } = await this.client.auth.verifyOtp({ email, token, type: 'email' });
			return error;
		});
	}

	async withProvider(provider: Provider): Promise<void> {
		await this.run(provider, async () => {
			const { error } = await this.client.auth.signInWithOAuth({
				provider,
				options: { redirectTo: this.returnUrl() },
			});
			return error;
		});
	}

	async withPasskey(): Promise<void> {
		await this.run('passkey', async () => {
			try {
				const { error } = await this.client.auth.signInWithPasskey({
					options: { captchaToken: await this.captchaToken() },
				});
				return error && isCancelledPasskey(error) ? null : error;
			} catch (error) {
				if (error instanceof Error && isCancelledPasskey(error)) return null;
				throw error;
			}
		});
	}

	/** The code from the authenticator app, for an account with two-factor (PLAN D53). */
	async verifySecondFactor(rawCode: string): Promise<void> {
		const code = rawCode.replace(/\s/g, '');
		await this.run(undefined, async () => {
			const { data, error } = await this.client.auth.mfa.listFactors();
			const factor = data?.totp[0];
			if (error || !factor) return error ?? { code: 'mfa_factor_not_found' };
			const { error: verifyError } = await this.client.auth.mfa.challengeAndVerify({
				factorId: factor.id,
				code,
			});
			return verifyError;
		});
	}

	back(): void {
		this.step = { kind: 'choose' };
		this.error = undefined;
	}

	/** What is said of a failure Supabase does not name: it gives none where an account could not be made. */
	private async unknownError(
		method: Parameters<typeof rememberAttempt>[0] | undefined,
	): Promise<string> {
		const paused = method !== undefined && (await this.signupsPaused().catch(() => false));
		return paused ? SIGNUPS_PAUSED_COPY : FALLBACK_COPY;
	}

	/** Runs a step; `method` is the way of signing in it tries, if it is one. */
	private async run(
		method: Parameters<typeof rememberAttempt>[0] | undefined,
		attempt: () => Promise<FlowError | null>,
	) {
		this.busy = true;
		this.error = undefined;
		if (method) rememberAttempt(method);
		try {
			const error = await attempt();
			if (error) {
				if (method) forgetAttempt();
				this.error = (error.code && ERROR_COPY[error.code]) || (await this.unknownError(method));
			}
		} catch {
			if (method) forgetAttempt();
			this.error = FALLBACK_COPY;
		} finally {
			this.busy = false;
		}
	}
}
